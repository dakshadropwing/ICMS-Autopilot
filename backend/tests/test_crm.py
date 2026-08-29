import pytest
from app.models.tenant import Tenant

def test_crm_leads_lifecycle(client, make_user, db):
    # Ensure tenant 1 exists in test db
    t = db.query(Tenant).filter(Tenant.id == 1).first()
    if not t:
        t = Tenant(id=1, company_name="UniEx Test", slug="uniex-test", status="active", is_active=True)
        db.add(t)
        db.commit()

    admin = make_user(role="superadmin")
    
    # 1. Create Lead
    lead_payload = {
        "full_name": "Ramesh Patel",
        "phone": "+919876543210",
        "email": "ramesh@pateltextiles.com",
        "company_name": "Patel Textiles LLP",
        "source": "Website",
        "expected_monthly_shipments": 25,
        "estimated_monthly_value": 50000.0,
        "notes": "Interested in shipping garments to US and UK",
    }
    r = client.post("/api/crm/leads", json=lead_payload, headers=admin["headers"])
    assert r.status_code == 201, r.text
    lead = r.json()
    assert lead["full_name"] == "Ramesh Patel"
    assert lead["pipeline_stage"] == "New"
    assert lead["lead_score"] > 0
    lead_id = lead["id"]

    # 2. Get Lead Detail
    r = client.get(f"/api/crm/leads/{lead_id}", headers=admin["headers"])
    assert r.status_code == 200
    assert r.json()["id"] == lead_id

    # 3. Update Pipeline Stage
    r = client.patch(
        f"/api/crm/leads/{lead_id}/stage",
        json={"pipeline_stage": "Qualified", "notes": "Verified export IEC and volume"},
        headers=admin["headers"]
    )
    assert r.status_code == 200
    assert r.json()["pipeline_stage"] == "Qualified"

    # 4. Schedule Follow-up
    f_payload = {
        "lead_id": lead_id,
        "title": "Call to discuss discount on 50kg+ shipments",
        "type": "Call",
        "due_date": "2026-09-01T10:00:00",
        "priority": "high",
    }
    r = client.post("/api/crm/followups", json=f_payload, headers=admin["headers"])
    assert r.status_code == 201
    f_id = r.json()["id"]

    # 5. Complete Follow-up
    r = client.patch(
        f"/api/crm/followups/{f_id}",
        json={"status": "completed", "outcome": "Agreed on 10% volume discount."},
        headers=admin["headers"]
    )
    assert r.status_code == 200
    assert r.json()["status"] == "completed"

    # 6. Check Pipeline Kanban
    r = client.get("/api/crm/pipeline", headers=admin["headers"])
    assert r.status_code == 200
    kanban = r.json()
    assert "Qualified" in kanban
    assert any(item["id"] == lead_id for item in kanban["Qualified"]["leads"])

    # 7. Convert Lead to Customer
    r = client.post(
        f"/api/crm/leads/{lead_id}/convert",
        json={"create_new_customer": True, "customer_name": "Ramesh Patel"},
        headers=admin["headers"]
    )
    assert r.status_code == 200
    res = r.json()
    assert res["success"] is True
    customer_id = res["customer_id"]

    # 8. Customer 360 View
    r = client.get(f"/api/crm/customers/{customer_id}/360", headers=admin["headers"])
    assert r.status_code == 200
    c360 = r.json()
    assert c360["customer"]["id"] == customer_id
    assert len(c360["crm_activities"]) > 0

    # 9. CRM Dashboard stats
    r = client.get("/api/crm/dashboard", headers=admin["headers"])
    assert r.status_code == 200
    dash = r.json()
    assert dash["total_leads"] >= 1
