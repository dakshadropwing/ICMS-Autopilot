import uuid
from app.models.user import User
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent


def _shipment(db, tenant_id, customer_id, status="booked", hub_id=None, assigned_rider_id=None):
    s = Shipment(
        tenant_id=tenant_id, booking_number=f"MAN-{uuid.uuid4().hex[:8]}", customer_id=customer_id,
        sender_name="S", receiver_name="R", receiver_country="X", actual_weight=1.0,
        status=status, hub_id=hub_id, assigned_rider_id=assigned_rider_id,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_dispatch_never_touches_a_terminal_shipment(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    ops_user = db.query(User).filter(User.id == ops["user_id"]).first()
    hub = make_hub()
    delivered = _shipment(db, ops_user.tenant_id or 1, ops_user.id, status="delivered", hub_id=hub.id)

    resp = client.post(
        "/api/manifest/dispatch",
        json={"shipment_ids": [delivered.id], "carrier_code": "DHL", "hub_id": hub.id},
        headers=ops["headers"],
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["dispatched_count"] == 0
    assert delivered.id in body["skipped_terminal_ids"]

    events = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == delivered.id).all()
    assert not any(e.status == "dispatched" for e in events)
    db.refresh(delivered)
    assert delivered.status == "delivered"


def test_hub_manager_manifest_is_scoped_to_their_own_hub(client, make_user, db):
    hub_a = Hub(tenant_id=1, name="Hub A", code="HUB-A", is_active=True)
    hub_b = Hub(tenant_id=1, name="Hub B", code="HUB-B", is_active=True)
    db.add_all([hub_a, hub_b])
    db.commit()
    db.refresh(hub_a)
    db.refresh(hub_b)

    hm_auth = make_user(role="hub_manager")
    hm = db.query(User).filter(User.id == hm_auth["user_id"]).first()
    hm.hub_id = hub_a.id
    db.commit()

    own_hub_shipment = _shipment(db, 1, hm.id, status="booked", hub_id=hub_a.id)
    other_hub_shipment = _shipment(db, 1, hm.id, status="booked", hub_id=hub_b.id)

    list_resp = client.get("/api/manifest/shipments", headers=hm_auth["headers"])
    assert list_resp.status_code == 200
    ids = [s["id"] for s in list_resp.json()["shipments"]]
    assert own_hub_shipment.id in ids
    assert other_hub_shipment.id not in ids

    dispatch_resp = client.post(
        "/api/manifest/dispatch",
        json={"shipment_ids": [other_hub_shipment.id], "carrier_code": "DHL"},
        headers=hm_auth["headers"],
    )
    assert dispatch_resp.status_code == 404, dispatch_resp.text
    db.refresh(other_hub_shipment)
    assert other_hub_shipment.status == "booked"


def test_pickup_executive_manifest_is_scoped_to_their_own_jobs(client, make_user, db, make_hub):
    hub = make_hub()
    pe_auth = make_user(role="pickup_executive")
    pe = db.query(User).filter(User.id == pe_auth["user_id"]).first()

    other_pe_auth = make_user(role="pickup_executive")
    other_pe = db.query(User).filter(User.id == other_pe_auth["user_id"]).first()

    own_job = _shipment(db, 1, pe.id, status="pickup_assigned", assigned_rider_id=pe.id, hub_id=hub.id)
    someone_elses_job = _shipment(db, 1, pe.id, status="pickup_assigned", assigned_rider_id=other_pe.id, hub_id=hub.id)

    list_resp = client.get(f"/api/manifest/shipments?hub_id={hub.id}", headers=pe_auth["headers"])
    assert list_resp.status_code == 200
    ids = [s["id"] for s in list_resp.json()["shipments"]]
    assert own_job.id in ids
    assert someone_elses_job.id not in ids

    dispatch_resp = client.post(
        "/api/manifest/dispatch",
        json={"shipment_ids": [someone_elses_job.id], "carrier_code": "DHL", "hub_id": hub.id},
        headers=pe_auth["headers"],
    )
    assert dispatch_resp.status_code == 404, dispatch_resp.text
