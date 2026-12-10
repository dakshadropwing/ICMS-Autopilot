"""Phase 2 tests: 15-plugin ICMS AUTOPILOT catalog, AI parent-child cascading, toggle guards & ZPL branding."""
import uuid
import pytest
from fastapi import HTTPException

from app.core.feature_flags import clear_global_ai_override, set_global_ai_enabled
from app.core.security import get_password_hash
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.shipment import Shipment
from app.models.user import User


def _seed_tenant_admin(db):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"P2 Plan {tag}",
        code=f"p2-{tag}",
        price_monthly=1999.0,
        price_annual=19990.0,
        features='{"operations": true, "tracking": true}',
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        company_name=f"Autopilot Cargo {tag}",
        slug=f"p2-{tag}",
        plan_id=plan.id,
        status="active",
        is_active=True,
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    sub = TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, status="active")
    admin = User(
        tenant_id=tenant.id,
        email=f"p2-admin-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="P2 Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add_all([sub, admin])
    db.commit()
    db.refresh(admin)

    r = None
    return tenant, plan, sub, admin


def _headers(client, email, tenant_id):
    res = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}", "X-Tenant-ID": str(tenant_id)}


def test_plugins_catalog_hierarchy_and_kill_switch(client, db, monkeypatch):
    monkeypatch.delenv("AI_PILOT_TENANT_IDS", raising=False)
    clear_global_ai_override()
    tenant, plan, sub, admin = _seed_tenant_admin(db)
    try:
        h = _headers(client, admin.email, tenant.id)

        # 1. All 15 modules visible; AI & Automation disabled by default
        res = client.get("/api/tenant/plugins", headers=h)
        assert res.status_code == 200, res.text
        items = {p["key"]: p for p in res.json()}
        assert len(items) == 15
        assert items["ai_agent"]["is_enabled"] is False
        assert items["ai_command_center"]["is_enabled"] is False
        assert items["ai_command_center"]["blocked_reason"] == "PARENT_DISABLED:ai_agent"
        assert items["automation_workflows"]["is_enabled"] is False

        # 2. Cannot enable AI child while AI-CORE is OFF
        blocked_child = client.post(
            "/api/tenant/plugins/ai_command_center/toggle",
            json={"enabled": True},
            headers=h,
        )
        assert blocked_child.status_code == 403
        assert "PARENT_DISABLED" in blocked_child.text

        # 3. Toggle AI-CORE ON -> parent + all 6 children become active immediately
        on_core = client.post("/api/tenant/plugins/ai_agent/toggle", json={"enabled": True}, headers=h)
        assert on_core.status_code == 200, on_core.text
        items_on = {p["key"]: p for p in client.get("/api/tenant/plugins", headers=h).json()}
        assert items_on["ai_agent"]["is_enabled"] is True
        for child in (
            "ai_command_center",
            "ai_customer_concierge",
            "ai_ops_copilot",
            "ai_finance_copilot",
            "ai_growth_crm",
            "ai_document_rag",
        ):
            assert items_on[child]["is_enabled"] is True
            assert items_on[child]["blocked_reason"] is None

        # Billing calculation excludes ₹0 bundled sub-modules
        addon_spend = sum(p["price_monthly"] for p in items_on.values() if p["is_enabled"] and p["is_addon"])
        assert addon_spend == 4999.0

        # 4. Toggle single AI child OFF & AUTO-FLOW ON -> independent control
        off_fin = client.post("/api/tenant/plugins/ai_finance_copilot/toggle", json={"enabled": False}, headers=h)
        assert off_fin.status_code == 200
        on_auto = client.post("/api/tenant/plugins/automation_workflows/toggle", json={"enabled": True}, headers=h)
        assert on_auto.status_code == 200

        items_mix = {p["key"]: p for p in client.get("/api/tenant/plugins", headers=h).json()}
        assert items_mix["ai_finance_copilot"]["is_enabled"] is False
        assert items_mix["ai_command_center"]["is_enabled"] is True
        assert items_mix["automation_workflows"]["is_enabled"] is True
        addon_spend_mix = sum(p["price_monthly"] for p in items_mix.values() if p["is_enabled"] and p["is_addon"])
        assert addon_spend_mix == 4999.0 + 1999.0

        # 5. Global AI kill-switch locks all AI modules in /plugins/ and blocks enabling
        set_global_ai_enabled(False)
        items_killed = {p["key"]: p for p in client.get("/api/tenant/plugins", headers=h).json()}
        assert items_killed["ai_agent"]["is_enabled"] is False
        assert items_killed["ai_agent"]["blocked_reason"] == "AI_DISABLED_GLOBAL"
        assert items_killed["ai_command_center"]["is_enabled"] is False
        # AUTO-FLOW remains active when only LLM AI kill-switch is engaged
        assert items_killed["automation_workflows"]["is_enabled"] is True

        blocked_global = client.post("/api/tenant/plugins/ai_agent/toggle", json={"enabled": True}, headers=h)
        assert blocked_global.status_code == 403
        assert "AI_DISABLED_GLOBAL" in blocked_global.text
    finally:
        clear_global_ai_override()
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(admin)
        db.delete(sub)
        db.delete(tenant)
        db.delete(plan)
        db.commit()


def test_zpl_label_uses_icms_autopilot_branding(client, db):
    tenant, plan, sub, admin = _seed_tenant_admin(db)
    s = Shipment(
        tenant_id=tenant.id,
        customer_id=admin.id,
        awb_number=f"AWBP2{uuid.uuid4().hex[:6]}",
        booking_number=f"BKGP2{uuid.uuid4().hex[:6]}",
        sender_name="Sender Co",
        receiver_name="Receiver Co",
        receiver_city="London",
        receiver_country="UK",
        actual_weight=1.0,
        chargeable_weight=1.0,
        status="booked",
    )
    db.add(s)
    db.commit()
    try:
        h = _headers(client, admin.email, tenant.id)
        client.post("/api/tenant/plugins/direct_thermal/toggle", json={"enabled": True}, headers=h)
        res = client.get(f"/api/shipments/{s.id}/thermal-zpl", headers=h)
        assert res.status_code == 200
        assert "UNIEX EXPRESS - ICMS AUTOPILOT" in res.text
        assert "ICMS STANDARD" not in res.text
    finally:
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(s)
        db.delete(admin)
        db.delete(sub)
        db.delete(tenant)
        db.delete(plan)
        db.commit()
