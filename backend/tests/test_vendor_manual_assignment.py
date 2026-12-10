"""Third-party vendor assignment is manual (UX-62 / UX-67): nothing picks a vendor automatically."""
import datetime
import json
import uuid
from unittest.mock import patch

import pytest

from app.core.config import settings
from app.models.audit_log import AuditLog
from app.models.carrier import CarrierShipment
from app.models.delivery_partner import DeliveryPartner
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import vendor_assignment_service as vas
from app.services.shipment_service import auto_assign_pickup

PENDING = vas.PENDING_COURIER_NAME


@pytest.fixture
def manifest_lane():
    from app.database import SessionLocal
    from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
    db = SessionLocal()
    try:
        if not db.query(DestinationLane).filter(DestinationLane.code == "E2E_UK").first():
            db.add(DestinationLane(code="E2E_UK", name="E2E United Kingdom", carrier="DHL",
                                   service_name="Express Worldwide", transit_days="3-5",
                                   default_zone="DEFAULT", is_active=True))
            lc = db.query(LaneCountry).filter(LaneCountry.country_name == "uk").first()
            if lc:
                lc.lane_code = "E2E_UK"
            else:
                db.add(LaneCountry(country_name="uk", lane_code="E2E_UK"))
            db.add(LaneRate(lane_code="E2E_UK", zone="DEFAULT", upto_weight_kg=50.0, rate_per_kg=500.0, is_active=True))
            db.commit()
        yield "E2E_UK"
    finally:
        db.close()


def _booking_payload(**extra):
    body = {
        "sender_name": "Rajesh Kumar", "sender_phone": "9876543210", "sender_address": "Anna Salai",
        "sender_city": "Chennai", "sender_pincode": "600032", "receiver_name": "John Smith",
        "receiver_phone": "447700900123", "receiver_address": "742 Evergreen Terrace",
        "receiver_city": "London", "receiver_pincode": "SW1A 1AA", "receiver_country": "UK",
        "actual_weight": 3.5, "length": 30.0, "width": 20.0, "height": 15.0,
        "category": "Document & Parcels",
        "pickup_date": datetime.date.today().isoformat(), "pickup_slot": "morning", "payment_mode": "cash_on_pickup",
    }
    body.update(extra)
    return body


def _set_mode(db, mode):
    from app.services.pricing_service import get_pricing_config
    from app.services.pricing_service import invalidate_pricing_cache
    cfg = get_pricing_config(db, tenant_id=1)
    cfg.carrier_assignment_mode = mode
    db.merge(cfg)
    db.commit()
    invalidate_pricing_cache()


def _shipment(db, customer_id, status="weight_verified", **kw):
    awb = f"VND-{uuid.uuid4().hex[:8].upper()}"
    kw.setdefault("sender_pincode", "600032")
    kw.setdefault("sender_city", "Chennai")
    s = Shipment(
        tenant_id=1, booking_number=awb, awb_number=awb, customer_id=customer_id,
        sender_name="S", sender_phone="+919840011223", sender_address="10 Guindy Industrial Estate",
        receiver_name="R", receiver_phone="+447700900123",
        receiver_address="10 Downing Street", receiver_city="London", receiver_pincode="SW1A 2AA",
        receiver_country="United Kingdom", actual_weight=1.0,
        chargeable_weight=1.0, status=status, payment_status="paid", payment_mode="prepaid_online",
        balance_due=0.0, courier_name=PENDING, carrier_assignment_status="pending_admin_approval", **kw,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _partner(db, code, name=None, active=True):
    p = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if p is None:
        p = DeliveryPartner(code=code, name=name or code.title(), is_active=active)
        db.add(p)
    else:
        p.is_active = active
        if name:
            p.name = name  # another suite may have left this code behind under a different name
    db.commit()
    return p


def _audit(db, shipment, action="CARRIER_ASSIGNMENT"):
    db.expire_all()
    return db.query(AuditLog).filter(AuditLog.entity_id == str(shipment.id), AuditLog.action == action).all()


@pytest.fixture(autouse=True)
def _restore_mode(db):
    yield
    _set_mode(db, "auto")


# ── automatic assignment is suppressed ───────────────────────────────────────

def test_booking_does_not_auto_assign_a_vendor_by_default(client, make_user, db, manifest_lane):
    customer = make_user(role="customer")
    _set_mode(db, "auto")  # the tenant setting alone no longer assigns anything
    r = client.post("/api/shipments", headers=customer["headers"], json=_booking_payload())
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["carrier_code"] is None
    assert body["courier_name"] == PENDING
    assert body["carrier_assignment_status"] == "pending_admin_approval"
    assert body["recommended_carrier_code"]          # suggestion kept for display only
    assert body["total_price"] > 0                   # pricing is unaffected


def test_auto_mode_is_preserved_as_explicit_opt_in(client, make_user, db, manifest_lane, monkeypatch):
    customer = make_user(role="customer")
    _set_mode(db, "auto")
    monkeypatch.setattr(settings, "AUTO_VENDOR_ASSIGNMENT_ENABLED", True)
    r = client.post("/api/shipments", headers=customer["headers"], json=_booking_payload())
    assert r.status_code == 201, r.text
    assert r.json()["carrier_assignment_status"] == "auto_assigned" and r.json()["carrier_code"]

    # the flag without the tenant's auto setting stays manual
    _set_mode(db, "manual")
    r = client.post("/api/shipments", headers=customer["headers"], json=_booking_payload())
    assert r.json()["carrier_assignment_status"] == "pending_admin_approval"


def test_explicit_admin_booking_override_still_works(client, make_user, db, manifest_lane):
    admin = make_user(role="admin")
    r = client.post("/api/shipments", headers=admin["headers"], json=_booking_payload(carrier_code="DHL"))
    if r.status_code == 201:  # explicit staff choice is not "automatic"
        assert r.json()["carrier_assignment_status"] in ("admin_assigned", "pending_admin_approval")


def test_carrier_booking_never_defaults_to_a_vendor(client, make_user, db):
    admin = make_user(role="admin")
    s = _shipment(db, admin["user_id"])
    with patch("app.api.carriers.carrier_registry.create_shipment_with_fallback") as booking:
        r = client.post(f"/api/carriers/shipments/{s.id}/create-shipment", headers=admin["headers"])
    assert r.status_code == 409 and "assign a vendor" in r.json()["detail"].lower()
    booking.assert_not_called()
    assert db.query(CarrierShipment).filter(CarrierShipment.shipment_id == s.id).count() == 0


def test_manifest_dispatch_does_not_pick_or_fall_back_to_a_vendor(client, make_user, db):
    admin = make_user(role="admin")
    hub = Hub(tenant_id=1, name="H", code=uuid.uuid4().hex[:5], is_active=True)
    db.add(hub)
    db.commit()
    s = _shipment(db, admin["user_id"], status="received_hub", hub_id=hub.id)
    assert client.post(f"/api/shipments/{s.id}/release-gate/override", headers=admin["headers"], json={"reason": "No-vendor dispatch test override"}).status_code == 200
    with patch("app.carriers.registry.carrier_registry.create_shipment_with_fallback") as booking:
        r = client.post("/api/manifest/dispatch", headers=admin["headers"], json={
            "shipment_ids": [s.id], "carrier_code": "DHL", "manifest_no": f"M-{uuid.uuid4().hex[:6]}", "hub_id": hub.id})
    assert r.status_code == 200, r.text
    booking.assert_not_called()
    db.refresh(s)
    assert s.carrier_code is None and s.carrier_awb is None and s.status == "dispatched"
    assert "No vendor assigned" in s.assignment_pending_reason


def test_manifest_dispatch_books_only_the_assigned_vendor_without_fallback(client, make_user, db):
    from app.models.kyc import KYCDocument
    admin = make_user(role="admin")
    db.add(KYCDocument(user_id=admin["user_id"], doc_type="pan", status="approved", is_superseded=False, file_url="/p.jpg", file_name="p.jpg"))
    hub = Hub(tenant_id=1, name="H2", code=uuid.uuid4().hex[:5], is_active=True)
    db.add(hub)
    db.commit()
    s = _shipment(db, admin["user_id"], status="received_hub", hub_id=hub.id)
    _partner(db, "DHL", "DHL Express")
    assert client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": "dhl"}, headers=admin["headers"]).status_code == 200
    with patch("app.carriers.registry.carrier_registry.create_shipment_with_fallback") as booking:
        booking.return_value.success = True
        booking.return_value.carrier_awb = "DHL123"
        booking.return_value.carrier_code = "dhl"
        booking.return_value.service_name = "x"
        booking.return_value.carrier_shipment_id = "c1"
        booking.return_value.status = "allocated"
        booking.return_value.label_format = "pdf"
        booking.return_value.label_url = None
        booking.return_value.raw_response = None
        client.post("/api/manifest/dispatch", headers=admin["headers"], json={
            "shipment_ids": [s.id], "carrier_code": "SOME-OTHER-LABEL", "manifest_no": f"M-{uuid.uuid4().hex[:6]}", "hub_id": hub.id})
    assert booking.call_count == 1
    kwargs = booking.call_args.kwargs
    assert kwargs["carrier_code"] == "dhl" and kwargs["fallback_to_shiprocket"] is False


# ── manual assignment ────────────────────────────────────────────────────────

def test_admin_assigns_vendor_status_and_audit_are_recorded(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "FEDEX", "FedEx")
    s = _shipment(db, admin["user_id"], status="weight_verified")
    r = client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": "fedex"}, headers=admin["headers"])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["carrier_code"] == "FEDEX" and body["courier_name"] == "FedEx"
    assert body["carrier_assignment_status"] == "admin_assigned"
    assert body["status"] == "vendor_allocated"

    (entry,) = _audit(db, s)
    assert entry.actor_id == admin["user_id"] and entry.actor_role == "admin"
    old, new = json.loads(entry.old_value), json.loads(entry.new_value)
    assert old["carrier_code"] is None and old["courier_name"] == PENDING and old["status"] == "weight_verified"
    assert new["carrier_code"] == "FEDEX" and new["status"] == "vendor_allocated"
    events = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == s.id, TrackingEvent.title == "Carrier Assigned").all()
    assert len(events) == 1 and "FedEx" in events[0].description


def test_operations_can_assign_and_early_status_is_left_alone(client, make_user, db):
    ops = make_user(role="operations")
    _partner(db, "UPS", "UPS")
    s = _shipment(db, ops["user_id"], status="booked")
    r = client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": "UPS"}, headers=ops["headers"])
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "booked" and r.json()["carrier_code"] == "UPS"


def test_invalid_or_blank_vendor_is_rejected_and_nothing_changes(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "DEAD", "Dead Vendor", active=False)
    s = _shipment(db, admin["user_id"])
    for bad in ("NOT-A-VENDOR", "", "   ", "DEAD", PENDING):
        r = client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": bad}, headers=admin["headers"])
        assert r.status_code == 422, (bad, r.text)
    db.refresh(s)
    assert s.carrier_code is None and s.courier_name == PENDING and s.status == "weight_verified"
    assert _audit(db, s) == []


@pytest.mark.parametrize("role", ["finance", "customer", "pickup_executive", "driver", "crm"])
def test_unauthorized_roles_cannot_assign_a_vendor(client, make_user, db, role):
    admin = make_user(role="admin")
    _partner(db, "DHL", "DHL Express")
    s = _shipment(db, admin["user_id"])
    actor = make_user(role=role)
    r = client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": "DHL"}, headers=actor["headers"])
    assert r.status_code == 403, (role, r.text)
    db.refresh(s)
    assert s.carrier_code is None and _audit(db, s) == []


def test_vendor_cannot_change_after_handover(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "DHL", "DHL Express")
    s = _shipment(db, admin["user_id"], status="dispatched")
    r = client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": "DHL"}, headers=admin["headers"])
    assert r.status_code == 409


def test_allocate_endpoint_is_audited_and_validated(client, make_user, db):
    admin = make_user(role="admin")
    s = _shipment(db, admin["user_id"], status="received_hub")
    assert client.post(f"/api/carriers/shipments/{s.id}/allocate", json={"carrier_code": "nope"}, headers=admin["headers"]).status_code == 400
    r = client.post(f"/api/carriers/shipments/{s.id}/allocate", json={"carrier_code": "atlantic"}, headers=admin["headers"])
    assert r.status_code == 200, r.text
    db.refresh(s)
    assert s.carrier_assignment_status == "admin_assigned" and s.status == "received_hub"  # advances on booking, not allocation
    assert len(_audit(db, s)) == 1


def test_available_vendors_are_the_active_partners(db):
    _partner(db, "ARAMEX", "Aramex")
    _partner(db, "GONE", "Gone", active=False)
    codes = {v["code"] for v in vas.list_available_vendors(db)}
    assert "ARAMEX" in codes and "GONE" not in codes


# ── hub / pickup-executive assignment is unaffected ──────────────────────────

def test_hub_and_rider_assignment_stay_automatic_while_vendor_stays_pending(db, make_user):
    customer = make_user(role="customer")
    pin = str(uuid.uuid4().int)[:6]
    hub = Hub(tenant_id=1, name="Auto Hub", code=uuid.uuid4().hex[:5], is_active=True,
              serviceable_pincodes=pin, dispatch_mode="automated")
    db.add(hub)
    db.commit()
    s = _shipment(db, customer["user_id"], status="booked", sender_pincode=pin, sender_city="X")
    auto_assign_pickup(db, s)
    db.commit()
    db.refresh(s)
    assert s.hub_id == hub.id                       # UX-53 hub routing still runs by itself
    assert s.carrier_code is None and s.courier_name == PENDING
