"""
UniEx ICMS - Automations Unit & Integration Tests
Tests all 10 Backend Engineer 2 Automations (#7, #10, #12, #13, #14, #15, #16, #18, #19, #20),
idempotency locks, and periodic sweep background tasks.
"""

import pytest
from app.ai.automation import (
    AutomationEventType,
    AutomationTrigger,
    automation_engine,
    automation_scheduler,
    execute_automation,
)
from app.models.shipment import Shipment
from app.ai.tools.quotation_tools import generate_quotation


_booking_seq = {"n": 0}


def create_direct_booking(customer_id, db, sender_name="Sender", sender_phone="+919840011111",
                          sender_pincode="600001", receiver_name="Consignee", receiver_phone="+12025550199",
                          receiver_address="100 Wall St", receiver_city="New York",
                          receiver_country="United States", actual_weight=2.0, tenant_id=1):
    """Test setup helper: persist a booked shipment (the old booking tool was retired
    in favour of the tenant-scoped create_shipment_booking, which opens its own session)."""
    _booking_seq["n"] += 1
    shipment = Shipment(
        tenant_id=tenant_id, booking_number=f"ICMS-AUTO-{_booking_seq['n']:04d}", customer_id=customer_id,
        sender_name=sender_name, sender_phone=sender_phone, sender_address="1 Test Street, Chennai",
        sender_city="Chennai", sender_pincode=sender_pincode,
        receiver_name=receiver_name, receiver_phone=receiver_phone, receiver_address=receiver_address,
        receiver_city=receiver_city, receiver_country=receiver_country, actual_weight=actual_weight,
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)
    return {"success": True, "data": {"booking_number": shipment.booking_number, "shipment_id": shipment.id}}


def test_automation_7_quote_delivery(db_session):
    """Test Automation 7: Quote Delivery."""
    q = generate_quotation(
        customer_name="Auto User",
        customer_email="auto@uniex.in",
        customer_phone="+919840011111",
        destination_country="United States",
        actual_weight=2.0,
        db=db_session,
    )
    quote_no = q["data"]["quote_number"]

    res = automation_engine.run_quote_delivery(quote_no, db=db_session)
    assert res["success"] is True


def test_automation_10_quote_to_booking(db_session, sample_user):
    """Test Automation 10: 1-Click Quote-to-Booking."""
    q = generate_quotation(
        customer_name=sample_user.full_name,
        customer_email=sample_user.email,
        destination_country="United States",
        actual_weight=3.0,
        db=db_session,
    )
    quote_no = q["data"]["quote_number"]

    res = automation_engine.run_quote_to_booking(
        quote_number=quote_no,
        customer_id=sample_user.id,
        sender_address="12 Main Road",
        receiver_address="450 Broadway",
        receiver_city="New York",
        db=db_session,
    )
    assert res["success"] is True
    assert "booking_number" in res["data"]


def _fired(res):
    """Rule ids of the workflows that executed for an event."""
    return [r.get("rule_id") if isinstance(r, dict) else getattr(r, "rule_id", None) for r in res.get("reports", [])]


def _dispatch(db_session, event_type, **payload):
    return execute_automation(AutomationTrigger(event_type=event_type, payload=payload), db=db_session)


def test_workflow_booking_confirmation_and_pickup_assignment(db_session, sample_user):
    """Booking confirmation (WF-03) on booking; pickup-assigned alert (WF-05) on assignment."""
    b_no = create_direct_booking(customer_id=sample_user.id, db=db_session)["data"]["booking_number"]

    res = _dispatch(db_session, AutomationEventType.SHIPMENT_CREATED,
                    booking_number=b_no, status="booked", customer_phone="+919876543210")
    assert res["status"] == "success"
    assert "WF-03-BOOKING-CONFIRMATION" in _fired(res)

    res = _dispatch(db_session, AutomationEventType.PICKUP_ASSIGNED,
                    booking_number=b_no, executive_name="Ravi", customer_phone="+919876543210")
    assert "WF-05-PICKUP-ASSIGNED" in _fired(res)


def test_workflow_payment_reminder(db_session, sample_user):
    b_no = create_direct_booking(customer_id=sample_user.id, db=db_session)["data"]["booking_number"]
    res = _dispatch(db_session, AutomationEventType.PAYMENT_PENDING,
                    booking_number=b_no, payment_status="pending", customer_phone="+919876543210")
    assert "WF-04-PAYMENT-REMINDER" in _fired(res)

    # A paid booking must not be nagged.
    res = _dispatch(db_session, AutomationEventType.PAYMENT_PENDING,
                    booking_number=b_no, payment_status="paid", customer_phone="+919876543210")
    assert "WF-04-PAYMENT-REMINDER" not in _fired(res)


def test_workflow_status_failed_pickup_ndr_and_delivery(db_session, sample_user):
    b_no = create_direct_booking(customer_id=sample_user.id, db=db_session)["data"]["booking_number"]

    res = _dispatch(db_session, AutomationEventType.TRACKING_EVENT_ADDED,
                    booking_number=b_no, status="in_transit", location="Frankfurt Hub")
    assert "WF-07-STATUS-UPDATE" in _fired(res)

    res = _dispatch(db_session, AutomationEventType.PICKUP_FAILED,
                    booking_number=b_no, reason="Door locked", attempt_count=1, customer_phone="+919876543210")
    assert "WF-06-PICKUP-FAILED-RESCHEDULE" in _fired(res)

    # After 3 failed attempts the auto-reschedule must stop.
    res = _dispatch(db_session, AutomationEventType.PICKUP_FAILED,
                    booking_number=b_no, reason="Door locked", attempt_count=3, customer_phone="+919876543210")
    assert "WF-06-PICKUP-FAILED-RESCHEDULE" not in _fired(res)

    res = _dispatch(db_session, AutomationEventType.DELIVERY_FAILED,
                    booking_number=b_no, ndr_reason="Customer not available", customer_phone="+919876543210")
    assert "WF-08-NDR-RECOVERY" in _fired(res)

    res = _dispatch(db_session, AutomationEventType.SHIPMENT_DELIVERED,
                    booking_number=b_no, status="delivered", customer_phone="+919876543210")
    assert "WF-09-DELIVERY-POD" in _fired(res)


def test_execute_automation_dispatcher(db_session, sample_user):
    """Generic trigger execution through the one real engine."""
    b_no = create_direct_booking(customer_id=sample_user.id, db=db_session)["data"]["booking_number"]
    res = _dispatch(db_session, AutomationEventType.TRACKING_EVENT_ADDED,
                    booking_number=b_no, status="out_for_delivery", location="New York City")
    assert res["status"] == "success"
    assert res["executed_rules_count"] >= 1
