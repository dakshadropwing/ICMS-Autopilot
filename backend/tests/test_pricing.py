"""Protected Price engine tests (project-details.pdf 7.2)."""
import pytest

pytestmark = pytest.mark.usefixtures("seeded_rates")


def quote(client, **payload):
    payload.setdefault("destination_country", "United Kingdom")
    response = client.post("/api/pricing/calculate", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def option(client, **payload):
    body = quote(client, **payload)
    assert body["options"], "no options returned"
    return body["options"][0]


def test_london_benchmark(client):
    """The one figure both implementation-plan drafts agree on:

        5 KG box to London -> chargeable 5.0, base INR 3,015,
        protected price INR 4,215, margin INR 1,200 / 28.5%, GREEN_SAFE.
    """
    body = quote(client, actual_weight=5.0, length=30, width=20, height=20)
    opt = body["options"][0]

    assert body["chargeable_weight"] == 5.0
    assert opt["rate_per_kg"] == pytest.approx(603.0)
    assert opt["base_rate"] == pytest.approx(3015.0)
    assert opt["protected_price"] == pytest.approx(4215.0)
    assert opt["gross_margin_amount"] == pytest.approx(1200.0)
    assert opt["gross_margin_percentage"] == pytest.approx(28.47, abs=0.05)
    assert opt["selected_formula_winner"] == 2
    assert opt["margin_health_badge"] == "GREEN_SAFE"
    assert opt["requires_ceo_approval"] is False


@pytest.mark.parametrize("country,weight,expected_winner", [
    ("United Kingdom", 5.0, 2),     # flat +1200 wins on a small base
    ("United Kingdom", 25.0, 3),    # +150/kg wins when heavy and cheap
    ("United States", 10.0, 1),     # +22% wins on an expensive base
])
def test_all_three_protected_price_branches(client, country, weight, expected_winner):
    opt = option(client, destination_country=country, actual_weight=weight)
    assert opt["selected_formula_winner"] == expected_winner

    base, protected = opt["base_rate"], opt["protected_price"]
    assert protected == pytest.approx(max(
        base * 1.22, base + 1200.0, base + 150.0 * opt["chargeable_weight"],
    ), abs=0.02)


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

    discounted = option(client, actual_weight=5.0, discount_percentage=28)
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


def test_multi_box_takes_max_per_box_then_sums(client):
    """A light bulky box and a heavy small box must each be charged on
    whichever of their own weights is greater."""
    body = quote(client, boxes=[
        {"length": 30, "width": 20, "height": 20, "actual_weight": 5.0},   # 2.4 vol
        {"length": 60, "width": 50, "height": 40, "actual_weight": 2.0},   # 24.0 vol
    ])
    assert body["chargeable_weight"] == 29.0        # 5.0 + 24.0
    assert body["actual_weight"] == 7.0
    assert len(body["boxes"]) == 2
    assert body["boxes"][0]["chargeable_weight"] == 5.0
    assert body["boxes"][1]["chargeable_weight"] == 24.0


def test_gst_is_broken_out_not_added_when_inclusive(client):
    """Rate cards are GST-inclusive; adding 18% on top would double-charge."""
    opt = option(client, actual_weight=5.0)
    assert opt["gst_mode"] == "inclusive"
    assert opt["taxable_amount"] + opt["gst"] == pytest.approx(opt["total"], abs=0.02)


def test_minimum_chargeable_weight_applies(client):
    body = quote(client, actual_weight=0.1)
    assert body["chargeable_weight"] == 0.5


def test_unknown_destination_yields_no_options(client):
    assert quote(client, destination_country="Atlantis",
                 actual_weight=5.0)["options"] == []


def test_config_is_readable_and_drives_the_engine(client, make_user):
    """PricingConfig used to be written by the admin API and never read."""
    admin = make_user(role="superadmin")
    before = option(client, actual_weight=5.0)["protected_price"]

    client.patch("/api/pricing/config", headers=admin["headers"],
                 json={"margin_flat_inr": 2000.0})
    after = option(client, actual_weight=5.0)["protected_price"]
    assert after > before
    assert after == pytest.approx(3015.0 + 2000.0)

    client.patch("/api/pricing/config", headers=admin["headers"],
                 json={"margin_flat_inr": 1200.0})
