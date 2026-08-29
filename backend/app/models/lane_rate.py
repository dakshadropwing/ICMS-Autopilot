"""Destination lanes and their weight-slab rate cards.

Replaces the hardcoded Python rate tables in app/services/pricing_data.py.
Rates are the vendor's *base cost*; the customer-facing price is derived from
them by the Protected Price formula in pricing_service.

Rates live in the database because the deliverables checklist records the
applicable rate cards as still unconfirmed with the client, and three
conflicting tariff families exist in uniex_info_doc. Finance can correct a rate
without a redeploy, and `source` records where each row came from.
"""
import datetime

from sqlalchemy import (
    Boolean, Column, DateTime, Float, Integer, String, UniqueConstraint,
)

from app.base_class import Base


class DestinationLane(Base):
    """A sellable service to a destination (e.g. 'GB' = UK Express DPD)."""

    __tablename__ = "destination_lanes"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String, unique=True, index=True, nullable=False)   # US, GB, EU-Z1...
    name = Column(String, nullable=False)
    carrier = Column(String, nullable=True)
    service_name = Column(String, nullable=True)
    transit_days = Column(String, nullable=True)

    # Zone actually quoted until postcode-level zone resolution is implemented.
    default_zone = Column(String, nullable=True)

    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)


class LaneCountry(Base):
    """Maps a destination country to its lane. Country names are stored lowercase."""

    __tablename__ = "lane_countries"

    id = Column(Integer, primary_key=True, index=True)
    country_name = Column(String, unique=True, index=True, nullable=False)
    lane_code = Column(String, index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class LaneRate(Base):
    """One weight slab of a lane's rate card.

    `rate_per_kg` multiplied by the chargeable weight gives the base vendor
    cost. A slab applies to weights up to and including `upto_weight_kg`; the
    row with the largest `upto_weight_kg` also covers everything above it.
    """

    __tablename__ = "lane_rates"
    __table_args__ = (
        UniqueConstraint("lane_code", "zone", "upto_weight_kg",
                         name="uq_lane_rate_slab"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lane_code = Column(String, index=True, nullable=False)
    zone = Column(String, nullable=False, default="DEFAULT")
    upto_weight_kg = Column(Float, nullable=False)
    rate_per_kg = Column(Float, nullable=False)

    # Provenance: which document this figure came from. The customer app's
    # matrix blends two different carriers' cards, so this must be auditable.
    source = Column(String, nullable=True)

    effective_from = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)
