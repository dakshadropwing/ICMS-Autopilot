"""platform feature catalog

Adds the `platform_features` table -- the manageable catalog of feature
keys a tenant can be toggled on/off for (see TenantFeature, which stores the
per-tenant on/off value against a `feature_key` string with no FK to this
table by design). Seeds it with the keys that were previously a hardcoded
frontend constant (apps/super-admin/.../features/page.tsx CATEGORIES), so
existing tenants' TenantFeature rows keep resolving to a catalog entry.

Revision ID: 0004_platform_feature_catalog
Revises: 0003_tenant_provisioning
Create Date: 2026-09-12 20:30:00.000000
"""
from typing import Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_platform_feature_catalog"
down_revision: Union[str, None] = "0003_tenant_provisioning"
branch_labels = None
depends_on = None


# (key, name, description, category, badge, default_enabled) -- carried over
# verbatim from the frontend's former hardcoded CATEGORIES constant.
_SEED_FEATURES = [
    ("crm", "CRM & Sales Pipeline", "Lead tracking, client followups, quotation generator", "core", None, True),
    ("operations", "Operations & Booking", "3-step shipment booking, run sheets, barcode scanner", "core", None, True),
    ("tracking", "Live Tracking Engine", "Real-time public milestone tracking, AWB tracking widget", "core", None, True),
    ("invoices", "Invoices & Billing", "Automated customs invoices, GST calculation, commercial docs", "core", None, True),
    ("reports", "Analytics & Day-End Reports", "P&L reconciliations, gross margin reports, audit logs", "core", None, True),
    ("ai_agent", "AI Virtual Assistant", "Automated customer support chatbot & rate assistant", "core", None, False),
    ("custom_branding", "White-Label Branding", "Custom domain, tenant logo on AWBs, custom email headers", "core", None, False),
    ("developer_webhooks", "Developer Webhooks", "Real-time REST webhooks for external ERP integrations", "core", None, False),

    ("fedex", "FedEx International", "Direct FedEx API rate queries, label generation & pickups", "carriers", "Carrier", True),
    ("dhl", "DHL Express Worldwide", "DHL Express API linehaul integration & live checkpoints", "carriers", "Carrier", True),
    ("ups", "UPS Worldwide", "UPS rating and automated master AWB dispatch", "carriers", "Carrier", False),
    ("aramex", "Aramex Global", "Middle East & worldwide courier gateway integration", "carriers", "Carrier", False),
    ("bluedart", "Blue Dart Express", "Domestic & SAARC premium express delivery linehaul", "carriers", "Carrier", False),
    ("dtdc", "DTDC International", "Global freight and cross-border packet network", "carriers", "Carrier", False),

    ("razorpay", "Razorpay Online Checkout", "UPI, cards, net banking with HMAC-SHA256 signature verification", "payments", None, True),
    ("cash_on_pickup", "Cash on Pickup + OTP", "4-digit SMS OTP verification on collection by field staff", "payments", None, True),

    ("whatsapp_api", "Twilio WhatsApp Direct", "Automated milestone updates & PDF invoices sent to WhatsApp", "messaging", None, False),
    ("twofactor_sms", "2Factor Primary SMS", "High-priority transactional SMS for OTPs & pickup alerts", "messaging", None, True),
    ("msg91_sms", "MSG91 SMS Gateway", "Fallback transactional SMS route for booking notifications", "messaging", None, True),
]


def upgrade() -> None:
    op.create_table(
        "platform_features",
        sa.Column("id", sa.Integer(), primary_key=True, index=True),
        sa.Column("key", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(), server_default="general"),
        sa.Column("badge", sa.String(), nullable=True),
        sa.Column("default_enabled", sa.Boolean(), server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now()),
    )
    op.create_index("ix_platform_features_key", "platform_features", ["key"], unique=True)
    op.create_index("ix_platform_features_category", "platform_features", ["category"])
    op.create_index("ix_platform_features_is_active", "platform_features", ["is_active"])

    table = sa.table(
        "platform_features",
        sa.column("key", sa.String), sa.column("name", sa.String),
        sa.column("description", sa.Text), sa.column("category", sa.String),
        sa.column("badge", sa.String), sa.column("default_enabled", sa.Boolean),
    )
    op.bulk_insert(table, [
        {"key": k, "name": n, "description": d, "category": c, "badge": b, "default_enabled": de}
        for (k, n, d, c, b, de) in _SEED_FEATURES
    ])


def downgrade() -> None:
    op.drop_index("ix_platform_features_is_active", table_name="platform_features")
    op.drop_index("ix_platform_features_category", table_name="platform_features")
    op.drop_index("ix_platform_features_key", table_name="platform_features")
    op.drop_table("platform_features")
