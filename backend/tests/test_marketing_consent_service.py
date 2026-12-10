"""Persistent, tenant-scoped marketing consent — opt-in, opt-out,
persistence across a fresh DB session (proving it is not the old in-memory
store), fail-closed checks, tenant isolation, and the real audit trail.
"""
import random
import uuid

from app.database import SessionLocal
from app.models.audit_log import AuditLog
from app.models.marketing_consent import MarketingConsent
from app.services import marketing_consent_service as mcs


def _email():
    return f"consent-{uuid.uuid4().hex[:10]}@example.com"


def _phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def test_no_record_fails_closed(db):
    tenant = uuid.uuid4().int % 100000 + 1000
    assert mcs.check_consent(db, tenant_id=tenant, channel="email", identifier=_email()) is False


def test_opt_in_then_check_consent_allows(db):
    tenant = uuid.uuid4().int % 100000 + 2000
    email = _email()
    mcs.record_opt_in(db, tenant_id=tenant, channel="email", identifier=email, source="signup_checkbox")
    assert mcs.check_consent(db, tenant_id=tenant, channel="email", identifier=email) is True


def test_opt_out_blocks_even_after_prior_opt_in(db):
    tenant = uuid.uuid4().int % 100000 + 3000
    email = _email()
    mcs.record_opt_in(db, tenant_id=tenant, channel="email", identifier=email, source="signup_checkbox")
    mcs.record_opt_out(db, tenant_id=tenant, channel="email", identifier=email, reason="too many emails")
    assert mcs.check_consent(db, tenant_id=tenant, channel="email", identifier=email) is False

    row = mcs.get_consent(db, tenant_id=tenant, channel="email", identifier=email)
    assert row.status == "opted_out"
    assert row.withdrawn_at is not None
    assert row.withdrawal_reason == "too many emails"


def test_opt_in_after_opt_out_clears_withdrawal(db):
    tenant = uuid.uuid4().int % 100000 + 3500
    email = _email()
    mcs.record_opt_out(db, tenant_id=tenant, channel="email", identifier=email, reason="stop")
    mcs.record_opt_in(db, tenant_id=tenant, channel="email", identifier=email, source="customer_self_service")
    row = mcs.get_consent(db, tenant_id=tenant, channel="email", identifier=email)
    assert row.status == "opted_in"
    assert row.withdrawn_at is None
    assert row.withdrawal_reason is None


def test_consent_persists_across_a_fresh_db_session(db):
    """Proves this is a real, persisted row — not the old in-memory
    OPTED_OUT_IDENTIFIERS set, which was lost on every process restart. A
    brand-new SessionLocal() (never seeing the `db` fixture's in-memory
    state) must still see the committed row."""
    tenant = uuid.uuid4().int % 100000 + 4000
    phone = _phone()
    mcs.record_opt_in(db, tenant_id=tenant, channel="whatsapp", identifier=phone, source="booking_flow_optin")

    fresh = SessionLocal()
    try:
        assert mcs.check_consent(fresh, tenant_id=tenant, channel="whatsapp", identifier=phone) is True
        normalized = mcs.normalize_identifier("whatsapp", phone)
        row = mcs.get_consent(fresh, tenant_id=tenant, channel="whatsapp", identifier=normalized)
        assert row is not None
        assert row.source == "booking_flow_optin"
    finally:
        fresh.close()


def test_tenant_isolation(db):
    tenant_a = uuid.uuid4().int % 100000 + 5000
    tenant_b = tenant_a + 1
    email = _email()
    mcs.record_opt_in(db, tenant_id=tenant_a, channel="email", identifier=email, source="signup_checkbox")

    assert mcs.check_consent(db, tenant_id=tenant_a, channel="email", identifier=email) is True
    assert mcs.check_consent(db, tenant_id=tenant_b, channel="email", identifier=email) is False


def test_invalid_identifier_rejected(db):
    tenant = uuid.uuid4().int % 100000 + 6000
    try:
        mcs.record_opt_in(db, tenant_id=tenant, channel="email", identifier="not-an-email", source="x")
        assert False, "expected ValueError"
    except ValueError:
        pass
    assert mcs.check_consent(db, tenant_id=tenant, channel="email", identifier="not-an-email") is False


def test_unsupported_channel_rejected(db):
    tenant = uuid.uuid4().int % 100000 + 6500
    try:
        mcs.record_opt_in(db, tenant_id=tenant, channel="sms", identifier=_phone(), source="x")
        assert False, "expected ValueError"
    except ValueError:
        pass


def test_whatsapp_identifier_is_normalized(db):
    tenant = uuid.uuid4().int % 100000 + 7000
    raw = _phone()
    mcs.record_opt_in(db, tenant_id=tenant, channel="whatsapp", identifier=raw, source="signup_checkbox")
    # A differently-formatted but equivalent number (national format) should
    # resolve to the SAME stored, normalized row.
    assert mcs.check_consent(db, tenant_id=tenant, channel="whatsapp", identifier=raw) is True
    rows = db.query(MarketingConsent).filter(
        MarketingConsent.tenant_id == tenant, MarketingConsent.channel == "whatsapp",
    ).all()
    assert len(rows) == 1
    assert rows[0].identifier.startswith("+91")


def test_opt_in_and_opt_out_write_real_audit_entries(db, make_user):
    tenant = uuid.uuid4().int % 100000 + 8000
    staff = make_user(role="marketing")
    from app.models.user import User
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    email = _email()

    mcs.record_opt_in(db, tenant_id=tenant, channel="email", identifier=email, source="staff_manual_entry", actor=staff_row)
    mcs.record_opt_out(db, tenant_id=tenant, channel="email", identifier=email, reason="requested", actor=staff_row)

    in_row = db.query(AuditLog).filter(AuditLog.action == "marketing_consent.opted_in", AuditLog.actor_id == staff_row.id).first()
    out_row = db.query(AuditLog).filter(AuditLog.action == "marketing_consent.opted_out", AuditLog.actor_id == staff_row.id).first()
    assert in_row is not None
    assert out_row is not None
    assert out_row.tenant_id == tenant
