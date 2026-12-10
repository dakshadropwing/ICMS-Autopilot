"""
UniEx ICMS - AI Tools Unit Tests

Covers the pricing, serviceability, volumetric and quotation tools directly.
The booking, pickup, payment, lead, customer and tracking tools are tenant-scoped,
open their own DB sessions, and are exercised through their agents
(tests/test_ai_booking_agent.py, test_ai_pickup_agent.py, test_ai_payment_agent.py,
test_ai_lead_agent.py, test_ai_support_agent.py, tests/ai/test_phase1_tools.py).
"""
from app.ai.tools.pricing_tools import calculate_shipping_rates
from app.ai.tools.quotation_tools import (
    DISCOUNT_APPROVAL_THRESHOLD_PCT,
    accept_quotation,
    apply_quotation_discount,
    generate_quotation,
    get_quotation,
    render_quotation_summary,
)
from app.ai.tools.serviceability_tools import check_pincode_serviceability
from app.ai.tools.volumetric_tools import calculate_volumetric_weight


# -- Pricing / volumetric / serviceability -----------------------------------------------------

def test_pricing_tools():
    rates = calculate_shipping_rates(destination_country="United States", weight_kg=3.0)
    assert rates["chargeable_weight_kg"] == 3.0
    assert rates["currency"] == "INR"
    assert rates["cheapest_option"]["courier"]
    assert rates["recommended_carrier"]
    assert len(rates["all_carrier_options"]) > 0


def test_volumetric_weight_dominates_when_larger():
    vol = calculate_volumetric_weight(length_cm=40, width_cm=30, height_cm=20, actual_weight_kg=2.0)
    assert vol["volumetric_weight_kg"] == 4.8
    assert vol["chargeable_weight_kg"] == 4.8
    assert vol["is_volumetric_dominant"] is True

    # Actual weight wins when the box is light for its size.
    heavy = calculate_volumetric_weight(length_cm=10, width_cm=10, height_cm=10, actual_weight_kg=5.0)
    assert heavy["chargeable_weight_kg"] == 5.0
    assert heavy["is_volumetric_dominant"] is False


def test_pincode_serviceability():
    pin = check_pincode_serviceability(origin_pincode="600001", destination_country="United Kingdom")
    assert pin["is_pickup_serviceable"] is True
    assert pin["is_destination_serviceable"] is True
    assert pin["available_tiers"]


# -- Quotation lifecycle -------------------------------------------------------------------------

def _new_quote(db, **kw):
    res = generate_quotation(
        customer_name="Test Importer",
        customer_email="import@test.com",
        customer_phone="+919840011111",
        destination_country="United States",
        actual_weight=4.0,
        db=db,
        **kw,
    )
    assert res["success"] is True, res
    return res["data"]


def test_quotation_tools(db):
    quote = _new_quote(db, discount_percent=5.0)
    quote_no = quote["quote_number"]
    assert quote["discount_amount"] > 0

    got = get_quotation(quote_no, db)
    assert got["success"] is True
    assert got["data"]["quote_number"] == quote_no

    summary = render_quotation_summary(quote_no, "text", db)
    assert summary["success"] is True
    assert quote_no in summary["data"]["summary"]

    html = render_quotation_summary(quote_no, "html", db)
    assert "<h3>" in html["data"]["summary"]


def test_discount_above_threshold_needs_manager_approval(db):
    from app.ai.governance.approvals import ApprovalManager
    from app.schemas.ai import ActionType, AISeverityLevel

    ApprovalManager.clear()
    quote_no = _new_quote(db)["quote_number"]
    over = DISCOUNT_APPROVAL_THRESHOLD_PCT + 5

    refused = apply_quotation_discount(quote_no, over, None, None, db)
    assert refused["success"] is False
    assert "approval_code" in refused["error"]

    # Fake / unapproved code must be rejected
    fake_refused = apply_quotation_discount(quote_no, over, "APR-FAKE", "Fake Mgr", db)
    assert fake_refused["success"] is False

    # Real finance human approval (distinct from requester) succeeds and logs audit
    req = ApprovalManager.create_approval_request(
        action_type=ActionType.PRICE_OVERRIDE,
        proposed_payload={"quote_number": quote_no, "discount_pct": over},
        reason="Strategic corporate volume discount",
        requester_agent="quotation_agent",
        entity_id=quote_no,
        severity=AISeverityLevel.HIGH,
        requester_user_id=999,
        tenant_id=1,
    )
    ApprovalManager.approve_request(req.request_id, approver_id=1, approver_role="finance", db=db)
    approved = apply_quotation_discount(quote_no, over, req.request_id, "Asha (finance)", db, tenant_id=1)
    assert approved["success"] is True
    assert req.request_id in approved["data"]["notes"]

    # Consumed approval cannot be reused
    reused = apply_quotation_discount(_new_quote(db)["quote_number"], over, req.request_id, "Asha (finance)", db, tenant_id=1)
    assert reused["success"] is False

    # At or below the threshold no approval is needed.
    ok = apply_quotation_discount(_new_quote(db)["quote_number"], DISCOUNT_APPROVAL_THRESHOLD_PCT, None, None, db)
    assert ok["success"] is True


def test_accept_quotation_is_one_way(db):
    quote_no = _new_quote(db)["quote_number"]

    first = accept_quotation(quote_no, db)
    assert first["success"] is True
    assert first["data"]["status"] == "accepted"

    again = accept_quotation(quote_no, db)
    assert again["success"] is False
    assert "already accepted" in again["error"]

    # An accepted quotation can no longer be discounted.
    assert apply_quotation_discount(quote_no, 5.0, None, None, db)["success"] is False


def test_quotation_lookups_are_tenant_scoped(db):
    quote_no = _new_quote(db)["quote_number"]

    assert get_quotation(quote_no, db, tenant_id=1)["success"] is True
    assert get_quotation(quote_no, db, tenant_id=999999)["success"] is False
    assert render_quotation_summary(quote_no, "text", db, tenant_id=999999)["success"] is False
    assert accept_quotation(quote_no, db, tenant_id=999999)["success"] is False
    assert apply_quotation_discount(quote_no, 5.0, None, None, db, tenant_id=999999)["success"] is False

    # The wrong tenant could not change it either.
    assert get_quotation(quote_no, db, tenant_id=1)["data"]["status"] != "accepted"


def test_unknown_quotation_is_a_clean_error(db):
    for fn_result in (
        get_quotation("QUO-DOES-NOT-EXIST", db),
        accept_quotation("QUO-DOES-NOT-EXIST", db),
        apply_quotation_discount("QUO-DOES-NOT-EXIST", 5.0, None, None, db),
    ):
        assert fn_result["success"] is False
        assert "not found" in fn_result["error"]
