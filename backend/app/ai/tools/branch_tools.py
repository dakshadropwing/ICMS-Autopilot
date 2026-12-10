"""
AI Tool: UniEx Branch Network and Hub Locator.
"""

from typing import Dict, Any, List
from app.ai.tools.registry import tool_registry

BRANCHES = [
    {
        "city": "Mumbai",
        "hub_name": "UniEx Mumbai Central Corporate HQ & International Cargo Hub",
        "address": "Unit 402, Trade Avenue Logistics Center, Sahar Cargo Road, Andheri East, Mumbai 400069",
        "phone": "+91 22 2830 1122",
        "hours": "Mon-Sat: 8:30 AM - 10:00 PM | Sun: 10:00 AM - 6:00 PM",
        "services": ["Express Drop-off", "Packaging Service", "Customs Advisory", "Doorstep Pickup Hub"],
    },
    {
        "city": "Bengaluru",
        "hub_name": "UniEx Bengaluru Tech Operations Hub",
        "address": "#84, 100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038",
        "phone": "+91 80 4123 8899",
        "hours": "Mon-Sat: 9:00 AM - 9:00 PM",
        "services": ["Express Drop-off", "IT Cargo Packing", "Doorstep Pickup Hub"],
    },
    {
        "city": "Delhi NCR",
        "hub_name": "UniEx Delhi Airport Cargo Terminal",
        "address": "Gate 4, Air Cargo Complex, IGI International Airport T2, New Delhi 110037",
        "phone": "+91 11 2565 4400",
        "hours": "24/7 Operations | Desk: 8:00 AM - 10:00 PM",
        "services": ["Commercial Export Clearance", "24/7 Drop-off", "Cold Chain"],
    },
    {
        "city": "Chennai",
        "hub_name": "UniEx Chennai Express Logistics Hub",
        "address": "Plot 12, Guindy Industrial Estate, Ekkattuthangal, Chennai 600032",
        "phone": "+91 44 2250 1100",
        "hours": "Mon-Sat: 9:00 AM - 8:30 PM",
        "services": ["Express Air Freight", "Textile & Sample Packing"],
    },
    {
        "city": "Hyderabad",
        "hub_name": "UniEx Hyderabad Cyber Hub",
        "address": "Survey 64, Mindspace Junction, HITEC City, Madhapur, Hyderabad 500081",
        "phone": "+91 40 6677 3322",
        "hours": "Mon-Sat: 9:00 AM - 8:00 PM",
        "services": ["Pharma Cold Chain", "Express Parcel Drop-off"],
    },
    {
        "city": "Pune",
        "hub_name": "UniEx Pune Logistics Express Center",
        "address": "Ground Floor, Star Chambers, Viman Nagar, Pune 411014",
        "phone": "+91 20 2663 9900",
        "hours": "Mon-Sat: 9:00 AM - 8:00 PM",
        "services": ["Automobile Part Packing", "Doorstep Pickup Hub"],
    }
]


@tool_registry.register(
    name="find_nearest_branch",
    description="Locate active branch office(s), operating hours, hub address, and phone numbers scoped to the tenant.",
    parameters={
        "type": "object",
        "properties": {
            "city_or_pincode": {
                "type": "string",
                "description": "City name or 6-digit Indian pincode (e.g. 'Mumbai', 'Bengaluru', 'Delhi', '400069').",
            },
            "tenant_id": {
                "type": "integer",
                "description": "Tenant ID whose active hubs/branches should be searched.",
            },
        },
        "required": ["city_or_pincode"],
    },
    category="website_assistant",
)
def find_nearest_branch(city_or_pincode: str, tenant_id: int | None = None) -> Dict[str, Any]:
    query = (city_or_pincode or "").strip().lower()

    if tenant_id is not None:
        from app.database import SessionLocal
        from app.models.hub import Hub

        db = SessionLocal()
        try:
            hubs = (
                db.query(Hub)
                .filter(Hub.tenant_id == int(tenant_id), Hub.is_active.is_(True))
                .all()
            )
            matched_hubs = []
            for h in hubs:
                city_l = (h.city or "").lower()
                name_l = (h.name or "").lower()
                addr_l = (h.address or "").lower()
                pin_s = (h.pincode or "").strip()
                serv_s = (h.serviceable_pincodes or "")
                if (
                    not query
                    or (city_l and (query in city_l or city_l in query))
                    or (name_l and query in name_l)
                    or (addr_l and query in addr_l)
                    or (pin_s and query == pin_s)
                    or (serv_s and query in serv_s)
                ):
                    matched_hubs.append({
                        "hub_id": h.id,
                        "tenant_id": h.tenant_id,
                        "city": h.city or "",
                        "hub_name": h.name,
                        "address": h.address or "",
                        "pincode": h.pincode or "",
                        "phone": h.phone or "",
                        "hours": h.operating_hours or "",
                    })
            if not matched_hubs and hubs:
                matched_hubs = [
                    {
                        "hub_id": h.id,
                        "tenant_id": h.tenant_id,
                        "city": h.city or "",
                        "hub_name": h.name,
                        "address": h.address or "",
                        "pincode": h.pincode or "",
                        "phone": h.phone or "",
                        "hours": h.operating_hours or "",
                    }
                    for h in hubs[:3]
                ]
            return {
                "tenant_id": int(tenant_id),
                "search_query": city_or_pincode,
                "branches_found": matched_hubs,
                "free_doorstep_pickup_available": bool(matched_hubs),
            }
        finally:
            db.close()

    matched = [b for b in BRANCHES if b["city"].lower() in query or query in b["city"].lower()]
    if not matched:
        matched = BRANCHES[:2]

    return {
        "search_query": city_or_pincode,
        "branches_found": matched,
        "customer_support_toll_free": "+91 1800 209 8899",
        "free_doorstep_pickup_available": True,
    }
