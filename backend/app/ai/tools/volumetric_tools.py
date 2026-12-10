"""
AI Tool: Volumetric Weight and Box Dimension Calculator.
"""

import math
import re
from typing import Any, Dict, Optional, Tuple
from app.ai.tools.registry import tool_registry

_UNIT_TO_CM: Dict[str, float] = {
    "cm": 1.0,
    "centimeter": 1.0,
    "centimeters": 1.0,
    "centimetre": 1.0,
    "centimetres": 1.0,
    "mm": 0.1,
    "millimeter": 0.1,
    "millimeters": 0.1,
    "millimetre": 0.1,
    "millimetres": 0.1,
    "in": 2.54,
    "inch": 2.54,
    "inches": 2.54,
    '"': 2.54,
    "m": 100.0,
    "meter": 100.0,
    "meters": 100.0,
    "metre": 100.0,
    "metres": 100.0,
}


def convert_to_cm(value: float, unit: str = "cm") -> float:
    """Convert a linear measurement in cm/mm/in/m to centimeters."""
    factor = _UNIT_TO_CM.get((unit or "cm").strip().lower())
    if factor is None:
        raise ValueError(f"Unsupported dimension unit: {unit!r}. Supported: cm, mm, in/inches, m.")
    return float(value) * factor


def parse_dimensions_and_units(text: str) -> Optional[Dict[str, Any]]:
    """Parse `L x W x H` dimensions with optional uniform or mixed units from free text.

    Supports decimals, negative sign detection (so invalid <=0 inputs are caught cleanly),
    separators `x`, `*`, `×`, `by`, and units `cm`, `mm`, `in`/`inch`/`inches`, `m`/`meter`/`meters`.
    """
    unit_pat = r"(?:centimet(?:er|re)s?|millimet(?:er|re)s?|inches|inch|meters?|metres?|cm|mm|in|m|\")"
    num_pat = r"(-?\d+(?:\.\d+)?)"
    sep_pat = r"\s*(?:x|\*|×|by)\s*"
    pattern = (
        rf"{num_pat}\s*({unit_pat})?"
        rf"{sep_pat}{num_pat}\s*({unit_pat})?"
        rf"{sep_pat}{num_pat}\s*({unit_pat})?"
    )
    m = re.search(pattern, text, flags=re.IGNORECASE)
    if not m:
        return None
    v1, u1, v2, u2, v3, u3 = m.groups()
    # Fallback default unit from right-to-left (e.g. "30 x 20 x 10 in" -> all "in")
    trailing = u3 or u2 or u1 or "cm"
    ru1 = (u1 or trailing).lower()
    ru2 = (u2 or trailing).lower()
    ru3 = (u3 or trailing).lower()
    raw_vals = (float(v1), float(v2), float(v3))
    if any(v <= 0 for v in raw_vals):
        return {
            "error": "Dimensions must all be greater than zero.",
            "raw": raw_vals,
        }
    return {
        "length_raw": raw_vals[0],
        "width_raw": raw_vals[1],
        "height_raw": raw_vals[2],
        "length_unit": ru1,
        "width_unit": ru2,
        "height_unit": ru3,
        "length_cm": round(convert_to_cm(raw_vals[0], ru1), 4),
        "width_cm": round(convert_to_cm(raw_vals[1], ru2), 4),
        "height_cm": round(convert_to_cm(raw_vals[2], ru3), 4),
    }


def has_incomplete_dimensions(text: str) -> Optional[Tuple[str, str]]:
    """Detect 2-axis dimension expressions like '30 x 20 cm' without a 3rd dimension."""
    if parse_dimensions_and_units(text):
        return None
    m = re.search(
        r"(-?\d+(?:\.\d+)?)\s*(cm|mm|in(?:ch|ches)?|m|\")?\s*(?:x|\*|×|by)\s*(-?\d+(?:\.\d+)?)\s*(cm|mm|in(?:ch|ches)?|m|\")?(?!\s*(?:x|\*|×|by)\s*-?\d)",
        text,
        flags=re.IGNORECASE,
    )
    if not m:
        return None
    v1, u1, v2, u2 = m.groups()
    if float(v1) <= 0 or float(v2) <= 0:
        return ("INVALID", "Package dimensions must all be greater than 0.")
    unit = (u2 or u1 or "cm").lower()
    return (f"{v1} {unit} x {v2} {unit}", unit)


def parse_cylinder_dimensions(text: str) -> Optional[Dict[str, Any]]:
    """Detect cylindrical tube/roll length and diameter in cm/mm/in/m."""
    lower = text.lower()
    if not any(w in lower for w in ("cylind", "tube", "diameter", "radius", "pipe", "roll")):
        return None
    unit_pat = r"(centimet(?:er|re)s?|millimet(?:er|re)s?|inches|inch|meters?|metres?|cm|mm|in|m|\")"
    len_m = re.search(rf"(-?\d+(?:\.\d+)?)\s*{unit_pat}?\s*(?:long|length)\b|\blength\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)\s*{unit_pat}?", lower)
    diam_m = re.search(rf"(-?\d+(?:\.\d+)?)\s*{unit_pat}?\s*(?:diameter|dia)\b|\b(?:diameter|dia)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)\s*{unit_pat}?", lower)
    rad_m = re.search(rf"(-?\d+(?:\.\d+)?)\s*{unit_pat}?\s*(?:radius)\b|\b(?:radius)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)\s*{unit_pat}?", lower)
    if not len_m or (not diam_m and not rad_m):
        return None
    l_val = float(len_m.group(1) or len_m.group(3))
    l_unit = (len_m.group(2) or len_m.group(4) or "cm").lower()
    if diam_m:
        d_val = float(diam_m.group(1) or diam_m.group(3))
        d_unit = (diam_m.group(2) or diam_m.group(4) or l_unit).lower()
    else:
        d_val = float(rad_m.group(1) or rad_m.group(3)) * 2.0
        d_unit = (rad_m.group(2) or rad_m.group(4) or l_unit).lower()
    if l_val <= 0 or d_val <= 0:
        return {"error": "Cylinder length and diameter must both be greater than 0."}
    return {
        "length_cm": round(convert_to_cm(l_val, l_unit), 4),
        "diameter_cm": round(convert_to_cm(d_val, d_unit), 4),
    }


def calculate_cylindrical_volumetric_weight(
    length_cm: float,
    diameter_cm: float,
    actual_weight_kg: float = 0.0,
) -> Dict[str, Any]:
    """Deterministically compute cylindrical geometric volume & bounding-cuboid carrier volumetric weight."""
    if length_cm <= 0 or diameter_cm <= 0:
        return {"error": "Cylinder length and diameter must be greater than 0."}
    radius_cm = diameter_cm / 2.0
    cylinder_volume_cc = math.pi * (radius_cm ** 2) * length_cm
    cylinder_vol_kg = cylinder_volume_cc / 5000.0
    cuboid_volume_cc = length_cm * diameter_cm * diameter_cm
    cuboid_vol_kg = cuboid_volume_cc / 5000.0
    return {
        "length_cm": round(length_cm, 2),
        "diameter_cm": round(diameter_cm, 2),
        "radius_cm": round(radius_cm, 2),
        "cylinder_volume_cubic_cm": round(cylinder_volume_cc, 2),
        "cylinder_volumetric_weight_kg": round(cylinder_vol_kg, 3),
        "bounding_cuboid_volume_cubic_cm": round(cuboid_volume_cc, 2),
        "bounding_cuboid_volumetric_weight_kg": round(cuboid_vol_kg, 3),
        "actual_weight_kg": round(float(actual_weight_kg or 0.0), 3),
        "chargeable_cylinder_kg": round(max(cylinder_vol_kg, float(actual_weight_kg or 0.0)), 3),
        "chargeable_cuboid_kg": round(max(cuboid_vol_kg, float(actual_weight_kg or 0.0)), 3),
    }


@tool_registry.register(
    name="calculate_volumetric_weight",
    description=(
        "Calculate dimensional volumetric weight in kg from box dimensions "
        "(supports cm, mm, inches, or meters) using IATA divisor 5000, and "
        "distinguish actual weight, volumetric weight, and chargeable weight."
    ),
    parameters={
        "type": "object",
        "properties": {
            "length_cm": {"type": "number", "description": "Length value (in cm unless `unit` or `length_unit` is specified)."},
            "width_cm": {"type": "number", "description": "Width value (in cm unless `unit` or `width_unit` is specified)."},
            "height_cm": {"type": "number", "description": "Height value (in cm unless `unit` or `height_unit` is specified)."},
            "actual_weight_kg": {"type": "number", "description": "Actual physical gross weight in kg.", "default": 0.0},
            "unit": {"type": "string", "description": "Dimension unit for all axes: cm, mm, in, or m.", "default": "cm"},
            "length_unit": {"type": "string", "description": "Optional per-axis unit for length (for mixed-unit inputs)."},
            "width_unit": {"type": "string", "description": "Optional per-axis unit for width (for mixed-unit inputs)."},
            "height_unit": {"type": "string", "description": "Optional per-axis unit for height (for mixed-unit inputs)."},
        },
        "required": ["length_cm", "width_cm", "height_cm"],
    },
    category="website_assistant",
)
def calculate_volumetric_weight(
    length_cm: float,
    width_cm: float,
    height_cm: float,
    actual_weight_kg: float = 0.0,
    unit: str = "cm",
    length_unit: Optional[str] = None,
    width_unit: Optional[str] = None,
    height_unit: Optional[str] = None,
) -> Dict[str, Any]:
    try:
        lu = length_unit or unit or "cm"
        wu = width_unit or unit or "cm"
        hu = height_unit or unit or "cm"
        l_cm = convert_to_cm(float(length_cm), lu)
        w_cm = convert_to_cm(float(width_cm), wu)
        h_cm = convert_to_cm(float(height_cm), hu)
        actual_w = float(actual_weight_kg or 0.0)
    except (ValueError, TypeError) as e:
        return {"error": str(e)}

    if l_cm <= 0 or w_cm <= 0 or h_cm <= 0:
        return {"error": "Package dimensions (length, width, height) must all be greater than 0."}
    if actual_w < 0:
        return {"error": "Actual weight cannot be negative."}

    volume_cc = l_cm * w_cm * h_cm
    vol_weight = volume_cc / 5000.0
    chargeable_weight = max(vol_weight, actual_w)

    # Carrier tariff rounding note (reconciled with carrier_data.py; P1-07 policy note):
    # DHL rounds up 0.5 kg up to 20 kg and 1.0 kg for 20-30 kg; >30 kg is billed continuously per kg.
    # Atlantic bills continuously per kg (min 0.5 kg).
    if chargeable_weight <= 20:
        dhl_slab = math.ceil(chargeable_weight * 2) / 2
    elif chargeable_weight <= 30:
        dhl_slab = float(math.ceil(chargeable_weight))
    else:
        dhl_slab = round(chargeable_weight, 3)

    is_volumetric_higher = vol_weight > actual_w

    return {
        "dimensions_cm": f"{round(l_cm, 2)} cm x {round(w_cm, 2)} cm x {round(h_cm, 2)} cm",
        "dimensions": f"{length_cm} {lu} x {width_cm} {wu} x {height_cm} {hu}",
        "divisor": 5000,
        "volume_cubic_cm": round(volume_cc, 2),
        "volumetric_weight_kg": round(vol_weight, 3),
        "actual_weight_kg": round(actual_w, 3),
        "chargeable_weight_kg": round(chargeable_weight, 3),
        "estimated_dhl_billed_slab_kg": dhl_slab,
        "is_volumetric_dominant": is_volumetric_higher,
        "billing_policy_note": (
            "Chargeable weight is the higher of actual weight and IATA volumetric weight (L*W*H/5000 in cm). "
            "Final billed slab varies by carrier (DHL: 0.5 kg steps <=20 kg, 1 kg steps 20-30 kg, exact per-kg >30 kg; "
            "Atlantic: continuous per-kg above 0.5 kg)."
        ),
        "advice": (
            "Volumetric weight exceeds actual weight — compact packaging reduces empty space."
            if is_volumetric_higher
            else "Actual weight is higher than volumetric weight; billing is based on gross weight."
        ),
    }
