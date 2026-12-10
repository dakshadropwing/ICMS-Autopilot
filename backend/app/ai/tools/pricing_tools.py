"""
AI Tools for Multi-Carrier Courier Shipping Rate Calculation and Comparison.
Integrates directly with UniEx pricing_service and rate cards.
"""

from typing import Optional, Dict, Any, List

from pydantic import ValidationError

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.schemas.ai import ToolCallResult
from app.services.pricing_service import calculate_pricing, calculate_pricing_for_customer, build_admin_breakdown
from app.schemas.pricing import PricingRequest


@tool_registry.register(
    name="calculate_shipping_rates",
    description="Calculate live discounted shipping quotes across multiple carriers (DHL, FedEx, UPS, Atlantic, Aramex) with volumetric weight, fuel surcharge, and 18% GST.",
    parameters={
        "type": "object",
        "properties": {
            "destination_country": {
                "type": "string",
                "description": "Destination country name (e.g. 'United States', 'United Kingdom', 'United Arab Emirates', 'Canada', 'Germany', 'Australia', 'Singapore').",
            },
            "weight_kg": {
                "type": "number",
                "description": "Actual physical gross weight of the shipment in kilograms (e.g. 2.5).",
            },
            "length_cm": {
                "type": "number",
                "description": "Optional package length in centimeters for volumetric check.",
            },
            "width_cm": {
                "type": "number",
                "description": "Optional package width in centimeters for volumetric check.",
            },
            "height_cm": {
                "type": "number",
                "description": "Optional package height in centimeters for volumetric check.",
            },
            "category": {
                "type": "string",
                "description": "Shipment category: 'document', 'parcel', 'food', 'medicine', or 'electronics'.",
                "default": "parcel",
            },
            "tenant_id": {
                "type": "integer",
                "description": "Optional server-resolved tenant id for tenant-specific rate cards.",
            },
        },
        "required": ["destination_country", "weight_kg"],
    },
    category="website_assistant",
)
def calculate_shipping_rates(
    destination_country: str,
    weight_kg: float,
    length_cm: Optional[float] = None,
    width_cm: Optional[float] = None,
    height_cm: Optional[float] = None,
    category: str = "parcel",
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Calculate comparative shipping rates for all available carriers."""
    try:
        req = PricingRequest(
            destination_country=destination_country.strip(),
            actual_weight=float(weight_kg),
            length=length_cm,
            width=width_cm,
            height=height_cm,
            category=category,
        )
    except (ValidationError, ValueError, TypeError) as e:
        return {
            "error": f"validation_failed: {e}",
            "destination_country": (destination_country or "").strip(),
            "all_carrier_options": [],
            "cheapest_option": None,
        }
    db = SessionLocal()
    try:
        res = calculate_pricing(req, db, tenant_id=tenant_id)
    finally:
        db.close()

    options_summary = []
    for opt in res.options:
        options_summary.append({
            "courier": opt.courier_name,
            "service": opt.service_name,
            "estimated_days": opt.estimated_days,
            "freight_base": getattr(opt, "base_rate", getattr(opt, "base_price", 0.0)),
            "fuel_surcharge": opt.fuel_surcharge,
            "gst_18pct": opt.gst,
            "total_inr": opt.total,
            "chargeable_weight_kg": opt.chargeable_weight,
        })

    return {
        "destination_country": res.destination_country,
        "input_weight_kg": res.actual_weight,
        "volumetric_weight_kg": res.volumetric_weight,
        "chargeable_weight_kg": res.chargeable_weight,
        "currency": "INR",
        "recommended_carrier": options_summary[0]["courier"] if options_summary else None,
        "cheapest_option": min(options_summary, key=lambda x: x["total_inr"]) if options_summary else None,
        "fastest_option": next((x for x in options_summary if "DHL" in x["courier"]), options_summary[0] if options_summary else None),
        "all_carrier_options": options_summary,
    }


def calculate_shipping_quote(
    destination_country: str,
    weight_kg: float,
    length_cm: Optional[float] = None,
    width_cm: Optional[float] = None,
    height_cm: Optional[float] = None,
    category: Optional[str] = "non-document",
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Calculates rate options across DHL, FedEx, UPS, Aramex, and Atlantic.
    """
    if weight_kg <= 0:
        return ToolCallResult(
            tool_name="calculate_shipping_quote",
            success=False,
            error=f"Invalid weight: {weight_kg} kg. Weight must be positive.",
        )

    try:
        req = PricingRequest(
            destination_country=destination_country,
            actual_weight=weight_kg,
            length=length_cm,
            width=width_cm,
            height=height_cm,
            category=category or "non-document",
        )
        db = SessionLocal()
        try:
            res = calculate_pricing(req, db, tenant_id=tenant_id)
        finally:
            db.close()
        options = []
        for opt in res.options:
            options.append({
                "courier_name": opt.courier_name,
                "service_name": opt.service_name,
                "estimated_days": opt.estimated_days,
                "chargeable_weight": opt.chargeable_weight,
                "base_rate": getattr(opt, "base_rate", getattr(opt, "base_price", 0.0)),
                "fuel_surcharge": opt.fuel_surcharge,
                "gst": opt.gst,
                "total": opt.total,
                "total_price": opt.total,
            })

        return ToolCallResult(
            tool_name="calculate_shipping_quote",
            success=True,
            data={
                "destination_country": destination_country,
                "actual_weight": weight_kg,
                "volumetric_weight": res.volumetric_weight,
                "chargeable_weight": res.chargeable_weight,
                "total_options": len(options),
                "options": options,
            },
        )
    except Exception as e:
        return ToolCallResult(
            tool_name="calculate_shipping_quote",
            success=False,
            error=f"Failed to calculate quote: {str(e)}",
        )


calculate_instant_rate = calculate_shipping_quote


def _public_option(opt) -> Dict[str, Any]:
    """The only fields a Pricing Agent response may ever carry, for ANY
    caller — staff included (the full internal view, when authorized, comes
    back separately as staff_breakdown, built from build_admin_breakdown).
    Deliberately a fixed allow-list, not a filtered dump of CourierOption, so
    a future field added to that model can never leak here by accident.
    """
    return {
        "courier_name": opt.courier_name,
        "service_name": opt.service_name,
        "estimated_days": opt.estimated_days,
        "chargeable_weight": opt.chargeable_weight,
        "gst": opt.gst,
        "total": opt.total,
        "currency": opt.currency,
    }


@tool_registry.register(
    name="get_pricing_quote",
    description=(
        "Calculate a real, authoritative shipping price quote via the UniEx pricing engine. "
        "Returns customer-safe totals for a public/customer caller, or the full internal "
        "cost/margin breakdown plus the real CEO-approval/margin-floor flag for an "
        "authenticated staff caller."
    ),
    parameters={
        "type": "object",
        "properties": {
            "fields": {
                "type": "object",
                "description": "Collected shipment fields: destination_country, actual_weight, length, width, height, category, is_commercial, is_food_herbal, is_medicine, is_electronics, declared_value, discount_percentage, coupon_code.",
            },
            "customer_id": {
                "type": "integer",
                "description": "Server-resolved customer id to apply customer-specific pricing rules, or null.",
            },
            "is_staff": {
                "type": "boolean",
                "description": "True only for an authenticated, authorized staff caller — gates whether the full internal breakdown is computed and returned.",
            },
            "tenant_id": {"type": "integer"},
        },
        "required": ["fields", "is_staff"],
    },
    category="pricing_agent",
)
def get_pricing_quote(
    fields: Dict[str, Any],
    is_staff: bool,
    customer_id: Optional[int] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        effective_customer_id = customer_id
        if effective_customer_id is not None and tenant_id is not None:
            from app.models.user import User
            cust = db.query(User).filter(User.id == effective_customer_id).first()
            if not cust or cust.tenant_id != tenant_id:
                return {"success": False, "error": "Customer not found for this tenant."}
        try:
            raw_boxes = fields.get("boxes")
            req = PricingRequest(
                destination_country=fields["destination_country"],
                boxes=raw_boxes if raw_boxes else None,
                actual_weight=float(fields.get("actual_weight") or 0.0),
                length=fields.get("length"),
                width=fields.get("width"),
                height=fields.get("height"),
                category=fields.get("category"),
                is_commercial=bool(fields.get("is_commercial") or False),
                is_food_herbal=bool(fields.get("is_food_herbal") or False),
                is_medicine=bool(fields.get("is_medicine") or False),
                is_electronics=bool(fields.get("is_electronics") or False),
                declared_value=float(fields.get("declared_value") or 0.0),
                discount_percentage=float(fields.get("discount_percentage") or 0.0),
                coupon_code=fields.get("coupon_code"),
                customer_id=effective_customer_id,
            )
        except (ValidationError, KeyError, ValueError, TypeError) as e:
            return {"success": False, "error": f"validation_failed: {e}"}

        if is_staff:
            res = calculate_pricing(req, db, tenant_id=tenant_id)
            staff_breakdown = build_admin_breakdown(res, db, tenant_id=tenant_id)
            requires_ceo_approval = any(bool(getattr(o, "requires_ceo_approval", False)) for o in res.options)
        else:
            # The only legitimate source of a public/customer-facing price —
            # see app/services/pricing_service.py::calculate_pricing_for_customer,
            # which already zeroes every internal cost/margin field in-place.
            res = calculate_pricing_for_customer(req, db, tenant_id=tenant_id)
            staff_breakdown = []
            requires_ceo_approval = False

        return {
            "success": True,
            "destination_country": res.destination_country,
            "chargeable_weight": res.chargeable_weight,
            "options": [_public_option(o) for o in res.options],
            "staff_breakdown": staff_breakdown,
            "requires_ceo_approval": requires_ceo_approval,
        }
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()
