"""Moved verbatim from the monolith (backend/app/models/tenant.py).

Same columns/relationships, EXCEPT the `users` relationship back to `User`
is removed -- `User` does not live in this service's database (it stays in
the monolith). Everything else is unchanged.
"""
import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from app.base_class import Base


class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(Integer, primary_key=True, index=True)
    company_name = Column(String, nullable=False, index=True)
    slug = Column(String, unique=True, nullable=False, index=True)
    legal_name = Column(String, nullable=True)
    email = Column(String, nullable=True, index=True)
    phone = Column(String, nullable=True)
    address = Column(Text, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    country = Column(String, default="India")
    gst_number = Column(String, nullable=True)
    logo_url = Column(String, nullable=True)
    status = Column(String, default="active", index=True)  # pending, trial, active, suspended, cancelled, expired
    plan_id = Column(Integer, ForeignKey("plans.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    activation_date = Column(DateTime, nullable=True)
    subscription_ends_at = Column(DateTime, nullable=True, index=True)
    last_payment_date = Column(DateTime, nullable=True)
    grace_period_days = Column(Integer, default=3)
    reminder_sent_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    rate_limit_rpm = Column(Integer, default=120)

    # Outbound webhook for lifecycle events (tenant.created, suspended, etc.)
    webhook_url = Column(String, nullable=True)
    webhook_secret = Column(String, nullable=True)   # per-tenant HMAC signing secret (shown once on creation/rotation)
    webhook_events = Column(Text, nullable=True)     # JSON list of subscribed events; NULL = all events

    # Provisioning state machine -- see create_tenant/retry_tenant_provisioning
    # in app/services/superadmin_service.py.
    # "created" -> "subscription_created" -> "features_configured" ->
    # "admin_user_created" -> "ready", or "failed" (provisioning_error set)
    # at any step, resumable via retry_tenant_provisioning().
    provisioning_status = Column(String, default="created", index=True, nullable=False)
    provisioning_error = Column(Text, nullable=True)
    # The intended tenant-admin's identity, held only until the
    # "admin_user_created" step succeeds -- needed so a *retried* run can
    # invite the same person without the original request payload. Never
    # holds the admin's password (that step is idempotent/re-runnable via
    # the monolith generating a fresh one on retry instead).
    pending_admin_name = Column(String, nullable=True)
    pending_admin_email = Column(String, nullable=True)
    pending_admin_phone = Column(String, nullable=True)

    # Relationships (NOTE: no `users` relationship here -- User lives in the
    # monolith's database, not this one; see app/services/monolith_client.py)
    plan = relationship("Plan", back_populates="tenants")
    features = relationship("TenantFeature", back_populates="tenant", cascade="all, delete-orphan")
    subscriptions = relationship("TenantSubscription", back_populates="tenant", cascade="all, delete-orphan")
    domains = relationship("TenantDomain", back_populates="tenant", cascade="all, delete-orphan")
    branding = relationship("TenantBranding", back_populates="tenant", uselist=False, cascade="all, delete-orphan")
    integration_overrides = relationship("TenantIntegrationOverride", back_populates="tenant", cascade="all, delete-orphan")


class TenantDomain(Base):
    __tablename__ = "tenant_domains"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    domain = Column(String, unique=True, nullable=False, index=True)  # e.g. "admin.mycourier.com" or "demo.uniex.in"
    is_primary = Column(Boolean, default=False)
    is_verified = Column(Boolean, default=False)
    ssl_status = Column(String, default="pending")
    verified_at = Column(DateTime, nullable=True)

    tenant = relationship("Tenant", back_populates="domains")


class TenantBranding(Base):
    __tablename__ = "tenant_branding"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), unique=True, nullable=False, index=True)
    logo_url = Column(String, nullable=True)
    favicon_url = Column(String, nullable=True)
    primary_color = Column(String, default="#000000")
    secondary_color = Column(String, default="#FFFFFF")
    theme_css = Column(Text, nullable=True)
    white_label_portal_name = Column(String, nullable=True)  # E.g., "MyCourier Admin Portal"

    tenant = relationship("Tenant", back_populates="branding")


class Plan(Base):
    __tablename__ = "plans"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    code = Column(String, unique=True, nullable=False, index=True)  # starter, professional, enterprise, custom
    price_monthly = Column(Float, default=0.0)
    price_annual = Column(Float, default=0.0)
    max_users = Column(Integer, default=10)
    max_shipments_per_month = Column(Integer, default=500)
    max_customers = Column(Integer, default=1000)
    features = Column(Text, default="{}")  # JSON string of enabled modules
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    tenants = relationship("Tenant", back_populates="plan")
    subscriptions = relationship("TenantSubscription", back_populates="plan")


class TenantSubscription(Base):
    __tablename__ = "tenant_subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    plan_id = Column(Integer, ForeignKey("plans.id"), nullable=False)
    status = Column(String, default="active", index=True)  # active, past_due, cancelled, trialing, expired
    billing_cycle = Column(String, default="monthly")  # monthly, custom_months, annual
    duration_months = Column(Integer, default=1)
    amount = Column(Float, default=0.0)
    currency = Column(String, default="INR")
    start_date = Column(DateTime, default=datetime.datetime.utcnow)
    renewal_date = Column(DateTime, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)

    tenant = relationship("Tenant", back_populates="subscriptions")
    plan = relationship("Plan", back_populates="subscriptions")


class TenantFeature(Base):
    __tablename__ = "tenant_features"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    feature_key = Column(String, nullable=False, index=True)  # crm, operations, tracking, invoices, reports, ai_agent, custom_branding, whatsapp_api, developer_webhooks
    is_enabled = Column(Boolean, default=True)
    config = Column(Text, default="{}")  # JSON string with custom configuration parameters

    tenant = relationship("Tenant", back_populates="features")


class PlatformFeature(Base):
    """The catalog of feature keys tenants can be toggled on/off for.

    `TenantFeature.feature_key` is a free-text string with no FK to this
    table on purpose -- deleting a catalog entry here must never risk
    cascading into (or being blocked by) a tenant's existing flag rows.
    This table exists purely so super-admins can define/retire feature
    keys from the UI instead of them being a hardcoded frontend constant.
    """
    __tablename__ = "platform_features"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String, unique=True, nullable=False, index=True)  # e.g. "custom_branding"
    name = Column(String, nullable=False)  # display label, e.g. "White-Label Branding"
    description = Column(Text, nullable=True)
    category = Column(String, default="general", index=True)  # core, carriers, payments, messaging, ...
    badge = Column(String, nullable=True)  # e.g. "Carrier" -- purely cosmetic
    default_enabled = Column(Boolean, default=False)  # value new tenants start with
    is_active = Column(Boolean, default=True, index=True)  # soft-retire without breaking tenant history
    parent_key = Column(String, nullable=True, index=True)  # sub-feature of this module key (None = a module / add-on)
    sort_order = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class GlobalIntegration(Base):
    __tablename__ = "global_integrations"

    id = Column(Integer, primary_key=True, index=True)
    provider_code = Column(String, unique=True, nullable=False, index=True)  # fedex, dhl, ups, aramex, bluedart, dtdc, razorpay, twilio, msg91
    name = Column(String, nullable=False)
    category = Column(String, default="courier", index=True)  # courier, payment, messaging, maps
    is_enabled = Column(Boolean, default=True)
    environment = Column(String, default="sandbox")  # sandbox, production
    credentials_json = Column(Text, default="{}")  # Encrypted/secured JSON store with api_key, api_secret, account_number, webhook_secret
    supported_services = Column(Text, default="*")
    supported_countries = Column(Text, default="*")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class TenantIntegrationOverride(Base):
    __tablename__ = "tenant_integration_overrides"
    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    provider_code = Column(String, nullable=False, index=True)  # e.g. "fedex"
    is_enabled = Column(Boolean, default=True)
    environment = Column(String, default="sandbox")  # sandbox, production
    credentials_json = Column(Text, default="{}")  # NEVER return raw in API
    config_json = Column(Text, default="{}")  # non-secret config
    last_tested_at = Column(DateTime, nullable=True)
    last_test_success = Column(Boolean, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    tenant = relationship("Tenant", back_populates="integration_overrides")

    __table_args__ = (UniqueConstraint("tenant_id", "provider_code", name="uq_tenant_integration"),)


class GlobalMasterData(Base):
    __tablename__ = "global_master_data"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String, nullable=False, index=True)  # country, currency, tax_slab, courier_code, hs_code
    code = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    parent_code = Column(String, nullable=True)
    metadata_json = Column(Text, default="{}")
    is_active = Column(Boolean, default=True)
