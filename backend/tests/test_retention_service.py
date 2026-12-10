"""Customer Retention service — real inactivity computation from persisted
shipment history, insufficient-history honesty, tenant isolation, opt-out
enforcement, idempotent repeated execution, the re-notification/dedup
policy, authorized settings, scheduler failure isolation, and the campaign
handoff.
"""
import datetime
import random
import uuid

from app.models.audit_log import AuditLog
from app.models.marketing_campaign import MarketingCampaign
from app.models.retention import RetentionAssessment, RetentionSettings
from app.models.shipment import Shipment
from app.models.user import User
from app.services import marketing_consent_service as consent_service
from app.services import retention_service as rs
from app.services.retention_service import RetentionServiceError


def _phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def _staff(db, make_user, role="marketing", tenant_id=1):
    u = make_user(role=role)
    row = db.query(User).filter(User.id == u["user_id"]).first()
    if tenant_id != 1:
        row.tenant_id = tenant_id
        db.commit()
        db.refresh(row)
    return row


def _customer(db, make_user, tenant_id, phone=None):
    u = make_user(role="customer", email=f"ret-{uuid.uuid4().hex[:10]}@example.com")
    row = db.query(User).filter(User.id == u["user_id"]).first()
    row.tenant_id = tenant_id
    row.phone = phone or _phone()
    db.commit()
    db.refresh(row)
    return row


def _shipment(db, customer, tenant_id, created_at, total_price=1000.0):
    s = Shipment(
        tenant_id=tenant_id, booking_number=f"BK-RET-{uuid.uuid4().hex[:8]}", customer_id=customer.id,
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="United Kingdom", actual_weight=1.0,
        status="delivered", created_at=created_at, total_price=total_price,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_insufficient_history_with_zero_shipments_is_never_scored(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 200000
    customer = _customer(db, make_user, tenant)
    today = datetime.date.today()

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=today)
    assert assessment.has_insufficient_history is True
    assert assessment.churn_probability is None
    assert assessment.churn_risk_level is None
    assert assessment.action_recommendation == "insufficient_evidence"
    assert assessment.avg_order_interval_days is None


def test_insufficient_history_with_one_shipment(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 201000
    customer = _customer(db, make_user, tenant)
    _shipment(db, customer, tenant, datetime.datetime.utcnow() - datetime.timedelta(days=50))

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=datetime.date.today())
    assert assessment.has_insufficient_history is True
    assert assessment.frequency_count == 1
    assert assessment.avg_order_interval_days is None


def test_real_inactivity_computed_from_two_real_shipments(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 202000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100), total_price=5000.0)
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95), total_price=5000.0)

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=datetime.date.today())
    assert assessment.has_insufficient_history is False
    assert assessment.frequency_count == 2
    assert assessment.avg_order_interval_days == 5.0
    assert assessment.inactive_days >= 90
    assert assessment.churn_risk_level in ("high", "critical")
    assert assessment.action_recommendation == "winback_campaign"
    assert assessment.reasoning


def test_opted_out_customer_gets_no_message_draft(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 203000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95))
    consent_service.record_opt_out(db, tenant_id=tenant, channel="whatsapp", identifier=customer.phone, reason="stop")

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=datetime.date.today())
    # The existing, untouched RetentionAgent classifier only recommends
    # "winback_campaign" when NOT opted out — an opted-out high-risk
    # customer falls through to "no_action" with no message draft at all,
    # rather than a suppressed winback draft. Real, slightly quirky
    # behavior of the real classifier — not something this adapter invents
    # or papers over.
    assert assessment.retention_message_draft is None
    assert assessment.action_recommendation == "no_action"
    assert assessment.consent_channel_eligible is False


def test_consent_channel_eligibility_is_real(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 204000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95))
    consent_service.record_opt_in(db, tenant_id=tenant, channel="whatsapp", identifier=customer.phone, source="signup_checkbox")

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=datetime.date.today())
    assert assessment.consent_channel_eligible is True
    assert assessment.eligible_channel == "whatsapp"


def test_repeated_execution_same_day_is_idempotent(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 205000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95))
    today = datetime.date.today()

    first = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=today)
    second = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=today)
    assert first.id == second.id

    rows = db.query(RetentionAssessment).filter(
        RetentionAssessment.tenant_id == tenant, RetentionAssessment.customer_id == customer.id,
    ).all()
    assert len(rows) == 1


def test_tenant_isolation(client, db, make_user):
    tenant_a = uuid.uuid4().int % 100000 + 206000
    tenant_b = tenant_a + 1
    customer_a = _customer(db, make_user, tenant_a)
    now = datetime.datetime.utcnow()
    _shipment(db, customer_a, tenant_a, now - datetime.timedelta(days=100))
    _shipment(db, customer_a, tenant_a, now - datetime.timedelta(days=95))

    rs.assess_customer(db, tenant_id=tenant_a, customer=customer_a, evaluation_date=datetime.date.today())
    assert len(rs.list_assessments(db, tenant_id=tenant_a)) == 1
    assert len(rs.list_assessments(db, tenant_id=tenant_b)) == 0


def test_dedup_unnotable_on_unchanged_second_day(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 207000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=200))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=195))

    day1 = datetime.date.today() - datetime.timedelta(days=1)
    day2 = datetime.date.today()
    first = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=day1)
    assert first.is_notable_change is True  # first-ever assessment is always notable

    second = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=day2)
    # Same risk level/action, well within the re-notification cooldown ->
    # not notable, never re-spamming an unchanged condition.
    assert second.is_notable_change is False
    assert second.last_notified_at == first.last_notified_at


def test_scan_skips_customers_still_within_threshold(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 208000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=5))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=2))  # recent — still active

    result = rs.run_daily_retention_scan(db, tenant_id=tenant)
    assert result["assessed"] == 0
    assert rs.list_assessments(db, tenant_id=tenant) == []


def test_scan_assesses_genuinely_inactive_customers(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 209000
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95))

    result = rs.run_daily_retention_scan(db, tenant_id=tenant)
    assert result["assessed"] == 1
    assert result["notable"] == 1


def test_authorized_threshold_override_changes_scan_behavior(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 210000
    admin = _staff(db, make_user, role="admin", tenant_id=tenant)
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=12))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=10))  # recency ~10d, below default 30d

    assert rs.get_inactivity_threshold_days(db, tenant) == 30
    rs.set_inactivity_threshold_days(db, tenant_id=tenant, days=7, actor=admin)
    assert rs.get_inactivity_threshold_days(db, tenant) == 7

    result = rs.run_daily_retention_scan(db, tenant_id=tenant)
    assert result["assessed"] == 1  # now inactive under the lowered 7-day threshold

    audit_row = db.query(AuditLog).filter(AuditLog.action == "retention_settings.updated", AuditLog.tenant_id == tenant).first()
    assert audit_row is not None


def test_non_admin_cannot_change_threshold(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 211000
    marketer = _staff(db, make_user, role="marketing", tenant_id=tenant)
    try:
        rs.set_inactivity_threshold_days(db, tenant_id=tenant, days=5, actor=marketer)
        assert False, "expected RetentionServiceError"
    except RetentionServiceError as e:
        assert e.code == "forbidden"


def test_handoff_requires_real_consent(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 212000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95))
    # Deliberately NO consent recorded.

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=datetime.date.today())
    try:
        rs.handoff_to_campaign_draft(db, tenant_id=tenant, assessment_id=assessment.id, actor=staff)
        assert False, "expected RetentionServiceError"
    except RetentionServiceError as e:
        assert e.code == "no_consent"


def test_handoff_creates_real_single_customer_campaign_draft(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 213000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    customer = _customer(db, make_user, tenant)
    now = datetime.datetime.utcnow()
    _shipment(db, customer, tenant, now - datetime.timedelta(days=100))
    _shipment(db, customer, tenant, now - datetime.timedelta(days=95))
    consent_service.record_opt_in(db, tenant_id=tenant, channel="whatsapp", identifier=customer.phone, source="signup_checkbox")

    assessment = rs.assess_customer(db, tenant_id=tenant, customer=customer, evaluation_date=datetime.date.today())
    campaign = rs.handoff_to_campaign_draft(db, tenant_id=tenant, assessment_id=assessment.id, actor=staff)
    assert campaign.status == "draft"  # never auto-approved or sent
    assert campaign.channel == "whatsapp"

    from app.services import marketing_campaign_service
    approved = marketing_campaign_service.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    assert approved.total_recipients == 1


def test_scheduler_tenant_failure_does_not_block_other_tenants(client, db, make_user, monkeypatch):
    tenant_ok = uuid.uuid4().int % 100000 + 214000
    tenant_bad = tenant_ok + 1
    customer_ok = _customer(db, make_user, tenant_ok)
    customer_bad = _customer(db, make_user, tenant_bad)
    now = datetime.datetime.utcnow()
    for t, c in ((tenant_ok, customer_ok), (tenant_bad, customer_bad)):
        _shipment(db, c, t, now - datetime.timedelta(days=100))
        _shipment(db, c, t, now - datetime.timedelta(days=95))

    import app.core.scheduler as scheduler_module

    real_scan = rs.run_daily_retention_scan

    def _flaky_scan(db_arg, *, tenant_id, **kwargs):
        if tenant_id == tenant_bad:
            raise RuntimeError("simulated failure for this tenant")
        return real_scan(db_arg, tenant_id=tenant_id, **kwargs)

    monkeypatch.setattr("app.services.retention_service.run_daily_retention_scan", _flaky_scan)
    scheduler_module._run_retention_assessment()

    assert len(rs.list_assessments(db, tenant_id=tenant_ok)) == 1
    assert len(rs.list_assessments(db, tenant_id=tenant_bad)) == 0
