"""Phase 4 End-to-End Verification Suite for ICMS AUTOPILOT Plugins, AI Agents & Automations."""
import asyncio
import uuid
from unittest.mock import MagicMock, patch

from app.ai.automation.engine import AutomationEngine
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.triggers import create_shipment_created_event
from app.ai.automation.workflows import register_all_standard_workflows
from app.core.feature_flags import clear_global_ai_override
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User
from app.models.webhook import WebhookSubscription
from app.services.notification_service import send_twilio_whatsapp
from app.services.webhook_service import dispatch_webhook_event


def _seed_e2e_org(db):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"E2E Plan {tag}",
        code=f"e2e-{tag}",
        price_monthly=2999.0,
        price_annual=29990.0,
        features='{"operations": true, "tracking": true, "crm": true, "invoices": true}',
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        company_name=f"E2E Autopilot {tag}",
        slug=f"e2e-{tag}",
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
        email=f"e2e-admin-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="E2E Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    customer = User(
        tenant_id=tenant.id,
        email=f"e2e-cust-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="E2E Customer",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    hub = Hub(tenant_id=tenant.id, name=f"E2E Hub {tag}", code=f"HUB{tag[:4].upper()}", is_active=True)
    db.add_all([sub, admin, customer, hub])
    db.commit()
    db.refresh(admin)
    db.refresh(customer)
    db.refresh(hub)

    shipment = Shipment(
        tenant_id=tenant.id,
        customer_id=customer.id,
        awb_number=f"E2EAWB{tag[:6].upper()}",
        booking_number=f"E2EBKG{tag[:6].upper()}",
        sender_name="Sender E2E",
        sender_phone="+919840012345",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_pincode="600002",
        receiver_name="Receiver E2E",
        receiver_city="Dubai",
        receiver_country="UAE",
        actual_weight=2.0,
        chargeable_weight=2.0,
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)
    return tenant, plan, sub, admin, customer, hub, shipment


def _headers(client, email, tenant_id):
    r = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-Tenant-ID": str(tenant_id)}


def test_e2e_persistence_billing_and_all_15_plugin_gates(client, db, monkeypatch, png_bytes):
    monkeypatch.delenv("AI_PILOT_TENANT_IDS", raising=False)
    clear_global_ai_override()
    tenant, plan, sub, admin, customer, hub, shipment = _seed_e2e_org(db)
    try:
        h = _headers(client, admin.email, tenant.id)
        cust_h = _headers(client, customer.email, tenant.id)

        # 1. Verify persistence, audit trail, active module count & billing with all optional add-ons OFF
        cat_res = client.get("/api/tenant/plugins", headers=h)
        assert cat_res.status_code == 200
        plugins = {p["key"]: p for p in cat_res.json()}
        assert len(plugins) == 15
        # Only CRM (plan covered) enabled initially
        active_initial = [p for p in plugins.values() if p["is_enabled"]]
        assert {p["key"] for p in active_initial} == {"crm"}
        assert sum(p["price_monthly"] for p in plugins.values() if p["is_enabled"] and p["is_addon"]) == 0.0

        # Non-AI core customer shipments workflow works cleanly while ALL AI & optional add-ons are OFF
        assert client.get("/api/shipments", headers=cust_h).status_code == 200
        assert client.get("/api/booking-assistant/countries").status_code == 200

        # 2. Deterministic Add-ons OFF -> 403 / skipped; ON -> active
        assert client.get("/api/cash/transactions", headers=h).status_code == 403
        assert client.get(f"/api/shipments/{shipment.id}/thermal-zpl", headers=h).status_code == 403
        assert client.post(
            f"/api/hubs/{hub.id}/bags",
            json={"bag_tag": "BAG1", "destination_hub_code": "DXB", "awb_numbers": [shipment.awb_number], "scale_weight_kg": 2.0},
            headers=h,
        ).status_code == 403
        assert client.get("/api/developer/overview", headers=h).status_code == 403
        assert send_twilio_whatsapp("+919840012345", "Test off", tenant_id=tenant.id)["status"] == "FEATURE_DISABLED"

        for key in ("branch_cod_reconciliation", "direct_thermal", "hub_sortation", "developer_webhooks", "whatsapp_api"):
            res = client.post(f"/api/tenant/plugins/{key}/toggle", json={"enabled": True}, headers=h)
            assert res.status_code == 200 and res.json()["is_enabled"] is True

        # Reload check via fresh GET /api/tenant/plugins & AuditLog verification
        reloaded = {p["key"]: p for p in client.get("/api/tenant/plugins", headers=h).json()}
        for key in ("branch_cod_reconciliation", "direct_thermal", "hub_sortation", "developer_webhooks", "whatsapp_api"):
            assert reloaded[key]["is_enabled"] is True
        assert db.query(AuditLog).filter(AuditLog.tenant_id == tenant.id, AuditLog.action == "PLUGIN_TOGGLED").count() >= 5

        assert client.get("/api/cash/transactions", headers=h).status_code == 200
        zpl = client.get(f"/api/shipments/{shipment.id}/thermal-zpl", headers=h)
        assert zpl.status_code == 200 and "ICMS AUTOPILOT" in zpl.text
        bag = client.post(
            f"/api/hubs/{hub.id}/bags",
            json={"bag_tag": "BAG2", "destination_hub_code": "DXB", "awb_numbers": [shipment.awb_number], "scale_weight_kg": 2.0},
            headers=h,
        )
        assert bag.status_code == 200
        assert client.get("/api/developer/overview", headers=h).status_code == 200

        # Disable developer_webhooks -> router 403 + webhook dispatch skipped
        client.post("/api/tenant/plugins/developer_webhooks/toggle", json={"enabled": False}, headers=h)
        assert client.get("/api/developer/overview", headers=h).status_code == 403
        assert dispatch_webhook_event(tenant.id, "shipment.created", {"id": shipment.id}, db) == []

        # 3. AI-CORE & Sub-module matrix + AUTO-FLOW E2E
        # AI-CORE OFF -> all AI endpoints return 403 and public flags stay False
        pub_off = client.get("/api/public/tenant/features", headers={"X-Tenant-ID": str(tenant.id)}).json()
        assert pub_off["ai_agent"] is False
        assert pub_off["ai_command_center"] is False
        assert client.get("/api/admin-ai/overview", headers=h).status_code == 403

        # Toggle AI-CORE ON + AUTO-FLOW ON -> public flags reflect ON
        client.post("/api/tenant/plugins/ai_agent/toggle", json={"enabled": True}, headers=h)
        client.post("/api/tenant/plugins/automation_workflows/toggle", json={"enabled": True}, headers=h)
        pub_on = client.get("/api/public/tenant/features", headers={"X-Tenant-ID": str(tenant.id)}).json()
        assert pub_on["ai_agent"] is True
        assert pub_on["ai_command_center"] is True
        assert pub_on["ai_customer_concierge"] is True
        assert pub_on["automation_workflows"] is True

        # Turn off AI-CONCIERGE -> Command Center (200) vs Concierge & Booking AI (403)
        client.post("/api/tenant/plugins/ai_customer_concierge/toggle", json={"enabled": False}, headers=h)
        assert client.get("/api/admin-ai/overview", headers=h).status_code == 200
        assert client.post("/api/ai/concierge/message", json={"message": "hello"}, headers=h).status_code == 403
        assert client.post("/api/booking-assistant/session", json={}, headers=h).status_code == 403

        # Turn off AI-FIN -> blocks payment/accounts endpoints and finance tools
        client.post("/api/tenant/plugins/ai_finance_copilot/toggle", json={"enabled": False}, headers=h)
        assert client.post("/api/ai/payment/message", json={"message": "check"}, headers=h).status_code == 403
        assert client.post("/api/ai/accounts/message", json={"message": "audit"}, headers=h).status_code == 403

        # AI-DOC-RAG ON -> validate_document runs (returns DocumentValidationResult, 200)
        doc_on = client.post(
            "/api/ai/document/validate",
            files={"file": ("invoice.png", png_bytes, "image/png")},
            headers=h,
        )
        assert doc_on.status_code == 200
        client.post("/api/tenant/plugins/ai_document_rag/toggle", json={"enabled": False}, headers=h)
        doc_off = client.post(
            "/api/ai/document/validate",
            files={"file": ("invoice.png", png_bytes, "image/png")},
            headers=h,
        )
        assert doc_off.status_code == 403

        # AUTO-FLOW OFF -> router 403 & engine skips cleanly
        client.post("/api/tenant/plugins/automation_workflows/toggle", json={"enabled": False}, headers=h)
        assert client.post("/api/automations/trigger", json={"event_type": "shipment_created", "payload": {}}, headers=h).status_code == 403
        engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=InMemoryLockStore()))
        register_all_standard_workflows(engine)
        ev = create_shipment_created_event({"tenant_id": tenant.id, "booking_number": shipment.booking_number, "status": "booked"})
        assert asyncio.run(engine.process_event_async(ev, db=db))["reason"] == "feature_disabled:automation_workflows"
    finally:
        clear_global_ai_override()
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(shipment)
        db.delete(hub)
        db.delete(customer)
        db.delete(admin)
        db.delete(sub)
        db.delete(tenant)
        db.delete(plan)
        db.commit()
