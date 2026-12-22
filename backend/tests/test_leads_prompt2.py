"""Prompt 2 tests: Lead CRUD, duplicate detection, assignment, pipeline stages, Lead Agent, RBAC & tenant isolation."""
import datetime
import json

from app.ai.llm_client import llm_client
from app.models.audit_log import AuditLog
from app.models.crm import CRMActivity, CRMFollowUp, CRMLead
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _enable_ai(db, tenant_id: int) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"t{tenant_id}", status="active", is_active=True))
    for key in ("ai_agent", "ai_growth_crm"):
        row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).first()
        if not row:
            db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=True))
        else:
            row.is_enabled = True
    db.commit()


def test_lead_creation_duplicate_check_and_assignment_tenant_isolation(client, make_user, db):
    _enable_ai(db, 1)
    _enable_ai(db, 2)
    crm_user = make_user(role="crm")
    other_staff = make_user(role="marketing")
    tenant2_user = make_user(role="crm")
    t2_row = db.query(User).filter(User.id == tenant2_user["user_id"]).first()
    t2_row.tenant_id = 2
    db.commit()

    next_fu = (datetime.datetime.utcnow() + datetime.timedelta(days=2)).replace(microsecond=0).isoformat()
    res = client.post(
        "/api/crm/leads",
        headers=crm_user["headers"],
        json={
            "full_name": "Vikram Mehta",
            "phone": "9820119901",
            "email": "vikram@abcexports.in",
            "company_name": "ABC Exports",
            "city": "Mumbai",
            "origin_country": "India",
            "destination_country": "UAE",
            "preferred_destination_countries": "Dubai, UAE",
            "preferred_service": "Air Express",
            "business_type": "exporter",
            "expected_monthly_shipments": 20,
            "estimated_monthly_value": 45000,
            "priority": "high",
            "assigned_user_id": other_staff["user_id"],
            "next_follow_up_at": next_fu,
            "reject_duplicates": True,
        },
    )
    assert res.status_code == 201, res.text
    lead = res.json()
    lead_id = lead["id"]
    assert lead["destination_country"] == "UAE"
    assert lead["assigned_user_id"] == other_staff["user_id"]

    # Auto-created initial follow-up
    fu_count = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == 1, CRMFollowUp.lead_id == lead_id).count()
    assert fu_count == 1

    # Duplicate check matches normalized phone / email / company within tenant 1
    dup = client.post(
        "/api/crm/leads/check-duplicates",
        headers=crm_user["headers"],
        json={"phone": "+91 98201 19901", "company_name": "abc exports"},
    )
    assert dup.status_code == 200
    assert dup.json()["has_duplicates"] is True
    assert dup.json()["matches"][0]["id"] == lead_id

    # Reject duplicates=True blocks duplicate create with 409
    dup_create = client.post(
        "/api/crm/leads",
        headers=crm_user["headers"],
        json={"full_name": "Vikram 2", "phone": "9820119901", "reject_duplicates": True},
    )
    assert dup_create.status_code == 409

    # Tenant 2 sees 0 duplicates for tenant 1's contact
    t2_dup = client.post(
        "/api/crm/leads/check-duplicates",
        headers=tenant2_user["headers"],
        json={"phone": "+919820119901", "email": "vikram@abcexports.in"},
    )
    assert t2_dup.status_code == 200
    assert t2_dup.json()["has_duplicates"] is False

    # Re-assign inside tenant succeeds & logs activity; cross-tenant assignee fails 400
    assign_ok = client.patch(
        f"/api/crm/leads/{lead_id}/assign",
        headers=crm_user["headers"],
        json={"assigned_user_id": crm_user["user_id"], "notes": "Mumbai export lane owner"},
    )
    assert assign_ok.status_code == 200
    assert assign_ok.json()["assigned_user_id"] == crm_user["user_id"]

    assign_cross = client.patch(
        f"/api/crm/leads/{lead_id}/assign",
        headers=crm_user["headers"],
        json={"assigned_user_id": tenant2_user["user_id"]},
    )
    assert assign_cross.status_code == 400


def test_pipeline_stages_proposal_required_and_health_breakdowns(client, make_user, db):
    _enable_ai(db, 1)
    crm_user = make_user(role="crm")

    r = client.post(
        "/api/crm/leads",
        headers=crm_user["headers"],
        json={
            "full_name": "Stage Flow Co",
            "phone": "9811229902",
            "priority": "urgent",
            "expected_monthly_shipments": 30,
            "estimated_monthly_value": 90000,
        },
    )
    assert r.status_code == 201
    lead_id = r.json()["id"]

    # Transition to Proposal Required and then Converted
    s1 = client.patch(f"/api/crm/leads/{lead_id}/stage", headers=crm_user["headers"], json={"pipeline_stage": "Proposal Required"})
    assert s1.status_code == 200
    assert s1.json()["pipeline_stage"] == "Proposal Required"

    bad = client.patch(f"/api/crm/leads/{lead_id}/stage", headers=crm_user["headers"], json={"pipeline_stage": "InvalidStage"})
    assert bad.status_code == 400

    health = client.get("/api/crm/pipeline/health?stuck_days=7", headers=crm_user["headers"])
    assert health.status_code == 200
    body = health.json()
    assert body["stage_summary"]["proposal_required"] >= 1
    assert body["leads_by_priority"]["urgent"] >= 1
    assert isinstance(body["leads_by_assignee"], list)
    assert isinstance(body["recent_updated_leads"], list)

    s2 = client.patch(f"/api/crm/leads/{lead_id}/stage", headers=crm_user["headers"], json={"pipeline_stage": "Converted"})
    assert s2.status_code == 200
    assert s2.json()["status"] == "converted"
    assert db.query(AuditLog).filter(AuditLog.action == "crm.lead.stage_change").count() >= 2


def test_lead_agent_multiturn_create_update_summarize_and_rbac(client, make_user, db, monkeypatch):
    _enable_ai(db, 1)
    crm_user = make_user(role="crm")
    cust_user = make_user(role="customer")

    responses = [
        # Turn 1: partial extraction -> missing contact name & phone
        json.dumps({
            "intent": "create_lead",
            "company_name": "ABC Exports",
            "city": "Mumbai",
            "preferred_destination_countries": "Dubai, UAE",
            "expected_monthly_shipments": 20,
            "preferred_service": "Air Express",
        }),
        # Turn 2: contact name & phone -> complete preview with confirm token
        json.dumps({
            "intent": "create_lead",
            "full_name": "Rajesh Sharma",
            "phone": "9876549903",
            "email": "rajesh@abcexports-demo.in",
        }),
        # Turn 3: summarize lead
        json.dumps({
            "intent": "summarize_lead",
            "lead_reference": "Rajesh Sharma",
        }),
        # Turn 4: update lead priority + notes
        json.dumps({
            "intent": "update_lead",
            "lead_reference": "Rajesh Sharma",
            "priority": "urgent",
            "notes": "Urgent Q1 apparel lane quote needed",
        }),
    ]

    async def fake_llm(messages, *args, **kwargs):
        return responses.pop(0)

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    # Customer cannot invoke CRM Lead Agent
    forbidden = client.post(
        "/api/ai/sales-crm/message",
        headers=cust_user["headers"],
        json={"section": "leads", "message": "Add ABC Exports"},
    )
    assert forbidden.status_code == 403

    # Turn 1
    m1 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={
            "section": "leads",
            "session_id": "lead_mt_1",
            "message": "Add ABC Exports from Mumbai. Regular shipments to Dubai, 20 per month.",
        },
    )
    assert m1.status_code == 200
    d1 = m1.json()
    assert d1["status"] == "needs_more_info"
    assert set(d1["missing_fields"]) == {"full_name", "phone"}
    assert d1["preview"]["recommended_priority"] == "high"
    assert d1["preview"]["recommended_assignee"] is not None

    # Turn 2
    m2 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "leads", "session_id": "lead_mt_1", "message": "Contact Rajesh Sharma +91 9876549903"},
    )
    assert m2.status_code == 200
    d2 = m2.json()
    assert d2["status"] == "needs_confirmation"
    assert d2["preview"]["company_name"] == "ABC Exports"
    assert d2["preview"]["expected_monthly_shipments"] == 20

    # Confirm create
    c1 = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"confirmation_token": d2["confirmation_token"], "section": "leads"},
    )
    assert c1.status_code == 200
    created_id = c1.json()["action_result"]["lead_id"]

    # Summarize
    s1 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "leads", "session_id": "lead_mt_2", "message": "Summarize Rajesh Sharma"},
    )
    assert s1.status_code == 200
    assert s1.json()["preview"]["type"] == "lead_summary"
    assert s1.json()["preview"]["lead_id"] == created_id

    # Update preview + confirm
    u1 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "leads", "session_id": "lead_mt_3", "message": "Update Rajesh Sharma priority to urgent"},
    )
    assert u1.status_code == 200
    assert u1.json()["status"] == "needs_confirmation"
    u_conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"confirmation_token": u1.json()["confirmation_token"], "section": "leads"},
    )
    assert u_conf.status_code == 200
    refreshed = db.query(CRMLead).filter(CRMLead.id == created_id).first()
    assert refreshed.priority == "urgent"
    assert db.query(CRMActivity).filter(CRMActivity.lead_id == created_id, CRMActivity.activity_type == "Lead Updated").count() >= 1
