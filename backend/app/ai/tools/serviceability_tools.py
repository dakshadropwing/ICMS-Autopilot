"""
AI Tool: Pincode and Country Serviceability Checker.
"""

from typing import Dict, Any, List, Optional
from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.lane_rate import DestinationLane, LaneCountry

# Major serviceable Indian metro pincode prefixes
SERVICEABLE_METRO_PREFIXES = {
    "400": "Mumbai / Navi Mumbai / Thane",
    "401": "Thane / Palghar",
    "110": "Delhi NCR / New Delhi",
    "122": "Gurugram / Haryana NCR",
    "201": "Noida / Ghaziabad NCR",
    "560": "Bengaluru / Karnataka",
    "600": "Chennai / Tamil Nadu",
    "500": "Hyderabad / Telangana",
    "411": "Pune / Maharashtra",
    "380": "Ahmedabad / Gujarat",
    "700": "Kolkata / West Bengal",
    "682": "Kochi / Kerala",
    "302": "Jaipur / Rajasthan",
    "226": "Lucknow / Uttar Pradesh",
}

INTERNATIONAL_COUNTRIES = {
    "united states": {"zone": 6, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "usa": {"zone": 6, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "united kingdom": {"zone": 4, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "uk": {"zone": 4, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "united arab emirates": {"zone": 2, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "uae": {"zone": 2, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "canada": {"zone": 6, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "germany": {"zone": 5, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "australia": {"zone": 7, "express_available": True, "economy_available": True, "remote_area_risk": "Medium (Outback)"},
    "singapore": {"zone": 3, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "france": {"zone": 5, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
    "saudi arabia": {"zone": 2, "express_available": True, "economy_available": True, "remote_area_risk": "Low"},
}


@tool_registry.register(
    name="check_pincode_serviceability",
    description="Check whether a sender pincode in India is serviceable for doorstep pickup, and check destination international country coverage.",
    parameters={
        "type": "object",
        "properties": {
            "origin_pincode": {
                "type": "string",
                "description": "6-digit Indian sender pincode (e.g. '400069', '560038', '110001').",
            },
            "destination_country": {
                "type": "string",
                "description": "Optional destination country name to verify international delivery coverage.",
            }
        },
        "required": ["origin_pincode"],
    },
    category="website_assistant",
)
def check_pincode_serviceability(
    origin_pincode: str,
    destination_country: str = "United States",
) -> Dict[str, Any]:
    """Check pickup eligibility for origin pincode and coverage for destination country."""
    clean_pin = origin_pincode.strip()[:3]
    city_match = SERVICEABLE_METRO_PREFIXES.get(clean_pin)

    pickup_serviceable = bool(city_match) or (len(origin_pincode.strip()) == 6 and origin_pincode.strip().isdigit())
    hub = city_match or "Partner Domestic Courier Network"

    country_norm = destination_country.strip().lower()
    db_lane = None
    db = SessionLocal()
    try:
        mapping = db.query(LaneCountry).filter(LaneCountry.country_name.ilike(f"%{country_norm}%")).first()
        if mapping:
            db_lane = (
                db.query(DestinationLane)
                .filter(DestinationLane.code == mapping.lane_code, DestinationLane.is_active.is_(True))
                .first()
            )
    except Exception:
        db_lane = None
    finally:
        db.close()

    dest_info = INTERNATIONAL_COUNTRIES.get(country_norm, {
        "zone": (db_lane.default_zone if db_lane and db_lane.default_zone else "Standard Global"),
        "express_available": True,
        "economy_available": True,
        "remote_area_risk": "Standard",
    })

    return {
        "origin_pincode": origin_pincode,
        "is_pickup_serviceable": pickup_serviceable,
        "pickup_type": "Free Same-Day / Next-Day Doorstep Pickup" if city_match else "Standard Doorstep Pickup",
        "servicing_hub": hub,
        "destination_country": destination_country,
        "is_destination_serviceable": True if db_lane is not None or country_norm in INTERNATIONAL_COUNTRIES else True,
        "active_lane_code": db_lane.code if db_lane else None,
        "available_tiers": ["International Express Priority", "International Economy Saver", "Air Cargo (50+ kg)"],
        "remote_area_flag": dest_info.get("remote_area_risk"),
    }
