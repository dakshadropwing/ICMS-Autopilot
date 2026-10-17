"""Protected Price engine tests (project-details.pdf 7.2)."""
import pytest

pytestmark = pytest.mark.usefixtures("seeded_rates")


def quote(client, **payload):
    payload.setdefault("destination_country", "United Kingdom")
    headers = payload.pop("headers", None)
    if headers is None and "Authorization" not in client.headers:
        from app.core.security import create_access_token
        from app.models.user import User
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            admin = db.query(User).filter(User.role.in_(["superadmin", "admin"])).first()
            if not admin:
                import uuid
                admin = User(email=f"pricing_admin_{uuid.uuid4().hex[:6]}@uniex.in", hashed_password="pw", role="admin", is_active=True)
                db.add(admin)
                db.commit()
                db.refresh(admin)
            token = create_access_token({"sub": str(admin.id), "role": admin.role})
            headers = {"Authorization": f"Bearer {token}"}
        finally:
            db.close()
    response = client.post("/api/pricing/calculate", json=payload, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def option(client, **payload):
    body = quote(client, **payload)
    assert body["options"], "no options returned"
    return body["options"][0]


def test_london_benchmark(client):
    """Cheapest quote for a 5 KG box to London on the authoritative DHL 2026
    tariff engine. Locks the shipped benchmark so a rate-card drift is caught.

        chargeable 5.0, DHL base INR 7,331.11 (1,466.22/kg),
        protected price INR 11,090.65, GREEN_SAFE, no approval needed.
    """
    body = quote(client, actual_weight=5.0, length=30, width=20, height=20)
    opt = next(o for o in body["options"] if o.get("carrier_code") == "DHL")

    assert body["chargeable_weight"] == 5.0
    assert opt["base_rate"] == pytest.approx(7331.11, abs=0.5)
    assert opt["rate_per_kg"] == pytest.approx(opt["base_rate"] / 5.0, abs=0.5)
    assert opt["protected_price"] == pytest.approx(11090.65, abs=1.0)
    # Protected price = (taxable + 18% GST) / (1 - 22% margin) = subtotal_3 / 0.78
    assert opt["protected_price"] == pytest.approx(
        (opt["taxable_amount"] + opt["gst"]) / 0.78, abs=1.0)
    assert opt["margin_health_badge"] == "GREEN_SAFE"
    assert opt["requires_ceo_approval"] is False


@pytest.mark.parametrize("country,weight", [
    ("United Kingdom", 5.0),
    ("United Kingdom", 25.0),
    ("United States", 10.0),
])
def test_protected_price_formula_across_lanes(client, country, weight):
    """The engine's protected price is (base + fuel + surcharges + GST) divided
    by (1 - configured margin %). Rate-independent, so it survives card updates."""
    opt = option(client, destination_country=country, actual_weight=weight)

    assert opt["protected_price"] > opt["base_rate"]
    # taxable_amount already includes fuel/awb/surcharges; GST is 18% on top.
    assert opt["protected_price"] == pytest.approx(
        (opt["taxable_amount"] + opt["gst"]) / 0.78, abs=1.0)
    assert opt["total"] > 0


def test_protected_price_always_beats_cost(client):
    """The old engine sold at carrier cost plus fuel: zero margin."""
    for weight in (0.5, 1, 2, 5, 10, 20, 30):
        opt = option(client, actual_weight=weight)
        assert opt["protected_price"] > opt["base_rate"]
        assert opt["gross_margin_amount"] > 0


def test_margin_floor_triggers_ceo_approval(client):
    """Spec 7.2: "If final margin < 3%: CEO/Management Approval Required."."""
    healthy = option(client, actual_weight=5.0)
    assert healthy["requires_ceo_approval"] is False

    # A deep discount drives the margin under the 3% floor on the current engine.
    discounted = option(client, actual_weight=5.0, discount_percentage=30)
    assert discounted["gross_margin_percentage"] < 3.0
    assert discounted["requires_ceo_approval"] is True
    assert discounted["margin_health_badge"] == "RED_MARGIN_RISK"


def test_commercial_surcharge_is_capped(client):
    """EX MUM: "25/KG + GST EXTRA OR RS.1500/- ... WHICHEVER IS LOWER"."""
    small = option(client, actual_weight=5.0, is_commercial=True)
    assert small["commercial_surcharge"] == pytest.approx(125.0)

    large = option(client, actual_weight=100.0, is_commercial=True)
    assert large["commercial_surcharge"] == pytest.approx(1500.0)


def test_food_herbal_and_insurance(client):
    assert option(client, actual_weight=5.0,
                  is_food_herbal=True)["food_herbal_surcharge"] == pytest.approx(450.0)
    assert option(client, actual_weight=5.0,
                  category="Herbal Powder")["food_herbal_surcharge"] == pytest.approx(450.0)
    assert option(client, actual_weight=5.0,
                  declared_value=85000)["insurance_fee"] == pytest.approx(1275.0)


def test_multi_box_charges_volumetric_when_exceeding_actual(client):
    """Multi-box shipments are charged on max(total_actual, total_volumetric),
    while volumetric and chargeable weights are tracked per box."""
    body = quote(client, boxes=[
        {"length": 30, "width": 20, "height": 20, "actual_weight": 5.0},   # 2.4 vol
        {"length": 60, "width": 50, "height": 40, "actual_weight": 2.0},   # 24.0 vol
    ])
    assert body["actual_weight"] == 7.0
    assert body["volumetric_weight"] == 26.4
    assert body["chargeable_weight"] == 26.4        # max(7.0 actual, 26.4 vol)
    assert len(body["boxes"]) == 2
    assert body["boxes"][0]["chargeable_weight"] == 5.0
    assert body["boxes"][0]["volumetric_weight"] == 2.4
    assert body["boxes"][1]["chargeable_weight"] == 24.0
    assert body["boxes"][1]["volumetric_weight"] == 24.0


def test_gst_is_exclusive_18_percent(client):
    """The tariff engine treats the carrier base as pre-tax and adds 18% GST,
    then applies the margin. GST must be exactly 18% of the taxable amount and
    broken out (never folded into the base)."""
    opt = option(client, actual_weight=5.0)
    assert opt["gst_mode"] == "exclusive"
    assert opt["gst"] == pytest.approx(opt["taxable_amount"] * 0.18, abs=0.5)
    assert opt["total_before_gst"] == pytest.approx(opt["taxable_amount"], abs=0.02)


def test_minimum_chargeable_weight_applies(client):
    body = quote(client, actual_weight=0.1)
    assert body["chargeable_weight"] == 0.5


def test_unknown_destination_yields_no_options(client):
    assert quote(client, destination_country="Atlantis",
                 actual_weight=5.0)["options"] == []


def test_config_is_readable_and_drives_the_engine(client, make_user):
    """PricingConfig must actually drive the engine: raising the margin % must
    raise the protected price by exactly that factor."""
    admin = make_user(role="superadmin")
    before = option(client, headers=admin["headers"], actual_weight=5.0)
    taxable, gst = before["taxable_amount"], before["gst"]

    r = client.patch("/api/pricing/config", headers=admin["headers"],
                     json={"margin_percentage": 40.0})
    assert r.status_code == 200, r.text
    try:
        after = option(client, headers=admin["headers"], actual_weight=5.0)["protected_price"]
        assert after > before["protected_price"]
        assert after == pytest.approx((taxable + gst) / 0.60, abs=1.0)
    finally:
        # Restore the default so later runs / tests see 22%.
        client.patch("/api/pricing/config", headers=admin["headers"],
                     json={"margin_percentage": 22.0})
