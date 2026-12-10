"""Phase 3 tests: genuine runtime ON/OFF enforcement across deterministic add-ons, AI sub-modules, tools, orchestrators, automations, and schedulers."""
import asyncio
import datetime
import json
import uuid
from unittest.mock import MagicMock, patch

import pytest

from app.ai.automation.engine import AutomationEngine
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.scheduler import AutomationScheduler
from app.ai.automation.triggers import create_shipment_created_event
from app.ai.automation.workflows import register_all_standard_workflows
from app.ai.tools.communication_tools import send_whatsapp_message
from app.core.feature_flags import clear_global_ai_override
from app.core.scheduler import (
    _run_marketing_campaign_dispatch,
    _run_quotation_followup_scan,
    _run_retention_assessment,
    _run_stale_conversation_reclaim,
)
from app.core.security import get_password_hash
from app.models.ai_conversation import AIConversation
from app.models.marketing_campaign import MarketingCampaign
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User
from app.models.webhook import WebhookSubscription
from app.schemas.ai import ActionDefinition, ActionType, ConditionOperator, ConditionRule
from app.services.communication_dispatch_service import dispatch_real_message
from app.services.notification_service import send_twilio_whatsapp
from app.services.webhook_service import dispatch_webhook_event


def _seed_org(db):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"P3 Plan {tag}",
        code=f"p3-{tag}",
        price_monthly=1999.0,
        price_annual=19990.0,
        features='{"operations": true, "tracking": true, "crm": true, "invoices": true}',
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        company_name=f"Runtime Guard {tag}",
        slug=f"p3-{tag}",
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
        email=f"p3-admin-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="P3 Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add_all([sub, admin])
    db.commit()
    db.refresh(admin)
    return tenant, plan, sub, admin


def _headers(client, email, tenant_id):
    r = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-Tenant-ID": str(tenant_id)}


def _toggle(client, headers, key, enabled):
    r = client.post(f"/api/tenant/plugins/{key}/toggle", json={"enabled": enabled}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_deterministic_addons_enforce_off_and_on(client, db, monkeypatch):
    tenant, plan, sub, admin = _seed_org(db)
    try:
        h = _headers(client, admin.email, tenant.id)

        # 1. MOD-FIN (branch_cod_reconciliation) OFF -> 403; ON -> 200
        assert client.get("/api/cash/transactions", headers=h).status_code == 403
        assert client.get("/api/cash/summary", headers=h).status_code == 403
        _toggle(client, h, "branch_cod_reconciliation", True)
        assert client.get("/api/cash/transactions", headers=h).status_code == 200
        assert client.get("/api/cash/summary", headers=h).status_code == 200
        _toggle(client, h, "branch_cod_reconciliation", False)
        assert client.get("/api/cash/transactions", headers=h).status_code == 403

        # 2. MOD-NOTIF (whatsapp_api) OFF -> short-circuits cleanly; ON -> dispatches to provider
        from app.core.config import settings
        monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "AC_test")
        monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "tok_test")

        wa_off = send_twilio_whatsapp("+919840012345", "Blocked check", tenant_id=tenant.id)
        assert wa_off["success"] is False
        assert wa_off["status"] == "FEATURE_DISABLED"

        tool_off = send_whatsapp_message("+919840012345", "Blocked check", db=db, tenant_id=tenant.id)
        assert tool_off.success is False
        assert "FEATURE_DISABLED" in (tool_off.error or "")

        disp_off = dispatch_real_message("whatsapp", "+919840012345", body="Blocked check", tenant_id=tenant.id, db=db)
        assert disp_off["ok"] is False
        assert "FEATURE_DISABLED" in disp_off["reason"]

        _toggle(client, h, "whatsapp_api", True)
        mock_tw = MagicMock(is_success=True)
        mock_tw.json.return_value = {"sid": "SM_PHASE3_OK"}
        mock_http = MagicMock()
        mock_http.__enter__ = MagicMock(return_value=mock_http)
        mock_http.__exit__ = MagicMock(return_value=False)
        mock_http.post.return_value = mock_tw
        with patch("app.services.notification_service.httpx.Client", return_value=mock_http):
            wa_on = send_twilio_whatsapp("+919840012345", "Allowed check", tenant_id=tenant.id)
        assert wa_on["success"] is True
        assert wa_on["status"] == "SENT"

        # 3. MOD-API (developer_webhooks) OFF -> outbound webhook dispatch skipped cleanly
        sub_hook = WebhookSubscription(
            tenant_id=tenant.id,
            url="https://example.com/hook",
            secret="whsec_test_12345",
            events=["*"],
            is_active=True,
        )
        db.add(sub_hook)
        db.commit()
        assert dispatch_webhook_event(tenant.id, "shipment.created", {"id": 1}, db) == []
    finally:
        db.query(WebhookSubscription).filter(WebhookSubscription.tenant_id == tenant.id).delete()
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(admin)
        db.delete(sub)
        db.delete(tenant)
        db.delete(plan)
        db.commit()


def test_granular_ai_submodules_and_tools_enforcement(client, db, monkeypatch):
    monkeypatch.delenv("AI_PILOT_TENANT_IDS", raising=False)
    clear_global_ai_override()
    tenant, plan, sub, admin = _seed_org(db)
    try:
        h = _headers(client, admin.email, tenant.id)
        _toggle(client, h, "ai_agent", True)

        # Turn off AI-CONCIERGE while AI-ADMIN stays ON
        _toggle(client, h, "ai_customer_concierge", False)
        assert client.get("/api/admin-ai/overview", headers=h).status_code == 200
        assert client.post("/api/ai/concierge/message", json={"message": "hi"}, headers=h).status_code == 403
        assert client.post("/api/booking-assistant/session", json={}, headers=h).status_code == 403
        assert client.get("/api/admin/ai-conversations", headers=h).status_code == 403

        # Turn off AI-FIN -> blocks payment/accounts endpoints and finance tools in /api/ai/tools
        _toggle(client, h, "ai_finance_copilot", False)
        assert client.post("/api/ai/payment/message", json={"message": "status"}, headers=h).status_code == 403
        assert client.post("/api/ai/accounts/message", json={"message": "audit"}, headers=h).status_code == 403

        tools_list = client.get("/api/ai/tools", headers=h).json()["tools"]
        tool_names = {t["name"] for t in tools_list}
        assert "get_payment_ledger_summary" not in tool_names
        assert "get_pricing_quote" in tool_names

        exec_blocked = client.post(
            "/api/ai/tools/execute",
            json={"tool_name": "get_payment_ledger_summary", "arguments": {}},
            headers=h,
        )
        assert exec_blocked.status_code == 403
        assert "FEATURE_DISABLED" in exec_blocked.text

        # Turn off AI-DOC-RAG -> blocks OCR validate & RAG query
        _toggle(client, h, "ai_document_rag", False)
        assert client.post("/api/ai/rag/query", json={"query": "customs"}, headers=h).status_code == 403

        # Re-enable AI-FIN and verify tools return and execute check passes
        _toggle(client, h, "ai_finance_copilot", True)
        tools_after = {t["name"] for t in client.get("/api/ai/tools", headers=h).json()["tools"]}
        assert "get_payment_ledger_summary" in tools_after
        assert client.post(
            "/api/ai/tools/execute",
            json={"tool_name": "get_payment_ledger_summary", "arguments": {}},
            headers=h,
        ).status_code == 200
    finally:
        clear_global_ai_override()
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(admin)
        db.delete(sub)
        db.delete(tenant)
        db.delete(plan)
        db.commit()


def test_automation_workflows_and_cron_tenant_gating(client, db, monkeypatch):
    monkeypatch.delenv("AI_PILOT_TENANT_IDS", raising=False)
    clear_global_ai_override()
    tenant, plan, sub, admin = _seed_org(db)
    try:
        h = _headers(client, admin.email, tenant.id)

        # 1. AUTO-FLOW OFF -> HTTP router 403, engine skips, scheduler sweeps skip
        assert client.post(
            "/api/automations/trigger",
            json={"event_type": "shipment_created", "payload": {}},
            headers=h,
        ).status_code == 403

        engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=InMemoryLockStore()))
        register_all_standard_workflows(engine)
        ev = create_shipment_created_event({
            "tenant_id": tenant.id,
            "booking_number": f"BK-{uuid.uuid4().hex[:6]}",
            "status": "booked",
            "customer_phone": "+919840012345",
        })
        res_off = asyncio.run(engine.process_event_async(ev, db=db))
        assert res_off["status"] == "skipped"
        assert res_off["reason"] == "feature_disabled:automation_workflows"

        sched = AutomationScheduler()
        sweep_off = sched.run_payment_reminder_sweep(hours_unpaid=1, db=db, tenant_id=tenant.id)
        assert sweep_off["status"] == "skipped"
        assert sweep_off["reason"] == "feature_disabled:automation_workflows"

        # 2. AUTO-FLOW ON -> executes workflows cleanly & obeys disabled_workflows config
        _toggle(client, h, "automation_workflows", True)
        client.patch(
            "/api/tenant/plugins/automation_workflows/config",
            json={"config": {"disabled_workflows": ["WF-03-BOOKING-CONFIRMATION"]}},
            headers=h,
        )
        ev2 = create_shipment_created_event({
            "tenant_id": tenant.id,
            "booking_number": f"BK-{uuid.uuid4().hex[:6]}",
            "status": "booked",
            "customer_phone": "+919840012345",
        })
        res_cfg = asyncio.run(engine.process_event_async(ev2, db=db))
        assert res_cfg["status"] == "success"
        executed_ids = {r["rule_id"] for r in res_cfg["reports"]}
        assert "WF-03-BOOKING-CONFIRMATION" not in executed_ids

        # 3. Scheduler cron guards skip tenants with AI-GROWTH / AI-CONCIERGE OFF
        camp = MarketingCampaign(
            tenant_id=tenant.id,
            name="P3 Cron Campaign",
            channel="whatsapp",
            body_template="Hello",
            segment_filter="{}",
            status="approved",
        )
        db.add(camp)
        db.commit()
        called_campaigns = []
        monkeypatch.setattr(
            "app.services.marketing_campaign_service.send_campaign_batch",
            lambda _db, **kw: called_campaigns.append(kw["campaign_id"]) or {},
        )
        _run_marketing_campaign_dispatch()
        assert camp.id not in called_campaigns

        # Enable AI-CORE (inherits AI-GROWTH = True) -> scheduler picks up campaign
        _toggle(client, h, "ai_agent", True)
        _run_marketing_campaign_dispatch()
        assert camp.id in called_campaigns
    finally:
        clear_global_ai_override()
        db.query(MarketingCampaign).filter(MarketingCampaign.tenant_id == tenant.id).delete()
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(admin)
        db.delete(sub)
        db.delete(tenant)
        db.delete(plan)
        db.commit()
