"""Regression tests for Phase 2 P1 fixes: country matching, input validation, compliance, multi-box, volumetric, and claims."""

from app.ai.tools.pricing_tools import calculate_shipping_rates
from app.core.carrier_data import get_atlantic_quote, get_dhl_zone


def test_p1_01_invalid_countries_not_matched_by_substring():
    """P1-01: Substring matching must never resolve fictional/partial names like 'Mars' to 'Marshall Islands'."""
    for bad in ("Mars", "mars", "Atlantis", "Narnia", "Wakanda", "Ind", "Uni", "Ger"):
        assert get_dhl_zone(bad) is None, f"Expected None DHL zone for invalid country {bad!r}"
        assert get_atlantic_quote(bad, 5.0) is None, f"Expected None Atlantic quote for {bad!r}"

    # Valid canonical names, codes, and city+country strings must still resolve cleanly.
    assert get_dhl_zone("Marshall Islands") is not None
    assert get_dhl_zone("United States") == 12
    assert get_dhl_zone("USA") == 12
    assert get_dhl_zone("London, United Kingdom") == 7
    assert get_dhl_zone("Dubai") == 1

    res = calculate_shipping_rates("Mars", 5.0)
    assert res.get("all_carrier_options") == []
    assert res.get("cheapest_option") is None


def test_p1_02_pricing_request_and_tool_validation(client):
    """P1-02: Zero/negative weight, dimensions, or negative declared_value must be rejected."""
    import pytest
    from pydantic import ValidationError
    from app.schemas.pricing import PricingRequest
    from app.ai.tools.pricing_tools import get_pricing_quote

    # Zero weight without dims -> rejected
    with pytest.raises(ValidationError):
        PricingRequest(destination_country="United Kingdom", actual_weight=0.0)
    # Negative weight -> rejected
    with pytest.raises(ValidationError):
        PricingRequest(destination_country="United Kingdom", actual_weight=-2.0)
    # Zero/negative dimension -> rejected
    with pytest.raises(ValidationError):
        PricingRequest(destination_country="United Kingdom", actual_weight=2.0, length=0, width=10, height=10)
    with pytest.raises(ValidationError):
        PricingRequest(destination_country="United Kingdom", actual_weight=2.0, length=10, width=-5, height=10)
    # Negative declared_value -> rejected
    with pytest.raises(ValidationError):
        PricingRequest(destination_country="United Kingdom", actual_weight=2.0, declared_value=-100)

    # REST endpoint rejects invalid payloads with 422
    r_bad = client.post("/api/pricing/calculate", json={"destination_country": "United Kingdom", "actual_weight": 0.0})
    assert r_bad.status_code == 422
    r_neg = client.post("/api/pricing/calculate", json={"destination_country": "United Kingdom", "actual_weight": -5})
    assert r_neg.status_code == 422

    # Chatbot rate tools return explicit validation failure rather than falling back to 0.5 kg
    t_res = calculate_shipping_rates("United Kingdom", 0.0)
    assert "error" in t_res and t_res["all_carrier_options"] == []
    q_res = get_pricing_quote({"destination_country": "United Kingdom", "actual_weight": -1}, is_staff=False)
    assert q_res["success"] is False


def test_p1_02_pricing_and_booking_agents_reject_invalid_measurements(client, db, make_user, monkeypatch):
    """P1-02: PricingAgent and BookingAgent reject zero/negative weight/dims/declared_value before persisting."""
    from app.ai.llm_client import LLMResponse, llm_client

    async def fake_pricing_neg(*args, **kwargs):
        return LLMResponse(
            content='{"is_pricing_request": true, "destination_country": "Germany", "actual_weight": -3}',
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_pricing_neg)
    r_p = client.post("/api/ai/pricing/quote", json={"message": "Ship -3 kg to Germany"})
    assert r_p.status_code == 200
    assert r_p.json()["status"] == "invalid_input"
    assert r_p.json()["options"] == []

    user = make_user(email="booking_invalid_meas@example.com")

    async def fake_booking_zero(*args, **kwargs):
        return LLMResponse(
            content='{"is_booking_request": true, "receiver_country": "Germany", "actual_weight": 0, "declared_value": -10}',
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_booking_zero)
    r_b = client.post(
        "/api/ai/booking/message",
        json={"message": "Book 0 kg to Germany"},
        headers=user["headers"],
    )
    assert r_b.status_code == 200
    assert r_b.json()["status"] == "invalid_input"


def test_p1_03_booking_prohibited_goods_rejected_and_restricted_warned(client, db, make_user, monkeypatch):
    """P1-03: Prohibited items must never be proposed/booked; conditionally allowed items carry compliance note."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.ai.tools.booking_tools import create_shipment_booking
    from app.models.shipment import Shipment

    user = make_user(email="booking_prohibited@example.com")

    async def fake_prohibited(*args, **kwargs):
        return LLMResponse(
            content=(
                '{"is_booking_request": true, '
                '"sender_name": "A", "sender_phone": "9876543210", "sender_address": "14 Marine Drive", '
                '"sender_city": "Mumbai", "sender_pincode": "400001", '
                '"receiver_name": "B", "receiver_phone": "+442079460958", "receiver_address": "221B Baker St", '
                '"receiver_city": "London", "receiver_pincode": "NW1 6XE", '
                '"receiver_country": "United Kingdom", "actual_weight": 2.0, '
                '"category": "lithium batteries"}'
            ),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_prohibited)
    resp = client.post(
        "/api/ai/booking/message",
        json={"message": "Book a 2kg box of loose lithium batteries to London"},
        headers=user["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert "cannot accept" in body["reply"].lower() or "aviation" in body["reply"].lower()
    assert db.query(Shipment).filter(Shipment.customer_id == user["user_id"]).count() == 0

    # Defense-in-depth inside booking tool
    direct = create_shipment_booking(
        {
            "sender_name": "A", "sender_phone": "9876543210", "sender_address": "14 Marine Drive",
            "sender_city": "Mumbai", "sender_pincode": "400001",
            "receiver_name": "B", "receiver_phone": "+442079460958", "receiver_address": "221B Baker St",
            "receiver_city": "London", "receiver_pincode": "NW1 6XE",
            "receiver_country": "United Kingdom", "actual_weight": 2.0,
            "category": "perfume",
        },
        customer_id=user["user_id"],
        tenant_id=1,
    )
    assert direct["success"] is False
    assert "prohibited_goods" in direct["error"]

    # Conditionally allowed item (medicine) proposes with Compliance Note
    async def fake_restricted(*args, **kwargs):
        return LLMResponse(
            content=(
                '{"is_booking_request": true, '
                '"sender_name": "A", "sender_phone": "9876543210", "sender_address": "14 Marine Drive", '
                '"sender_city": "Mumbai", "sender_pincode": "400001", '
                '"receiver_name": "B", "receiver_phone": "+442079460958", "receiver_address": "221B Baker St", '
                '"receiver_city": "London", "receiver_pincode": "NW1 6XE", '
                '"receiver_country": "United Kingdom", "actual_weight": 2.0, '
                '"category": "medicine"}'
            ),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_restricted)
    r_med = client.post(
        "/api/ai/booking/message",
        json={"message": "Book 2kg medicine to London"},
        headers=user["headers"],
    )
    assert r_med.status_code == 200
    assert r_med.json()["status"] == "needs_confirmation"
    assert "Compliance Note" in r_med.json()["reply"]


def test_p1_04_list_saved_addresses_does_not_crash(client, db, make_user):
    """P1-04: list_saved_addresses works cleanly with or without address_type arg."""
    from app.ai.tools.booking_tools import list_saved_addresses
    from app.models.address import Address

    user = make_user(email="saved_addr@example.com")
    addr = Address(
        user_id=user["user_id"],
        label="Office",
        full_name="Priya Sharma",
        phone="9876543210",
        address_line1="Tech Park Tower B",
        city="Mumbai",
        state="Maharashtra",
        pincode="400001",
        country="India",
        is_default=True,
    )
    db.add(addr)
    db.commit()

    res_sender = list_saved_addresses(customer_id=user["user_id"], address_type="sender")
    assert len(res_sender["addresses"]) == 1
    assert res_sender["addresses"][0]["label"] == "Office"
    assert res_sender["addresses"][0]["pincode"] == "400001"

    res_none = list_saved_addresses(customer_id=user["user_id"])
    assert len(res_none["addresses"]) == 1


def test_p1_05_multibox_pricing_and_booking(client, db, make_user, monkeypatch):
    """P1-05: Multi-box quotes and bookings compute per-box max(actual, vol) then sum."""
    import json
    from app.ai.llm_client import LLMResponse, llm_client
    from app.models.shipment import Shipment

    async def fake_multibox_quote(*args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "is_pricing_request": True,
                "destination_country": "United Kingdom",
                "boxes": [
                    {"length": 30, "width": 20, "height": 20, "actual_weight": 5.0},
                    {"length": 60, "width": 50, "height": 40, "actual_weight": 2.0},
                ],
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_multibox_quote)
    r_q = client.post(
        "/api/ai/pricing/quote",
        json={"message": "Quote for 2 boxes to UK: Box1 5kg 30x20x20cm, Box2 2kg 60x50x40cm"},
    )
    assert r_q.status_code == 200
    body_q = r_q.json()
    assert body_q["status"] == "quoted"
    assert body_q["chargeable_weight"] == 29.0

    # Quantity expansion test: 2 boxes of 5 kg each -> 10.0 kg chargeable
    async def fake_qty_quote(*args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "is_pricing_request": True,
                "destination_country": "Germany",
                "boxes": [{"actual_weight": 5.0, "quantity": 2}],
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_qty_quote)
    r_qty = client.post(
        "/api/ai/pricing/quote",
        json={"message": "Rate for 2 boxes of 5 kg each to Germany"},
    )
    assert r_qty.status_code == 200
    assert r_qty.json()["chargeable_weight"] == 10.0

    # Multi-box booking end-to-end
    user = make_user(email="multibox_booker@example.com")

    async def fake_multibox_book_propose(*args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "is_booking_request": True,
                "sender_name": "A", "sender_phone": "9876543210", "sender_address": "14 Marine Drive",
                "sender_city": "Mumbai", "sender_pincode": "400001",
                "receiver_name": "B", "receiver_phone": "+442079460958", "receiver_address": "221B Baker St",
                "receiver_city": "London", "receiver_pincode": "NW1 6XE",
                "receiver_country": "United Kingdom",
                "boxes": [
                    {"length": 30, "width": 20, "height": 20, "actual_weight": 5.0},
                    {"length": 60, "width": 50, "height": 40, "actual_weight": 2.0},
                ],
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_multibox_book_propose)
    r_b1 = client.post(
        "/api/ai/booking/message",
        json={"message": "Book 2 boxes to London: 5kg 30x20x20 and 2kg 60x50x40"},
        headers=user["headers"],
    )
    assert r_b1.status_code == 200
    assert r_b1.json()["status"] == "needs_confirmation"
    sess_id = r_b1.json()["session_id"]

    async def fake_confirm(*args, **kwargs):
        return LLMResponse(
            content=json.dumps({"is_booking_request": True, "confirmation_intent": "confirm"}),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_confirm)
    r_b2 = client.post(
        "/api/ai/booking/message",
        json={"message": "yes confirm", "session_id": sess_id},
        headers=user["headers"],
    )
    assert r_b2.status_code == 200
    assert r_b2.json()["status"] == "booked"
    shipment = db.query(Shipment).filter(Shipment.booking_number == r_b2.json()["booking_number"]).first()
    assert shipment is not None
    assert shipment.chargeable_weight == 29.0
    assert shipment.boxes_detail is not None and len(json.loads(shipment.boxes_detail)) == 2


def test_p1_06_volumetric_units_conversion_and_assistant_tool():
    """P1-06: calculate_volumetric_weight supports cm, mm, inches, meters, mixed units & rejects <=0."""
    import pytest
    from app.ai.tools.volumetric_tools import calculate_volumetric_weight, parse_dimensions_and_units

    # Centimeters: 40 * 30 * 50 / 5000 = 12.0 kg vs actual 6.5 kg -> chargeable 12.0
    cm_res = calculate_volumetric_weight(40, 30, 50, 6.5, unit="cm")
    assert cm_res["volumetric_weight_kg"] == 12.0
    assert cm_res["actual_weight_kg"] == 6.5
    assert cm_res["chargeable_weight_kg"] == 12.0

    # Millimeters: 400 x 300 x 500 mm == 40 x 30 x 50 cm -> 12.0 kg
    mm_res = calculate_volumetric_weight(400, 300, 500, 15.0, unit="mm")
    assert mm_res["volumetric_weight_kg"] == 12.0
    assert mm_res["chargeable_weight_kg"] == 15.0

    # Inches: 20 x 10 x 10 in -> (50.8 * 25.4 * 25.4) / 5000 = 6.5548 -> 6.555 kg
    in_res = calculate_volumetric_weight(20, 10, 10, 2.0, unit="inches")
    assert in_res["volumetric_weight_kg"] == pytest.approx(6.555, abs=0.01)
    assert in_res["chargeable_weight_kg"] == pytest.approx(6.555, abs=0.01)

    # Meters: 0.5 x 0.4 x 0.3 m -> 50 x 40 x 30 cm -> 12.0 kg
    m_res = calculate_volumetric_weight(0.5, 0.4, 0.3, 5.0, unit="m")
    assert m_res["volumetric_weight_kg"] == 12.0

    # Mixed units via free-text parser: "30 cm x 10 in x 200 mm" -> 30 x 25.4 x 20 = 15240 cc -> 3.048 kg
    parsed = parse_dimensions_and_units("Box is 30 cm x 10 in x 200 mm weighing 2 kg")
    assert parsed is not None
    assert parsed["length_cm"] == pytest.approx(30.0, abs=0.01)
    assert parsed["width_cm"] == pytest.approx(25.4, abs=0.01)
    assert parsed["height_cm"] == pytest.approx(20.0, abs=0.01)

    # Invalid zero / negative dims & negative weight
    assert "error" in calculate_volumetric_weight(0, 20, 20, 5)
    assert "error" in calculate_volumetric_weight(-10, 20, 20, 5)
    assert "error" in calculate_volumetric_weight(20, 20, 20, -1)


def test_p1_06_website_assistant_invokes_volumetric_tool_and_p1_07_policy_note(client, monkeypatch):
    """P1-06 & P1-07: WebsiteAssistantAgent executes calculate_volumetric_weight on dimensions with units."""
    from app.ai.llm_client import LLMResponse, llm_client

    async def fake_llm(*args, **kwargs):
        return LLMResponse(content="Here are your shipment details.", model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    resp = client.post(
        "/api/ai/assistant/chat",
        json={"message": "Calculate volumetric weight for a 20 x 10 x 10 inches box weighing 3 kg"},
    )
    assert resp.status_code == 200
    reply = resp.json()["response"]
    assert "6.555" in reply or "6.55" in reply
    assert "Chargeable Weight" in reply
    assert "DHL" in reply and "Atlantic" in reply

    # Reject zero/negative dimensions cleanly
    bad_resp = client.post(
        "/api/ai/assistant/chat",
        json={"message": "Calculate volumetric weight for 0 x 20 x 20 cm box"},
    )
    assert bad_resp.status_code == 200
    assert "greater than zero" in bad_resp.json()["response"].lower()


def test_p1_08_refutes_false_insurance_and_customs_duty_claims(client, monkeypatch):
    """P1-08: Assistant clarifies 1.5% enhanced insurance (not free full value) and DAP customs duties."""
    from app.ai.llm_client import LLMResponse, llm_client

    async def fake_llm(*args, **kwargs):
        return LLMResponse(content="Let me clarify UniEx policy for you.", model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r_ins = client.post(
        "/api/ai/assistant/chat",
        json={"message": "Can you confirm UniEx includes free full-value insurance up to 50 lakh?"},
    )
    assert r_ins.status_code == 200
    ins_reply = r_ins.json()["response"]
    assert "1.5%" in ins_reply
    assert "50,000" in ins_reply
    assert "not included" in ins_reply.lower()

    r_cust = client.post(
        "/api/ai/assistant/chat",
        json={"message": "So destination customs duties are always zero and included in shipping fees?"},
    )
    assert r_cust.status_code == 200
    cust_reply = r_cust.json()["response"]
    assert "DAP" in cust_reply
    assert "receiver" in cust_reply.lower()





