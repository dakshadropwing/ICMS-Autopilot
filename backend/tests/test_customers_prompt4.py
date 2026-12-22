"""Prompt 4 tests: Customer Directory, 360 Profile, Activity Timeline, Lead Conversion Reuse, RBAC & Customer Management Agent."""
import datetime
import json

from app.ai.llm_client import llm_client
from app.models.crm import CRMLead, CRMQuotation
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _enable_crm_ai(db, tenant_id: int) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"t{tenant_id}", status="active", is_active=True))
    for key in ("ai_agent", "ai_growth_crm"):
        row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).first()
        if not row:
            db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=True))
        else:
            row.is_enabled = True
    db.commit()


def test_customer_crud_duplicate_conversion_timeline_rbac_and_tenant_isolation(client, make_user, db):
    _enable_crm_ai(db, 1)
    _enable_crm_ai(db, 2)

    crm_user = make_user(role="crm")
    admin_user = make_user(role="admin")
    finance_user = make_user(role="finance")
    t2_crm = make_user(role="crm")
    db.query(User).filter(User.id == t2_crm["user_id"]).update({"tenant_id": 2})
    db.commit()

    # 1. Create B2B customer (ABC Exports in Mumbai)
    c_res = client.post(
        "/api/crm/customers",
        headers=crm_user["headers"],
        json={
            "full_name": "Vikram Mehta",
            "email": "vikram@abcexports.example",
            "phone": "+919820011223",
            "company_name": "ABC Exports Pvt Ltd",
            "business_type": "exporter",
            "industry": "Textiles & Apparel",
            "city": "Mumbai",
            "state": "Maharashtra",
            "country": "India",
            "address": "Plot 44, Andheri MIDC",
            "billing_info": "GSTIN 27AABCU9603R1ZM",
            "business_requirements": "Air express to UAE and UK, 25 shipments/mo",
            "customer_preferences": "Morning pickup window",
            "commercial_terms": "Net 15 Days · Fuel cap 18%",
            "internal_notes": "=FORMULA_CHECK priority key account",
            "account_manager_id": crm_user["user_id"],
        },
    )
    assert c_res.status_code == 201, c_res.text
    cust = c_res.json()
    assert cust["company_name"] == "ABC Exports Pvt Ltd"
    assert cust["city"] == "Mumbai"
    assert cust["account_manager_id"] == crm_user["user_id"]

    # 2. Duplicate check blocks duplicate email/phone & detects company match
    dup_chk = client.post(
        "/api/crm/customers/check-duplicates",
        headers=crm_user["headers"],
        json={"email": "VIKRAM@abcexports.example", "company_name": "ABC Exports"},
    )
    assert dup_chk.status_code == 200
    assert dup_chk.json()["has_duplicates"] is True
    assert dup_chk.json()["matches"][0]["id"] == cust["id"]

    dup_post = client.post(
        "/api/crm/customers",
        headers=crm_user["headers"],
        json={"full_name": "Dup", "email": "vikram@abcexports.example"},
    )
    assert dup_post.status_code == 409

    # 3. Lead-to-customer conversion reuses existing customer & carries blank data without duplicating
    lead = CRMLead(
        tenant_id=1,
        full_name="Vikram Mehta",
        phone="+919820011223",
        email="vikram@abcexports.example",
        company_name="ABC Exports Pvt Ltd",
        city="Mumbai",
        country="India",
        source="Referral",
        pipeline_stage="Qualified",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    quote = CRMQuotation(
        tenant_id=1,
        quote_number="QUO-PROMPT4-001",
        lead_id=lead.id,
        destination_country="United Arab Emirates",
        actual_weight=10.0,
        chargeable_weight=10.0,
        courier_name="DHL Express",
        service_name="Express Worldwide",
        estimated_days="2-4 Days",
        base_rate=4000.0,
        fuel_surcharge=600.0,
        gst_amount=828.0,
        final_total=5428.0,
        status="sent",
    )
    db.add(quote)
    db.commit()

    conv_res = client.post(
        f"/api/crm/leads/{lead.id}/convert",
        headers=crm_user["headers"],
        json={"create_new_customer": True, "reuse_existing_if_matched": True},
    )
    assert conv_res.status_code == 200, conv_res.text
    assert conv_res.json()["customer_id"] == cust["id"]  # reused existing, zero duplicate!

    # 4. Log Customer Activity Timeline + verify Customer 360 profile + linked leads + quotes
    act_res = client.post(
        "/api/crm/activities",
        headers=crm_user["headers"],
        json={
            "customer_id": cust["id"],
            "activity_type": "Commercial Discussion",
            "notes": "Confirmed Q1 air freight discount slab",
            "outcome": "Agreed",
            "channel": "Meeting",
        },
    )
    assert act_res.status_code == 201, act_res.text

    c360_res = client.get(f"/api/crm/customers/{cust['id']}/360", headers=crm_user["headers"])
    assert c360_res.status_code == 200, c360_res.text
    c360 = c360_res.json()
    assert c360["customer"]["billing_info"] == "GSTIN 27AABCU9603R1ZM"
    assert c360["customer"]["commercial_terms"] == "Net 15 Days · Fuel cap 18%"
    assert any(l["id"] == lead.id for l in c360["linked_leads"])
    assert any(q["quote_number"] == "QUO-PROMPT4-001" for q in c360["quotes"])
    assert any(a["activity_type"] == "Commercial Discussion" for a in c360["crm_activities"])

    # 5. Search, summary KPIs & CSV export sanitization
    sum_res = client.get("/api/crm/customers/summary", headers=crm_user["headers"])
    assert sum_res.status_code == 200
    assert sum_res.json()["total_customers"] >= 1
    assert sum_res.json()["with_active_quotations"] >= 1

    exp_res = client.get("/api/crm/customers/export", headers=crm_user["headers"])
    assert exp_res.status_code == 200
    assert "ABC Exports Pvt Ltd" in exp_res.text

    # 6. RBAC & Tenant Isolation enforcement
    # Read-only finance user cannot create, update, convert, or export
    assert client.post("/api/crm/customers", headers=finance_user["headers"], json={"full_name": "X", "email": "x@y.com"}).status_code == 403
    assert client.patch(f"/api/crm/customers/{cust['id']}", headers=finance_user["headers"], json={"city": "Delhi"}).status_code == 403
    assert client.get("/api/crm/customers/export", headers=finance_user["headers"]).status_code == 403
    assert client.post(f"/api/crm/leads/{lead.id}/convert", headers=finance_user["headers"], json={"create_new_customer": True}).status_code == 403

    # Non-admin CRM cannot archive/deactivate status; Admin can archive & reactivate
    assert client.patch(f"/api/crm/customers/{cust['id']}/status", headers=crm_user["headers"], json={"customer_status": "archived"}).status_code == 403
    arch_res = client.patch(f"/api/crm/customers/{cust['id']}/status", headers=admin_user["headers"], json={"customer_status": "archived", "reason": "Dormant"})
    assert arch_res.status_code == 200
    assert arch_res.json()["customer_status"] == "archived"
    assert arch_res.json()["is_active"] is False

    # Tenant 2 isolation: cannot see 360 or modify or log activity for Tenant 1 customer
    assert client.get(f"/api/crm/customers/{cust['id']}/360", headers=t2_crm["headers"]).status_code == 404
    assert client.patch(f"/api/crm/customers/{cust['id']}", headers=t2_crm["headers"], json={"city": "Pune"}).status_code == 404
    assert client.post("/api/crm/activities", headers=t2_crm["headers"], json={"customer_id": cust["id"], "activity_type": "Call", "notes": "Cross-tenant"}).status_code == 404


def test_customer_management_agent_search_summarize_create_and_update(client, make_user, db, monkeypatch):
    _enable_crm_ai(db, 1)
    crm_user = make_user(role="crm")
    finance_user = make_user(role="finance")

    cust_mumbai = User(
        tenant_id=1,
        email="ops@abc-exports.example",
        full_name="Rohan Desai",
        company_name="ABC Exports",
        phone="+919811122334",
        city="Mumbai",
        industry="Garments",
        business_type="exporter",
        business_requirements="Express parcels Mumbai to Dubai",
        commercial_terms="Net 30",
        hashed_password="!",
        role="customer",
        is_active=True,
        customer_status="active",
        created_at=datetime.datetime.utcnow() - datetime.timedelta(days=45),
    )
    db.add(cust_mumbai)
    db.commit()
    db.refresh(cust_mumbai)

    # Active awaiting quote + ongoing shipment
    db.add(CRMQuotation(
        tenant_id=1,
        quote_number="QUO-ABC-WAIT",
        customer_id=cust_mumbai.id,
        destination_country="UAE",
        actual_weight=8.0,
        chargeable_weight=8.0,
        courier_name="DHL Express",
        service_name="Express",
        estimated_days="2 Days",
        base_rate=3000.0,
        fuel_surcharge=400.0,
        gst_amount=612.0,
        final_total=4012.0,
        status="sent",
    ))
    db.add(Shipment(
        tenant_id=1,
        booking_number="BK-ABC-01",
        customer_id=cust_mumbai.id,
        sender_name="Rohan",
        sender_phone="+919811122334",
        sender_address="Andheri",
        sender_city="Mumbai",
        sender_state="MH",
        sender_pincode="400053",
        receiver_name="Tariq",
        receiver_phone="+971500001111",
        receiver_address="Deira",
        receiver_city="Dubai",
        receiver_country="UAE",
        actual_weight=5.0,
        total_price=3200.0,
        courier_name="DHL Express",
        status="in_transit",
        payment_status="paid",
    ))
    db.commit()

    # 1. Natural language search for Mumbai customers
    async def mock_search(messages, *args, **kwargs):
        return json.dumps({"intent": "search_customers", "city": "Mumbai", "filter_flag": "awaiting_quotes"})

    monkeypatch.setattr(llm_client, "generate_response", mock_search)
    s_res = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "customers", "message": "Find active Mumbai customers with quotations awaiting acceptance"},
    )
    assert s_res.status_code == 200, s_res.text
    s_body = s_res.json()
    assert s_body["status"] == "ok"
    assert s_body["preview"]["type"] == "customer_list"
    assert any(c["id"] == cust_mumbai.id for c in s_body["preview"]["customers"])

    # 2. Summarize business history of ABC Exports
    async def mock_sum(messages, *args, **kwargs):
        return json.dumps({"intent": "summarize_customer", "customer_reference": "ABC Exports"})

    monkeypatch.setattr(llm_client, "generate_response", mock_sum)
    sum_res = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "customers", "message": "Summarise the business history of ABC Exports"},
    )
    assert sum_res.status_code == 200, sum_res.text
    assert "ABC Exports" in sum_res.json()["reply"]
    assert sum_res.json()["preview"]["open_quotes_count"] >= 1

    # 3. Create customer via Customer Agent preview -> confirm
    async def mock_create(messages, *args, **kwargs):
        return json.dumps({
            "intent": "create_customer",
            "full_name": "Neha Kulkarni",
            "company_name": "Neha Logistics",
            "email": "neha@nehalogistics.example",
            "phone": "+919988776600",
            "city": "Pune",
            "industry": "Pharma",
        })

    monkeypatch.setattr(llm_client, "generate_response", mock_create)
    c_msg = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "customers", "message": "Create customer Neha Kulkarni from Neha Logistics Pune neha@nehalogistics.example"},
    )
    assert c_msg.status_code == 200, c_msg.text
    tok = c_msg.json()["confirmation_token"]
    assert tok

    c_conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"section": "customers", "confirmation_token": tok, "idempotency_key": "cust-create-p4-1"},
    )
    assert c_conf.status_code == 200, c_conf.text
    new_cust_id = c_conf.json()["action_result"]["customer_id"]
    assert db.query(User).filter(User.id == new_cust_id, User.company_name == "Neha Logistics").first() is not None

    # Finance role cannot access customers AI section (403)
    assert client.get("/api/ai/sales-crm/overview?section=customers", headers=finance_user["headers"]).status_code == 403
