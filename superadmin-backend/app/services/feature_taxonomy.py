"""The platform's feature catalog, organised the way the tenant admin panel is organised.

Modules are the sections of the admin sidebar; sub-features are the pages inside them.
A sub-feature is only usable when its module is on. The tenant apps read the *effective* flags
(see backend/app/core/feature_flags.py in the core service, which mirrors PARENTS/DEFAULT_OFF), so
a toggle here changes what the tenant's people actually see.
"""
import json
import logging
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.tenant import PlatformFeature, Tenant, TenantFeature

logger = logging.getLogger("superadmin.features")

# key, name, description, category, parent, default_enabled, badge
_ROWS = [
    # ── CRM & Sales ──
    ("crm", "CRM & Sales", "Lead management and the sales workspace.", "crm", None, True, None),
    ("crm_leads", "Leads & Prospects", "Capture, score and track leads.", "crm", "crm", True, None),
    ("crm_pipeline", "Sales Pipeline", "Kanban pipeline of opportunities.", "crm", "crm", True, None),
    ("crm_followups", "Follow-ups", "Scheduled follow-up reminders.", "crm", "crm", True, None),
    ("crm_tasks", "Sales Tasks", "Task list for the sales team.", "crm", "crm", True, None),
    ("crm_quotes", "Quotations", "Create and send quotations.", "crm", "crm", True, None),
    # ── Operations ──
    ("operations", "Operations", "Shipment operations workspace: shipments, booking and pickups.", "operations", None, True, "Core"),
    ("ops_package_categories", "Package Categories", "Define the package categories available when booking.", "operations", "operations", True, None),
    ("ops_manifest", "Manifest", "Build and print dispatch manifests.", "operations", "operations", True, None),
    ("ops_day_end_report", "Day-End Report", "End-of-day operations report and closure.", "operations", "operations", True, None),
    ("ops_field_operations", "Field Operations", "Pickup and delivery runs for field staff.", "operations", "operations", True, None),
    ("ops_claims", "Claims & Disputes", "Customer claims and dispute adjudication.", "operations", "operations", True, None),
    ("ops_hubs", "Hub Management", "Hub workspaces and hub reports.", "operations", "operations", True, None),
    ("ops_staff_earnings", "Staff Wallet & Incentives", "My Wallet and My Incentives for field staff.", "operations", "operations", True, None),
    ("tracking", "Shipment Tracking", "Public tracking pages and tracking events.", "operations", None, True, None),
    # ── Finance ──
    ("invoices", "Finance & Invoicing", "Finance workspace: invoices, payments and reconciliation.", "finance", None, True, None),
    ("fin_proforma_invoices", "Proforma Invoices", "Customer proforma invoices.", "finance", "invoices", True, None),
    ("fin_payments", "Payments", "Payment records and online payments.", "finance", "invoices", True, None),
    ("fin_vendor_bills", "Vendor Bills", "Carrier / vendor bills.", "finance", "invoices", True, None),
    ("fin_cash_reconciliation", "Cash Reconciliation", "COD and cash handover reconciliation.", "finance", "invoices", True, None),
    ("fin_incentives", "Incentives", "Staff incentive management.", "finance", "invoices", True, None),
    ("fin_wallet_lookup", "Wallet Lookup", "Look up customer wallets.", "finance", "invoices", True, None),
    ("wallet", "Customer Wallet", "Prepaid wallet for customers (top-up, pay, refunds).", "finance", None, True, None),
    ("pricing", "Pricing Console", "Rate cards, slabs and margins.", "finance", None, True, None),
    # ── Analytics ──
    ("reports", "Analytics & Reports", "Analytics workspace.", "analytics", None, True, None),
    ("rep_analytics", "Analytics Dashboard", "Charts and KPIs.", "analytics", "reports", True, None),
    # ── Marketing & content ──
    ("marketing", "Marketing & Content", "Marketing workspace.", "marketing", None, True, None),
    ("mkt_blog", "Blog Articles", "Publish blog posts on the customer site.", "marketing", "marketing", True, None),
    ("mkt_cms", "Website CMS", "Edit customer-site pages.", "marketing", "marketing", True, None),
    ("mkt_coupons", "Promo Coupons", "Discount coupons.", "marketing", "marketing", True, None),
    # ── Support ──
    ("support", "Support", "Customer support workspace.", "support", None, True, None),
    ("sup_helpdesk", "Support Helpdesk", "Ticket helpdesk.", "support", "support", True, None),
    ("sup_live_chat", "Live Support Chat", "Real-time chat with customers.", "support", "support", True, None),
    # ── Platform add-ons (ICMS Standard Software Plugins) ──
    ("custom_branding", "White-label Branding", "Tenant logo, colours and portal name.", "addons", None, True, "Add-on"),
    ("whatsapp_api", "WhatsApp Notifications", "WhatsApp messaging via the platform.", "addons", None, False, "Add-on"),
    ("developer_webhooks", "Developer API & Webhooks", "API keys and webhooks for the tenant's own systems.", "addons", None, False, "Add-on"),
    ("hub_sortation", "Advanced Hub Sortation", "Master AWB bagging, cage tracking, and linehaul sorting.", "addons", None, False, "Add-on"),
    ("direct_thermal", "Direct Thermal 4x6 AWB", "Industrial ZPL/EPL vector printing for thermal label printers.", "addons", None, False, "Add-on"),
    ("branch_cod_reconciliation", "Branch COD Reconciliation", "Multi-branch cash registers and bank deposit reconciliation.", "addons", None, False, "Add-on"),
    ("bulk_export", "Bulk Export", "Export data in bulk as CSV.", "addons", None, False, "Add-on"),
    ("ai_agent", "ICMS Autopilot AI Suite", "AI assistant, conversational agents & workflow automation (Disabled by default until pilot enablement).", "addons", None, False, "Add-on"),
    ("ai_command_center", "Admin AI Command Center", "Daily BI reports, pending work queue, guided tasks & profit agent.", "addons", "ai_agent", True, "AI Module"),
    ("ai_customer_concierge", "Customer AI Concierge & Booking", "Website concierge, synchronized AI booking & live takeover queue.", "addons", "ai_agent", True, "AI Module"),
    ("ai_ops_copilot", "Operations, Pickup & Vendor AI", "Ops concierge covering pricing, pickups, hubs, vendors, QA & KYC.", "addons", "ai_agent", True, "AI Module"),
    ("ai_finance_copilot", "Finance & Ledger AI Agent", "Payment links, invoice lookups & accounts aging dunning copilot.", "addons", "ai_agent", True, "AI Module"),
    ("ai_growth_crm", "CRM, Marketing & Retention AI", "Lead scoring, campaign dispatch, churn retention & quote follow-ups.", "addons", "ai_agent", True, "AI Module"),
    ("ai_document_rag", "Document AI (OCR) & RAG KB", "Commercial invoice/KYC OCR extraction & tenant knowledge base.", "addons", "ai_agent", True, "AI Module"),
    ("automation_workflows", "Event Automation Engine (16 Workflows)", "Deterministic + scheduled event workflows across bookings, tracking & NDR.", "addons", None, False, "Automation"),
]

FEATURES: List[dict] = [
    {"key": k, "name": n, "description": d, "category": c, "parent_key": p, "default_enabled": e, "badge": b, "sort_order": i}
    for i, (k, n, d, c, p, e, b) in enumerate(_ROWS)
]
PARENTS: Dict[str, Optional[str]] = {f["key"]: f["parent_key"] for f in FEATURES}

CATEGORY_LABELS = {
    "crm": "CRM & Sales", "operations": "Operations", "finance": "Finance", "analytics": "Analytics",
    "marketing": "Marketing & Content", "support": "Support", "addons": "Platform add-ons",
}

# Flags from an earlier catalog that map onto a current one (old key -> new key).
LEGACY_MAP = {
    "invoicing": "invoices", "basic_reports": "reports", "whatsapp_alerts": "whatsapp_api",
    "white_label": "custom_branding", "shipment_booking": "operations",
}
_KNOWN = {f["key"] for f in FEATURES}


def effective_flags(rows: Dict[str, bool]) -> Dict[str, bool]:
    """Resolve stored flags into what the tenant actually gets (a sub-feature needs its module)."""
    out: Dict[str, bool] = {}
    for f in FEATURES:
        out[f["key"]] = rows.get(f["key"], f["default_enabled"])
    for f in FEATURES:
        parent = f["parent_key"]
        if parent and not out.get(parent, True):
            out[f["key"]] = False
    return out


def ensure_feature_catalog(db: Session, sync: bool = True) -> dict:
    """Idempotently create the catalog rows, and give every tenant a flag row for every feature.

    Never overwrites a name/description an operator has edited, and never changes an existing
    tenant flag. Legacy flags are carried over to their current key.
    """
    from app.services import monolith_client

    created_catalog = 0
    existing = {p.key: p for p in db.query(PlatformFeature).all()}
    for f in FEATURES:
        row = existing.get(f["key"])
        if row is None:
            db.add(PlatformFeature(
                key=f["key"], name=f["name"], description=f["description"], category=f["category"],
                badge=f["badge"], default_enabled=f["default_enabled"], is_active=True,
                parent_key=f["parent_key"], sort_order=f["sort_order"],
            ))
            created_catalog += 1
        else:
            # structure always follows the taxonomy; presentation fields stay as edited
            row.parent_key = f["parent_key"]
            row.sort_order = f["sort_order"]
            if row.category in (None, "", "general", "core") and f["category"]:
                row.category = f["category"]
    if created_catalog or db.dirty:
        db.commit()

    created_rows = 0
    pending_sync: Dict[int, List[dict]] = {}
    tenants = [t.id for t in db.query(Tenant.id).all()]
    flag_rows = db.query(TenantFeature).all()
    by_tenant: Dict[int, Dict[str, TenantFeature]] = {}
    for r in flag_rows:
        by_tenant.setdefault(r.tenant_id, {})[r.feature_key] = r

    for tid in tenants:
        have = by_tenant.get(tid, {})
        for legacy, current in LEGACY_MAP.items():
            if legacy in have and current not in have:
                db.add(TenantFeature(tenant_id=tid, feature_key=current, is_enabled=have[legacy].is_enabled, config="{}"))
                have[current] = have[legacy]
                pending_sync.setdefault(tid, []).append({"feature_key": current, "is_enabled": have[legacy].is_enabled, "config": "{}"})
                created_rows += 1
        for f in FEATURES:
            if f["key"] not in have:
                value = f["default_enabled"]
                db.add(TenantFeature(tenant_id=tid, feature_key=f["key"], is_enabled=value, config="{}"))
                pending_sync.setdefault(tid, []).append({"feature_key": f["key"], "is_enabled": value, "config": "{}"})
                created_rows += 1
    if created_rows:
        db.commit()
        if sync:
            for tid, items in pending_sync.items():
                try:
                    monolith_client.sync_tenant_features(tid, items)
                except Exception as exc:  # the core service may be restarting; the next call re-syncs
                    logger.warning("Feature sync to core failed for tenant %s: %s", tid, exc)
    return {"catalog_created": created_catalog, "tenant_rows_created": created_rows}


def tenant_matrix(db: Session, tenant_id: int) -> dict:
    """The tenant's features arranged as modules with their sub-features, plus unknown (legacy) flags."""
    cat = {p.key: p for p in db.query(PlatformFeature).all()}
    rows = {r.feature_key: r for r in db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id).all()}
    stored = {k: r.is_enabled for k, r in rows.items()}
    eff = effective_flags(stored)
    for p in cat.values():  # operator-defined features can also sit under a module
        if p.key not in _KNOWN:
            own = stored.get(p.key, bool(p.default_enabled))
            eff[p.key] = bool(own and (eff.get(p.parent_key, True) if p.parent_key else True))

    def node(key: str) -> dict:
        p = cat.get(key)
        r = rows.get(key)
        return {
            "key": key,
            "name": p.name if p else key,
            "description": p.description if p else None,
            "category": p.category if p else "addons",
            "badge": p.badge if p else None,
            "parent_key": PARENTS.get(key),
            "default_enabled": bool(p.default_enabled) if p else False,
            "is_enabled": bool(r.is_enabled) if r else bool(p.default_enabled if p else False),
            "effective": bool(eff.get(key, False)),
            "config": (r.config if r and r.config else "{}"),
            "is_active": bool(p.is_active) if p else True,
        }

    modules = []
    for f in FEATURES:
        if f["parent_key"] is None:
            n = node(f["key"])
            n["children"] = [node(c["key"]) for c in FEATURES if c["parent_key"] == f["key"]]
            modules.append(n)
    # operator-defined catalog entries that are not part of the built-in taxonomy
    custom = [
        node(p.key) for p in cat.values()
        if p.key not in _KNOWN and p.is_active
    ]
    legacy = [{"feature_key": k, "is_enabled": r.is_enabled} for k, r in rows.items() if k not in _KNOWN and k not in cat]
    return {
        "modules": modules,
        "custom": custom,
        "legacy": sorted(legacy, key=lambda x: x["feature_key"]),
        "category_labels": CATEGORY_LABELS,
        "totals": {
            "enabled": sum(1 for f in FEATURES if eff.get(f["key"])),
            "total": len(FEATURES),
        },
    }
