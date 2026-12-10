"""Phase 1 tests: unified feature-flag hierarchy, AI kill-switch / pilot parity, and superadmin taxonomy sync."""
import uuid
import pytest
from fastapi import HTTPException

from app.core.feature_flags import (
    DEFAULT_OFF,
    PARENTS,
    clear_global_ai_override,
    effective_flags,
    is_ai_feature,
    set_global_ai_enabled,
)
from app.core.tenant import assert_tenant_feature_enabled, has_tenant_feature
from app.models.tenant import Plan, Tenant, TenantFeature


AI_CHILD_KEYS = (
    "ai_command_center",
    "ai_customer_concierge",
    "ai_ops_copilot",
    "ai_finance_copilot",
    "ai_growth_crm",
    "ai_document_rag",
)


def _make_tenant(db, *, plan_features=None):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"P1 Plan {tag}",
        code=f"p1-plan-{tag}",
        price_monthly=1000.0,
        price_annual=10000.0,
        features=plan_features or "{}",
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        company_name=f"Phase1 Org {tag}",
        slug=f"p1-{tag}",
        plan_id=plan.id,
        status="active",
        is_active=True,
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return tenant, plan


def test_ai_children_inherit_parent_and_respect_kill_switch(monkeypatch):
    monkeypatch.delenv("AI_PILOT_TENANT_IDS", raising=False)
    clear_global_ai_override()

    # Default off cascades to all child AI flags and automation_workflows
    defaults = effective_flags({})
    assert defaults["ai_agent"] is False
    assert defaults["automation_workflows"] is False
    for child in AI_CHILD_KEYS:
        assert is_ai_feature(child) is True
        assert PARENTS[child] == "ai_agent"
        assert defaults[child] is False

    # Existing ai_agent=True enables children unless explicitly overridden False
    enabled = effective_flags({"ai_agent": True, "ai_finance_copilot": False})
    assert enabled["ai_agent"] is True
    assert enabled["ai_command_center"] is True
    assert enabled["ai_finance_copilot"] is False

    # Global AI kill-switch forces BOTH ai_agent AND every child AI flag False
    set_global_ai_enabled(False)
    try:
        killed = effective_flags({"ai_agent": True, "automation_workflows": True})
        assert killed["ai_agent"] is False
        for child in AI_CHILD_KEYS:
            assert killed[child] is False
        # Deterministic automation engine stays independent of global LLM kill switch
        assert killed["automation_workflows"] is True
    finally:
        clear_global_ai_override()


def test_has_tenant_feature_parity_with_parent_child_and_kill_switch(db, monkeypatch):
    monkeypatch.delenv("AI_PILOT_TENANT_IDS", raising=False)
    clear_global_ai_override()
    tenant, plan = _make_tenant(db)
    try:
        # Initially off
        assert has_tenant_feature(db, tenant.id, "ai_agent") is False
        assert has_tenant_feature(db, tenant.id, "ai_command_center") is False
        assert has_tenant_feature(db, tenant.id, "automation_workflows") is False

        # Enable parent ai_agent + turn off one specific child
        db.add_all([
            TenantFeature(tenant_id=tenant.id, feature_key="ai_agent", is_enabled=True),
            TenantFeature(tenant_id=tenant.id, feature_key="ai_finance_copilot", is_enabled=False),
            TenantFeature(tenant_id=tenant.id, feature_key="automation_workflows", is_enabled=True),
        ])
        db.commit()

        assert has_tenant_feature(db, tenant.id, "ai_agent") is True
        assert has_tenant_feature(db, tenant.id, "ai_command_center") is True
        assert has_tenant_feature(db, tenant.id, "ai_finance_copilot") is False
        assert has_tenant_feature(db, tenant.id, "automation_workflows") is True

        with pytest.raises(HTTPException) as exc:
            assert_tenant_feature_enabled(db, tenant.id, "ai_finance_copilot")
        assert exc.value.status_code == 403
        assert "FEATURE_DISABLED" in exc.value.detail

        # Parent disabled even with child forced True in DB still fails closed
        parent_row = (
            db.query(TenantFeature)
            .filter(TenantFeature.tenant_id == tenant.id, TenantFeature.feature_key == "ai_agent")
            .first()
        )
        parent_row.is_enabled = False
        db.add(TenantFeature(tenant_id=tenant.id, feature_key="ai_ops_copilot", is_enabled=True))
        db.commit()
        assert has_tenant_feature(db, tenant.id, "ai_ops_copilot") is False

        # Re-enable parent and verify global kill switch blocks child
        parent_row.is_enabled = True
        db.commit()
        set_global_ai_enabled(False)
        assert has_tenant_feature(db, tenant.id, "ai_ops_copilot") is False
        with pytest.raises(HTTPException) as g_exc:
            assert_tenant_feature_enabled(db, tenant.id, "ai_ops_copilot")
        assert g_exc.value.status_code == 403
        assert "AI_DISABLED_GLOBAL" in g_exc.value.detail
    finally:
        clear_global_ai_override()
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
        db.delete(tenant)
        db.delete(plan)
        db.commit()


def test_superadmin_taxonomy_in_sync_with_core_feature_flags():
    import importlib.util
    from pathlib import Path

    tax_path = (
        Path(__file__).resolve().parents[2]
        / "superadmin-backend"
        / "app"
        / "services"
        / "feature_taxonomy.py"
    )
    source = tax_path.read_text()
    for key in (*AI_CHILD_KEYS, "automation_workflows"):
        assert f'"{key}"' in source, f"Missing {key} in superadmin feature_taxonomy.py"
    assert set(PARENTS.keys()) >= {*AI_CHILD_KEYS, "automation_workflows"}
    assert "automation_workflows" in DEFAULT_OFF
