"""Comprehensive Test Suite for Fully Automated Carrier API Tracking Engine."""
import datetime
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.database import SessionLocal
from app.models.user import User
from app.models.shipment import Shipment
from app.models.carrier import CarrierShipment
from app.models.tracking import TrackingEvent
from app.core.security import create_access_token, get_password_hash
from app.services.carrier_tracking_worker import (
    ingest_carrier_tracking_milestone,
    poll_carrier_shipment,
    poll_active_shipments_batch,
    get_carrier_tracking_telemetry,
    STAGE_HIERARCHY,
)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def ops_token(db: Session):
    user = db.query(User).filter(User.email == "ops_auto_track@uniex.test").first()
    if not user:
        user = User(
            email="ops_auto_track@uniex.test",
            hashed_password=get_password_hash("Password123!"),
            full_name="Ops Auto Tracker",
            role="operations",
            is_active=True,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return create_access_token({"sub": str(user.id)})


def test_automated_polling_worker_updates_active_shipments(db: Session):
    """Test that the polling worker ingests carrier milestones, advances status, and sets telemetry."""
    now_str = datetime.datetime.utcnow().strftime("%Y%m%d%H%M%S")
    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-TRACK-{now_str}",
        customer_id=1,
        sender_name="Auto Sender",
        sender_pincode="560001",
        receiver_name="Auto Receiver",
        receiver_country="United Kingdom",
        receiver_pincode="EC1A1BB",
        actual_weight=2.5,
        courier_name="Test Carrier Express",
        status="vendor_allocated",
        awb_number=f"UX-MTR-{now_str}",
        carrier_awb=f"99{now_str[:8]}",
        is_pickup_otp_verified=True,
        payment_status="paid",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    cs = CarrierShipment(
        shipment_id=shipment.id,
        carrier_code="test_carrier",
        carrier_service="Test Standard Express",
        carrier_tracking_number=shipment.carrier_awb,
        idempotency_key=f"idemp-track-{now_str}",
        status="allocated",
        is_terminal=False,
    )
    db.add(cs)
    db.commit()
    db.refresh(cs)

    # Execute single polling worker cycle
    result = poll_carrier_shipment(db, cs.id)
    assert result["success"] is True
    assert result["events_fetched"] > 0
    assert result["new_events_added"] > 0
    assert result["sync_status"] == "HEALTHY"

    # Reload from DB
    db.refresh(shipment)
    db.refresh(cs)

    # Status should have advanced from vendor_allocated -> in_transit (or later DHL milestone)
    assert STAGE_HIERARCHY[shipment.status] > STAGE_HIERARCHY["vendor_allocated"]
    assert cs.last_sync_at is not None
    assert cs.last_successful_sync_at is not None
    assert cs.last_sync_status == "HEALTHY"
    assert cs.consecutive_failures == 0

    # Clean up
    db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).delete()
    db.delete(cs)
    db.delete(shipment)
    db.commit()


def test_polling_worker_skips_terminal_shipments(db: Session):
    """Test that delivered/terminal shipments are safely skipped by the worker."""
    now_str = datetime.datetime.utcnow().strftime("%Y%m%d%H%M%S")
    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-TERM-{now_str}",
        customer_id=1,
        sender_name="Term Sender",
        receiver_name="Term Receiver",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        courier_name="FedEx International Priority",
        status="delivered",
        awb_number=f"UX-TERM-{now_str}",
        carrier_awb=f"88{now_str[:8]}",
        is_pickup_otp_verified=True,
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    cs = CarrierShipment(
        shipment_id=shipment.id,
        carrier_code="fedex",
        carrier_tracking_number=shipment.carrier_awb,
        idempotency_key=f"idemp-term-{now_str}",
        status="delivered",
        is_terminal=True,
    )
    db.add(cs)
    db.commit()
    db.refresh(cs)

    result = poll_carrier_shipment(db, cs.id)
    assert result["success"] is True
    assert result.get("skipped") is True

    # Clean up
    db.delete(cs)
    db.delete(shipment)
    db.commit()


def test_out_of_order_event_protection_never_regresses_status(db: Session):
    """Test that an older carrier milestone does not walk shipment.status backwards."""
    now_str = datetime.datetime.utcnow().strftime("%Y%m%d%H%M%S")
    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-OOO-{now_str}",
        customer_id=1,
        sender_name="OOO Sender",
        receiver_name="OOO Receiver",
        receiver_country="United States",
        actual_weight=2.0,
        courier_name="DHL Express Worldwide",
        status="out_for_delivery",  # Current advanced status (Rank 11)
        awb_number=f"UX-OOO-{now_str}",
        carrier_awb=f"77{now_str[:8]}",
        is_pickup_otp_verified=True,
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    cs = CarrierShipment(
        shipment_id=shipment.id,
        carrier_code="dhl",
        carrier_tracking_number=shipment.carrier_awb,
        idempotency_key=f"idemp-ooo-{now_str}",
        status="out_for_delivery",
        is_terminal=False,
    )
    db.add(cs)
    db.commit()
    db.refresh(cs)

    # Ingest an arriving older milestone: "Departed Facility in Dubai" (Rank 9: in_transit)
    outcome, event = ingest_carrier_tracking_milestone(
        db=db,
        carrier_code="dhl",
        tracking_number=shipment.carrier_awb,
        raw_status="Departed Facility in DUBAI - UAE",
        event_code="DF",
        location="Dubai Hub",
        description="Historical checkpoint arriving out of order",
        source="Webhook Replay",
    )

    assert outcome == "accepted"
    assert event is not None
    assert event.status == "in_transit"

    # Verify that shipment.status was NOT regressed
    db.refresh(shipment)
    assert shipment.status == "out_for_delivery"

    # Clean up
    db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).delete()
    db.delete(cs)
    db.delete(shipment)
    db.commit()


def test_event_deduplication_via_hash_and_external_id(db: Session):
    """Test that redundant webhooks and polls are deduplicated and return 'duplicate'."""
    now_str = datetime.datetime.utcnow().strftime("%Y%m%d%H%M%S")
    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-DEDUP-{now_str}",
        customer_id=1,
        sender_name="Dedup Sender",
        receiver_name="Dedup Receiver",
        receiver_country="Germany",
        actual_weight=1.5,
        courier_name="DPD International Direct",
        status="in_transit",
        awb_number=f"UX-DEDUP-{now_str}",
        carrier_awb=f"66{now_str[:8]}",
        is_pickup_otp_verified=True,
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # Ingest 1st time
    outcome1, ev1 = ingest_carrier_tracking_milestone(
        db=db,
        carrier_code="dpd",
        tracking_number=shipment.carrier_awb,
        raw_status="Parcel arrived at Frankfurt Hub",
        event_code="AF",
        location="Frankfurt Hub",
        external_event_id=f"EVT-DPD-{now_str}-01",
    )
    assert outcome1 == "accepted"
    assert ev1 is not None

    # Ingest 2nd time (Exact replay)
    outcome2, ev2 = ingest_carrier_tracking_milestone(
        db=db,
        carrier_code="dpd",
        tracking_number=shipment.carrier_awb,
        raw_status="Parcel arrived at Frankfurt Hub",
        event_code="AF",
        location="Frankfurt Hub",
        external_event_id=f"EVT-DPD-{now_str}-01",
    )
    assert outcome2 == "duplicate"

    # Clean up
    db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).delete()
    db.delete(shipment)
    db.commit()


def test_webhook_inbound_automated_tracking(client: TestClient, db: Session):
    """Test end-to-end webhook ingestion endpoint /api/carriers/dhl/tracking/webhook."""
    now_str = datetime.datetime.utcnow().strftime("%Y%m%d%H%M%S")
    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-WH-{now_str}",
        customer_id=1,
        sender_name="Webhook Sender",
        receiver_name="Webhook Receiver",
        receiver_country="Singapore",
        actual_weight=3.0,
        courier_name="DHL Express Worldwide",
        status="dispatched",
        awb_number=f"UX-WH-{now_str}",
        carrier_awb=f"55{now_str[:8]}",
        is_pickup_otp_verified=True,
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    cs = CarrierShipment(
        shipment_id=shipment.id,
        carrier_code="dhl",
        carrier_tracking_number=shipment.carrier_awb,
        idempotency_key=f"idemp-wh-{now_str}",
        status="dispatched",
        is_terminal=False,
    )
    db.add(cs)
    db.commit()
    db.refresh(cs)

    payload = {
        "tracking_number": shipment.carrier_awb,
        "status": "Customs clearance completed at Changi Airport",
        "event_code": "CC",
        "location": "Singapore Changi Airport",
        "description": "Shipment released from customs inspection",
        "event_id": f"DHL-EVT-{now_str}",
    }

    res = client.post("/api/carriers/dhl/tracking/webhook", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["outcome"] == "accepted"

    # Verify shipment progressed to customs_cleared
    db.refresh(shipment)
    assert shipment.status == "customs_cleared"

    # Clean up
    db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).delete()
    db.delete(cs)
    db.delete(shipment)
    db.commit()


def test_telemetry_and_batch_endpoints(client: TestClient, ops_token: str):
    """Test telemetry and automated batch polling endpoints."""
    # 1. Telemetry endpoint
    res = client.get(
        "/api/carriers/tracking/telemetry",
        headers={"Authorization": f"Bearer {ops_token}"},
    )
    assert res.status_code == 200
    data = res.json()
    assert "total_tracked_shipments" in data
    assert "active_tracked_shipments" in data
    assert "healthy_active" in data

    # 2. Automated batch polling endpoint
    res2 = client.post(
        "/api/carriers/tracking/poll-active?limit=10",
        headers={"Authorization": f"Bearer {ops_token}"},
    )
    assert res2.status_code == 200
    batch_data = res2.json()
    assert "total_polled" in batch_data
    assert "success_count" in batch_data
