import pytest
from app.models.tenant import Tenant
from app.models.user import User

def test_multi_tenant_isolation(client, make_user, db):
    # Ensure Tenant 1 and Tenant 2 exist
    t1 = db.query(Tenant).filter(Tenant.id == 1).first()
    if not t1:
        t1 = Tenant(id=1, company_name="Tenant One", slug="tenant-1", status="active", is_active=True)
        db.add(t1)
    
    t2 = db.query(Tenant).filter(Tenant.id == 2).first()
    if not t2:
        t2 = Tenant(id=2, company_name="Tenant Two", slug="tenant-2", status="active", is_active=True)
        db.add(t2)
    db.commit()

    # User 1 belongs to Tenant 1 (operations role)
    u1_auth = make_user(role="operations", email="ops1@tenant1.com")
    u1 = db.query(User).filter(User.id == u1_auth["user_id"]).first()
    u1.tenant_id = 1
    db.commit()

    # User 2 belongs to Tenant 2 (operations role)
    u2_auth = make_user(role="operations", email="ops2@tenant2.com")
    u2 = db.query(User).filter(User.id == u2_auth["user_id"]).first()
    u2.tenant_id = 2
    db.commit()

    # 1. Tenant 1 creates a Lead
    r1 = client.post("/api/crm/leads", json={
        "full_name": "Confidential Lead T1",
        "phone": "+919999911111",
        "company_name": "Tenant 1 Enterprise Corp",
    }, headers=u1_auth["headers"])
    assert r1.status_code == 201
    lead_t1_id = r1.json()["id"]

    # 2. Tenant 2 creates a Lead
    r2 = client.post("/api/crm/leads", json={
        "full_name": "Confidential Lead T2",
        "phone": "+918888822222",
        "company_name": "Tenant 2 Global Inc",
    }, headers=u2_auth["headers"])
    assert r2.status_code == 201
    lead_t2_id = r2.json()["id"]

    # 3. Tenant 1 lists leads: MUST NOT see Tenant 2's lead!
    res1 = client.get("/api/crm/leads", headers=u1_auth["headers"])
    assert res1.status_code == 200
    t1_leads = res1.json()
    t1_ids = [l["id"] for l in t1_leads]
    assert lead_t1_id in t1_ids
    assert lead_t2_id not in t1_ids

    # 4. Tenant 2 lists leads: MUST NOT see Tenant 1's lead!
    res2 = client.get("/api/crm/leads", headers=u2_auth["headers"])
    assert res2.status_code == 200
    t2_leads = res2.json()
    t2_ids = [l["id"] for l in t2_leads]
    assert lead_t2_id in t2_ids
    assert lead_t1_id not in t2_ids

    # 5. Tenant 2 tries to GET Tenant 1's lead by ID: MUST return 404 (or 403)
    res_cross = client.get(f"/api/crm/leads/{lead_t1_id}", headers=u2_auth["headers"])
    assert res_cross.status_code == 404


def test_shipment_tenant_isolation(client, make_user, db):
    # User 1 (Admin) - Tenant 1
    u1_auth = make_user(role="admin", email="admin1@tenant1.com")
    u1 = db.query(User).filter(User.id == u1_auth["user_id"]).first()
    u1.tenant_id = 1
    db.commit()

    # User 2 (Admin) - Tenant 2
    u2_auth = make_user(role="admin", email="admin2@tenant2.com")
    u2 = db.query(User).filter(User.id == u2_auth["user_id"]).first()
    u2.tenant_id = 2
    db.commit()

    # Create shipment via Customer belonging to Tenant 1
    c1_auth = make_user(role="customer", email="cust1@tenant1.com")
    c1 = db.query(User).filter(User.id == c1_auth["user_id"]).first()
    c1.tenant_id = 1
    db.commit()

    r1 = client.post("/api/shipments", json={
        "sender_name": "T1 Sender",
        "sender_phone": "111",
        "sender_address": "Addr 1",
        "sender_city": "City 1",
        "receiver_name": "T1 Recv",
        "receiver_phone": "222",
        "receiver_address": "Addr 2",
        "receiver_city": "City 2",
        "receiver_country": "IN",
        "box_count": 1,
        "actual_weight": 2.5,
        "is_documents": False,
        "declared_value": 100,
        "courier_name": "TestCourier",
    }, headers=c1_auth["headers"])
    assert r1.status_code == 201
    s1_id = r1.json()["id"]

    # Create shipment via Customer belonging to Tenant 2
    c2_auth = make_user(role="customer", email="cust2@tenant2.com")
    c2 = db.query(User).filter(User.id == c2_auth["user_id"]).first()
    c2.tenant_id = 2
    db.commit()

    r2 = client.post("/api/shipments", json={
        "sender_name": "T2 Sender",
        "sender_phone": "333",
        "sender_address": "Addr 3",
        "sender_city": "City 3",
        "receiver_name": "T2 Recv",
        "receiver_phone": "444",
        "receiver_address": "Addr 4",
        "receiver_city": "City 4",
        "receiver_country": "US",
        "box_count": 1,
        "actual_weight": 5.0,
        "is_documents": False,
        "declared_value": 200,
        "courier_name": "TestCourier",
    }, headers=c2_auth["headers"])
    assert r2.status_code == 201
    s2_id = r2.json()["id"]

    # Admin 1 lists shipments
    res1 = client.get("/api/admin/shipments", headers=u1_auth["headers"])
    assert res1.status_code == 200
    t1_s_ids = [s["id"] for s in res1.json()]
    assert s1_id in t1_s_ids
    assert s2_id not in t1_s_ids

    # Admin 2 lists shipments
    res2 = client.get("/api/admin/shipments", headers=u2_auth["headers"])
    assert res2.status_code == 200
    t2_s_ids = [s["id"] for s in res2.json()]
    assert s2_id in t2_s_ids
    assert s1_id not in t2_s_ids

    # Operations endpoint cross-tenant test
    u1_ops = make_user(role="operations", email="ops1_b@tenant1.com")
    db.query(User).filter(User.id == u1_ops["user_id"]).update({"tenant_id": 1})
    db.commit()

    res_ops_cross = client.get(f"/api/operations/shipments/{s2_id}", headers=u1_ops["headers"])
    assert res_ops_cross.status_code == 404
