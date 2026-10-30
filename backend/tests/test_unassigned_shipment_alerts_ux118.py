"""UX-118: notify admin when a shipment has no hub and no pickup executive.

Acceptance criteria covered:
1. A shipment with no hub and no pickup executive triggers an admin notification.
2. A shipment assigned to a hub or a pickup executive does not trigger the alert.
3. The notification identifies the shipment and links to it.
4. The alert is recorded; failed deliveries are logged and retried.
5. Newly booked shipments (post-routing hook) and shipments that become
   unassigned later (scheduler scan) are both covered.
"""
import uuid

import pytest

from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.kyc import KYCDocument
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.shipment_assignment_alert import ShipmentAssignmentAlert
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import assignment_alert_service as svc
from app.services.shipment_service import auto_assign_pickup

PREFIX = "BK-TEST-UX118-"


def _cleanup(db):
    try:
        ids = [r[0] for r in db.query(Shipment.id).filter(Shipment.booking_number.like(PREFIX + "%")).all()]
        if ids:
            db.query(ShipmentAssignmentAlert).filter(ShipmentAssignmentAlert.shipment_id.in_(ids)).delete(synchronize_session=False)
            db.query(TrackingEvent).filter(TrackingEvent.shipment_id.in_(ids)).delete(synchronize_session=False)
            db.query(AuditLog).filter(AuditLog.entity_type == "shipment", AuditLog.entity_id.in_([str(i) for i in ids])).delete(synchronize_session=False)
            db.query(Shipment).filter(Shipment.id.in_(ids)).delete(synchronize_session=False)
        db.query(Notification).filter(Notification.reference_id.like(PREFIX + "%")).delete(synchronize_session=False)
        db.query(Hub).filter(Hub.code.like("HUB-UX118-%")).delete(synchronize_session=False)
        db.commit()
    except Exception:
        db.rollback()


@pytest.fixture(autouse=True)
def clean(db):
    _cleanup(db)
    yield
    _cleanup(db)


@pytest.fixture()
def tenant_admin(db, make_user):
    admin = make_user(role="admin")
    user = db.get(User, admin["user_id"])
    return user


@pytest.fixture()
def customer(db, make_user):
    c = make_user()
    user = db.get(User, c["user_id"])
    kyc = KYCDocument(
        user_id=user.id, doc_type="aadhaar",
        file_url="https://storage.uniex.test/kyc/ux118.pdf",
        status="approved", is_superseded=False,
    )
    db.add(kyc)
    db.commit()
    return user


def _shipment(db, customer, **overrides):
    data = dict(
        tenant_id=customer.tenant_id,
        customer_id=customer.id,
        booking_number=PREFIX + uuid.uuid4().hex[:8].upper(),
        sender_name="Sender UX118", sender_phone="+919876543210",
        sender_address="1 Test Street", sender_city="Nowhereville",
        sender_state="Tamil Nadu", sender_pincode="999999",
        sender_address_pending=False,
        receiver_name="Receiver UX118", receiver_phone="+447123456789",
        receiver_address="10 Downing St", receiver_city="London",
        receiver_country="United Kingdom", receiver_pincode="SW1A 2AA",
        receiver_address_pending=False,
        actual_weight=1.0, chargeable_weight=1.0,
        payment_mode="pay_on_pickup", payment_status="pending",
        status="booked",
    )
    data.update(overrides)
    s = Shipment(**data)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _alerts(db, shipment):
    db.expire_all()
    return db.query(ShipmentAssignmentAlert).filter(ShipmentAssignmentAlert.shipment_id == shipment.id).order_by(ShipmentAssignmentAlert.id).all()


def _notifications(db, shipment, user):
    db.expire_all()
    return db.query(Notification).filter(
        Notification.reference_id == shipment.booking_number,
        Notification.user_id == user.id,
    ).all()


def _no_riders_on_duty(db, monkeypatch):
    """Make the proximity fallback find nobody, regardless of other test data."""
    monkeypatch.setattr(
        "app.services.shipment_service.assign_rider_proximity_fallback",
        lambda db, shipment, force=False: None,
    )


def test_unassigned_shipment_alerts_admin_with_link(db, tenant_admin, customer):
    s = _shipment(db, customer, assignment_pending_reason="No hub covers pincode and no nearby riders available")

    assert svc.check_shipment_assignment(db, s.id, source="scan") == "sent"
    db.commit()

    [alert] = _alerts(db, s)
    assert alert.resolved_at is None
    assert alert.delivery_status == "sent"
    assert alert.recipient_count >= 1

    [notif] = _notifications(db, s, tenant_admin)
    assert s.booking_number in notif.message
    assert "booked" in notif.message
    assert "No hub covers pincode" in notif.message
    assert notif.link == f"/shipments?q={s.booking_number}"

    audit = db.query(AuditLog).filter(
        AuditLog.entity_id == str(s.id), AuditLog.action == "SHIPMENT_UNASSIGNED_ALERT_SENT",
    ).all()
    assert len(audit) == 1


def test_alert_includes_awb_when_present(db, tenant_admin, customer):
    s = _shipment(db, customer, awb_number="AWB" + uuid.uuid4().hex[:8].upper())
    svc.check_shipment_assignment(db, s.id)
    db.commit()
    [notif] = _notifications(db, s, tenant_admin)
    assert s.awb_number in notif.message


def test_shipment_with_hub_does_not_alert(db, tenant_admin, customer):
    hub = Hub(tenant_id=customer.tenant_id, code="HUB-UX118-A", name="UX118 Hub", city="Chennai", state="Tamil Nadu", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    s = _shipment(db, customer, hub_id=hub.id)

    assert svc.check_shipment_assignment(db, s.id) == "assigned"
    db.commit()
    assert _alerts(db, s) == []
    assert _notifications(db, s, tenant_admin) == []


def test_shipment_with_pickup_executive_does_not_alert(db, tenant_admin, customer, make_user):
    rider = make_user(role="pickup_executive")
    s = _shipment(db, customer, assigned_rider_id=rider["user_id"], status="pickup_assigned")

    assert svc.check_shipment_assignment(db, s.id) == "assigned"
    db.commit()
    assert _alerts(db, s) == []


def test_picked_up_shipment_is_not_alerted(db, tenant_admin, customer):
    s = _shipment(db, customer, status="picked_up")
    assert svc.check_shipment_assignment(db, s.id) == "assigned"


def test_no_duplicate_notification_while_still_unassigned(db, tenant_admin, customer):
    s = _shipment(db, customer)
    assert svc.check_shipment_assignment(db, s.id) == "sent"
    db.commit()
    assert svc.check_shipment_assignment(db, s.id) == "duplicate"
    db.commit()
    svc.scan_unassigned_shipments(db)

    assert len(_alerts(db, s)) == 1
    assert len(_notifications(db, s, tenant_admin)) == 1


def test_resolves_on_assignment_and_realerts_when_unassigned_again(db, tenant_admin, customer, make_user):
    s = _shipment(db, customer)
    svc.check_shipment_assignment(db, s.id)
    db.commit()

    rider = make_user(role="pickup_executive")
    s = db.get(Shipment, s.id)
    s.assigned_rider_id = rider["user_id"]
    s.status = "pickup_assigned"
    db.commit()

    svc.scan_unassigned_shipments(db)
    [first] = _alerts(db, s)
    assert first.resolved_at is not None
    assert db.query(AuditLog).filter(
        AuditLog.entity_id == str(s.id), AuditLog.action == "SHIPMENT_UNASSIGNED_ALERT_RESOLVED",
    ).count() == 1

    # Becomes unassigned again later — picked up by the scheduler scan.
    s = db.get(Shipment, s.id)
    s.assigned_rider_id = None
    db.commit()
    svc.scan_unassigned_shipments(db)

    alerts = _alerts(db, s)
    assert len(alerts) == 2
    assert alerts[1].resolved_at is None and alerts[1].delivery_status == "sent"
    assert len(_notifications(db, s, tenant_admin)) == 2


def test_customer_side_hold_does_not_alert(db, tenant_admin, make_user):
    unverified = db.get(User, make_user()["user_id"])  # no approved KYC
    s = _shipment(db, unverified)
    assert svc.check_shipment_assignment(db, s.id) == "gated"
    db.commit()
    assert _alerts(db, s) == []


def test_failed_delivery_is_recorded_retried_and_capped(db, tenant_admin, customer, monkeypatch):
    monkeypatch.setattr(svc, "ALERT_RECIPIENT_ROLES", ("no_such_role",))
    s = _shipment(db, customer)

    assert svc.check_shipment_assignment(db, s.id) == "failed"
    db.commit()
    [alert] = _alerts(db, s)
    assert alert.attempts == 1 and "No active" in alert.last_error

    for _ in range(svc.MAX_DELIVERY_ATTEMPTS - 1):
        assert svc.check_shipment_assignment(db, s.id) == "failed"
        db.commit()
    assert svc.check_shipment_assignment(db, s.id) == "gave_up"
    db.commit()

    [alert] = _alerts(db, s)
    assert alert.attempts == svc.MAX_DELIVERY_ATTEMPTS
    assert db.query(AuditLog).filter(
        AuditLog.entity_id == str(s.id), AuditLog.action == "SHIPMENT_UNASSIGNED_ALERT_FAILED",
    ).count() == svc.MAX_DELIVERY_ATTEMPTS

    # Recipients appear later: the next retry delivers.
    monkeypatch.setattr(svc, "MAX_DELIVERY_ATTEMPTS", svc.MAX_DELIVERY_ATTEMPTS + 1)
    monkeypatch.setattr(svc, "ALERT_RECIPIENT_ROLES", ("admin", "operations"))
    assert svc.check_shipment_assignment(db, s.id) == "sent"
    db.commit()
    assert len(_notifications(db, s, tenant_admin)) == 1


def test_new_booking_left_unassigned_by_routing_alerts_after_commit(db, tenant_admin, customer, monkeypatch):
    """Integration with UX-53 routing: no hub covers the pincode and no rider
    is available, so auto_assign_pickup leaves it unassigned; the alert fires
    once the routing transaction commits."""
    _no_riders_on_duty(db, monkeypatch)
    s = _shipment(db, customer)

    assert auto_assign_pickup(db, s) is None
    db.commit()

    [alert] = _alerts(db, s)
    assert alert.source == "routing"
    assert alert.delivery_status == "sent"
    assert len(_notifications(db, s, tenant_admin)) == 1


def test_routing_rolled_back_raises_no_alert(db, tenant_admin, customer, monkeypatch):
    _no_riders_on_duty(db, monkeypatch)
    s = _shipment(db, customer)
    auto_assign_pickup(db, s)
    db.rollback()
    db.info.pop(svc._PENDING_KEY, None)
    assert _alerts(db, s) == []


def test_booking_routed_to_hub_does_not_alert(db, tenant_admin, customer):
    hub = Hub(
        tenant_id=customer.tenant_id, code="HUB-UX118-B", name="UX118 Manual Hub",
        city="Nowhereville", state="Tamil Nadu", pincode="999999",
        serviceable_pincodes="999999", is_active=True, dispatch_mode="manual",
    )
    db.add(hub)
    db.commit()
    s = _shipment(db, customer)

    auto_assign_pickup(db, s)
    db.commit()

    s = db.get(Shipment, s.id)
    assert s.hub_id == hub.id
    assert _alerts(db, s) == []
    assert _notifications(db, s, tenant_admin) == []
