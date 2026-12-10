"""End-to-end lifecycle over the HTTP API, including the field portal.

`demo_e2e_flow.py` walks the same story but calls the service layer directly,
so it proves nothing about the API surface: it never exercises routing, request
validation or RBAC, and its "POD VERIFICATION" step only counts tracking events
-- it writes `status = "delivered"` by hand and never calls the POD endpoint at
all. NDR, cash-on-pickup, the release gate and the run sheet are absent
entirely.

This drives the whole lifecycle the way the real clients do -- over HTTP, as
the right persona for each step -- and asserts on what comes back.

Rate cards are seeded inline rather than via the `seeded_rates` fixture. That
fixture needs an "EX MUM" workbook which is absent on most machines, and it
silently skips 39 of the suite's 47 tests when missing. A booking flow that
cannot run is not much of a regression test, so the lane below is minimal,
deterministic and self-contained.
"""
import datetime

import pytest

DESTINATION = "United Kingdom"
LANE_CODE = "E2E-GB"
RATE_PER_KG = 900.0


@pytest.fixture()
def lane(client):
    """A single destination lane with one rate slab.

    Deliberately not the real rate card: the point is a known price, so the
    pricing assertions below mean something.
    """
    from app.database import SessionLocal
    from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate

    db = SessionLocal()
    try:
        if not db.query(DestinationLane).filter(
                DestinationLane.code == LANE_CODE).first():
            db.add(DestinationLane(
                code=LANE_CODE, name="E2E United Kingdom", carrier="DHL",
                service_name="Express Worldwide", transit_days="3-5",
                default_zone="DEFAULT", is_active=True))
            lc = db.query(LaneCountry).filter(LaneCountry.country_name == DESTINATION.lower()).first()
            if lc:
                lc.lane_code = LANE_CODE
            else:
                db.add(LaneCountry(country_name=DESTINATION.lower(), lane_code=LANE_CODE))
            db.add(LaneRate(lane_code=LANE_CODE, zone="DEFAULT",
                            upto_weight_kg=50.0, rate_per_kg=RATE_PER_KG,
                            is_active=True))
            db.commit()
        yield LANE_CODE
    finally:
        db.close()


def _book(client, customer, **overrides):
    payload = {
        "sender_name": "Rajesh Kumar",
        "sender_phone": "9876543210",
        "sender_address": "45 Anna Salai, Guindy",
        "sender_city": "Chennai",
        "sender_pincode": "600032",
        "receiver_name": "John Smith",
        "receiver_phone": "447700900123",
        "receiver_address": "742 Evergreen Terrace",
        "receiver_city": "London",
        "receiver_pincode": "SW1A 1AA",
        "receiver_country": DESTINATION,
        "actual_weight": 3.5,
        "length": 30.0, "width": 20.0, "height": 15.0,
        "category": "Document & Parcels",
        "payment_mode": "cash_on_pickup",
        "pickup_date": datetime.date.today().isoformat(),
        "pickup_slot": "morning",
    }
    payload.update(overrides)
    response = client.post("/api/shipments", headers=customer["headers"],
                           json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def _advance(client, staff, shipment_id, *statuses):
    for status in statuses:
        response = client.patch(
            "/api/shipments/{0}/status".format(shipment_id),
            headers=staff["headers"],
            json={"status": status, "source": "E2E"})
        assert response.status_code == 200, (status, response.text)


def _override_release_gate(client, staff, shipment_id):
    res = client.post(
        "/api/shipments/{0}/release-gate/override".format(shipment_id),
        headers=staff["headers"],
        json={"reason": "E2E release cleared"},
    )
    assert res.status_code == 200, res.text


# ---------------------------------------------------------------------------
# Stage 1 -- rate engine
# ---------------------------------------------------------------------------

def test_rate_engine_applies_volumetric_and_protected_price(client, lane):
    """30x20x15 / 5000 = 1.8kg volumetric, under the 3.5kg actual weight."""
    response = client.post("/api/pricing/calculate", json={
        "destination_country": DESTINATION, "actual_weight": 3.5,
        "length": 30.0, "width": 20.0, "height": 15.0,
        "category": "Document & Parcels",
    })
    assert response.status_code == 200, response.text
    quote = response.json()

    assert quote["volumetric_weight"] == pytest.approx(1.8, abs=0.01)
    assert quote["chargeable_weight"] == pytest.approx(3.5, abs=0.01)
    assert quote["options"], "lane seeded but no carrier options returned"

    # Protected price floor: base + 22%, base + 1200, or base + 150/kg.
    base = RATE_PER_KG * 3.5
    cheapest = min(o["total"] for o in quote["options"])
    assert cheapest > base, "protected price floor was not applied"


# ---------------------------------------------------------------------------
# Stages 2-4 -- booking, payment, documents
# ---------------------------------------------------------------------------

def test_booking_ignores_client_supplied_price(client, make_user, lane):
    """Price is owned by the server; a client must not be able to set it."""
    customer = make_user()
    shipment = _book(client, customer, total_price=1.0, base_price=1.0)
    assert shipment["total_price"] > 1000, \
        "client-supplied total_price was trusted"


def test_documents_require_ownership(client, make_user, lane):
    customer = make_user()
    intruder = make_user()
    shipment = _book(client, customer)

    assert client.get("/api/shipments/{0}/kyc".format(shipment["id"]),
                      headers=customer["headers"]).status_code == 200
    # documents.py answers 403 for a shipment that exists but is not yours,
    # while fulfilment.py answers 404 for the same situation to avoid
    # confirming the shipment exists. Both deny access; the codes disagree.
    assert client.get("/api/shipments/{0}/kyc".format(shipment["id"]),
                      headers=intruder["headers"]).status_code in (403, 404)


def test_awb_and_kyc_are_real_pdfs(client, make_user, lane):
    customer = make_user()
    ops = make_user(role="operations")
    shipment = _book(client, customer)

    assert client.patch("/api/shipments/{0}/awb".format(shipment["id"]),
                        headers=ops["headers"], json={}).status_code == 200

    for kind in ("awb", "kyc"):
        response = client.get(
            "/api/shipments/{0}/{1}".format(shipment["id"], kind),
            headers=customer["headers"])
        assert response.status_code == 200, (kind, response.text)
        assert response.content[:4] == b"%PDF", \
            "{0} endpoint did not return a PDF".format(kind)


# ---------------------------------------------------------------------------
# Stage 5-6 -- the field portal run sheet
# ---------------------------------------------------------------------------

def test_run_sheet_is_denied_to_customers(client, make_user, lane):
    customer = make_user()
    assert client.get("/api/field/run-sheet",
                      headers=customer["headers"]).status_code == 403
    assert client.get("/api/field/summary",
                      headers=customer["headers"]).status_code == 403
    assert client.get("/api/field/run-sheet").status_code == 401


def test_run_sheet_buckets_by_leg_and_flips_contact(client, make_user, lane):
    """The pickup leg shows the sender; the delivery leg shows the consignee.

    Getting this wrong sends a rider to the wrong continent, so it is asserted
    rather than eyeballed.
    """
    customer = make_user()
    rider = make_user(role="pickup_executive")
    ops = make_user(role="operations")

    pickup_job = _book(client, customer)
    delivery_job = _book(client, customer)
    _override_release_gate(client, ops, delivery_job["id"])
    _advance(client, ops, delivery_job["id"],
             "picked_up", "received_hub", "in_transit", "out_for_delivery")

    sheet = client.get("/api/field/run-sheet",
                       headers=rider["headers"]).json()

    pickups = {j["booking_number"]: j for j in sheet["pickups"]}
    deliveries = {j["booking_number"]: j for j in sheet["deliveries"]}

    assert pickup_job["booking_number"] in pickups
    assert delivery_job["booking_number"] in deliveries

    assert pickups[pickup_job["booking_number"]]["contact_name"] == "Rajesh Kumar"
    assert pickups[pickup_job["booking_number"]]["city"] == "Chennai"
    assert deliveries[delivery_job["booking_number"]]["contact_name"] == "John Smith"
    assert deliveries[delivery_job["booking_number"]]["city"] == "London"


def test_failed_pickup_stays_on_the_pickup_leg(client, make_user, lane):
    """Both legs write status 'ndr'; only collection decides which leg it is.

    Regression test: routing an uncollected parcel to the delivery leg hands
    the rider the consignee's overseas address for a re-attempt at the
    sender's door.
    """
    customer = make_user()
    rider = make_user(role="pickup_executive")

    never_collected = _book(client, customer)
    collected = _book(client, customer)

    _advance(client, rider, collected["id"], "picked_up")

    for shipment in (never_collected, collected):
        response = client.post(
            "/api/shipments/{0}/ndr".format(shipment["id"]),
            headers=rider["headers"],
            json={"reason": "customer_unavailable",
                  "action_taken": "retry_delivery"})
        assert response.status_code == 201, response.text

    sheet = client.get("/api/field/run-sheet",
                       headers=rider["headers"]).json()
    pickups = {j["booking_number"] for j in sheet["pickups"]}
    deliveries = {j["booking_number"] for j in sheet["deliveries"]}

    assert never_collected["booking_number"] in pickups
    assert never_collected["booking_number"] not in deliveries
    assert collected["booking_number"] in deliveries


# ---------------------------------------------------------------------------
# Stage 7 -- cash on pickup (spec 7.3)
# ---------------------------------------------------------------------------

def test_cash_on_pickup_otp_round_trip(client, make_user, lane, monkeypatch):
    customer = make_user()
    rider = make_user(role="pickup_executive")
    ops = make_user(role="operations")

    shipment = _book(client, customer, payment_mode="cash_on_pickup")
    sid = shipment["id"]

    captured = []
    from app.services import notification_service
    monkeypatch.setattr(notification_service, "send_cash_otp_notification", lambda phone, otp_code, booking_number, amount, **kw: (captured.append(otp_code), {"success": True, "status": "SENT", "channel": "whatsapp"})[1])

    # Operations issues the code to the CUSTOMER; the rider must ask for it.
    issued = client.post("/api/shipments/{0}/cash-otp".format(sid),
                         headers=ops["headers"])
    assert issued.status_code == 200, issued.text
    assert len(captured) > 0
    code = captured[-1]

    assert client.post("/api/shipments/{0}/verify-cash-otp".format(sid),
                       headers=rider["headers"],
                       json={"otp": "000000"}).status_code == 400

    accepted = client.post("/api/shipments/{0}/verify-cash-otp".format(sid),
                           headers=rider["headers"],
                           json={"otp": code, "amount": shipment["total_price"],
                                 "receipt_number": "RCPT-1"})
    assert accepted.status_code == 200, accepted.text
    txn = accepted.json()
    assert txn["is_otp_verified"] is True
    assert txn["transaction_ref"].startswith("CSH-")

    # Collected cash must satisfy the release gate's payment condition.
    gate = client.get("/api/shipments/{0}/release-gate".format(sid),
                      headers=ops["headers"]).json()
    assert gate["is_payment_verified"] is True

    # And it must show as collected on the rider's card.
    sheet = client.get("/api/field/run-sheet", headers=rider["headers"]).json()
    job = next(j for j in sheet["pickups"]
               if j["booking_number"] == shipment["booking_number"])
    assert job["is_cash"] is True
    assert job["is_cash_collected"] is True


def test_cash_otp_rejected_for_prepaid_booking(client, make_user, lane):
    ops = make_user(role="operations")
    shipment = _book(client, make_user(), payment_mode="prepaid_online")
    assert client.post(
        "/api/shipments/{0}/cash-otp".format(shipment["id"]),
        headers=ops["headers"]).status_code == 400


# ---------------------------------------------------------------------------
# Stage 8 -- POD and NDR (spec 5.7 / 5.8)
# ---------------------------------------------------------------------------

def test_pod_records_gps_status_and_is_write_once(client, make_user, lane):
    customer = make_user()
    rider = make_user(role="driver")

    with_gps = _book(client, customer)
    without_gps = _book(client, customer)

    first = client.post("/api/shipments/{0}/pod".format(with_gps["id"]),
                        headers=rider["headers"],
                        json={"receiver_name": "John Smith",
                              "receiver_relationship": "Self",
                              "latitude": 51.5237, "longitude": -0.1585})
    assert first.status_code == 201, first.text
    assert first.json()["gps_status"] == "CAPTURED_GPS"

    # Delivery is never blocked on a location permission the device refuses.
    fallback = client.post("/api/shipments/{0}/pod".format(without_gps["id"]),
                           headers=rider["headers"],
                           json={"receiver_name": "Neighbour"})
    assert fallback.status_code == 201
    assert fallback.json()["gps_status"] == "FALLBACK_MANUAL"

    # A second POD on the same shipment must not overwrite the first.
    assert client.post("/api/shipments/{0}/pod".format(with_gps["id"]),
                       headers=rider["headers"],
                       json={"receiver_name": "Someone Else"}
                       ).status_code == 409


def test_pod_masks_the_receiver_on_public_tracking(client, make_user, lane):
    """The tracking timeline is public, so the name must not appear in clear."""
    customer = make_user()
    rider = make_user(role="driver")
    shipment = _book(client, customer)

    client.post("/api/shipments/{0}/pod".format(shipment["id"]),
                headers=rider["headers"],
                json={"receiver_name": "John Smith"})

    public = client.get("/api/tracking/{0}".format(shipment["booking_number"]))
    assert public.status_code == 200, public.text
    body = public.text
    assert "John Smith" not in body, "receiver name leaked to public tracking"


def test_ndr_enforces_the_specified_reason_list(client, make_user, lane):
    rider = make_user(role="pickup_executive")
    shipment = _book(client, make_user())

    assert client.post("/api/shipments/{0}/ndr".format(shipment["id"]),
                       headers=rider["headers"],
                       json={"reason": "not_a_real_reason",
                             "action_taken": "hold"}).status_code == 422

    first = client.post("/api/shipments/{0}/ndr".format(shipment["id"]),
                        headers=rider["headers"],
                        json={"reason": "customer_unavailable",
                              "action_taken": "reschedule",
                              "rescheduled_date": "2026-09-01"})
    assert first.status_code == 201
    assert first.json()["attempt_number"] == 1

    second = client.post("/api/shipments/{0}/ndr".format(shipment["id"]),
                         headers=rider["headers"],
                         json={"reason": "phone_unreachable",
                               "action_taken": "escalate"})
    assert second.json()["attempt_number"] == 2


def test_rto_action_moves_shipment_to_return_to_origin(client, make_user, lane):
    rider = make_user(role="pickup_executive")
    customer = make_user()
    shipment = _book(client, customer)

    client.post("/api/shipments/{0}/ndr".format(shipment["id"]),
                headers=rider["headers"],
                json={"reason": "customer_refused",
                      "action_taken": "return_to_origin"})

    current = client.get("/api/shipments/{0}".format(shipment["id"]),
                         headers=customer["headers"]).json()
    assert current["status"] == "return_to_origin"


# ---------------------------------------------------------------------------
# Stage 9 -- release gate and the day-end report
# ---------------------------------------------------------------------------

def test_release_gate_blocks_an_unpaid_shipment(client, make_user, lane):
    """The reason unpaid prepaid bookings are safe to leave to the gate."""
    ops = make_user(role="operations")
    shipment = _book(client, make_user(), payment_mode="prepaid_online")

    gate = client.get("/api/shipments/{0}/release-gate".format(shipment["id"]),
                      headers=ops["headers"]).json()
    assert gate["is_payment_verified"] is False
    assert gate["is_ready_for_release"] is False


def test_day_end_report_is_scoped_to_its_date(client, make_user, lane):
    """The date picker used to re-fetch all-time figures for every date."""
    finance = make_user(role="finance")
    rider = make_user(role="pickup_executive")
    shipment = _book(client, make_user())
    _advance(client, rider, shipment["id"], "picked_up")

    today = datetime.date.today().isoformat()
    long_ago = "2020-01-01"

    now = client.get("/api/admin/reports/day-end?date=" + today,
                     headers=finance["headers"])
    assert now.status_code == 200, now.text
    assert now.json()["total_bookings"] >= 1
    assert now.json()["picked_up"] >= 1

    past = client.get("/api/admin/reports/day-end?date=" + long_ago,
                      headers=finance["headers"]).json()
    assert past["total_bookings"] == 0
    assert past["picked_up"] == 0
    assert past["total_revenue"] == 0

    assert client.get("/api/admin/reports/day-end?date=nonsense",
                      headers=finance["headers"]).status_code == 422


def test_day_end_report_is_denied_to_riders(client, make_user):
    rider = make_user(role="pickup_executive")
    today = datetime.date.today().isoformat()
    assert client.get("/api/admin/reports/day-end?date=" + today,
                      headers=rider["headers"]).status_code == 403


def test_overview_reports_real_user_counts(client, make_user, lane):
    """These two cards rendered a hardcoded 0 because the endpoint omitted them."""
    finance = make_user(role="finance")
    make_user()
    make_user()

    overview = client.get("/api/admin/reports/overview",
                          headers=finance["headers"])
    assert overview.status_code == 200, overview.text
    body = overview.json()
    assert body["total_users"] >= 3
    assert body["active_users"] >= 1
    assert body["active_users"] <= body["total_users"]


# ---------------------------------------------------------------------------
# The whole lifecycle in one pass
# ---------------------------------------------------------------------------

def test_full_lifecycle_booking_to_delivered(client, make_user, lane):
    """Rate -> book -> pay -> AWB -> ops -> run sheet -> POD -> day-end."""
    customer = make_user()
    ops = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    finance = make_user(role="finance")

    shipment = _book(client, customer)
    sid = shipment["id"]
    assert shipment["status"] in ("booked", "pickup_assigned")

    order = client.post("/api/payments/create-order",
                        headers=customer["headers"], json={"shipment_id": sid})
    assert order.status_code == 200, order.text
    assert order.json()["order_id"]

    assert client.patch("/api/shipments/{0}/awb".format(sid),
                        headers=ops["headers"], json={}).status_code == 200

    # The rider collects, hands over at the hub, and it moves to the carrier.
    _override_release_gate(client, ops, sid)
    _advance(client, rider, sid, "picked_up")
    _advance(client, ops, sid, "received_hub", "weight_verified", "vendor_allocated",
             "dispatched", "in_transit", "customs_cleared", "out_for_delivery")

    # It is now the rider's delivery job, with the consignee's details.
    sheet = client.get("/api/field/run-sheet", headers=rider["headers"]).json()
    job = next(j for j in sheet["deliveries"]
               if j["booking_number"] == shipment["booking_number"])
    assert job["contact_name"] == "John Smith"
    assert job["is_pod_recorded"] is False

    pod = client.post("/api/shipments/{0}/pod".format(sid),
                      headers=rider["headers"],
                      json={"receiver_name": "John Smith",
                            "receiver_relationship": "Self",
                            "latitude": 51.5237, "longitude": -0.1585,
                            "remarks": "Handed over at door"})
    assert pod.status_code == 201, pod.text

    final = client.get("/api/shipments/{0}".format(sid),
                       headers=customer["headers"]).json()
    assert final["status"] == "delivered"

    # Delivered shipments leave the run sheet.
    after = client.get("/api/field/run-sheet", headers=rider["headers"]).json()
    assert shipment["booking_number"] not in {
        j["booking_number"] for j in after["deliveries"]}

    # And the day's activity is reflected in the day-end report.
    report = client.get(
        "/api/admin/reports/day-end?date=" + datetime.date.today().isoformat(),
        headers=finance["headers"]).json()
    assert report["picked_up"] >= 1
    assert report["delivered"] >= 1

    total = final["total_price"]
    net_revenue = total - (final["gst"] or 0.0)
    assert net_revenue > 0
    assert final["gst"] > 0
    assert total > final["gst"]


def test_strict_flow_control_invalid_transitions(client, make_user, lane):
    """Verify backend rejects stage skipping, backward transitions, and terminal updates."""
    customer = make_user(role="customer")
    ops = make_user(role="operations")

    booking = _book(client, customer)
    sid = booking["id"]

    # 1. Invalid stage skipping: booked -> delivered MUST fail (400)
    res_skip = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "delivered"})
    assert res_skip.status_code == 400
    assert "Invalid transition" in res_skip.json()["detail"] or "Cannot transition" in res_skip.json()["detail"]

    # 2. Invalid stage skipping: booked -> in_transit MUST fail (400)
    res_transit = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "in_transit"})
    assert res_transit.status_code == 400

    # 3. Valid progression: booked -> pickup_assigned
    res_assign = client.patch(f"/api/admin/shipments/{sid}/assign-pickup", headers=ops["headers"], json={"executive_name": "Test Exec"})
    assert res_assign.status_code == 200
    assert res_assign.json()["status"] == "pickup_assigned"

    # 4. Backward transition: pickup_assigned -> booked MUST fail (400)
    res_back = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "booked"})
    assert res_back.status_code == 400

    # 5. Advance to delivered validly
    _advance(client, ops, sid, "picked_up")
    _advance(client, ops, sid, "received_hub")
    _advance(client, ops, sid, "weight_verified")
    _advance(client, ops, sid, "awb_generated")
    _override_release_gate(client, ops, sid)
    _advance(client, ops, sid, "vendor_allocated")
    _advance(client, ops, sid, "dispatched")
    _advance(client, ops, sid, "in_transit")
    _advance(client, ops, sid, "customs_cleared")
    _advance(client, ops, sid, "out_for_delivery")
    _advance(client, ops, sid, "delivered")

    # 6. Terminal state: delivered -> picked_up MUST fail (400)
    res_term = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "picked_up"})
    assert res_term.status_code == 400
    assert "terminal" in res_term.json()["detail"].lower() or "completed" in res_term.json()["detail"].lower() or "invalid" in res_term.json()["detail"].lower()

