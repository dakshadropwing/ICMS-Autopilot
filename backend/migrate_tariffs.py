import json
import os
import sys

# Add backend to path so we can import app
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.services.pricing_data import (
    DHL_RATES, DHL_PER_KG_ABOVE_30, DHL_ZONE_MAP,
    FEDEX_PACKAGE_RATES, FEDEX_PER_KG, FEDEX_ZONE_MAP,
    UPS_PACKAGE_RATES, UPS_PER_KG_ABOVE_20, UPS_ZONE_MAP,
    ARAMEX_PACKAGE_RATES, ARAMEX_PER_KG_ABOVE_20, ARAMEX_ZONE_MAP,
    ATLANTIC_RATES
)

# Convert tuple keys to strings for JSON
fedex_per_kg_str = {f"{k[0]}-{k[1]}": v for k, v in FEDEX_PER_KG.items()}

data = {
    "dhl": {
        "rates": DHL_RATES,
        "per_kg_above_30": DHL_PER_KG_ABOVE_30,
        "zones": DHL_ZONE_MAP
    },
    "fedex": {
        "package_rates": FEDEX_PACKAGE_RATES,
        "per_kg": fedex_per_kg_str,
        "zones": FEDEX_ZONE_MAP
    },
    "ups": {
        "package_rates": UPS_PACKAGE_RATES,
        "per_kg_above_20": UPS_PER_KG_ABOVE_20,
        "zones": UPS_ZONE_MAP
    },
    "aramex": {
        "package_rates": ARAMEX_PACKAGE_RATES,
        "per_kg_above_20": ARAMEX_PER_KG_ABOVE_20,
        "zones": ARAMEX_ZONE_MAP
    },
    "atlantic": {
        "rates": ATLANTIC_RATES
    }
}

target_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app", "services", "tariffs.json")
with open(target_file, "w") as f:
    json.dump(data, f, indent=2)

print(f"Dumped tariffs to {target_file}")
