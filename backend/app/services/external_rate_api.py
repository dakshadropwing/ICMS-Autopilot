"""
Mock integration for external live reference rate APIs (e.g., Shiprocket, Delhivery, EasyPost).
Used by CRM admin to verify our calculated vendor costs against live market benchmarks.
"""
import random
from typing import List, Dict

def fetch_reference_rates(destination_country: str, chargeable_weight: float) -> List[Dict]:
    """
    Mock fetching live rates from an external aggregator API.
    Returns competitive benchmark rates tailored to the destination and weight.
    """
    country_lower = destination_country.lower()
    
    # Base heuristic cost per kg based on region
    if "united states" in country_lower or "canada" in country_lower:
        base_per_kg = random.uniform(850.0, 1050.0)
    elif "united kingdom" in country_lower or "germany" in country_lower or "france" in country_lower:
        base_per_kg = random.uniform(750.0, 950.0)
    elif "arab emirates" in country_lower or "uae" in country_lower or "saudi" in country_lower:
        base_per_kg = random.uniform(600.0, 800.0)
    elif "singapore" in country_lower or "malaysia" in country_lower:
        base_per_kg = random.uniform(500.0, 700.0)
    else:
        base_per_kg = random.uniform(900.0, 1200.0)
    
    # Generate realistic variations for competitors
    providers = [
        {"name": "Shiprocket X (Delhivery)", "days": "5-8 Days", "multiplier": random.uniform(1.05, 1.15)},
        {"name": "FedEx Live API", "days": "3-5 Days", "multiplier": random.uniform(1.10, 1.25)},
        {"name": "Aramex Export", "days": "4-7 Days", "multiplier": random.uniform(0.95, 1.10)},
    ]
    
    rates = []
    for p in providers:
        # Calculate cost
        cost = round(chargeable_weight * base_per_kg * p["multiplier"], 2)
        # Add a fixed fee baseline for tiny weights
        if chargeable_weight <= 2.0:
            cost += random.uniform(1500.0, 2500.0)
            
        rates.append({
            "provider": p["name"],
            "rate": cost,
            "estimated_days": p["days"],
            "currency": "INR"
        })
        
    # Sort cheapest first
    rates.sort(key=lambda x: x["rate"])
    return rates
