"""Pydantic schemas for Pricing Console Prompt 5: Rate Directory, Interactive Rate
Calculator, Rate Sheet Importer & Versioning, and Pricing Automation.
"""
import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class PricingRateRecordCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    carrier_code: str = Field(..., min_length=1, max_length=50)
    carrier_name: Optional[str] = Field(None, max_length=180)
    rate_type: str = Field("carrier", max_length=40)
    service_type: str = Field("Express", max_length=80)
    transport_mode: str = Field("air", max_length=32)
    origin: Optional[str] = Field(None, max_length=120)
    destination: str = Field(..., min_length=1, max_length=120)
    zone: Optional[str] = Field(None, max_length=40)

    charge_basis: str = Field("fixed", max_length=32)
    weight_from_kg: Optional[float] = Field(None, ge=0)
    weight_to_kg: Optional[float] = Field(None, ge=0)
    volume_from_cbm: Optional[float] = Field(None, ge=0)
    volume_to_cbm: Optional[float] = Field(None, ge=0)
    distance_from_km: Optional[float] = Field(None, ge=0)
    distance_to_km: Optional[float] = Field(None, ge=0)

    base_rate: float = Field(0.0, ge=0)
    per_unit_rate: float = Field(0.0, ge=0)
    min_charge: float = Field(0.0, ge=0)
    fuel_surcharge_pct: float = Field(0.0, ge=0, le=100)
    pickup_charge: float = Field(0.0, ge=0)
    delivery_charge: float = Field(0.0, ge=0)
    handling_charge: float = Field(0.0, ge=0)
    additional_charges: float = Field(0.0, ge=0)
    tax_pct: Optional[float] = Field(None, ge=0, le=100)
    transit_days: Optional[str] = Field(None, max_length=60)
    currency: str = Field("INR", min_length=3, max_length=10)

    customer_id: Optional[int] = None
    contract_ref: Optional[str] = Field(None, max_length=120)
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None
    status: Optional[str] = Field("active", max_length=24)
    source: Optional[str] = Field(None, max_length=120)
    notes: Optional[str] = None


class PricingRateRecordUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    carrier_name: Optional[str] = None
    rate_type: Optional[str] = None
    service_type: Optional[str] = None
    transport_mode: Optional[str] = None
    origin: Optional[str] = None
    destination: Optional[str] = None
    zone: Optional[str] = None
    charge_basis: Optional[str] = None
    weight_from_kg: Optional[float] = Field(None, ge=0)
    weight_to_kg: Optional[float] = Field(None, ge=0)
    volume_from_cbm: Optional[float] = Field(None, ge=0)
    volume_to_cbm: Optional[float] = Field(None, ge=0)
    distance_from_km: Optional[float] = Field(None, ge=0)
    distance_to_km: Optional[float] = Field(None, ge=0)
    base_rate: Optional[float] = Field(None, ge=0)
    per_unit_rate: Optional[float] = Field(None, ge=0)
    min_charge: Optional[float] = Field(None, ge=0)
    fuel_surcharge_pct: Optional[float] = Field(None, ge=0, le=100)
    pickup_charge: Optional[float] = Field(None, ge=0)
    delivery_charge: Optional[float] = Field(None, ge=0)
    handling_charge: Optional[float] = Field(None, ge=0)
    additional_charges: Optional[float] = Field(None, ge=0)
    tax_pct: Optional[float] = Field(None, ge=0, le=100)
    transit_days: Optional[str] = None
    currency: Optional[str] = None
    customer_id: Optional[int] = None
    contract_ref: Optional[str] = None
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class RateApprovalDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: str = Field(..., pattern="^(approve|reject)$")
    reason: Optional[str] = None


class ConsoleRateCalculatorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    origin: Optional[str] = None
    destination: str = Field(..., min_length=1)
    destination_postal_code: Optional[str] = None
    distance_km: Optional[float] = Field(None, ge=0)
    carrier_code: Optional[str] = "ALL"
    transport_mode: Optional[str] = None
    service_type: Optional[str] = None

    shipment_weight_kg: float = Field(..., gt=0)
    length_cm: Optional[float] = Field(None, gt=0)
    width_cm: Optional[float] = Field(None, gt=0)
    height_cm: Optional[float] = Field(None, gt=0)
    volumetric_weight_kg: Optional[float] = Field(None, ge=0)
    num_packages: int = Field(1, ge=1, le=500)
    shipment_volume_cbm: Optional[float] = Field(None, ge=0)
    chargeable_weight_rule: str = Field("max_actual_volumetric")

    pickup_required: bool = False
    delivery_required: bool = False
    handling_required: bool = False
    additional_services: List[str] = Field(default_factory=list)  # commercial, food_herbal, medicine, electronics, insurance
    declared_value: float = Field(0.0, ge=0)
    fuel_surcharge_override_pct: Optional[float] = Field(None, ge=0, le=100)
    extra_surcharge_amount: float = Field(0.0, ge=0)
    currency: str = Field("INR", min_length=3, max_length=10)
    customer_id: Optional[int] = None
    category: str = Field("parcel")
    as_of_date: Optional[datetime.datetime] = None


class RateSheetCommitPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    import_token: str
    carrier_code: str = Field(..., min_length=1, max_length=50)
    carrier_name: Optional[str] = None
    column_mapping: Dict[str, Optional[int]]
    currency: str = Field("INR", min_length=3, max_length=10)
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None
    rate_type_default: str = "carrier"
    service_type_default: str = "Express"
    transport_mode_default: str = "air"
    dry_run: bool = False
    skip_duplicates: bool = True


class PricingAutomationPolicyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expiry_reminder_days: Optional[int] = Field(None, ge=1, le=180)
    renewal_alert_days: Optional[int] = Field(None, ge=1, le=365)
    unusual_change_threshold_pct: Optional[float] = Field(None, ge=1.0, le=200.0)
    require_approval_for_new_rates: Optional[bool] = None
    require_approval_for_rate_overwrite: Optional[bool] = None
    auto_expire_elapsed_rates: Optional[bool] = None
    block_duplicate_imports: Optional[bool] = None
    default_chargeable_weight_rule: Optional[str] = None
