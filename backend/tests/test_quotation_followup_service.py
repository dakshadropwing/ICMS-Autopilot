"""Sales & Quotation Agent — real scheduled drip follow-ups. Covers due-
quotation selection (via the existing, untouched trigger_quote_auto_followups),
idempotency across overlapping/retried/restarted runs, ineligible quotations,
real consent suppression, provider errors, and tenant-safe scheduler
execution. test_crm_drip.py still covers the original function's own
selection/expiry/idempotency behavior end to end via the REST API.
"""
import datetime
import random
import uuid

from app.models.audit_log import AuditLog
from app.models.crm import CRMFollowUp, CRMLead, CRMQuotation
from app.models.quotation_followup import QuotationFollowupAttempt
from app.models.tenant import Tenant
from app.services import marketing_consent_service as consent_service
from app.services import quotation_followup_service as qfs


def _phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def _tenant(db):
    tenant_id = uuid.uuid4().int % 100000 + 500000
    db.add(Tenant(id=tenant_id, company_name="QFS Test", slug=f"qfs-test-{tenant_id}", status="active", is_active=True))
    db.commit()
    return tenant_id


def _lead(db, tenant_id, phone=None, email=None):
    lead = CRMLead(
        tenant_id=tenant_id, full_name="Test Exports", phone=phone or _phone(),
        email=email or f"qfs-{uuid.uuid4().hex[:8]}@example.com",
        status="open", pipeline_stage="Quotation Sent",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)
    return lead


def _quote(db, tenant_id, lead, *, status="sent", hours_old=48, final_total=4500.0, quote_number=None):
    now = datetime.datetime.utcnow()
    q = CRMQuotation(
        tenant_id=tenant_id, quote_number=quote_number or f"QT-QFS-{uuid.uuid4().hex[:8]}",
        lead_id=lead.id, destination_country="United States", actual_weight=5.0, chargeable_weight=5.0,
        final_total=final_total, status=status,
        valid_until=now + datetime.timedelta(days=7),
        created_at=now - datetime.timedelta(hours=hours_old), updated_at=now - datetime.timedelta(hours=hours_old),
    )
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


def test_due_quotation_selected_and_ineligible_quotation_skipped(client, db):
    tenant_id = _tenant(db)
    lead = _lead(db, tenant_id)
    due = _quote(db, tenant_id, lead, hours_old=48)
    fresh = _quote(db, tenant_id, lead, hours_old=2)  # ineligible: < 24h threshold
    booked = _quote(db, tenant_id, lead, status="accepted", hours_old=48)  # ineligible: wrong status

    result = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    assert due.quote_number in result["followup_quote_numbers"]
    assert fresh.quote_number not in result["followup_quote_numbers"]
    assert booked.quote_number not in result["followup_quote_numbers"]
    # "accepted" status is excluded from the scan entirely, not just skipped.
    assert result["scanned"] == 2


def test_consent_suppression_when_no_consent_on_file(client, db):
    tenant_id = _tenant(db)
    lead = _lead(db, tenant_id)
    quote = _quote(db, tenant_id, lead, hours_old=48)

    result = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    assert result["followups_created"] == 1
    outcome = next(o for o in result["send_outcomes"] if o["quote_number"] == quote.quote_number)
    assert outcome["status"] == "skipped_consent"

    # The internal staff task still stands even though the customer wasn't messaged.
    followup = db.query(CRMFollowUp).filter(CRMFollowUp.lead_id == lead.id).first()
    assert followup is not None
    assert followup.status == "pending"

    attempt = db.query(QuotationFollowupAttempt).filter(QuotationFollowupAttempt.quotation_id == quote.id).first()
    assert attempt.status == "skipped_consent"
    assert attempt.channel == "none"


def test_consent_allows_a_real_dispatch_attempt_never_a_fabricated_success(client, db):
    """Test env has no EMAIL_ENABLED/Twilio creds (see conftest.py) — a
    genuinely consenting lead must still be recorded 'failed', never
    'sent', since no real provider can confirm delivery. Confirms a REAL
    dispatch was attempted (not silently skipped) once consent exists."""
    tenant_id = _tenant(db)
    phone = _phone()
    lead = _lead(db, tenant_id, phone=phone)
    quote = _quote(db, tenant_id, lead, hours_old=48)
    consent_service.record_opt_in(db, tenant_id=tenant_id, channel="whatsapp", identifier=phone, source="signup_checkbox")

    result = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    outcome = next(o for o in result["send_outcomes"] if o["quote_number"] == quote.quote_number)
    assert outcome["status"] == "failed"

    attempt = db.query(QuotationFollowupAttempt).filter(QuotationFollowupAttempt.quotation_id == quote.id).first()
    assert attempt.channel == "whatsapp"
    assert "not configured" in (attempt.failure_reason or "").lower()

    audit_row = db.query(AuditLog).filter(
        AuditLog.action == "quotation_followup.send_attempt", AuditLog.tenant_id == tenant_id,
    ).first()
    assert audit_row is not None


def test_idempotent_across_overlapping_and_retried_runs(client, db):
    """Simulates the scheduler overlapping itself / retrying: calling the
    scan function twice for the same tenant must never send (or even
    attempt) a second real message for the same follow-up."""
    tenant_id = _tenant(db)
    phone = _phone()
    lead = _lead(db, tenant_id, phone=phone)
    quote = _quote(db, tenant_id, lead, hours_old=48)
    consent_service.record_opt_in(db, tenant_id=tenant_id, channel="whatsapp", identifier=phone, source="signup_checkbox")

    first = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    assert first["followups_created"] == 1
    assert len(first["send_outcomes"]) == 1

    # Second run: the existing CRMFollowUp is still "pending", so
    # trigger_quote_auto_followups itself creates no new one — meaning
    # there is nothing new for this wrapper to even attempt sending for.
    second = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    assert second["followups_created"] == 0
    assert second["send_outcomes"] == []

    attempts = db.query(QuotationFollowupAttempt).filter(QuotationFollowupAttempt.quotation_id == quote.id).all()
    assert len(attempts) == 1


def test_idempotent_when_same_followup_processed_twice_directly(client, db):
    """Belt-and-suspenders: even if something upstream handed the SAME
    CRMFollowUp row to _send_followup_message twice (e.g. a process-restart
    re-processing an in-flight batch), the unique followup_id guards
    against a second real send."""
    tenant_id = _tenant(db)
    phone = _phone()
    lead = _lead(db, tenant_id, phone=phone)
    quote = _quote(db, tenant_id, lead, hours_old=48)
    consent_service.record_opt_in(db, tenant_id=tenant_id, channel="whatsapp", identifier=phone, source="signup_checkbox")

    # run_scheduled_quotation_followups already performs the real first send
    # attempt internally the moment the follow-up is created — both DIRECT
    # calls below are therefore already-attempted, idempotent no-ops.
    qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    followup = db.query(CRMFollowUp).filter(CRMFollowUp.lead_id == lead.id).first()

    first = qfs._send_followup_message(db, tenant_id=tenant_id, quote=quote, followup=followup)
    assert first["idempotent"] is True
    second = qfs._send_followup_message(db, tenant_id=tenant_id, quote=quote, followup=followup)
    assert second["idempotent"] is True

    attempts = db.query(QuotationFollowupAttempt).filter(QuotationFollowupAttempt.followup_id == followup.id).all()
    assert len(attempts) == 1


def test_attempt_persists_across_a_fresh_db_session(client, db):
    """Proves durability across a process restart — a brand-new session
    (never seeing the `db` fixture's in-memory state) must still see the
    committed attempt and correctly treat it as already-handled."""
    from app.database import SessionLocal

    tenant_id = _tenant(db)
    phone = _phone()
    lead = _lead(db, tenant_id, phone=phone)
    quote = _quote(db, tenant_id, lead, hours_old=48)
    consent_service.record_opt_in(db, tenant_id=tenant_id, channel="whatsapp", identifier=phone, source="signup_checkbox")
    qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    followup = db.query(CRMFollowUp).filter(CRMFollowUp.lead_id == lead.id).first()

    fresh = SessionLocal()
    try:
        result = qfs._send_followup_message(fresh, tenant_id=tenant_id, quote=quote, followup=followup)
        assert result["idempotent"] is True
    finally:
        fresh.close()


def test_tenant_isolation(client, db):
    tenant_a = _tenant(db)
    tenant_b = _tenant(db)
    lead_a = _lead(db, tenant_a)
    lead_b = _lead(db, tenant_b)
    quote_a = _quote(db, tenant_a, lead_a, hours_old=48)
    quote_b = _quote(db, tenant_b, lead_b, hours_old=48)

    result_a = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_a, user_id=None)
    assert result_a["scanned"] == 1
    assert quote_a.quote_number in result_a["followup_quote_numbers"]
    assert quote_b.quote_number not in result_a["followup_quote_numbers"]


def test_provider_exception_is_isolated_per_quote(client, db, monkeypatch):
    tenant_id = _tenant(db)
    phone = _phone()
    lead = _lead(db, tenant_id, phone=phone)
    quote = _quote(db, tenant_id, lead, hours_old=48)
    consent_service.record_opt_in(db, tenant_id=tenant_id, channel="whatsapp", identifier=phone, source="signup_checkbox")

    def _boom(*args, **kwargs):
        raise RuntimeError("simulated provider crash")

    monkeypatch.setattr(qfs, "dispatch_real_message", _boom)
    result = qfs.run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
    outcome = next(o for o in result["send_outcomes"] if o["quote_number"] == quote.quote_number)
    assert outcome["status"] == "error"
    # The internal CRMFollowUp task is unaffected by the provider exception.
    followup = db.query(CRMFollowUp).filter(CRMFollowUp.lead_id == lead.id).first()
    assert followup is not None
    assert followup.status == "pending"


def test_scheduler_scan_isolates_tenant_failures(client, db, monkeypatch):
    tenant_ok = _tenant(db)
    tenant_bad = _tenant(db)
    lead_ok = _lead(db, tenant_ok)
    lead_bad = _lead(db, tenant_bad)
    _quote(db, tenant_ok, lead_ok, hours_old=48)
    _quote(db, tenant_bad, lead_bad, hours_old=48)

    import app.core.scheduler as scheduler_module

    real_run = qfs.run_scheduled_quotation_followups

    def _flaky_run(db_arg, *, tenant_id, user_id, **kwargs):
        if tenant_id == tenant_bad:
            raise RuntimeError("simulated scheduler failure for this tenant")
        return real_run(db_arg, tenant_id=tenant_id, user_id=user_id, **kwargs)

    monkeypatch.setattr("app.services.quotation_followup_service.run_scheduled_quotation_followups", _flaky_run)
    scheduler_module._run_quotation_followup_scan()

    assert db.query(CRMFollowUp).filter(CRMFollowUp.lead_id == lead_ok.id).first() is not None
    assert db.query(CRMFollowUp).filter(CRMFollowUp.lead_id == lead_bad.id).first() is None


def test_manual_trigger_and_scheduler_path_are_the_same_function(client, make_user, db):
    """The REST manual-trigger route must call the SAME wrapper the
    scheduler uses — not a second, divergent implementation."""
    import inspect
    from app.api import crm as crm_api

    source = inspect.getsource(crm_api.trigger_quote_auto_drip)
    assert "run_scheduled_quotation_followups" in source
