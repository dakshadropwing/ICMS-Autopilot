"""Alerts for shipments left with neither a hub nor a pickup executive (UX-53 routing integration)."""
import datetime
import json
import uuid

import pytest

from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.unassigned_alert import UnassignedShipmentAlert
from app.models.user import User
from app.services import unassigned_alert_service as svc
from app.services.shipment_service import auto_assign_pickup


def _pin():
    return str(uuid.uuid4().int)[:6]


def _shipment(db, customer_id, status="booked", hub_id=None, rider_id=None, pincode=None, city="Nowhereville"):
    pincode = pincode or _pin()
    awb = f"UNA-{uuid.uuid4().hex[:8].upper()}"
    s = Shipment(
        tenant_id=1, booking_number=awb, awb_number=awb, customer_id=customer_id,
        sender_name="S", sender_pincode=pincode, sender_city=city, receiver_name="R", receiver_country="X",
        actual_weight=1.0, status=status, hub_id=hub_id, assigned_rider_id=rider_id,
        payment_status="paid", payment_mode="cash_on_pickup",
        updated_at=datetime.datetime.utcnow() - datetime.timedelta(minutes=30),
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _alerts(db, shipment):
    db.expire_all()
    return db.query(UnassignedShipmentAlert).filter(UnassignedShipmentAlert.shipment_id == shipment.id).order_by(UnassignedShipmentAlert.id).all()


def _notes(db, admin_id, awb):
    db.expire_all()
    return db.query(Notification).filter(
        Notification.user_id == admin_id, Notification.type == "shipment_unassigned", Notification.reference_id == awb
    ).all()


def _audit(db, shipment, action):
    db.expire_all()
    return db.query(AuditLog).filter(AuditLog.entity_id == str(shipment.id), AuditLog.action == action).all()


@pytest.fixture()
def admin(make_user):
    return make_user(role="admin")


def _hub(db, name=None, active=True, pincodes=None):
    h = Hub(tenant_id=1, name=name or f"Hub {uuid.uuid4().hex[:5]}", code=uuid.uuid4().hex[:5], is_active=active,
            serviceable_pincodes=pincodes or _pin())
    db.add(h)
    db.commit()
    db.refresh(h)
    return h


def _rider(db, make_user):
    auth = make_user(role="pickup_executive")
    return db.query(User).filter(User.id == auth["user_id"]).first()


# ── detection ────────────────────────────────────────────────────────────────

def test_routed_booking_with_no_hub_or_rider_alerts_admin_with_details_and_link(db, admin):
    s = _shipment(db, admin["user_id"])
    auto_assign_pickup(db, s)
    db.commit()

    (alert,) = _alerts(db, s)
    assert alert.status == "open" and alert.delivery_status == "delivered"
    (note,) = _notes(db, admin["user_id"], s.awb_number)
    assert s.awb_number in note.message and "booked" in note.message
    assert alert.reason and alert.reason in note.message           # reason is included when known
    assert note.action_url == f"/shipments?awb={s.awb_number}&focus={s.id}"
    assert note.action_url in note.message


def test_unknown_reason_is_stated_not_invented(db, admin):
    s = _shipment(db, admin["user_id"])
    alert = svc.sync_shipment(db, s, source="test")
    db.commit()
    assert alert.reason is None
    (note,) = _notes(db, admin["user_id"], s.awb_number)
    assert "Reason not recorded" in note.message


def test_feed_api_exposes_the_navigation_path(client, db, admin):
    s = _shipment(db, admin["user_id"])
    svc.sync_shipment(db, s, source="test")
    db.commit()
    feed = client.get("/api/notifications?limit=100", headers=admin["headers"]).json()["notifications"]
    mine = [n for n in feed if n["reference_id"] == s.awb_number]
    assert mine and mine[0]["action_url"] == f"/shipments?awb={s.awb_number}&focus={s.id}"


def test_no_alert_when_hub_or_rider_present(db, admin, make_user):
    hub = _hub(db)
    rider = _rider(db, make_user)
    with_hub = _shipment(db, admin["user_id"], hub_id=hub.id, pincode=hub.serviceable_pincodes)
    with_rider = _shipment(db, admin["user_id"], rider_id=rider.id, status="pickup_assigned")
    for s in (with_hub, with_rider):
        auto_assign_pickup(db, s)
        svc.sync_shipment(db, s, source="test")
    db.commit()
    for s in (with_hub, with_rider):
        assert _alerts(db, s) == []
        assert _notes(db, admin["user_id"], s.awb_number) == []


def test_inactive_hub_or_rider_does_not_count_as_assigned(db, admin, make_user):
    dead_hub = _hub(db, active=False)
    s = _shipment(db, admin["user_id"], hub_id=dead_hub.id)
    alert = svc.sync_shipment(db, s, source="test")
    assert alert is not None and "inactive" in alert.reason


def test_not_yet_routed_shipments_do_not_alert(db, admin):
    pending = _shipment(db, admin["user_id"], status="payment_pending")
    picked = _shipment(db, admin["user_id"], status="picked_up")
    assert svc.sync_shipment(db, pending, source="test") is None
    assert svc.sync_shipment(db, picked, source="test") is None
    # the sweep also leaves a freshly booked shipment alone while routing may still be running
    fresh = _shipment(db, admin["user_id"])
    fresh.updated_at = datetime.datetime.utcnow()
    db.commit()
    svc.scan_unassigned_shipments(db)
    assert _alerts(db, fresh) == []


def test_routing_midway_state_is_not_alerted(db, admin, monkeypatch):
    """Hub routing clears hub_id before a rider is chosen; only the finished result may alert."""
    hub = _hub(db)
    s = _shipment(db, admin["user_id"])
    seen = []
    from app.services import shipment_service

    def fake_route(db_, shipment_, force=False):
        shipment_.hub_id = None
        db_.flush()  # autoflush of the intermediate state
        seen.append(len(db_.query(UnassignedShipmentAlert).filter_by(shipment_id=shipment_.id).all()))
        shipment_.hub_id = hub.id
        return None

    monkeypatch.setattr(shipment_service, "_route_and_assign_pickup", fake_route)
    auto_assign_pickup(db, s)
    db.commit()
    assert seen == [0] and _alerts(db, s) == []


# ── later unassignment, resolution, de-duplication ───────────────────────────

def test_becomes_unassigned_after_reassignment_then_realerts_only_after_reassign(client, db, admin):
    hub = _hub(db)
    ops = admin["headers"]
    s = _shipment(db, admin["user_id"], hub_id=hub.id, pincode=hub.serviceable_pincodes)
    auto_assign_pickup(db, s)
    db.commit()
    assert _alerts(db, s) == []

    # hub removed -> unassigned -> one alert
    r = client.delete(f"/api/hubs/{hub.id}/shipments/{s.id}", headers=ops)
    assert r.status_code == 200, r.text
    assert len(_alerts(db, s)) == 1 and len(_notes(db, admin["user_id"], s.awb_number)) == 1

    # still unassigned: repeated checks and the sweep do not notify again
    for _ in range(3):
        svc.sync_shipment(db, db.query(Shipment).get(s.id), source="test")
    db.commit()
    svc.scan_unassigned_shipments(db)
    assert len(_alerts(db, s)) == 1 and len(_notes(db, admin["user_id"], s.awb_number)) == 1

    # reassigned -> alert resolved
    r = client.post(f"/api/hubs/{hub.id}/shipments", json={"shipment_id": s.id}, headers=ops)
    assert r.status_code == 200, r.text
    (first,) = _alerts(db, s)
    assert first.status == "resolved" and first.resolution == "assigned"
    assert len(_notes(db, admin["user_id"], s.awb_number)) == 1

    # unassigned again -> a new alert and a new notification
    assert client.delete(f"/api/hubs/{hub.id}/shipments/{s.id}", headers=ops).status_code == 200
    alerts = _alerts(db, s)
    assert [a.status for a in alerts] == ["resolved", "open"]
    assert len(_notes(db, admin["user_id"], s.awb_number)) == 2


def test_sweep_catches_a_lost_assignment_and_resolves_when_fixed(db, admin):
    hub = _hub(db)
    s = _shipment(db, admin["user_id"], hub_id=hub.id)
    hub.is_active = False  # e.g. hub deactivated elsewhere; no checkpoint ran
    db.commit()
    assert svc.scan_unassigned_shipments(db) == 1
    assert len(_alerts(db, s)) == 1
    assert svc.scan_unassigned_shipments(db) == 0          # no duplicate
    hub.is_active = True
    db.commit()
    svc.scan_unassigned_shipments(db)
    assert _alerts(db, s)[0].status == "resolved"


# ── audit ────────────────────────────────────────────────────────────────────

def test_assignment_changes_alerts_and_attempts_are_audited(client, db, admin):
    hub = _hub(db)
    s = _shipment(db, admin["user_id"], hub_id=hub.id)
    client.delete(f"/api/hubs/{hub.id}/shipments/{s.id}", headers=admin["headers"])

    (change,) = _audit(db, s, "shipment.assignment_changed")
    assert json.loads(change.old_value)["hub_id"] == hub.id and json.loads(change.new_value)["hub_id"] is None
    assert change.actor_id == admin["user_id"]
    (created,) = _audit(db, s, "unassigned_alert.created")
    assert json.loads(created.new_value)["awb"] == s.awb_number
    (attempt,) = _audit(db, s, "unassigned_alert.delivery_attempt")
    assert json.loads(attempt.new_value)["outcome"] == "delivered"

    client.post(f"/api/hubs/{hub.id}/shipments", json={"shipment_id": s.id}, headers=admin["headers"])
    assert len(_audit(db, s, "unassigned_alert.resolved")) == 1


# ── delivery failure and retry ───────────────────────────────────────────────

def test_failed_delivery_is_recorded_and_retried_with_backoff(db, admin, monkeypatch):
    s = _shipment(db, admin["user_id"])
    real = svc._send_in_app
    calls = {"n": 0}

    def flaky(db_, alert, user):
        calls["n"] += 1
        if calls["n"] <= calls["fail_until"]:
            raise RuntimeError("channel down")
        return real(db_, alert, user)

    calls["fail_until"] = 10 ** 6
    monkeypatch.setattr(svc, "_send_in_app", flaky)
    now = datetime.datetime.utcnow()
    alert = svc.sync_shipment(db, s, source="test", now=now)
    db.commit()
    assert alert.delivery_status == "failed" and alert.delivery_attempts == 1
    assert "channel down" in alert.last_error and alert.next_attempt_at == now + datetime.timedelta(minutes=5)
    assert _notes(db, admin["user_id"], s.awb_number) == []

    # not due yet -> no retry
    assert svc.retry_pending_alerts(db, now=now + datetime.timedelta(minutes=1)) == 0
    # due, still failing -> longer backoff
    assert svc.retry_pending_alerts(db, now=now + datetime.timedelta(minutes=6)) >= 1
    (alert,) = _alerts(db, s)
    assert alert.delivery_attempts == 2 and alert.next_attempt_at > now + datetime.timedelta(minutes=6)

    # channel recovers -> delivered exactly once
    calls["fail_until"] = 0
    later = now + datetime.timedelta(hours=2)
    svc.retry_pending_alerts(db, now=later)
    svc.retry_pending_alerts(db, now=later + datetime.timedelta(hours=2))
    (alert,) = _alerts(db, s)
    assert alert.delivery_status == "delivered" and alert.next_attempt_at is None
    assert len(_notes(db, admin["user_id"], s.awb_number)) == 1
    outcomes = [json.loads(a.new_value)["outcome"] for a in _audit(db, s, "unassigned_alert.delivery_attempt")]
    assert outcomes == ["failed", "failed", "delivered"]


def test_delivery_is_abandoned_after_max_attempts_and_audited(db, admin, monkeypatch):
    s = _shipment(db, admin["user_id"])
    monkeypatch.setattr(svc, "_send_in_app", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    t = datetime.datetime.utcnow()
    svc.sync_shipment(db, s, source="test", now=t)
    db.commit()
    for i in range(1, svc.MAX_DELIVERY_ATTEMPTS + 2):
        svc.retry_pending_alerts(db, now=t + datetime.timedelta(days=i))
    (alert,) = _alerts(db, s)
    assert alert.delivery_status == "abandoned" and alert.delivery_attempts == svc.MAX_DELIVERY_ATTEMPTS
    assert alert.status == "open"  # still unassigned; only delivery stopped
    assert _audit(db, s, "unassigned_alert.delivery_attempt")[-1].new_value.count("abandoned")


def test_resolved_alert_is_not_retried(db, admin, monkeypatch):
    s = _shipment(db, admin["user_id"])
    monkeypatch.setattr(svc, "_send_in_app", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    svc.sync_shipment(db, s, source="test")
    s.hub_id = _hub(db).id
    svc.sync_shipment(db, s, source="test")
    db.commit()
    monkeypatch.undo()
    assert svc.retry_pending_alerts(db, now=datetime.datetime.utcnow() + datetime.timedelta(days=1)) == 0
    assert _notes(db, admin["user_id"], s.awb_number) == []
