"""
Pricing configuration and country rate overrides models.
Allows superadmin/finance to dynamically adjust fuel surcharges, GST %, courier multipliers,
and per-country per-kg base rates without redeploying code.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, UniqueConstraint
from app.base_class import Base


class PricingConfig(Base):
    """Single-row table holding every tunable pricing input.

    The spec requires "Protected Price must be configurable", and the
    deliverables checklist lists the volumetric divisor and the mismatch
    threshold as questions still open with the client. Everything here is
    therefore a stored value rather than a Python constant, so the numbers can
    change without a redeploy once the client confirms them.
    """

    __tablename__ = "pricing_configs"

    id = Column(Integer, primary_key=True, index=True)

    # Tenant-scoped pricing (B5). NULL = the platform-wide default config that
    # every tenant falls back to when it has no override row of its own. A
    # non-NULL row is one tenant's private tuning of the numbers below.
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)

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

    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class CountryRateOverride(Base):
    __tablename__ = "country_rate_overrides"
    # B5: uniqueness is now per-tenant, not global. Two tenants may each define
    # their own rate for "United States"; NULL tenant_id is the shared default.
    __table_args__ = (
        UniqueConstraint("tenant_id", "country_name", name="uq_country_rate_tenant_country"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # NULL = platform default rate; non-NULL = one tenant's override (B5).
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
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
    
    # Optional boundaries for the rule
    partner_code = Column(String(50), nullable=True, index=True)
    zone = Column(String(30), nullable=True)

    # Overrides
    margin_override_percentage = Column(Float, nullable=True)
    discount_percentage = Column(Float, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)
