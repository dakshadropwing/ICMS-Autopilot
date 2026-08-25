from app.schemas.pricing import PricingRequest, PricingResponse, PlanOption


def calculate_pricing(req: PricingRequest) -> PricingResponse:
    # Volumetric weight
    vol_weight = 0.0
    if req.length and req.width and req.height:
        vol_weight = (req.length * req.width * req.height) / 5000
    chargeable = max(req.actual_weight, vol_weight)

    # Zone multipliers by destination
    zone_multipliers = {
        'United States': 1.0, 'United Kingdom': 1.05, 'United Arab Emirates': 0.85,
        'Canada': 1.1, 'Australia': 1.15, 'Singapore': 0.9, 'Germany': 1.1,
        'France': 1.1, 'Japan': 1.2, 'China': 0.95, 'Malaysia': 0.9,
        'Netherlands': 1.1,
    }
    zone_mult = zone_multipliers.get(req.destination_country, 1.0)

    # Base rate per kg (INR)
    base_per_kg = 750 * zone_mult
    base = base_per_kg * chargeable

    plans = [
        {
            "plan_name": "Basic",
            "plan_label": "ECONOMY",
            "courier_name": "Aramex / Atlantic",
            "service_name": "Economy Express",
            "estimated_days": "5-7 working days",
            "multiplier": 0.85,
            "features": [
                {"text": "Free Doorstep Pickup", "included": True},
                {"text": "Basic Tracking", "included": True},
                {"text": "Standard Packaging", "included": True},
                {"text": "Professional Packing", "included": False},
                {"text": "Priority Clearance", "included": False},
            ],
            "is_popular": False,
            "badge_color": "gray",
        },
        {
            "plan_name": "Standard",
            "plan_label": "STANDARD",
            "courier_name": "UPS / Pacific",
            "service_name": "Standard Express",
            "estimated_days": "3-5 working days",
            "multiplier": 1.0,
            "features": [
                {"text": "Free Doorstep Pickup", "included": True},
                {"text": "Live Tracking", "included": True},
                {"text": "Professional Packing", "included": True},
                {"text": "Customs Support", "included": True},
                {"text": "Priority Clearance", "included": False},
            ],
            "is_popular": True,
            "badge_color": "green",
        },
        {
            "plan_name": "Premium",
            "plan_label": "PREMIUM",
            "courier_name": "DHL Express / FedEx",
            "service_name": "Priority Express",
            "estimated_days": "2-3 working days",
            "multiplier": 1.25,
            "features": [
                {"text": "Priority Doorstep Pickup", "included": True},
                {"text": "Real-Time GPS Tracking", "included": True},
                {"text": "Premium Packaging", "included": True},
                {"text": "Priority Customs Clearance", "included": True},
                {"text": "Dedicated Manager", "included": True},
            ],
            "is_popular": False,
            "badge_color": "dark",
        },
    ]

    result_plans = []
    for p in plans:
        freight = base * p["multiplier"]
        fuel = freight * 0.18
        subtotal = freight + fuel
        gst = subtotal * 0.18
        total = subtotal + gst
        result_plans.append(PlanOption(
            plan_name=p["plan_name"],
            plan_label=p["plan_label"],
            courier_name=p["courier_name"],
            service_name=p["service_name"],
            estimated_days=p["estimated_days"],
            actual_weight=req.actual_weight,
            volumetric_weight=round(vol_weight, 2),
            chargeable_weight=round(chargeable, 2),
            base_rate=round(freight, 2),
            fuel_surcharge=round(fuel, 2),
            total_before_gst=round(subtotal, 2),
            gst=round(gst, 2),
            total=round(total, 2),
            currency="INR",
            features=p["features"],
            is_popular=p["is_popular"],
            badge_color=p["badge_color"],
        ))

    return PricingResponse(
        destination_country=req.destination_country,
        actual_weight=req.actual_weight,
        volumetric_weight=round(vol_weight, 2),
        chargeable_weight=round(chargeable, 2),
        plans=result_plans,
    )
