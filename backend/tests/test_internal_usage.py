import datetime

from app.core.config import settings
from app.models.shipment import Shipment
from app.models.user import User


def _hdr():
    return {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}


def _shipment(client, headers):
    res = client.post("/api/shipments", json={
        "sender_name": "Test Sender", "sender_phone": "+919876543210",
        "sender_address": "101 High Street", "sender_city": "Mumbai",
        "sender_state": "MH", "sender_pincode": "400001",
        "receiver_name": "Test Receiver", "receiver_phone": "+12125550199",
        "receiver_address": "456 Broadway Ave", "receiver_city": "New York",
        "receiver_state": "NY", "receiver_pincode": "10001", "receiver_country": "US",
        "box_count": 1, "actual_weight": 2.0, "is_documents": False,
        "declared_value": 5000,
    }, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_monthly_usage_counts_real_shipments_and_people(client, make_user, db):
    cust = make_user(role="customer", email="use_cust@tenant5.com")
    staff = make_user(role="operations", email="use_staff@tenant5.com")
    db.query(User).filter(User.id.in_([cust["user_id"], staff["user_id"]])).update({"tenant_id": 5}, synchronize_session=False)
    db.commit()
    before = client.get("/internal/usage/monthly", params={"month": datetime.datetime.utcnow().strftime("%Y-%m"), "tenant_ids": "5"}, headers=_hdr()).json()["5"]

    sids = [_shipment(client, cust["headers"]) for _ in range(3)]
    db.query(Shipment).filter(Shipment.id.in_(sids)).update({"tenant_id": 5}, synchronize_session=False)
    db.commit()

    month = datetime.datetime.utcnow().strftime("%Y-%m")
    now = client.get("/internal/usage/monthly", params={"month": month, "tenant_ids": "5,6"}, headers=_hdr()).json()
    assert now["5"]["shipments"] == before["shipments"] + 3
    assert now["5"]["customers"] >= 1 and now["5"]["users"] >= 1
    assert now["5"]["shipments_total"] >= now["5"]["shipments"]
    assert now["6"] == {"shipments": 0, "shipments_total": 0, "customers": 0, "users": 0}


def test_past_month_does_not_count_new_shipments(client, make_user, db):
    cust = make_user(role="customer", email="use_old@tenant7.com")
    db.query(User).filter(User.id == cust["user_id"]).update({"tenant_id": 7})
    db.commit()
    sid = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == sid).update({"tenant_id": 7})
    db.commit()
    last = (datetime.datetime.utcnow().replace(day=1) - datetime.timedelta(days=1)).strftime("%Y-%m")
    r = client.get("/internal/usage/monthly", params={"month": last, "tenant_ids": "7"}, headers=_hdr()).json()
    assert r["7"]["shipments"] == 0


def test_usage_endpoint_validates_input_and_requires_the_secret(client):
    assert client.get("/internal/usage/monthly", params={"month": "2026-10", "tenant_ids": "1"}).status_code == 404  # hidden without the secret
    assert client.get("/internal/usage/monthly", params={"month": "October", "tenant_ids": "1"}, headers=_hdr()).status_code == 422
    assert client.get("/internal/usage/monthly", params={"month": "2026-10", "tenant_ids": "x"}, headers=_hdr()).status_code == 422
