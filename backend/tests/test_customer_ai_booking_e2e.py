"""Comprehensive E2E Integration Tests (Scenarios A-J) for the Unified Customer AI Booking System."""
import datetime
import json
import uuid

import pytest

from app.models import Payment, Shipment, TrackingEvent
from app.models.coupon import Coupon
from app.models.crm import CRMLead
from app.models.customer_booking import CustomerBookingSession, Order
from app.models.tenant import TenantFeature
from app.models.wallet import WalletAccount


@pytest.fixture(autouse=True)
def _enable_ai_concierge_for_e2e(db):
    """Enable ai_agent + ai_customer_concierge on Tenant 1 for booking assistant E2E scenarios."""
    prev_states = {}
    created = []
    for fkey in ("ai_agent", "ai_customer_concierge"):
        row = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == 1,
            TenantFeature.feature_key == fkey,
        ).first()
        if row is None:
            row = TenantFeature(tenant_id=1, feature_key=fkey, is_enabled=True)
            db.add(row)
            created.append(row)
        else:
            prev_states[row.id] = row.is_enabled
            row.is_enabled = True
    db.commit()
    try:
        yield
    finally:
        for row in created:
            db.delete(row)
        for rid, was_enabled in prev_states.items():
            row = db.query(TenantFeature).filter(TenantFeature.id == rid).first()
            if row is not None:
                row.is_enabled = was_enabled
        db.commit()


# Uses pricing_service native carrier matrices + ProfitDecisionAgent fallback when vendor slabs are empty.


_LEAK_KEYS = {
    "decision_internal",
    "vendor_cost",
    "buy_cost",
    "expected_net_profit_inr",
    "expected_net_margin_pct",
    "margin_pct",
    "gross_margin_amount",
    "gross_margin_percentage",
    "expected_net_profit",
}


def _assert_no_cost_or_margin_leak(payload):
    """Ensure internal vendor costs, net profit, or margin fields are never leaked to customer APIs."""
    text_dump = json.dumps(payload).lower()
    for bad in _LEAK_KEYS:
        assert f'"{bad}"' not in text_dump, f"Internal field {bad} leaked in customer payload!"


def _make_full_session(client, headers):
    """Create a booking session via API and populate valid package, sender, receiver fields via messages."""
    res = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers)
    assert res.status_code == 200, res.text
    sid = res.json()["session_id"]

    t1 = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Send 5 kg personal apparel clothes (40x30x20 cm, declared value 5000 INR) from Pune, India to London, UK postal SW1A 2AA"
        },
        headers=headers,
    )
    assert t1.status_code == 200, t1.text

    t2 = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": (
                "Sender: Aarav Mehta, phone +919876543210, email aarav@example.com, "
                "address 42 MG Road Pune 411001, state Maharashtra"
            )
        },
        headers=headers,
    )
    assert t2.status_code == 200, t2.text

    t3 = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": (
                "Receiver: Priya Nair, phone +447700900123, email priya@example.co.uk, "
                "address 221B Baker Street London, state Greater London, postal SW1A 2AA"
            )
        },
        headers=headers,
    )
    assert t3.status_code == 200, t3.text
    return sid, t3.json()


def test_a_end_to_end_conversational_booking_and_payment(client, db, make_user):
    """Test A: Multi-turn collection -> ProfitDecisionAgent quote -> Confirm -> Razorpay Verify -> Shipment/AWB/Order/CRM."""
    user = make_user()
    headers = user["headers"]

    # Step 1: Categories endpoint matches PackageCategory contract
    cats = client.get("/api/booking-assistant/categories", headers=headers)
    assert cats.status_code == 200
    assert len(cats.json()["categories"]) >= 6

    sid, review_turn = _make_full_session(client, headers)
    _assert_no_cost_or_margin_leak(review_turn)

    session = review_turn["session"]
    quote = session["quote_data"]
    assert quote["recommended_courier"]
    assert quote["recommended_service"]
    assert quote["decision_reference"].startswith("DEC-")
    assert quote["final_payable"] > 0
    assert any(o.get("is_recommended") for o in quote["options"])
    assert session["package_data"]["chargeable_weight"] >= 5.0
    assert session["state"] in ("BOOKING_REVIEW", "QUOTED", "COURIER_SELECTED")

    # Step 2: Confirm with Razorpay/ONLINE mode + Idempotency-Key
    idem_key = f"idem-a-{uuid.uuid4().hex[:8]}"
    confirm_res = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "ONLINE", "use_wallet": False},
        headers={**headers, "Idempotency-Key": idem_key},
    )
    assert confirm_res.status_code == 200, confirm_res.text
    cdata = confirm_res.json()
    _assert_no_cost_or_margin_leak(cdata)

    ship_id = cdata["shipment_id"]
    assert ship_id is not None
    assert cdata["booking_number"].startswith("ICMS-")
    checkout = cdata["payment_checkout"]
    assert checkout and checkout.get("order_id")

    # Step 3: Verify Razorpay payment capture -> creates Payment row + allocates AWB + updates Order/Session/CRM
    verify_res = client.post(
        "/api/payments/verify",
        json={
            "shipment_id": ship_id,
            "razorpay_order_id": checkout["order_id"],
            "razorpay_payment_id": f"pay_test_{uuid.uuid4().hex[:10]}",
            "razorpay_signature": "mock_signature_ignored_in_mock_mode",
        },
        headers=headers,
    )
    assert verify_res.status_code == 200, verify_res.text
    vdata = verify_res.json()
    assert vdata["payment_status"] == "paid"
    assert vdata["awb_number"]

    # DB verification across Shipment, Payment, Order, CustomerBookingSession, CRMLead, TrackingEvent
    db.expire_all()
    shipment = db.query(Shipment).filter(Shipment.id == ship_id).first()
    assert shipment is not None
    assert shipment.payment_status == "paid"
    assert shipment.awb_number == vdata["awb_number"]
    assert shipment.courier_name == quote["recommended_courier"]

    payments = db.query(Payment).filter(Payment.shipment_id == ship_id).all()
    assert len(payments) == 1
    assert payments[0].status == "completed"
    assert payments[0].amount == pytest.approx(shipment.total_price, abs=0.5)

    order = db.query(Order).filter(Order.shipment_id == ship_id).first()
    assert order is not None
    assert order.status == "SHIPMENT_CREATED"
    assert order.awb_number == vdata["awb_number"]

    cbs = db.query(CustomerBookingSession).filter(CustomerBookingSession.session_id == sid).first()
    assert cbs is not None
    assert cbs.state in ("AWB_GENERATED", "PICKUP_SCHEDULED")
    assert cbs.crm_lead_id is not None

    lead = db.query(CRMLead).filter(CRMLead.id == cbs.crm_lead_id).first()
    assert lead is not None
    assert lead.status == "converted"
    assert lead.pipeline_stage == "Won"

    events = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == ship_id).all()
    assert len(events) >= 1


def test_b_and_c_bidirectional_sync_and_optimistic_concurrency(client, make_user):
    """Tests B & C: Form PATCH -> AI sees state & quotes; AI message -> Form state updated & reload-safe; 409 conflict."""
    user = make_user()
    headers = user["headers"]

    s = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()
    sid = s["session_id"]
    v1 = s["version"]

    # Form Step 1 PATCH
    patch_res = client.patch(
        f"/api/booking-assistant/session/{sid}",
        json={
            "expected_version": v1,
            "current_step": 1,
            "package_data": {
                "origin_country": "India",
                "destination_country": "United Kingdom",
                "destination_pincode": "SW1A 2AA",
                "category": "Apparel & Textiles",
                "actual_weight": 3.0,
                "length": 30,
                "width": 20,
                "height": 20,
                "item_description": "Cotton Kurtas",
                "declared_value": 4500,
            },
        },
        headers=headers,
    )
    assert patch_res.status_code == 200, patch_res.text
    patched = patch_res.json()
    assert patched["version"] > v1
    assert patched["quote_data"]["final_payable"] > 0

    # Stale expected_version triggers 409 Conflict
    stale_res = client.patch(
        f"/api/booking-assistant/session/{sid}",
        json={"expected_version": v1, "package_data": {"actual_weight": 9.0}},
        headers=headers,
    )
    assert stale_res.status_code == 409

    # AI turn acknowledges already-filled form data instead of re-asking country/weight
    ai_turn = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "What shipping rate do I have right now and what is still missing?"},
        headers=headers,
    )
    assert ai_turn.status_code == 200, ai_turn.text
    ai_data = ai_turn.json()
    assert ai_data["session"]["package_data"]["destination_country"] == "United Kingdom"
    assert ai_data["session"]["quote_data"]["recommended_courier"]

    # AI -> Form: provide sender & receiver details via chat, reload via GET /session/{sid}
    client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Sender Aarav +919876543210 42 MG Road Pune 411001"},
        headers=headers,
    )
    reloaded = client.get(f"/api/booking-assistant/session/{sid}", headers=headers)
    assert reloaded.status_code == 200
    assert reloaded.json()["sender_data"]["pincode"] == "411001"


def test_d_validation_rejects_mismatched_postal_and_negative_weight(client, make_user):
    """Test D: UK destination with Indian PIN 414601 returns helpful country format error; negative weight blocked."""
    user = make_user()
    headers = user["headers"]
    sid = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()["session_id"]

    # 1. Establish UK route
    client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Send 4 kg apparel from India to London, UK, SW1A 2AA"},
        headers=headers,
    )

    # 2. Override with wrong Indian PIN 414601
    bad_pin = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "receiver postal 414601"},
        headers=headers,
    )
    assert bad_pin.status_code == 200
    bjson = bad_pin.json()
    errs = bjson["session"]["validation_errors"]
    assert errs, "Expected validation error for Indian PIN on UK route"
    assert any("United Kingdom" in e["message"] or "Indian PIN" in e["message"] for e in errs)
    # Previous valid SW1A 2AA should NOT be corrupted with invalid 414601
    assert bjson["session"]["package_data"].get("destination_pincode") == "SW1A 2AA"

    # 3. Negative weight rejected cleanly
    bad_wt = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "weight -2 kg"},
        headers=headers,
    )
    assert bad_wt.status_code == 200
    assert bad_wt.json()["session"]["validation_errors"]


def test_e_courier_override_switch_updates_quote(client, make_user):
    """Test E: Switching courier via chat updates selected_courier and preserves details."""
    user = make_user()
    headers = user["headers"]
    sid, turn = _make_full_session(client, headers)

    opts = turn["session"]["quote_data"]["options"]
    assert len(opts) >= 2
    rec = turn["session"]["quote_data"]["recommended_courier"]
    alt = next((o for o in opts if o["courier_name"] != rec), opts[-1])

    switch_turn = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": f"Switch to {alt['courier_name']}"},
        headers=headers,
    )
    assert switch_turn.status_code == 200, switch_turn.text
    sq = switch_turn.json()["session"]["quote_data"]
    assert alt["courier_name"].lower() in (sq.get("selected_courier") or "").lower()


def test_f_prohibited_items_blocked_in_ai_and_rest_api(client, make_user):
    """Test F: Perfume & loose lithium batteries blocked in AI booking AND REST /api/shipments."""
    user = make_user()
    headers = user["headers"]
    sid = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()["session_id"]

    blocked = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "I want to ship 2 bottles of perfume and loose lithium batteries to Dubai, UAE 00000"},
        headers=headers,
    )
    assert blocked.status_code == 200
    bdata = blocked.json()
    assert bdata["action_type"] == "blocked"
    assert bdata["session"]["is_prohibited_blocked"] is True

    # Confirming a prohibited session is refused
    c_res = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True},
        headers=headers,
    )
    assert c_res.status_code == 400

    # REST POST /api/shipments also blocks prohibited items
    rest_res = client.post(
        "/api/shipments",
        json={
            "sender_name": "Test Sender",
            "sender_phone": "+919876543210",
            "sender_address": "MG Road",
            "sender_pincode": "411001",
            "receiver_name": "Test Receiver",
            "receiver_phone": "+971501234567",
            "receiver_address": "Downtown Dubai",
            "receiver_city": "Dubai",
            "receiver_country": "United Arab Emirates",
            "actual_weight": 2.0,
            "category": "Personal Effects",
            "item_description": "Perfume bottles",
            "declared_value": 2000,
        },
        headers=headers,
    )
    assert rest_res.status_code == 400
    assert "prohibited" in rest_res.text.lower()


def test_g_coupon_and_wallet_partial_deduction(client, db, make_user):
    """Test G: Active promo code + wallet credit reduces final payable cleanly before confirm."""
    user = make_user()
    headers = user["headers"]

    promo_code = f"SAVE10_{uuid.uuid4().hex[:5].upper()}"
    db.add(
        Coupon(
            tenant_id=1,
            code=promo_code,
            description="Test 10% Off",
            discount_type="percentage",
            discount_value=10.0,
            min_order_amount=500.0,
            max_discount_amount=1000.0,
            is_active=True,
        )
    )
    db.add(WalletAccount(user_id=user["user_id"], balance=500.0, currency="INR", is_active=True))
    db.commit()

    sid, turn = _make_full_session(client, headers)
    base_total = turn["session"]["quote_data"]["final_payable"]

    patched = client.patch(
        f"/api/booking-assistant/session/{sid}",
        json={"coupon_code": promo_code, "use_wallet": True},
        headers=headers,
    )
    assert patched.status_code == 200, patched.text
    pq = patched.json()["quote_data"]
    assert pq["coupon_code"] == promo_code
    assert pq["discount_amount"] > 0
    assert pq["wallet_amount_used"] == pytest.approx(500.0, abs=1.0)
    assert pq["final_payable"] < base_total

    confirm = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "ONLINE", "use_wallet": True, "coupon_code": promo_code},
        headers={**headers, "Idempotency-Key": f"idem-g-{uuid.uuid4().hex[:6]}"},
    )
    assert confirm.status_code == 200, confirm.text
    cdata = confirm.json()
    assert cdata["payment_checkout"]["order_id"]


def test_h_idempotent_confirm_and_duplicate_payment_verify(client, db, make_user):
    """Test H: Repeated confirm with same Idempotency-Key and duplicate verify calls create only 1 Shipment & 1 Payment."""
    user = make_user()
    headers = user["headers"]
    sid, _ = _make_full_session(client, headers)

    key = f"idem-h-{uuid.uuid4().hex[:8]}"
    r1 = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "ONLINE"},
        headers={**headers, "Idempotency-Key": key},
    )
    r2 = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "ONLINE"},
        headers={**headers, "Idempotency-Key": key},
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["shipment_id"] == r2.json()["shipment_id"]

    ship_id = r1.json()["shipment_id"]
    order_id = r1.json()["payment_checkout"]["order_id"]
    pay_id = f"pay_dup_{uuid.uuid4().hex[:8]}"

    v1 = client.post(
        "/api/payments/verify",
        json={
            "shipment_id": ship_id,
            "razorpay_order_id": order_id,
            "razorpay_payment_id": pay_id,
            "razorpay_signature": "sig",
        },
        headers=headers,
    )
    v2 = client.post(
        "/api/payments/verify",
        json={
            "shipment_id": ship_id,
            "razorpay_order_id": order_id,
            "razorpay_payment_id": pay_id,
            "razorpay_signature": "sig",
        },
        headers=headers,
    )
    assert v1.status_code == 200
    assert v2.status_code == 200

    db.expire_all()
    assert db.query(Payment).filter(Payment.shipment_id == ship_id).count() == 1
    assert db.query(Order).filter(Order.shipment_id == ship_id).count() == 1


def test_i_and_j_tracking_history_crm_and_cross_customer_idor(client, db, make_user):
    """Tests I & J: Orders + tracking retrieval, CRM lead on draft/booked, and strict cross-customer isolation."""
    user_a = make_user()
    user_b = make_user()

    # Unconverted draft by A should still create a CRM lead
    s_a = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=user_a["headers"]).json()
    sid_a = s_a["session_id"]

    client.post(
        f"/api/booking-assistant/session/{sid_a}/message",
        json={"message": "Send 2 kg clothes to London UK SW1A 2AA"},
        headers=user_a["headers"],
    )
    draft_get = client.get(f"/api/booking-assistant/session/{sid_a}", headers=user_a["headers"]).json()
    assert draft_get["crm_lead_id"] is not None

    # Cross-customer IDOR test: Customer B cannot read, patch, message, or confirm Customer A's session
    for method, url, kw in (
        ("GET", f"/api/booking-assistant/session/{sid_a}", {}),
        ("PATCH", f"/api/booking-assistant/session/{sid_a}", {"json": {"package_data": {"actual_weight": 99}}}),
        ("POST", f"/api/booking-assistant/session/{sid_a}/message", {"json": {"message": "hello"}}),
        ("POST", f"/api/booking-assistant/session/{sid_a}/confirm", {"json": {"confirm": True}}),
    ):
        resp = getattr(client, method.lower())(url, headers=user_b["headers"], **kw)
        assert resp.status_code in (403, 404), f"Expected 403/404 IDOR block for {method} {url}, got {resp.status_code}"

    # Complete Cash on Pickup booking for Customer A and test Orders + Tracking turn
    sid_booked, _ = _make_full_session(client, user_a["headers"])
    conf = client.post(
        f"/api/booking-assistant/session/{sid_booked}/confirm",
        json={"confirm": True, "payment_mode": "CASH"},
        headers={**user_a["headers"], "Idempotency-Key": f"idem-i-{uuid.uuid4().hex[:6]}"},
    )
    assert conf.status_code == 200, conf.text
    booking_no = conf.json()["booking_number"]

    orders_res = client.get("/api/booking-assistant/orders", headers=user_a["headers"])
    assert orders_res.status_code == 200
    assert any(o["booking_number"] == booking_no for o in orders_res.json())

    track_turn = client.post(
        f"/api/booking-assistant/session/{sid_booked}/message",
        json={"message": f"Track {booking_no}"},
        headers=user_a["headers"],
    )
    assert track_turn.status_code == 200
    tdata = track_turn.json()
    assert tdata["action_type"] == "tracking"
    assert tdata["tracking_summary"]["booking_number"] == booking_no


def test_k_phase2_guided_sequential_autocorrect_rejection_and_weight_pending(client, make_user):
    """Phase 2: Sequential Step 1->2->3 flow, autocorrect transparency, invalid rejection without dirty write, and weight_pending."""
    user = make_user()
    headers = user["headers"]
    sid = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()["session_id"]

    # Step 1.1: Sender name + invalid phone (partial multi-slot -> saves name, rejects phone)
    t_name_bad_phone = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "My name is Rohan Das, phone 12345"},
        headers=headers,
    )
    assert t_name_bad_phone.status_code == 200, t_name_bad_phone.text
    d1 = t_name_bad_phone.json()
    assert d1["action_type"] == "validation_error"
    assert d1["rejected_fields"] and d1["rejected_fields"][0]["field"] == "sender.phone"
    # Valid name saved, invalid phone withheld from persisted state
    assert d1["session"]["sender_data"]["full_name"] == "Rohan Das"
    assert d1["session"]["sender_data"].get("phone") != "12345"

    # Step 1.2: Fix sender phone + misspelled city/state ("Banglore", "Karnatka") + invalid email typo
    t_bad_email = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "phone +919876543210, email rohan@gmial.com, address 18 MG Raod, city Banglore, state Karnatka, pincode 560001"},
        headers=headers,
    )
    assert t_bad_email.status_code == 200
    d2 = t_bad_email.json()
    assert d2["action_type"] == "validation_error"
    assert any(r["field"] == "sender.email" and "gmail.com" in r["reason"] for r in d2["rejected_fields"])
    assert d2["session"]["sender_data"]["city"] == "Bengaluru"
    assert d2["session"]["sender_data"]["state"] == "Karnataka"
    assert "Road" in d2["session"]["sender_data"]["address_line1"]
    assert d2["session"]["sender_data"].get("email") != "rohan@gmial.com"
    assert any(a["corrected"] == "Bengaluru" for a in d2["autocorrections"])

    # Step 1.3: Provide valid sender email -> offers optional Address Line 2 -> skip -> advances to Step 2!
    t_good_email = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "rohan@gmail.com"},
        headers=headers,
    )
    assert t_good_email.status_code == 200
    assert "Address Line 2" in t_good_email.json()["reply"]

    t_skip_addr2 = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "skip"},
        headers=headers,
    )
    assert t_skip_addr2.status_code == 200
    d3 = t_skip_addr2.json()
    assert d3["action_type"] == "collect"
    assert "Step 2" in d3["reply"] or "destination" in d3["reply"].lower()
    assert d3["session"]["missing_fields"][0] == "package.destination_country"

    # Step 2: Provide US receiver details with misspelled city + valid ZIP, skipping optional receiver email
    t_dest = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "United States"},
        headers=headers,
    )
    assert t_dest.status_code == 200
    assert t_dest.json()["session"]["missing_fields"][0] == "receiver.full_name"

    t_rcv = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Receiver: Maya Lin, phone +14155550199, address 500 Market Streat, city New Yorck, state New York, postal 10001",
        },
        headers=headers,
    )
    assert t_rcv.status_code == 200, t_rcv.text
    d_rcv = t_rcv.json()
    assert d_rcv["session"]["receiver_data"]["city"] == "New York"
    assert d_rcv["session"]["missing_fields"][0] == "package.category"

    # Step 3: Documents ("documnts" typo) + "don't know weight" -> 1kg live quote + Review ready!
    t_doc = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "documnts"},
        headers=headers,
    )
    assert t_doc.status_code == 200
    assert t_doc.json()["session"]["package_data"]["category"] == "Document & Parcels"
    assert t_doc.json()["session"]["missing_fields"][0] == "package.actual_weight"

    t_wt = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "don't know weight"},
        headers=headers,
    )
    assert t_wt.status_code == 200, t_wt.text
    d_wt = t_wt.json()
    assert d_wt["session"]["package_data"].get("weight_pending") is True
    assert d_wt["session"]["missing_fields"] == []
    assert d_wt["session"]["quote_data"].get("quote_ref")
    assert d_wt["session"]["quote_data"].get("final_payable", 0) > 0
    assert d_wt["action_type"] == "review"


def test_l_phase4_complete_3step_autocorrect_rejection_switch_and_confirm(client, seeded_rates, make_user):
    """Phase 4 E2E: Typos autocorrected -> invalid inputs rejected cleanly -> Step 1->2->3 -> courier switch -> explicit confirm."""
    user = make_user()
    headers = user["headers"]
    sid = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()["session_id"]

    # Step 1: Typos + invalid mobile
    t1 = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "My name is Kavya Rao, phone 12345, email kavya@example.com, address 10 MG Raod, city Chenai, state Tamilnadu, pincode 600001"
        },
        headers=headers,
    )
    assert t1.status_code == 200, t1.text
    j1 = t1.json()
    assert j1["action_type"] == "validation_error"
    assert j1["rejected_fields"][0]["field"] == "sender.phone"
    assert j1["session"]["sender_data"]["city"] == "Chennai"
    assert j1["session"]["sender_data"]["state"] == "Tamil Nadu"
    assert "Road" in j1["session"]["sender_data"]["address_line1"]

    # Fix sender phone -> optional address_line2 -> skip -> advances to Step 2
    t1b = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "+919876543210"},
        headers=headers,
    )
    assert t1b.status_code == 200
    assert "Address Line 2" in t1b.json()["reply"]

    t_skip2 = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "skip"},
        headers=headers,
    )
    assert t_skip2.status_code == 200
    assert t_skip2.json()["session"]["missing_fields"][0] == "package.destination_country"

    # Step 2: Country typo ("Untied States") -> invalid US ZIP (00000) rejected -> valid ZIP 10001 + receiver
    t_ctry = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Untied States"},
        headers=headers,
    )
    assert t_ctry.status_code == 200
    assert t_ctry.json()["session"]["package_data"]["destination_country"] == "United States"

    t_bad_zip = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Receiver: Ethan Brooks, phone +14155550199, address 350 Fifth Avenu, city New Yorck, state New York, postal 00000"
        },
        headers=headers,
    )
    assert t_bad_zip.status_code == 200
    assert t_bad_zip.json()["action_type"] == "validation_error"
    assert any(r["field"] == "receiver.postal_code" for r in t_bad_zip.json()["rejected_fields"])
    assert t_bad_zip.json()["session"]["receiver_data"].get("postal_code") != "00000"
    assert "Avenue" in t_bad_zip.json()["session"]["receiver_data"]["address"]
    assert t_bad_zip.json()["session"]["receiver_data"]["city"] == "New York"

    t_good_zip = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "10001"},
        headers=headers,
    )
    assert t_good_zip.status_code == 200
    assert t_good_zip.json()["session"]["missing_fields"][0] == "package.category"

    # Step 3: Parcel details + switch courier + explicit booking confirmation
    t_pkg = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Send 3 kg apparel clths (35x25x15 cm, declared value 4000 INR) personal"
        },
        headers=headers,
    )
    assert t_pkg.status_code == 200, t_pkg.text
    jp = t_pkg.json()
    assert jp["action_type"] == "review"
    opts = jp["session"]["quote_data"]["options"]
    assert len(opts) >= 1
    assert jp["session"]["state"] == "BOOKING_REVIEW"

    # Switch courier if multiple available
    if len(opts) >= 2:
        rec = jp["session"]["quote_data"]["recommended_courier"]
        alt = next((o for o in opts if o["courier_name"] != rec), opts[-1])
        sw = client.post(
            f"/api/booking-assistant/session/{sid}/message",
            json={"message": f"Switch to {alt['courier_name']}"},
            headers=headers,
        )
        assert sw.status_code == 200
        assert alt["courier_name"].lower() in (sw.json()["session"]["quote_data"].get("selected_courier") or "").lower()
        assert sw.json()["session"]["state"] in ("BOOKING_REVIEW", "COURIER_SELECTED"), sw.json()

    # Confirm explicit booking via chat -> creates real Order + Shipment
    conf = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Confirm booking"},
        headers=headers,
    )
    assert conf.status_code == 200, conf.text
    cdata = conf.json()
    assert cdata["action_type"] == "payment_ready", (cdata["reply"], cdata["rejected_fields"], cdata["session"]["state"])
    assert cdata["session"]["shipment_id"] is not None
    assert cdata["session"]["booking_number"]
    assert cdata["session"]["order"]["order_number"].startswith("ORD-")
