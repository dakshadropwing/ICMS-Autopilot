from pydantic import BaseModel
from typing import List, Optional


class PricingRequest(BaseModel):
    destination_country: str
    actual_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    category: Optional[str] = None


class PlanFeature(BaseModel):
    text: str
    included: bool


class PlanOption(BaseModel):
    plan_name: str
    plan_label: str
    courier_name: str
    service_name: str
    estimated_days: str
    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    base_rate: float
    fuel_surcharge: float
    total_before_gst: float
    gst: float
    total: float
    currency: str
    features: List[PlanFeature]
    is_popular: bool
    badge_color: str


class PricingResponse(BaseModel):
    destination_country: str
    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    plans: List[PlanOption]
