"""Customer Retention REST API (app/api/retention.py) — role gating,
settings authorization, and HTTP-level behavior. Service-level correctness
is covered by test_retention_service.py.
"""
import datetime
import random
import uuid

from app.models.user import User


def _phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def test_unauthenticated_cannot_list_assessments(client, db):
    resp = client.get("/api/retention/assessments")
    assert resp.status_code in (401, 403)


def test_operations_role_cannot_list_assessments(client, db, make_user):
    ops = make_user(role="operations")
    resp = client.get("/api/retention/assessments", headers=ops["headers"])
    assert resp.status_code == 403


def test_staff_can_run_scan_and_list_assessments(client, db, make_user):
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    tenant = uuid.uuid4().int % 100000 + 300000
    staff_row.tenant_id = tenant
    db.commit()

    from app.models.shipment import Shipment
    customer = make_user(role="customer", email=f"ret-api-{uuid.uuid4().hex[:8]}@example.com")
    customer_row = db.query(User).filter(User.id == customer["user_id"]).first()
    customer_row.tenant_id = tenant
    customer_row.phone = _phone()
    db.commit()

    now = datetime.datetime.utcnow()
    for days_ago in (100, 95):
        s = Shipment(
            tenant_id=tenant, booking_number=f"BK-RETAPI-{uuid.uuid4().hex[:8]}", customer_id=customer_row.id,
            sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
            receiver_address="A", receiver_country="United Kingdom", actual_weight=1.0,
            status="delivered", created_at=now - datetime.timedelta(days=days_ago), total_price=1000.0,
        )
        db.add(s)
    db.commit()

    scan = client.post("/api/retention/scan", headers=staff["headers"])
    assert scan.status_code == 200
    assert scan.json()["assessed"] == 1

    listing = client.get("/api/retention/assessments", headers=staff["headers"])
    assert listing.status_code == 200
    assert len(listing.json()) == 1


def test_get_settings_defaults_to_30_days(client, db, make_user):
    staff = make_user(role="marketing")
    resp = client.get("/api/retention/settings", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["inactivity_threshold_days"] == 30
    assert body["is_override"] is False


def test_marketing_role_cannot_change_settings(client, db, make_user):
    marketer = make_user(role="marketing")
    resp = client.patch("/api/retention/settings", json={"inactivity_threshold_days": 10}, headers=marketer["headers"])
    assert resp.status_code == 403


def test_admin_can_change_settings(client, db, make_user):
    admin = make_user(role="admin")
    resp = client.patch("/api/retention/settings", json={"inactivity_threshold_days": 14}, headers=admin["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["inactivity_threshold_days"] == 14
    assert body["is_override"] is True


def test_handoff_without_consent_returns_409(client, db, make_user):
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    tenant = uuid.uuid4().int % 100000 + 301000
    staff_row.tenant_id = tenant
    db.commit()

    from app.models.shipment import Shipment
    customer = make_user(role="customer", email=f"ret-api2-{uuid.uuid4().hex[:8]}@example.com")
    customer_row = db.query(User).filter(User.id == customer["user_id"]).first()
    customer_row.tenant_id = tenant
    customer_row.phone = _phone()
    db.commit()

    now = datetime.datetime.utcnow()
    for days_ago in (100, 95):
        s = Shipment(
            tenant_id=tenant, booking_number=f"BK-RETAPI2-{uuid.uuid4().hex[:8]}", customer_id=customer_row.id,
            sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
            receiver_address="A", receiver_country="United Kingdom", actual_weight=1.0,
            status="delivered", created_at=now - datetime.timedelta(days=days_ago), total_price=1000.0,
        )
        db.add(s)
    db.commit()

    client.post("/api/retention/scan", headers=staff["headers"])
    listing = client.get("/api/retention/assessments", headers=staff["headers"]).json()
    assessment_id = listing[0]["id"]

    resp = client.post(f"/api/retention/assessments/{assessment_id}/handoff", headers=staff["headers"])
    assert resp.status_code == 409
