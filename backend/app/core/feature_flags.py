"""Effective feature flags for a tenant.

Mirrors the catalog kept by the Super Admin service (superadmin-backend/app/services/feature_taxonomy.py):
which flags are sub-features of which module, and which start switched off. Keep the two in step.
A sub-feature is only available when its module is on.
"""
from typing import Dict, Iterable, Optional

PARENTS: Dict[str, Optional[str]] = {
    "crm": None,
    "crm_leads": "crm",
    "crm_pipeline": "crm",
    "crm_followups": "crm",
    "crm_tasks": "crm",
    "crm_quotes": "crm",
    "operations": None,
    "ops_package_categories": "operations",
    "ops_manifest": "operations",
    "ops_day_end_report": "operations",
    "ops_field_operations": "operations",
    "ops_claims": "operations",
    "ops_hubs": "operations",
    "ops_staff_earnings": "operations",
    "tracking": None,
    "invoices": None,
    "fin_proforma_invoices": "invoices",
    "fin_payments": "invoices",
    "fin_vendor_bills": "invoices",
    "fin_cash_reconciliation": "invoices",
    "fin_incentives": "invoices",
    "fin_wallet_lookup": "invoices",
    "wallet": None,
    "pricing": None,
    "reports": None,
    "rep_analytics": "reports",
    "marketing": None,
    "mkt_blog": "marketing",
    "mkt_cms": "marketing",
    "mkt_coupons": "marketing",
    "support": None,
    "sup_helpdesk": "support",
    "sup_live_chat": "support",
    "custom_branding": None,
    "whatsapp_api": None,
    "developer_webhooks": None,
    "hub_sortation": None,
    "direct_thermal": None,
    "branch_cod_reconciliation": None,
    "bulk_export": None,
    "ai_agent": None,
    "ai_command_center": "ai_agent",
    "ai_customer_concierge": "ai_agent",
    "ai_ops_copilot": "ai_agent",
    "ai_finance_copilot": "ai_agent",
    "ai_growth_crm": "ai_agent",
    "ai_document_rag": "ai_agent",
    "automation_workflows": None,
}

DEFAULT_OFF = frozenset({
    "ai_agent",
    "automation_workflows",
    "whatsapp_api",
    "developer_webhooks",
    "hub_sortation",
    "direct_thermal",
    "branch_cod_reconciliation",
    "bulk_export",
})

_GLOBAL_AI_KILL_SWITCH_KEY = "ai:kill_switch:global"


def is_global_ai_enabled() -> bool:
    """Return False if disabled by config (`AI_GLOBAL_ENABLED=false`) OR live Redis global kill switch."""
    from app.core.config import settings
    from app.core import redis_state

    if not getattr(settings, "AI_GLOBAL_ENABLED", True):
        return False
    override = redis_state.get_json(_GLOBAL_AI_KILL_SWITCH_KEY)
    if override is False:
        return False
    return True


def set_global_ai_enabled(enabled: bool) -> bool:
    """Persist runtime global AI kill-switch state in shared Redis (no restart required)."""
    from app.core import redis_state

    redis_state.set_json(_GLOBAL_AI_KILL_SWITCH_KEY, bool(enabled))
    return is_global_ai_enabled()


def clear_global_ai_override() -> None:
    from app.core import redis_state

    redis_state.delete_key(_GLOBAL_AI_KILL_SWITCH_KEY)


def parse_pilot_tenant_ids() -> Optional[set[int]]:
    """Return allowed pilot tenant IDs when `AI_PILOT_TENANT_IDS` is configured, else None."""
    from app.core.config import settings

    raw = str(getattr(settings, "AI_PILOT_TENANT_IDS", "") or "").strip()
    if not raw:
        return None
    allowed: set[int] = set()
    for part in raw.split(","):
        p = part.strip()
        if p.isdigit():
            allowed.add(int(p))
    return allowed


def is_tenant_allowed_for_pilot(tenant_id: Optional[int]) -> bool:
    """Enforce pilot tenant restriction when `AI_PILOT_TENANT_IDS` is set."""
    allowed = parse_pilot_tenant_ids()
    if allowed is None:
        return True
    if tenant_id is None:
        return False
    return int(tenant_id) in allowed


def is_ai_feature(feature_key: str) -> bool:
    """Return True if `feature_key` is the master AI flag or a child module of `ai_agent`."""
    return feature_key == "ai_agent" or PARENTS.get(feature_key) == "ai_agent"


def effective_flags(stored: Dict[str, bool], tenant_id: Optional[int] = None) -> Dict[str, bool]:
    """Stored flags -> what the tenant actually gets. Unknown stored keys are passed through unchanged."""
    flags: Dict[str, bool] = {}
    for key in PARENTS:
        flags[key] = stored.get(key, key not in DEFAULT_OFF)
    if not is_global_ai_enabled() or (tenant_id is not None and not is_tenant_allowed_for_pilot(tenant_id)):
        flags["ai_agent"] = False
    for key, parent in PARENTS.items():
        if parent and not flags.get(parent, True):
            flags[key] = False
    for key, value in stored.items():
        flags.setdefault(key, bool(value))
    return flags
