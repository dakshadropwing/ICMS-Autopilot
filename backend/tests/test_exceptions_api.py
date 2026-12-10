"""Operational Exceptions — plain REST admin workspace API
(app/api/exceptions.py), exercised through the actual HTTP routes. Service-
level correctness is covered by test_exception_service.py; this file checks
route wiring, role gating, response schemas, and HTTP status codes.
"""
import uuid

from app.models.cash import Exception_
from app.models.shipment import Shipment


def _make_shipment(db, *, tenant_id=1, **overrides):
    uniq = uuid.uuid4().hex[:8]
    defaults = dict(
        tenant_id=tenant_id, booking_number=f"BK-REST-{uniq}", customer_id=1,
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="United Kingdom", actual_weight=5.0,
        status="booked",
    )
    defaults.update(overrides)
    s = Shipment(**defaults)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _make_exception(db, shipment, *, severity="medium", status="open", exception_type="ndr"):
    exc = Exception_(
        exception_type=exception_type, severity=severity, status=status,
        shipment_id=shipment.id, title=f"{exception_type} on {shipment.booking_number}",
    )
    db.add(exc)
    db.commit()
    db.refresh(exc)
    return exc


def test_unauthenticated_list_is_rejected(client, db):
    resp = client.get("/api/exceptions")
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_list_exceptions(client, db, make_user):
    u = make_user(role="customer")
    resp = client.get("/api/exceptions", headers=u["headers"])
    assert resp.status_code == 403


def test_list_and_get_round_trip(client, db, make_user):
    ops = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="high")

    listing = client.get("/api/exceptions", params={"status": "open"}, headers=ops["headers"])
    assert listing.status_code == 200
    ids = [row["id"] for row in listing.json()]
    assert exc.id in ids

    detail = client.get(f"/api/exceptions/{exc.id}", headers=ops["headers"])
    assert detail.status_code == 200
    body = detail.json()
    assert body["id"] == exc.id
    assert body["severity"] == "high"
    assert body["status"] == "open"


def test_get_nonexistent_exception_is_404(client, db, make_user):
    ops = make_user(role="operations")
    resp = client.get("/api/exceptions/999999999", headers=ops["headers"])
    assert resp.status_code == 404


def test_assign_via_rest(client, db, make_user):
    ops = make_user(role="operations")
    senior = make_user(role="hub_manager")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="low")

    resp = client.post(
        f"/api/exceptions/{exc.id}/assign",
        json={"assignee_reference": str(senior["user_id"])},
        headers=ops["headers"],
    )
    assert resp.status_code == 200
    assert resp.json()["assigned_to_id"] == senior["user_id"]


def test_assign_stale_state_returns_409(client, db, make_user):
    ops = make_user(role="operations")
    senior = make_user(role="hub_manager")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="low", status="resolved")

    resp = client.post(
        f"/api/exceptions/{exc.id}/assign",
        json={"assignee_reference": str(senior["user_id"])},
        headers=ops["headers"],
    )
    assert resp.status_code == 409


def test_escalate_via_rest(client, db, make_user):
    ops = make_user(role="operations")
    senior = make_user(role="finance")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="medium")

    resp = client.post(
        f"/api/exceptions/{exc.id}/escalate",
        json={"escalate_to_reference": str(senior["user_id"]), "reason": "Needs finance review"},
        headers=ops["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["escalated_to_id"] == senior["user_id"]
    assert body["severity"] == "high"


def test_resolve_via_rest_low_severity(client, db, make_user):
    ops = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="low")

    resp = client.post(
        f"/api/exceptions/{exc.id}/resolve",
        json={"resolution_note": "Verified and cleared."},
        headers=ops["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["already_resolved"] is False
    assert body["exception"]["status"] == "resolved"


def test_resolve_high_severity_forbidden_for_operations_via_rest(client, db, make_user):
    ops = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="critical")

    resp = client.post(
        f"/api/exceptions/{exc.id}/resolve",
        json={"resolution_note": "Trying to resolve."},
        headers=ops["headers"],
    )
    assert resp.status_code == 403


def test_tenant_isolation_via_rest(client, db, make_user):
    ops_a = make_user(role="operations")
    shipment_b = _make_shipment(db, tenant_id=2)
    exc_b = _make_exception(db, shipment_b, severity="low")

    resp = client.get(f"/api/exceptions/{exc_b.id}", headers=ops_a["headers"])
    assert resp.status_code == 404
