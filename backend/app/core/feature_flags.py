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
}

DEFAULT_OFF = frozenset({
    "ai_agent",
    "whatsapp_api",
    "developer_webhooks",
    "hub_sortation",
    "direct_thermal",
    "branch_cod_reconciliation",
    "bulk_export",
})


def effective_flags(stored: Dict[str, bool]) -> Dict[str, bool]:
    """Stored flags -> what the tenant actually gets. Unknown stored keys are passed through unchanged."""
    flags: Dict[str, bool] = {}
    for key in PARENTS:
        flags[key] = stored.get(key, key not in DEFAULT_OFF)
    for key, parent in PARENTS.items():
        if parent and not flags.get(parent, True):
            flags[key] = False
    for key, value in stored.items():
        flags.setdefault(key, bool(value))
    return flags
