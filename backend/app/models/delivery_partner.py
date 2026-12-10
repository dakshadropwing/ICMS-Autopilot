"""Delivery-partner (vendor) rate-card engine.

UniEx is a middleman: it buys linehaul from delivery partners (DHL, FedEx,
Atlantic, UPS, Aramex ...) at the partner's *cost* rate card and resells to the
customer at cost + fuel + GST + margin. Each partner prices differently
(country->zone letter/number, weight x zone matrix, per-kg brackets, doc vs
parcel), so rate cards live in the database and are populated by per-vendor
rule-based Excel/PDF import or by manual entry in the admin panel.

Three tables model any vendor:
  * DeliveryPartner   - the vendor and its pricing knobs (fuel %, GST %, margin,
                        rate basis, derived multiplier).
  * PartnerZone       - how a destination (country or postcode) maps to the
                        vendor's zone, optionally per service.
  * PartnerRateSlab   - one weight slab of the vendor's zone rate matrix, storing
                        the *vendor cost* (never the customer price).
"""
import datetime

from sqlalchemy import (
    Boolean, Column, DateTime, Float, Integer, String, UniqueConstraint, Index,
)

from app.base_class import Base


class DeliveryPartner(Base):
    """A delivery partner (vendor) and its pricing configuration."""

    __tablename__ = "delivery_partners"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, index=True, nullable=False)  # DHL, FEDEX, ATLANTIC
    name = Column(String(120), nullable=False)
    is_active = Column(Boolean, default=True)

    # RATE_CARD -> look up imported PartnerRateSlab rows (exact cost).
    # DERIVED   -> no rate card of its own; cost = reference base * derived_multiplier
    #              (used for UPS / Aramex until their sheets arrive).
    pricing_mode = Column(String(20), default="RATE_CARD")
    derived_multiplier = Column(Float, default=1.0)
    derived_reference = Column(String(50), default="DHL")  # which RATE_CARD vendor to base off

    # Surcharges added on top of the vendor base cost (client rule: always add).
    fuel_percentage = Column(Float, default=0.0)
    gst_percentage = Column(Float, nullable=True)   # falls back to global PricingConfig.gst_percentage
    awb_fee = Column(Float, default=0.0)
    covid_surcharge = Column(Float, default=0.0)
    # Additional surcharges & gates added per partner criteria
    percentage_surcharge = Column(Float, nullable=True, default=0.0)
    per_kg_surcharge = Column(Float, nullable=True, default=0.0)

    # Per-partner margin override (Protected Price = max of the three). NULL ->
    # fall back to the global PricingConfig margin rule.
    margin_percentage = Column(Float, nullable=True)
    margin_flat_inr = Column(Float, nullable=True)
    margin_per_kg_inr = Column(Float, nullable=True)

    min_chargeable_weight_kg = Column(Float, nullable=True)  # NULL -> global default
    min_cost = Column(Float, nullable=True, default=0.0)        # Minimum base cost gate floor (INR)
    estimated_days = Column(String(60), default="3-6 Business Days")
    default_service = Column(String(60), nullable=True)      # e.g. Express Worldwide

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)


class PartnerZone(Base):
    """Maps a destination to a vendor zone.

    match_type:
      COUNTRY         - match_value is a lowercase country name/alias.
      POSTCODE_PREFIX - match_value is a leading postcode/FSA fragment (e.g. 'L3P').
      POSTCODE_RANGE  - match_value is 'START-END' numeric postal range.
    Longer/prefix matches win over COUNTRY so a remote postcode can override the
    country-level zone.
    """

    __tablename__ = "partner_zones"
    __table_args__ = (
        Index("ix_partner_zone_lookup", "partner_code", "match_type", "match_value"),
    )

    id = Column(Integer, primary_key=True, index=True)
    partner_code = Column(String(50), index=True, nullable=False)
    match_type = Column(String(20), default="COUNTRY", nullable=False)
    match_value = Column(String(120), index=True, nullable=False)
    origin_country = Column(String(120), nullable=True)
    country = Column(String(120), nullable=True)  # owning country for postcode rows
    zone = Column(String(30), nullable=False)     # 'A', '7', 'Zone 2'
    service = Column(String(60), nullable=True)   # SELF, PREMIUM GROUND, ... (optional)

    source = Column(String(120), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)


class PartnerZoneRule(Base):
    """Exception rules (margins/gates) for a specific vendor's zone."""
    __tablename__ = "partner_zone_rules"
    __table_args__ = (
        UniqueConstraint("partner_code", "zone", name="uq_partner_zone_rule"),
    )

    id = Column(Integer, primary_key=True, index=True)
    partner_code = Column(String(50), index=True, nullable=False)
    zone = Column(String(30), nullable=False)

    percentage_surcharge = Column(Float, nullable=True)
    per_kg_surcharge = Column(Float, nullable=True)
    min_cost = Column(Float, nullable=True)
    
    margin_percentage = Column(Float, nullable=True)
    margin_flat_inr = Column(Float, nullable=True)
    margin_per_kg_inr = Column(Float, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)


class PartnerRateSlab(Base):
    """One weight slab of a vendor's zone rate matrix (vendor COST).

    A slab applies to chargeable weights in (from_weight_kg, upto_weight_kg]
    (from_weight_kg defaults to 0, so existing single-sided rows behave exactly
    as before); the row with the largest `upto_weight_kg` for a
    (zone, service, category) also covers everything heavier.

    rate_basis:
      FLAT   - `rate` is the total vendor cost for the whole shipment in this slab
               (DHL / FedEx up-to-20kg matrices).
      PER_KG - `rate` is charged per chargeable kg (Atlantic brackets, FedEx
               >20kg per-kg slabs).
    category: broad shipment type — DOC (documents), PARCEL (general), or a
      finer item category (ELECTRONICS, CLOTHING, OTHER, ...) when a partner's
      rate card actually differentiates on it. Free-text so a new vendor's
      own category labels can be imported without a code change.

    effective_from / effective_to: optional date-range a rate is valid for,
    so a rate-card revision can be entered ahead of time or retired without
    deleting history. NULL on either side means unbounded in that direction.
    """

    __tablename__ = "partner_rate_slabs"
    __table_args__ = (
        UniqueConstraint(
            "partner_code", "service", "category", "zone", "from_weight_kg", "upto_weight_kg",
            name="uq_partner_rate_slab",
        ),
        Index("ix_partner_slab_lookup", "partner_code", "zone", "category"),
    )

    id = Column(Integer, primary_key=True, index=True)
    partner_code = Column(String(50), index=True, nullable=False)
    service = Column(String(60), default="", nullable=False)     # '' = any service
    category = Column(String(20), default="PARCEL", nullable=False)
    zone = Column(String(30), nullable=False)
    from_weight_kg = Column(Float, default=0.0, nullable=False)  # exclusive lower bound
    upto_weight_kg = Column(Float, nullable=False)                # inclusive upper bound
    rate = Column(Float, nullable=False)
    rate_basis = Column(String(20), default="FLAT", nullable=False)

    # Configurable pricing parameters per Rate Basis:
    base_rate = Column(Float, nullable=True)                      # Base/starting flat charge (INR)
    base_weight_kg = Column(Float, nullable=True)                 # Base weight covered by base_rate (KG)
    increment_step_kg = Column(Float, nullable=True, default=1.0) # Weight increment step (KG, e.g. 0.5 or 1.0)
    min_charge = Column(Float, nullable=True)                     # Minimum base cost floor for this slab (INR)
    min_weight_kg = Column(Float, nullable=True)                  # Minimum chargeable weight floor for this slab (KG)

    source = Column(String(120), nullable=True)
    effective_from = Column(DateTime, nullable=True)
    effective_to = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)
