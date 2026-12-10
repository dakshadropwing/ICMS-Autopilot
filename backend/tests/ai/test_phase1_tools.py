import pytest
import datetime
from app.schemas.ai import ToolCallResult
from app.ai.tools.communication_tools import (
    send_whatsapp_message,
    send_email_notification,
    trigger_voice_call,
    verify_communication_consent,
    opt_out_customer,
    opt_in_customer,
)
from app.ai.tools.pickup_tools import (
    get_pickup_details,
    get_available_pickup_slots,
    reschedule_pickup,
    get_pickup_failure_history,
    assign_pickup_executive,
)
from app.ai.tools.payment_tools import (
    get_payment_ledger_summary,
    audit_payment_reconciliation,
    calculate_aging_bucket,
    generate_payment_link,
)
from app.ai.tools.customer_tools import (
    get_customer_profile,
    get_customer_order_history,
    calculate_rfm_metrics,
    check_dnd_status,
    get_customer_addresses,
)
from app.ai.tools.shipment_tools import get_shipment_details, find_stuck_shipments
from app.ai.tools.tracking_tools import get_tracking_timeline, add_tracking_milestone
from app.ai.tools.pricing_tools import calculate_shipping_quote
from app.models.user import User
from app.models.address import Address


# ---------------------------------------------------------------------------
# Communication Tools Tests
# ---------------------------------------------------------------------------

def test_communication_tools_valid_dispatches(db_session, sample_customer, monkeypatch):
    """Test WhatsApp, Email, and Voice honest dispatch reporting (simulated vs real delivery ID)."""
    from unittest.mock import patch
    from app.core.config import settings
    from app.services import notification_service

    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "")
    monkeypatch.setattr(settings, "EMAIL_ENABLED", False)

    wa_sim = send_whatsapp_message("+919876543210", "Your shipment has been picked up!", db=db_session)
    assert wa_sim.success is False
    assert wa_sim.data["channel"] == "whatsapp"
    assert wa_sim.data["status"] == "simulated"
    assert wa_sim.data["simulated"] is True

    email_sim = send_email_notification(
        "customer@example.com",
        "Booking Confirmation",
        "<p>Your shipment is booked</p>",
        db=db_session,
    )
    assert email_sim.success is False
    assert email_sim.data["channel"] == "email"
    assert email_sim.data["status"] == "simulated"
    assert email_sim.data["simulated"] is True

    with patch.object(
        notification_service,
        "send_twilio_whatsapp",
        return_value={"success": True, "status": "SENT", "message_id": "SM12345", "error": None},
    ):
        wa_res = send_whatsapp_message("+919876543210", "Your shipment has been picked up!", db=db_session)
    assert wa_res.success is True
    assert wa_res.data["status"] == "sent"
    assert wa_res.data["simulated"] is False
    assert wa_res.data["provider_message_id"] == "SM12345"

    voice_res = trigger_voice_call("+919876543210", {"booking_number": "ICMS-001"}, intent="ndr_recovery")
    assert voice_res.success is False
    assert voice_res.data["intent"] == "ndr_recovery"
    assert voice_res.data["status"] == "simulated"
    assert voice_res.data["simulated"] is True


def test_communication_tools_invalid_inputs():
    """Test phone and email validation failure cases."""
    wa_bad = send_whatsapp_message("invalid-phone", "test")
    assert wa_bad.success is False
    assert "Invalid E.164" in wa_bad.error

    email_bad = send_email_notification("bad-email", "subj", "body")
    assert email_bad.success is False
    assert "Invalid email" in email_bad.error


def test_communication_tools_opt_out_and_consent(db_session):
    """Test customer opt-out enforcement and restoration (tenant-scoped)."""
    phone = "+919999888877"
    email = "optout@example.com"

    opt_out_customer(db_session, tenant_id=1, channel="whatsapp", identifier=phone)
    opt_out_customer(db_session, tenant_id=1, channel="email", identifier=email)

    wa_res = send_whatsapp_message(phone, "Promo alert", is_promotional=True, db=db_session, tenant_id=1)
    assert wa_res.success is False
    assert wa_res.data["blocked"] is True
    assert "consent" in wa_res.error.lower() or "opted out" in wa_res.error.lower()

    email_res = send_email_notification(email, "Subject", "Body", is_promotional=True, db=db_session, tenant_id=1)
    assert email_res.success is False
    assert "consent" in email_res.error.lower() or "opted out" in email_res.error.lower()

    # Restore opt-in
    opt_in_customer(db_session, tenant_id=1, channel="whatsapp", identifier=phone, source="test")
    opt_in_customer(db_session, tenant_id=1, channel="email", identifier=email, source="test")

    consent_wa = verify_communication_consent(phone, is_promotional=False, db=db_session, tenant_id=1, channel="whatsapp")
    assert consent_wa["allowed"] is True


# ---------------------------------------------------------------------------
# Pickup Tools Tests
# ---------------------------------------------------------------------------

def test_pickup_tools_lifecycle(db, make_user):
    """Pickup tools are tenant-scoped and open their own DB session, so they
    need committed data (not the rolled-back db_session fixture)."""
    import uuid
    from app.models.shipment import Shipment

    customer = make_user()
    booking = "ICMS-P1-" + uuid.uuid4().hex[:8]
    shipment = Shipment(
        tenant_id=1, booking_number=booking, customer_id=customer["user_id"],
        sender_name="Rajesh Kumar", sender_phone="+919876543210",
        sender_address="123 MG Road, Indiranagar", sender_city="Bangalore", sender_pincode="560038",
        receiver_name="John Doe", receiver_phone="+14155552671", receiver_address="456 Market St",
        receiver_country="USA", actual_weight=2.5, status="booked",
        pickup_date="2030-01-01", pickup_slot="10:00 - 13:00",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # 1. Get details
    details = get_pickup_details(reference=booking, tenant_id=1)
    assert details["found"] is True
    assert details["booking_number"] == booking
    assert details["sender_pincode"] == "560038"

    # A different tenant must not see it.
    assert get_pickup_details(reference=booking, tenant_id=999999)["found"] is False

    # 2. Check slots
    tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
    slots = get_available_pickup_slots(pincode="560038", target_date=tomorrow)
    assert slots["success"] is True
    assert len(slots["available_slots"]) == 3

    # 3. Bad slot / past date errors
    assert reschedule_pickup(booking, tomorrow, "invalid_slot", "x", 1)["success"] is False
    past_date = (datetime.date.today() - datetime.timedelta(days=2)).isoformat()
    assert reschedule_pickup(booking, past_date, "10:00 - 13:00", "x", 1)["success"] is False

    # 4. Valid reschedule
    resched = reschedule_pickup(booking, tomorrow, "13:00 - 16:00", "Customer requested afternoon", 1)
    assert resched["success"] is True
    assert resched["pickup_slot"] == "13:00 - 16:00"

    # 5. Check history
    hist = get_pickup_failure_history(booking, 1)
    assert hist["found"] is True
    assert hist["total_attempts"] >= 1

    # 6. Assignment is gated: KYC must be approved before an executive is assigned.
    exec_user = User(
        email="driver-" + uuid.uuid4().hex[:6] + "@uniex.in",
        hashed_password="hash", full_name="Driver Ramesh", phone="+919876500000",
        role="driver", is_active=True, tenant_id=1, is_on_duty=True,
    )
    db.add(exec_user)
    db.commit()
    db.refresh(exec_user)

    assigned = assign_pickup_executive(booking, str(exec_user.id), 1)
    assert assigned["success"] is False
    assert "KYC" in assigned["error"]


# ---------------------------------------------------------------------------
# Payment Tools Tests
# ---------------------------------------------------------------------------

def test_payment_tools_reconciliation_and_aging(db_session, sample_shipment):
    """Test aging bucket calculation and reconciliation anomalies."""
    assert calculate_aging_bucket(3) == "0-7_days"
    assert calculate_aging_bucket(12) == "8-15_days"
    assert calculate_aging_bucket(25) == "16-30_days"
    assert calculate_aging_bucket(45) == "30+_days"

    # Perfect match reconciliation
    perfect = audit_payment_reconciliation(
        tenant_id=sample_shipment.tenant_id,
        shipment_id=sample_shipment.id,
        recorded_payments=[{"amount": 4720.0, "status": "success"}],
        db=db_session,
    )
    assert perfect.success is True
    assert perfect.data["is_reconciled"] is True
    assert perfect.data["anomaly_type"] == "none"

    # Short payment
    short = audit_payment_reconciliation(
        tenant_id=sample_shipment.tenant_id,
        shipment_id=sample_shipment.id,
        recorded_payments=[{"amount": 3500.0, "status": "success"}],
        db=db_session,
    )
    assert short.success is True
    assert short.data["is_reconciled"] is False
    assert short.data["anomaly_type"] == "short_payment"

    # Duplicate payment
    dup = audit_payment_reconciliation(
        tenant_id=sample_shipment.tenant_id,
        shipment_id=sample_shipment.id,
        recorded_payments=[
            {"amount": 4720.0, "status": "success"},
            {"amount": 4720.0, "status": "success"},
        ],
        db=db_session,
    )
    assert dup.success is True
    assert dup.data["anomaly_type"] == "duplicate_payment"

    # Payment links are deliberately not generated by the AI assistant.
    link = generate_payment_link(sample_shipment.booking_number, 4720.0, "+919876543210")
    assert link.success is False
    assert "not available" in link.error


# ---------------------------------------------------------------------------
# Customer Tools Tests
# ---------------------------------------------------------------------------

def test_customer_tools(db_session, sample_customer, sample_shipment):
    """Test customer profile, history, RFM calculation, and addresses."""
    # Profile
    prof = get_customer_profile(customer_id=sample_customer.id, db=db_session)
    assert prof.success is True
    assert prof.data["email"] == "customer@example.com"

    # Order History
    hist = get_customer_order_history(customer_id=sample_customer.id, db=db_session)
    assert hist.success is True
    assert hist.data["total_orders"] == 1

    # RFM metrics
    rfm = calculate_rfm_metrics(customer_id=sample_customer.id, db=db_session)
    assert rfm.success is True
    assert rfm.data["frequency"] == 1
    assert rfm.data["monetary_inr"] == 4720.0

    # Addresses
    addr = Address(
        user_id=sample_customer.id,
        label="Warehouse",
        full_name="Rajesh Kumar",
        address_line1="Plot 4, Peenya Industrial Area",
        city="Bangalore",
        state="Karnataka",
        pincode="560058",
        country="India",
        is_default=True,
    )
    db_session.add(addr)
    db_session.commit()

    addresses = get_customer_addresses(customer_id=sample_customer.id, db=db_session)
    assert addresses.success is True
    assert addresses.data["total_addresses"] == 1


# ---------------------------------------------------------------------------
# Shared Shipment, Tracking & Pricing Tools Tests
# ---------------------------------------------------------------------------

def test_shared_tools(db_session, sample_shipment):
    """Test shipment lookups, milestones, and tracking timeline."""
    # Shipment detail
    s_det = get_shipment_details(booking_number=sample_shipment.booking_number, db=db_session)
    assert s_det.success is True
    assert s_det.data["receiver_country"] == "USA"

    # Add milestone
    mile = add_tracking_milestone(
        sample_shipment.id,
        tenant_id=sample_shipment.tenant_id,
        status="pickup_assigned",  # booked -> in_transit would skip stages and is rejected
        location="Mumbai Gateway Hub",
        description="Processed through outbound customs gateway",
        db=db_session,
    )
    assert mile.success is True

    # Tracking timeline
    trk = get_tracking_timeline(tenant_id=sample_shipment.tenant_id, booking_number=sample_shipment.booking_number, db=db_session)
    assert trk.success is True
    assert trk.data["total_events"] >= 1



def test_pricing_quote_tool():
    """Separate from the shipment fixtures: the tool opens its own DB session
    (and may insert the tenant's default pricing config), which would contend
    with a still-open fixture transaction on SQLite."""
    quote = calculate_shipping_quote(destination_country="USA", weight_kg=2.5)
    assert quote.success is True
    assert quote.data["total_options"] > 0
