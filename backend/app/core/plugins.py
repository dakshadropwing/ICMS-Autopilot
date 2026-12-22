"""
ICMS AUTOPILOT Modular Plugins, AI Agents & Automation Registry.

Pure deterministic logistics add-ons + governed AI agents + event automation workflows:
Deterministic Software Add-ons (MOD-*):
1. MOD-HUB: Advanced Hub Sortation & Bagging Engine
2. MOD-CRM: Corporate B2B Credit Ledger & Consolidated Billing
3. MOD-NOTIF: WhatsApp & SMS Gateway
4. MOD-LABEL: White-Label Domain & Edge TLS
5. MOD-PRINT: Direct Thermal 4x6 Printing Engine
6. MOD-FIN: Branch COD Reconciliation & Cash Ledger
7. MOD-API: Developer Webhooks & REST API Engine

AI Agents & Automation Modules (AI-* / AUTO-FLOW):
8. AI-CORE: ICMS AUTOPILOT AI Suite (Master Engine)
9. AI-ADMIN: Admin AI Command Center & Work Sessions
10. AI-CONCIERGE: Customer Website Concierge, AI Booking & Live Takeover Queue
11. AI-OPS: Operations, Pickup, Hub & Vendor AI Copilot
12. AI-FIN: Finance, Ledger Dunning & Payment AI Agent
13. AI-GROWTH: CRM, Marketing, Coupons, CMS & Retention AI Suite
14. AI-DOC-RAG: Document AI (OCR/KYC) & Tenant RAG Knowledge Base
15. AUTO-FLOW: Event-Driven Automation Engine (16 Workflows & Scheduled Sweeps)
"""
import json
from typing import Dict, List, Optional, Any
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models.tenant import Tenant, TenantFeature, Plan


class PluginDefinition(BaseModel):
    code: str
    key: str
    name: str
    description: str
    category: str  # operations, crm, messaging, branding, finance, developer
    price_monthly: float  # INR
    currency: str = "INR"
    icon: str
    features: List[str]
    default_config: Dict[str, Any] = {}
    requires_setup: bool = False
    setup_route: Optional[str] = None
    plugin_type: str = "software"  # software, ai, automation


CANONICAL_PLUGINS: List[PluginDefinition] = [
    PluginDefinition(
        code="MOD-HUB",
        key="hub_sortation",
        name="Advanced Hub Sortation & Bagging Engine",
        description="Barcode-based Master AWB (MAWB) bagging, cage tracking, weight discrepancy checks (>1.5%), transit manifest reconciliation.",
        category="operations",
        price_monthly=1999.0,
        icon="Building2",
        features=[
            "MAWB multi-parcel master bagging",
            "Automated cage & pallet tracking",
            "Weight discrepancy alarm threshold (>1.5%)",
            "Transit manifest discrepancy audit",
            "High-speed linehaul barcode scanning"
        ],
        default_config={
            "weight_discrepancy_threshold_pct": 1.5,
            "auto_close_full_bags": True,
            "max_bag_weight_kg": 30.0,
        },
        requires_setup=False,
        setup_route="/hubs",
    ),
    PluginDefinition(
        code="MOD-CRM",
        key="crm",
        name="Corporate B2B Credit Ledger",
        description="Corporate contracts, credit limits, 15/30-day consolidated invoicing, and ledger balance lockout guards.",
        category="crm",
        price_monthly=2499.0,
        icon="Users",
        features=[
            "Corporate contract management with custom ratecards",
            "Automated credit limit balance monitoring",
            "15/30-day bi-weekly consolidated billing",
            "Hard credit lockout guards on overdue ledgers",
            "Sales pipeline & lead quota tracking"
        ],
        default_config={
            "default_credit_days": 30,
            "hard_lockout_on_overdue": True,
            "credit_warning_pct": 85,
        },
        requires_setup=False,
        setup_route="/crm",
    ),
    PluginDefinition(
        code="MOD-NOTIF",
        key="whatsapp_api",
        name="WhatsApp & SMS Gateway",
        description="Meta WhatsApp Cloud API & 2Factor SMS templates for milestone notifications and delivery OTPs.",
        category="messaging",
        price_monthly=1499.0,
        icon="MessageCircle",
        features=[
            "Meta WhatsApp Cloud API integration",
            "Transactional SMS via 2Factor & MSG91",
            "Out-for-delivery OTP verification",
            "Instant booking confirmation & live tracking links",
            "Failed delivery (NDR) re-attempt triggers"
        ],
        default_config={
            "provider": "meta_cloud",
            "send_booking_alert": True,
            "send_out_for_delivery": True,
            "send_delivery_otp": True,
            "country_code": "+91",
        },
        requires_setup=True,
        setup_route="/settings?tab=notifications",
    ),
    PluginDefinition(
        code="MOD-LABEL",
        key="custom_branding",
        name="White-Label Domain & Edge TLS",
        description="Caddy On-Demand TLS edge proxy, custom domain mapping, branded email SMTP, and custom theme.",
        category="branding",
        price_monthly=2999.0,
        icon="Globe",
        features=[
            "Custom apex & subdomain mapping (e.g. portal.logistics.com)",
            "Automatic Let's Encrypt Edge SSL / TLS termination",
            "Custom company logo, favicon & primary branding palette",
            "Custom SMTP relay for branded customer transactional emails",
            "White-labeled customer tracking & proforma PDFs"
        ],
        default_config={
            "custom_domain": None,
            "enforce_https": True,
            "custom_smtp": False,
        },
        requires_setup=True,
        setup_route="/settings?tab=branding",
    ),
    PluginDefinition(
        code="MOD-PRINT",
        key="direct_thermal",
        name="Direct Thermal 4x6 Printing Engine",
        description="Native ZPL / EPL and high-speed PDF vector thermal printing for Zebra, TSC, and Citizen 4x6 industrial label printers.",
        category="operations",
        price_monthly=999.0,
        icon="Printer",
        features=[
            "Native Zebra Programming Language (ZPL II) code generation",
            "Eltron Programming Language (EPL) compatibility",
            "High-density 203 & 300 DPI 4x6 inch vector label layouts",
            "Batch thermal roll generation (up to 500 labels in 1 click)",
            "Direct USB / Network printer raw spool streaming"
        ],
        default_config={
            "printer_language": "ZPL",
            "dpi": 203,
            "label_format": "4x6",
            "darkness": 15,
        },
        requires_setup=False,
        setup_route="/shipments",
    ),
    PluginDefinition(
        code="MOD-FIN",
        key="branch_cod_reconciliation",
        name="Branch COD Reconciliation",
        description="Multi-branch cash-in-hand tracking, rider cash ledger balance, bank deposit receipt reconciliation.",
        category="finance",
        price_monthly=1999.0,
        icon="Banknote",
        features=[
            "Delivery executive daily cash handover registers",
            "Multi-branch cash-in-safe threshold limits",
            "Bank deposit slip upload & accounting reconciliation",
            "Discrepancy audit log for short / excess cash",
            "Consolidated cashier day-end signoff closure"
        ],
        default_config={
            "max_rider_cash_limit": 50000.0,
            "require_deposit_slip": True,
            "tolerance_limit_inr": 0.0,
        },
        requires_setup=False,
        setup_route="/cash-reconciliation",
    ),
    PluginDefinition(
        code="MOD-API",
        key="developer_webhooks",
        name="Developer Webhooks & API",
        description="Programmatic REST API keys, granular token scopes, and HMAC SHA-256 outbound webhooks.",
        category="developer",
        price_monthly=3499.0,
        icon="Code",
        features=[
            "Production & Sandbox REST API key generation",
            "Granular permission scopes (shipments.read, booking.create)",
            "HMAC SHA-256 signed outbound event webhooks",
            "Automated webhook retry with exponential backoff",
            "Interactive OpenAPI / Swagger documentation integration"
        ],
        default_config={
            "webhook_retries": 5,
            "webhook_timeout_sec": 10,
            "allowed_ips": "*",
        },
        requires_setup=True,
        setup_route="/settings?tab=api",
    ),
    # ── AI Agents & Automation Modules (ICMS AUTOPILOT) ─────────────────────
    PluginDefinition(
        code="AI-CORE",
        key="ai_agent",
        name="ICMS AUTOPILOT AI Suite (Master Engine)",
        description="Governs LLM orchestrators, multi-tenant cost budgets, circuit breakers, human-approval gates, and AI controls.",
        category="ai",
        price_monthly=4999.0,
        icon="Sparkles",
        plugin_type="ai",
        features=[
            "Master tenant switch for all AI copilots & Ops & Logistics Agent (/ops-agent)",
            "Per-tenant daily LLM token budget & circuit breaker guards",
            "Mandatory human approval gates on financial & booking writes",
            "Tenant-isolated telemetry & Prometheus AI metrics",
            "Instant platform kill-switch & pilot allowlist compliance",
        ],
        default_config={
            "daily_budget_inr": 500.0,
            "circuit_breaker_enabled": True,
            "require_financial_approval": True,
        },
        requires_setup=True,
        setup_route="/ai-assistant",
    ),
    PluginDefinition(
        code="AI-ADMIN",
        key="ai_command_center",
        name="Admin AI Command Center & Work Sessions",
        description="Full-screen executive AI workspace with daily BI briefs, prioritized pending work queue, guided tasks & profit agent.",
        category="ai",
        price_monthly=0.0,
        icon="Bot",
        plugin_type="ai",
        features=[
            "Daily & comparative Business Intelligence reports",
            "Cross-department prioritized pending work queue",
            "Guided work sessions with single-use action confirmations",
            "Proactive operational insights & anomaly alerts",
            "Profit & routing decision copilot (read-only finance)",
        ],
        default_config={
            "enable_daily_bi": True,
            "enable_pending_work": True,
            "enable_proactive_insights": True,
            "enable_profit_agent": True,
        },
        requires_setup=False,
        setup_route="/ai-assistant",
    ),
    PluginDefinition(
        code="AI-CONCIERGE",
        key="ai_customer_concierge",
        name="Customer AI Concierge & Synchronized Booking",
        description="Public website assistant, synchronized two-way booking AI, quotation & support triage, and staff live-takeover queue.",
        category="ai",
        price_monthly=0.0,
        icon="Headphones",
        plugin_type="ai",
        features=[
            "Public website assistant widget with rate & tracking tools",
            "Real-time synchronized AI <-> /book shipment form state",
            "Sticky multi-turn lead, quote, support & payment concierge",
            "Human staff claim, transfer, reply & stale-reclaim console",
            "Strict signed-in scoping on booking & payment flows",
        ],
        default_config={
            "enable_booking_sync": True,
            "enable_human_takeover": True,
            "stale_reclaim_minutes": 30,
        },
        requires_setup=False,
        setup_route="/ai-assistant-console",
    ),
    PluginDefinition(
        code="AI-OPS",
        key="ai_ops_copilot",
        name="Operations, Pickup, Hub & Vendor AI Copilot",
        description="Staff operations orchestrator covering dynamic pricing, pickup routing, hub status, vendor SLA audits, QA & KYC triage.",
        category="ai",
        price_monthly=0.0,
        icon="Cpu",
        plugin_type="ai",
        features=[
            "Ops & Logistics Agent (/ops-agent): staff booking, executive roster & IST EOD closure",
            "Ops Concierge unified router for operations & hub teams",
            "Pickup failure analysis & assignment recommendations",
            "Courier vendor SLA compliance & tariff reconciliation copilot",
            "QA exception triage & stuck-shipment anomaly detection",
            "Role-gated AI tool registry with confirmation previews",
        ],
        default_config={
            "enable_pricing": True,
            "enable_pickup": True,
            "enable_hub": True,
            "enable_vendor": True,
            "enable_qa_exception": True,
            "enable_kyc_review": True,
        },
        requires_setup=False,
        setup_route="/ops-agent",
    ),
    PluginDefinition(
        code="AI-FIN",
        key="ai_finance_copilot",
        name="Finance, Ledger Dunning & Payment AI Agent",
        description="Finance-scoped copilot for invoice status, payment link previews, accounts aging audits & COD cash verification.",
        category="ai",
        price_monthly=0.0,
        icon="Wallet",
        plugin_type="ai",
        features=[
            "Accounts ledger aging & overdue dunning drafts",
            "Customer invoice & payment status verification",
            "COD cash handover summary copilot",
            "Finance-only RBAC isolation (hidden from non-finance roles)",
            "Approval-gated payment link & financial actions",
        ],
        default_config={
            "enable_payment_agent": True,
            "enable_accounts_audit": True,
            "enable_cash_copilot": True,
            "require_approval": True,
        },
        requires_setup=False,
        setup_route="/finance",
    ),
    PluginDefinition(
        code="AI-GROWTH",
        key="ai_growth_crm",
        name="CRM, Marketing, Coupons & Retention AI Suite",
        description="Automated lead qualification, churn prediction scans, quotation follow-up sweeps, campaign batching & promo CMS drafts.",
        category="ai",
        price_monthly=0.0,
        icon="Megaphone",
        plugin_type="ai",
        features=[
            "AI lead scoring & CRM pipeline follow-up copilot",
            "Scheduled daily customer churn & retention assessment",
            "Automated pending quotation follow-up scan",
            "Approved marketing campaign batch dispatcher",
            "AI promo coupon & landing page CMS copy assistant",
        ],
        default_config={
            "enable_lead_scoring": True,
            "enable_campaign_cron": True,
            "enable_retention_scan": True,
            "enable_quote_followup_cron": True,
        },
        requires_setup=False,
        setup_route="/crm",
    ),
    PluginDefinition(
        code="AI-DOC-RAG",
        key="ai_document_rag",
        name="Document AI (OCR/KYC) & Tenant RAG KB",
        description="Automated OCR classification & field extraction for invoices/Aadhaar/Passport/GSTIN plus tenant-scoped vector knowledge search.",
        category="ai",
        price_monthly=0.0,
        icon="FileScan",
        plugin_type="ai",
        features=[
            "Multi-format PDF & image OCR text extraction",
            "Commercial invoice & KYC document classification",
            "Confidence threshold gating with needs-review guardrails",
            "Tenant-isolated RAG vector store ingestion & retrieval",
            "Gated document & policy Q&A grounding",
        ],
        default_config={
            "ocr_confidence_threshold": 0.75,
            "include_shared_kb": True,
            "auto_flag_needs_review": True,
        },
        requires_setup=True,
        setup_route="/kyc",
    ),
    PluginDefinition(
        code="AUTO-FLOW",
        key="automation_workflows",
        name="Event Automation Engine (16 Workflows)",
        description="Idempotent event & sweep engine covering lead follow-up, quote delivery, NDR recovery, payment reminders, POD & dunning.",
        category="automation",
        price_monthly=1999.0,
        icon="Workflow",
        plugin_type="automation",
        features=[
            "16 pre-configured logistics workflows (WF-01 to WF-16)",
            "Idempotency locks & retry policies across domain events",
            "Quote-to-booking & automated quote delivery triggers",
            "Payment reminder & export compliance scheduled sweeps",
            "Honest WhatsApp/Email/Voice dispatch respecting MOD-NOTIF",
        ],
        default_config={
            "enabled_workflows": ["all"],
            "disabled_workflows": [],
            "max_retries": 3,
            "payment_reminder_hours": 2,
        },
        requires_setup=False,
        setup_route="/ai-assistant",
    ),
]

PLUGINS_BY_KEY: Dict[str, PluginDefinition] = {p.key: p for p in CANONICAL_PLUGINS}


def get_plugin_status_for_tenant(tenant: Tenant, db: Session) -> List[Dict[str, Any]]:
    """Resolve live enablement, pricing, and configuration for all plugins for a given tenant."""
    from app.core.feature_flags import (
        PARENTS,
        is_ai_feature,
        is_global_ai_enabled,
        is_tenant_allowed_for_pilot,
    )

    # 1. Inspect base plan features
    plan_features = {}
    if tenant.plan and tenant.plan.features:
        try:
            plan_features = (
                json.loads(tenant.plan.features)
                if isinstance(tenant.plan.features, str)
                else tenant.plan.features
            )
        except Exception:
            plan_features = {}
    elif tenant.plan_id:
        plan = db.query(Plan).filter(Plan.id == tenant.plan_id).first()
        if plan and plan.features:
            try:
                plan_features = (
                    json.loads(plan.features)
                    if isinstance(plan.features, str)
                    else plan.features
                )
            except Exception:
                plan_features = {}

    # 2. Inspect tenant-level feature overrides
    tenant_features = {
        tf.feature_key: tf
        for tf in db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).all()
    }

    global_ai_ok = is_global_ai_enabled()
    pilot_ai_ok = is_tenant_allowed_for_pilot(tenant.id)

    def _raw_enabled(feature_key: str) -> bool:
        tf_row = tenant_features.get(feature_key)
        if tf_row is not None:
            return bool(tf_row.is_enabled)
        if feature_key in plan_features:
            return bool(plan_features.get(feature_key, False))
        # Child AI modules inherit enabled state from parent `ai_agent` unless overridden
        if PARENTS.get(feature_key) == "ai_agent":
            return True
        return False

    result = []
    for plugin in CANONICAL_PLUGINS:
        included_in_plan = bool(plan_features.get(plugin.key, False))
        tf = tenant_features.get(plugin.key)
        parent_key = PARENTS.get(plugin.key)

        config = dict(plugin.default_config)
        if tf is not None and tf.config:
            try:
                parsed_cfg = json.loads(tf.config) if isinstance(tf.config, str) else tf.config
                if isinstance(parsed_cfg, dict):
                    config.update(parsed_cfg)
            except Exception:
                pass

        blocked_reason: Optional[str] = None
        is_enabled = _raw_enabled(plugin.key)

        if is_ai_feature(plugin.key):
            if not global_ai_ok:
                is_enabled = False
                blocked_reason = "AI_DISABLED_GLOBAL"
            elif not pilot_ai_ok:
                is_enabled = False
                blocked_reason = "AI_PILOT_RESTRICTED"

        if parent_key:
            parent_enabled = _raw_enabled(parent_key)
            if is_ai_feature(parent_key) and (not global_ai_ok or not pilot_ai_ok):
                parent_enabled = False
            if not parent_enabled:
                is_enabled = False
                blocked_reason = blocked_reason or f"PARENT_DISABLED:{parent_key}"

        result.append({
            "code": plugin.code,
            "key": plugin.key,
            "name": plugin.name,
            "description": plugin.description,
            "category": plugin.category,
            "price_monthly": plugin.price_monthly,
            "currency": plugin.currency,
            "icon": plugin.icon,
            "features": plugin.features,
            "default_config": plugin.default_config,
            "config": config,
            "is_enabled": is_enabled,
            "included_in_plan": included_in_plan,
            "is_addon": not included_in_plan,
            "requires_setup": plugin.requires_setup,
            "setup_route": plugin.setup_route,
            "plugin_type": plugin.plugin_type,
            "parent_key": parent_key,
            "blocked_reason": blocked_reason,
        })

    return result
