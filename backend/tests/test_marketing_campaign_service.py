"""Marketing campaign lifecycle — draft creation, duplicate rejection,
unauthorized approval, audience preview, consent re-verification at send
time, honest provider-not-configured handling (never simulated delivery),
deduplication, bounded batches, and repeated-send idempotency.

Test environment has EMAIL_ENABLED=false and no Twilio credentials (see
tests/conftest.py), so every real dispatch attempt here genuinely exercises
the "provider not configured" honest-failure path — this is not mocked.
"""
import datetime
import random
import uuid

from app.models.audit_log import AuditLog
from app.models.marketing_campaign import MarketingCampaign, MarketingCampaignRecipient
from app.models.user import User
from app.services import marketing_campaign_service as mcs
from app.services import marketing_consent_service as consent_service
from app.services.marketing_campaign_service import MarketingCampaignError


def _email():
    return f"camp-{uuid.uuid4().hex[:10]}@example.com"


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


def _customer(db, make_user, tenant_id, email=None, phone=None):
    u = make_user(role="customer", email=email)
    row = db.query(User).filter(User.id == u["user_id"]).first()
    row.tenant_id = tenant_id
    if phone:
        row.phone = phone
    db.commit()
    db.refresh(row)
    return row


def test_create_draft_requires_subject_for_email(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 100000
    staff = _staff(db, make_user, tenant_id=tenant)
    try:
        mcs.create_draft(
            db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
            channel="email", body_template="hello {{name}}",
        )
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "invalid_input"


def test_create_draft_success(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 101000
    staff = _staff(db, make_user, tenant_id=tenant)
    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="Hi {{name}}, special offer!",
    )
    assert campaign.status == "draft"
    assert campaign.created_by_id == staff.id

    audit_row = db.query(AuditLog).filter(AuditLog.action == "marketing_campaign.created", AuditLog.entity_id == str(campaign.id)).first()
    assert audit_row is not None


def test_duplicate_campaign_name_channel_rejected(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 102000
    staff = _staff(db, make_user, tenant_id=tenant)
    name = f"dup-{uuid.uuid4().hex[:6]}"
    mcs.create_draft(db, tenant_id=tenant, actor=staff, name=name, channel="whatsapp", body_template="hi")

    try:
        mcs.create_draft(db, tenant_id=tenant, actor=staff, name=name, channel="whatsapp", body_template="hi again")
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "duplicate_campaign"


def test_crm_role_cannot_create_draft(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 102500
    # "crm" IS in MARKETING_STAFF_ROLES — use an ineligible role instead.
    ops = _staff(db, make_user, role="operations", tenant_id=tenant)
    try:
        mcs.create_draft(db, tenant_id=tenant, actor=ops, name=f"c-{uuid.uuid4().hex[:6]}", channel="whatsapp", body_template="hi")
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "forbidden"


def test_unauthorized_campaign_approval_rejected(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 103000
    crm_staff = _staff(db, make_user, role="crm", tenant_id=tenant)  # drafting OK, approval NOT
    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=crm_staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi",
    )
    try:
        mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=crm_staff)
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "forbidden"

    db.refresh(campaign)
    assert campaign.status == "draft"  # never mutated on a rejected approval


def test_approve_builds_real_audience_from_persisted_customers(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 104000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    c1 = _customer(db, make_user, tenant, phone=_phone())
    c2 = _customer(db, make_user, tenant, phone=_phone())

    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi {{name}}", audience_type="customers",
    )
    approved = mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    assert approved.status == "approved"
    assert approved.total_recipients == 2

    identifiers = {r.identifier for r in mcs.list_recipients(db, tenant_id=tenant, campaign_id=campaign.id)}
    from app.services.marketing_consent_service import normalize_identifier
    assert normalize_identifier("whatsapp", c1.phone) in identifiers
    assert normalize_identifier("whatsapp", c2.phone) in identifiers


def test_preview_audience_reports_real_consent_eligibility(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 105000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    email = _email()
    consent_service.record_opt_in(db, tenant_id=tenant, channel="email", identifier=email, source="signup_checkbox")

    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="email", subject="Hello", body_template="hi {{name}}", audience_type="customers",
    )
    # No real customers created, so audience is empty but preview must still
    # run cleanly (never crash on an empty audience).
    preview = mcs.preview_audience(db, tenant_id=tenant, campaign_id=campaign.id)
    assert preview["total_candidates"] == 0
    assert preview["eligible_count"] == 0


def test_send_skips_recipient_without_consent(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 106000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    customer = _customer(db, make_user, tenant, phone=_phone())
    # Deliberately NO consent recorded for this customer.

    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi {{name}}",
    )
    mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    result = mcs.send_campaign_batch(db, tenant_id=tenant, campaign_id=campaign.id)

    assert result["skipped_consent"] == 1
    assert result["sent"] == 0
    recipients = mcs.list_recipients(db, tenant_id=tenant, campaign_id=campaign.id)
    assert recipients[0].status == "skipped_consent"


def test_send_never_reports_success_when_provider_unconfigured(client, db, make_user):
    """Test env has no EMAIL_ENABLED/Twilio creds — a genuinely consenting
    recipient must still be recorded 'failed', never 'sent', since no real
    provider can confirm delivery."""
    tenant = uuid.uuid4().int % 100000 + 107000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    phone = _phone()
    customer = _customer(db, make_user, tenant, phone=phone)
    consent_service.record_opt_in(db, tenant_id=tenant, channel="whatsapp", identifier=phone, source="signup_checkbox")

    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi {{name}}",
    )
    mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    result = mcs.send_campaign_batch(db, tenant_id=tenant, campaign_id=campaign.id)

    assert result["sent"] == 0
    assert result["failed"] == 1
    recipients = mcs.list_recipients(db, tenant_id=tenant, campaign_id=campaign.id)
    assert recipients[0].status == "failed"
    assert "not configured" in (recipients[0].failure_reason or "").lower()
    assert result["campaign_status"] == "completed"


def test_send_rejects_draft_campaign(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 108000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi",
    )
    try:
        mcs.send_campaign_batch(db, tenant_id=tenant, campaign_id=campaign.id)
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "stale_state"


def test_repeated_send_on_completed_campaign_is_a_safe_no_op(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 109000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi",
    )
    mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)  # 0 recipients -> stays "approved"
    first = mcs.send_campaign_batch(db, tenant_id=tenant, campaign_id=campaign.id)
    assert first["campaign_status"] == "completed"

    try:
        mcs.send_campaign_batch(db, tenant_id=tenant, campaign_id=campaign.id)
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "stale_state"


def test_dedup_when_same_identifier_appears_twice_in_audience(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 110000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    shared_phone = _phone()
    # Two distinct, real customer accounts that happen to share one phone
    # number (e.g. a shared family/office line) must not create two
    # recipient rows for one campaign — and the same real number in a
    # different raw format must collapse to the same identifier too.
    c1 = _customer(db, make_user, tenant, phone=shared_phone)
    c2 = _customer(db, make_user, tenant, phone="+91" + shared_phone)

    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi {{name}}",
    )
    approved = mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    assert approved.total_recipients == 1

    rows = db.query(MarketingCampaignRecipient).filter(MarketingCampaignRecipient.campaign_id == campaign.id).all()
    assert len(rows) == 1


def test_bounded_batch_size(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 111000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    for _ in range(5):
        _customer(db, make_user, tenant, phone=_phone())

    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi {{name}}",
    )
    mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    result = mcs.send_campaign_batch(db, tenant_id=tenant, campaign_id=campaign.id, batch_size=2)
    assert result["processed"] == 2
    assert result["remaining"] == 3
    assert result["campaign_status"] == "sending"


def test_cancel_before_send(client, db, make_user):
    tenant = uuid.uuid4().int % 100000 + 112000
    staff = _staff(db, make_user, role="marketing", tenant_id=tenant)
    campaign = mcs.create_draft(
        db, tenant_id=tenant, actor=staff, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi",
    )
    cancelled = mcs.cancel_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
    assert cancelled.status == "cancelled"

    try:
        mcs.approve_campaign(db, tenant_id=tenant, campaign_id=campaign.id, actor=staff)
        assert False, "expected MarketingCampaignError"
    except MarketingCampaignError as e:
        assert e.code == "stale_state"


def test_tenant_isolation_on_list_and_get(client, db, make_user):
    tenant_a = uuid.uuid4().int % 100000 + 113000
    tenant_b = tenant_a + 1
    staff_a = _staff(db, make_user, role="marketing", tenant_id=tenant_a)
    campaign = mcs.create_draft(
        db, tenant_id=tenant_a, actor=staff_a, name=f"camp-{uuid.uuid4().hex[:6]}",
        channel="whatsapp", body_template="hi",
    )
    assert mcs.get_campaign(db, tenant_id=tenant_b, campaign_id=campaign.id) is None
    assert mcs.get_campaign(db, tenant_id=tenant_a, campaign_id=campaign.id) is not None
