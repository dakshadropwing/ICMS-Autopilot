"""
ICMS Standard Modular Software Plugins Registry & Entitlement Engine (Zero-AI).

Pure deterministic software logic for 7 canonical enterprise logistics plugins:
1. MOD-HUB: Advanced Hub Sortation & Bagging Engine
2. MOD-CRM: Corporate B2B Credit Ledger & Consolidated Billing
3. MOD-NOTIF: WhatsApp & SMS Gateway
4. MOD-LABEL: White-Label Domain & Edge TLS
5. MOD-PRINT: Direct Thermal 4x6 Printing Engine
6. MOD-FIN: Branch COD Reconciliation & Cash Ledger
7. MOD-API: Developer Webhooks & REST API Engine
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
]

PLUGINS_BY_KEY: Dict[str, PluginDefinition] = {p.key: p for p in CANONICAL_PLUGINS}


def get_plugin_status_for_tenant(tenant: Tenant, db: Session) -> List[Dict[str, Any]]:
    """Resolve live enablement, pricing, and configuration for all 7 plugins for a given tenant."""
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

    result = []
    for plugin in CANONICAL_PLUGINS:
        included_in_plan = bool(plan_features.get(plugin.key, False))
        tf = tenant_features.get(plugin.key)

        is_enabled = False
        config = dict(plugin.default_config)

        if tf is not None:
            is_enabled = bool(tf.is_enabled)
            if tf.config:
                try:
                    parsed_cfg = json.loads(tf.config) if isinstance(tf.config, str) else tf.config
                    if isinstance(parsed_cfg, dict):
                        config.update(parsed_cfg)
                except Exception:
                    pass
        else:
            # Fall back to plan entitlement or default
            is_enabled = included_in_plan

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
        })

    return result
