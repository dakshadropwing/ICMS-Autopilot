"""
Pricing configuration and country rate overrides models.
Allows superadmin/finance to dynamically adjust fuel surcharges, GST %, courier multipliers,
and per-country per-kg base rates without redeploying code.

Multi-tenant: PricingConfig and CountryRateOverride are now tenant-scoped.
tenant_id=NULL acts as the platform-wide default, which tenant rows override.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, UniqueConstraint
from app.base_class import Base


class PricingConfig(Base):
    """Per-tenant pricing configuration. tenant_id=NULL is the platform default.

    Each tenant can have its own row. The pricing service fetches the tenant's
    own row first; if absent it falls back to the NULL-tenant platform default.
    This lets tenants customise their own GST %, fuel surcharge, margins etc.
    without affecting any other tenant.
    """

    __tablename__ = "pricing_configs"
    __table_args__ = (
        UniqueConstraint("tenant_id", name="uq_pricing_configs_tenant_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # NULL = platform-wide default; an integer FK targets a tenant row.
    tenant_id = Column(Integer, nullable=True, index=True, default=None)

    # --- Tax -------------------------------------------------------------
    gst_percentage = Column(Float, default=18.0)
    # "inclusive": carrier rate cards are already GST-inclusive, so GST is
    #   broken out of the final price for display (this matches the customer
    #   app, which back-calculates GST from the total).
    # "exclusive": GST is added on top of the final price.
    # UNRESOLVED with the client - see the open-items note. Defaulting to
    # "inclusive" because every rate card in uniex_info_doc says its rates are
    # inclusive of GST, and adding 18% again would double-charge tax.
    gst_mode = Column(String, default="inclusive")

    fuel_surcharge_percentage = Column(Float, default=18.0)

    # --- Weight ----------------------------------------------------------
    # NOT specified in any requirement document. Rate cards conflict:
    # EX MUM /5000, UDS /6000 for UK, Pacific "divisible by 4000 ... but we
    # will charge by 5000 only". Defaulting to 5000, pending client sign-off.
    volumetric_divisor = Column(Float, default=5000.0)
    min_chargeable_weight_kg = Column(Float, default=0.5)
    # Spec says "configured threshold"; the 10% figure is an implementation-plan
    # assumption, not a client-confirmed value.
    weight_mismatch_threshold_pct = Column(Float, default=10.0)

    # --- Protected Price (project-details.pdf 7.2) ------------------------
    # Protected Price = max(Base + 22%, Base + 1200, Base + 150 * chargeable kg)
    margin_percentage = Column(Float, default=22.0)
    margin_flat_inr = Column(Float, default=1200.0)
    margin_per_kg_inr = Column(Float, default=150.0)
    # "If final margin < 3%: CEO/Management Approval Required."
    min_margin_floor_pct = Column(Float, default=3.0)

    # --- Surcharges -------------------------------------------------------
    # EX MUM rate card: "COMMERCIAL/CSB-V ... 25/KG + GST EXTRA OR RS.1500/-
    # ... WHICHEVER IS LOWER" -> min(kg * 25, 1500).
    commercial_per_kg_inr = Column(Float, default=25.0)
    commercial_cap_inr = Column(Float, default=1500.0)
    # Amount NOT specified anywhere. The rate card says only that food/herbal
    # is "allowed with extra charges applied". 450 mirrors the customer app.
    food_herbal_flat_inr = Column(Float, default=450.0)
    # Also unspecified in the requirement docs; 1.5% mirrors the customer app.
    insurance_percentage = Column(Float, default=1.5)

    # --- Pickup executive payout (admin cost line, never shown to customer) --
    # Payout = max(min_flat, per_kg * chargeable_kg, pct% of customer price).
    pickup_payout_min_inr = Column(Float, default=50.0)
    pickup_payout_per_kg_inr = Column(Float, default=10.0)
    pickup_payout_pct = Column(Float, default=2.0)

    # --- Legacy carrier multipliers (retained; see pricing_service) --------
    dhl_multiplier = Column(Float, default=1.0)
    fedex_multiplier = Column(Float, default=1.05)
    ups_multiplier = Column(Float, default=0.95)
    aramex_multiplier = Column(Float, default=0.88)

    # --- 3PL Carrier Routing & Assignment Policy ---
    # "auto" -> auto-assign lowest cost vendor for chosen service tier upon booking
    # "manual" -> keep vendor assignment pending for admin review with recommended lowest-cost vendor
    carrier_assignment_mode = Column(String, default="auto", nullable=True)

    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class CountryRateOverride(Base):
    """Per-tenant, per-country rate override. tenant_id=NULL = platform default."""

    __tablename__ = "country_rate_overrides"
    __table_args__ = (
        UniqueConstraint("tenant_id", "country_name", name="uq_country_rate_overrides_tenant_country"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # NULL = platform-wide override visible to all tenants that have no own row.
    tenant_id = Column(Integer, nullable=True, index=True, default=None)
    country_name = Column(String, index=True, nullable=False)
    per_kg_rate = Column(Float, nullable=False)
    documents_base_rate = Column(Float, default=850.0)
    estimated_days = Column(String, default="3-5 Business Days")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class CustomerPricingRule(Base):
    """Customer-specific pricing exceptions (discounts, margin overrides)."""
    __tablename__ = "customer_pricing_rules"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, index=True, nullable=False)
    # Tenant the customer belongs to — ensures a rule cannot be matched
    # cross-tenant even if customer IDs overlap across tenants in future.
    tenant_id = Column(Integer, nullable=True, index=True, default=None)

    # Optional boundaries for the rule
    partner_code = Column(String(50), nullable=True, index=True)
    zone = Column(String(30), nullable=True)

    # Overrides
    margin_override_percentage = Column(Float, nullable=True)
    discount_percentage = Column(Float, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)
