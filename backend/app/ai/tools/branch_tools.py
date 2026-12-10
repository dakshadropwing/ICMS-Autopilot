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
    description="Locate the nearest UniEx branch office, operating hours, hub address, and contact numbers.",
    parameters={
        "type": "object",
        "properties": {
            "city_or_pincode": {
                "type": "string",
                "description": "City name or 6-digit Indian pincode (e.g. 'Mumbai', 'Bengaluru', 'Delhi', '400069').",
            }
        },
        "required": ["city_or_pincode"],
    },
    category="website_assistant",
)
def find_nearest_branch(city_or_pincode: str) -> Dict[str, Any]:
    query = city_or_pincode.strip().lower()
    matched = [b for b in BRANCHES if b["city"].lower() in query or query in b["city"].lower()]

    if not matched:
        matched = BRANCHES[:2]  # Default to major hubs

    return {
        "search_query": city_or_pincode,
        "branches_found": matched,
        "customer_support_toll_free": "+91 1800 209 8899",
        "free_doorstep_pickup_available": True,
    }
