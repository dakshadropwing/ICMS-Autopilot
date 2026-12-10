"""
AI Tool: Transit Time and Delivery SLA Estimator.
"""

from typing import Dict, Any, Optional
from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.lane_rate import DestinationLane, LaneCountry

TRANSIT_ESTIMATES = {
    "united states": {"dhl": "2-4 business days", "fedex": "3-5 business days", "ups": "3-5 business days", "atlantic": "6-9 business days"},
    "usa": {"dhl": "2-4 business days", "fedex": "3-5 business days", "ups": "3-5 business days", "atlantic": "6-9 business days"},
    "united kingdom": {"dhl": "2-3 business days", "fedex": "2-4 business days", "ups": "3-4 business days", "atlantic": "5-8 business days"},
    "uk": {"dhl": "2-3 business days", "fedex": "2-4 business days", "ups": "3-4 business days", "atlantic": "5-8 business days"},
    "united arab emirates": {"dhl": "2-3 business days", "fedex": "2-3 business days", "aramex": "2-3 business days", "atlantic": "4-6 business days"},
    "uae": {"dhl": "2-3 business days", "fedex": "2-3 business days", "aramex": "2-3 business days", "atlantic": "4-6 business days"},
    "canada": {"dhl": "2-4 business days", "fedex": "3-5 business days", "ups": "3-5 business days", "atlantic": "6-9 business days"},
    "germany": {"dhl": "2-3 business days", "fedex": "3-5 business days", "ups": "3-4 business days", "atlantic": "6-8 business days"},
    "australia": {"dhl": "3-4 business days", "fedex": "3-5 business days", "ups": "4-6 business days", "atlantic": "7-10 business days"},
    "singapore": {"dhl": "2-3 business days", "fedex": "2-4 business days", "ups": "2-4 business days", "atlantic": "4-6 business days"},
}


@tool_registry.register(
    name="estimate_transit_time",
    description="Get estimated international delivery transit times in business days by carrier for a destination country.",
    parameters={
        "type": "object",
        "properties": {
            "destination_country": {
                "type": "string",
                "description": "Destination country name (e.g. 'United States', 'UK', 'UAE', 'Canada', 'Australia').",
            }
        },
        "required": ["destination_country"],
    },
    category="website_assistant",
)
def _lookup_db_transit(destination_country: str) -> Optional[Dict[str, str]]:
    clean = destination_country.strip()
    if not clean:
        return None
    db = SessionLocal()
    try:
        mapping = db.query(LaneCountry).filter(LaneCountry.country_name.ilike(f"%{clean}%")).first()
        if not mapping:
            return None
        lane = (
            db.query(DestinationLane)
            .filter(DestinationLane.code == mapping.lane_code, DestinationLane.is_active.is_(True))
            .first()
        )
        if not lane or not lane.transit_days:
            return None
        carrier_key = (lane.carrier or "standard").strip().lower()
        return {
            "carrier": lane.carrier or "UniEx Partner Carrier",
            "service_name": lane.service_name or lane.name,
            "transit_days": lane.transit_days,
            "carrier_key": carrier_key,
        }
    except Exception:
        return None
    finally:
        db.close()


def estimate_transit_time(destination_country: str) -> Dict[str, Any]:
    norm = destination_country.strip().lower()
    db_lane = _lookup_db_transit(destination_country)
    estimates = dict(TRANSIT_ESTIMATES.get(norm, {
        "dhl": "3-5 business days",
        "fedex": "3-6 business days",
        "ups": "4-7 business days",
        "economy_line": "7-12 business days",
    }))
    if db_lane:
        estimates[db_lane["carrier_key"]] = db_lane["transit_days"]

    return {
        "destination_country": destination_country,
        "fastest_service": (
            f"{db_lane['carrier']} {db_lane['service_name']} ({db_lane['transit_days']})"
            if db_lane else "DHL Express Worldwide (2-4 business days)"
        ),
        "standard_priority": "FedEx International Priority (3-5 business days)",
        "economy_saver": "Atlantic Economy Line (6-9 business days)",
        "carrier_breakdown": estimates,
        "source": "database_lane" if db_lane else "reference_estimate",
        "note": "Transit time excludes customs clearance delays and public holidays.",
    }
