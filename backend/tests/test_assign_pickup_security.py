import uuid
from app.models.tenant import Tenant
from app.models.user import User
from app.models.shipment import Shipment


def _make_shipment(db, tenant_id, customer_id, status="booked"):
    shipment = Shipment(
        tenant_id=tenant_id, booking_number=f"POC-{uuid.uuid4().hex[:8]}", customer_id=customer_id,
        sender_name="Sender", sender_address="123 Anna Salai", sender_city="Chennai", sender_pincode="600002",
        receiver_name="Receiver", receiver_address="10 Downing St", receiver_city="London", receiver_country="United Kingdom",
        actual_weight=1.0, status=status, payment_mode="pay_on_pickup",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)
    return shipment


def _foreign_customer(db, make_user, tenant_id=2):
    t2 = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t2:
        t2 = Tenant(id=tenant_id, company_name="Tenant Two", slug=f"tenant-{tenant_id}-poc", status="active", is_active=True)
        db.add(t2)
        db.commit()
    auth = make_user(role=None, email=f"poc-cust-{uuid.uuid4().hex[:8]}@uniex.in")
    user = db.query(User).filter(User.id == auth["user_id"]).first()
    user.tenant_id = tenant_id
    user.role = "customer"
    db.commit()
    db.refresh(user)
    return user


def test_assign_pickup_rejects_cross_tenant_and_non_rider_targets(client, make_user, db):
    ops = make_user(role="operations")
    ops_user = db.query(User).filter(User.id == ops["user_id"]).first()
    ops_user.tenant_id = 1
    db.commit()

    foreign_customer = _foreign_customer(db, make_user)
    shipment = _make_shipment(db, tenant_id=1, customer_id=ops_user.id)

    resp = client.patch(
        f"/api/admin/shipments/{shipment.id}/assign-pickup",
        json={"rider_id": foreign_customer.id, "slot": "Morning"},
        headers=ops["headers"],
    )
    assert resp.status_code == 404, resp.text
    db.refresh(shipment)
    assert shipment.assigned_rider_id != foreign_customer.id
    assert shipment.status == "booked"


def test_assign_delivery_rejects_cross_tenant_and_non_rider_targets(client, make_user, db):
    ops = make_user(role="operations")
    ops_user = db.query(User).filter(User.id == ops["user_id"]).first()
    ops_user.tenant_id = 1
    db.commit()

    foreign_customer = _foreign_customer(db, make_user)
    shipment = _make_shipment(db, tenant_id=1, customer_id=ops_user.id, status="out_for_delivery")

    resp = client.patch(
        f"/api/admin/shipments/{shipment.id}/assign-delivery",
        json={"rider_id": foreign_customer.id},
        headers=ops["headers"],
    )
    assert resp.status_code == 404, resp.text
    db.refresh(shipment)
    assert shipment.assigned_rider_id != foreign_customer.id


def test_assign_pickup_still_works_for_a_legitimate_same_tenant_driver(client, make_user, db):
    ops = make_user(role="operations")
    ops_user = db.query(User).filter(User.id == ops["user_id"]).first()
    ops_user.tenant_id = 1
    db.commit()

    driver = make_user(role="driver")
    driver_user = db.query(User).filter(User.id == driver["user_id"]).first()
    driver_user.tenant_id = 1
    db.commit()

    shipment = _make_shipment(db, tenant_id=1, customer_id=ops_user.id)

    resp = client.patch(
        f"/api/admin/shipments/{shipment.id}/assign-pickup",
        json={"rider_id": driver_user.id, "slot": "Morning"},
        headers=ops["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["assigned_rider_id"] == driver_user.id
