import datetime
import pytest
from app.models.crm import CRMLead, CRMQuotation, CRMFollowUp, CRMActivity


def test_crm_quotation_auto_drip(client, make_user, db):
    admin = make_user(role="admin")
    now = datetime.datetime.utcnow()

    # Create a test lead
    lead = CRMLead(
        tenant_id=1,
        full_name="Rajesh Exports",
        phone="+919876543210",
        email="rajesh@exports.in",
        status="open",
        pipeline_stage="Quotation Sent",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    # 1. Quote that is pending > 24h (needs drip follow-up)
    quote1 = CRMQuotation(
        tenant_id=1,
        quote_number="QT-TEST-DRIP-1",
        lead_id=lead.id,
        destination_country="United States",
        actual_weight=5.0,
        chargeable_weight=5.0,
        final_total=4500.0,
        status="sent",
        valid_until=now + datetime.timedelta(days=7),
        created_at=now - datetime.timedelta(hours=48),
        updated_at=now - datetime.timedelta(hours=48),
    )
    db.add(quote1)

    # 2. Quote that passed validity date (should be auto-expired)
    quote2 = CRMQuotation(
        tenant_id=1,
        quote_number="QT-TEST-EXPIRED-2",
        lead_id=lead.id,
        destination_country="United Kingdom",
        actual_weight=2.0,
        chargeable_weight=2.0,
        final_total=2200.0,
        status="sent",
        valid_until=now - datetime.timedelta(hours=2),
        created_at=now - datetime.timedelta(hours=72),
        updated_at=now - datetime.timedelta(hours=72),
    )
    db.add(quote2)

    # 3. Fresh quote < 24h (should not be dripped yet)
    quote3 = CRMQuotation(
        tenant_id=1,
        quote_number="QT-TEST-FRESH-3",
        lead_id=lead.id,
        destination_country="Australia",
        actual_weight=1.0,
        chargeable_weight=1.0,
        final_total=1800.0,
        status="sent",
        valid_until=now + datetime.timedelta(days=7),
        created_at=now - datetime.timedelta(hours=2),
        updated_at=now - datetime.timedelta(hours=2),
    )
    db.add(quote3)
    db.commit()

    # Trigger auto-drip API
    res = client.post(
        "/api/crm/quotes/auto-drip?threshold_hours=24",
        headers=admin["headers"],
    )
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["scanned"] == 3
    assert data["quotes_expired"] == 1
    assert "QT-TEST-EXPIRED-2" in data["expired_quote_numbers"]
    assert data["followups_created"] == 1
    assert "QT-TEST-DRIP-1" in data["followup_quote_numbers"]

    # Verify database state
    db.refresh(quote1)
    db.refresh(quote2)
    assert quote2.status == "expired"
    assert quote1.status == "sent"

    # Verify CRMFollowUp was created for quote1
    followup = db.query(CRMFollowUp).filter(
        CRMFollowUp.lead_id == lead.id,
        CRMFollowUp.type == "Quote Follow-up",
    ).first()
    assert followup is not None
    assert "QT-TEST-DRIP-1" in followup.title
    assert followup.status == "pending"

    # Verify idempotency: calling auto-drip a second time should not duplicate the followup
    res2 = client.post(
        "/api/crm/quotes/auto-drip?threshold_hours=24",
        headers=admin["headers"],
    )
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["followups_created"] == 0
