from pydantic import BaseModel
from typing import List, Optional


class PricingRequest(BaseModel):
    destination_country: str
    actual_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    category: Optional[str] = None
    is_commercial: bool = False     # CSB-V commercial filing surcharge (+₹1,500)
    is_food_herbal: bool = False    # Food / Herbal phytosanitary clearance (+₹850)


class CourierOption(BaseModel):
    courier_name: str
    service_name: str
    estimated_days: str
    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    base_rate: float
    fuel_surcharge: float
    surcharges: float = 0.0         # Add-ons: commercial filing, food/herbal clearance, etc.
    total_before_gst: float
    gst: float
    total: float
    currency: str = "INR"


class PricingResponse(BaseModel):
    destination_country: str
    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    options: List[CourierOption]
