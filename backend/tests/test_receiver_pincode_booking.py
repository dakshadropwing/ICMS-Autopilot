"""Receiver pincode on a customer booking: the value (and the city/state that go with it) the customer
ends up with is what is validated server-side and saved."""
import datetime

import pytest

from app.models.shipment import Shipment


@pytest.fixture
def uk_lane():
    from app.database import SessionLocal
    from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
    db = SessionLocal()
    try:
        if not db.query(DestinationLane).filter(DestinationLane.code == "E2E_UK").first():
            db.add(DestinationLane(code="E2E_UK", name="E2E United Kingdom", carrier="DHL",
                                   service_name="Express Worldwide", transit_days="3-5",
                                   default_zone="DEFAULT", is_active=True))
            lc = db.query(LaneCountry).filter(LaneCountry.country_name == "uk").first()
            if lc:
                lc.lane_code = "E2E_UK"
            else:
                db.add(LaneCountry(country_name="uk", lane_code="E2E_UK"))
            db.add(LaneRate(lane_code="E2E_UK", zone="DEFAULT", upto_weight_kg=50.0, rate_per_kg=500.0, is_active=True))
            db.commit()
        # The booking form sends the canonical country name, which is also what the postal-format rules key on.
        if not db.query(LaneCountry).filter(LaneCountry.country_name == "united kingdom").first():
            db.add(LaneCountry(country_name="united kingdom", lane_code="E2E_UK"))
            db.commit()
        yield
    finally:
        db.close()


def _payload(pincode, city="London", state="England", **extra):
    body = {
        "sender_name": "Rajesh Kumar", "sender_phone": "9876543210", "sender_address": "Anna Salai",
        "sender_city": "Chennai", "sender_pincode": "600032", "receiver_name": "John Smith",
        "receiver_phone": "447700900123", "receiver_address": "742 Evergreen Terrace",
        "receiver_city": city, "receiver_state": state, "receiver_pincode": pincode, "receiver_country": "United Kingdom",
        "actual_weight": 3.5, "length": 30.0, "width": 20.0, "height": 15.0, "category": "Document & Parcels",
        "pickup_date": datetime.date.today().isoformat(), "pickup_slot": "morning", "payment_mode": "cash_on_pickup",
    }
    body.update(extra)
    return body


def test_edited_receiver_pincode_city_and_state_are_saved_with_the_booking(client, make_user, db, uk_lane):
    customer = make_user(role="customer")
    first = client.post("/api/shipments", headers=customer["headers"], json=_payload("SW1A 1AA", "Westminster", "Greater London"))
    assert first.status_code == 201, first.text
    # The customer goes back, edits the pincode and the address that belongs to it, and books again.
    second = client.post("/api/shipments", headers=customer["headers"], json=_payload("EC1A 1BB", "City of London", "Greater London"))
    assert second.status_code == 201, second.text

    for response, pincode, city in ((first, "SW1A 1AA", "Westminster"), (second, "EC1A 1BB", "City of London")):
        body = response.json()
        assert body["receiver_pincode"] == pincode and body["receiver_city"] == city and body["receiver_state"] == "Greater London"
        saved = db.query(Shipment).filter(Shipment.id == body["id"]).one()
        assert (saved.receiver_pincode, saved.receiver_city, saved.receiver_state) == (pincode, city, "Greater London")


def test_customer_typed_city_is_saved_as_typed_not_replaced_by_the_pincode_lookup(client, make_user, db, uk_lane):
    customer = make_user(role="customer")
    r = client.post("/api/shipments", headers=customer["headers"], json=_payload("SW1A 1AA", "My Own Town", "Custom County"))
    assert r.status_code == 201, r.text
    saved = db.query(Shipment).filter(Shipment.id == r.json()["id"]).one()
    assert (saved.receiver_city, saved.receiver_state) == ("My Own Town", "Custom County")


@pytest.mark.parametrize("bad", ["ABCDE", "SW1A", "12345678", "!!"])
def test_invalid_or_incomplete_receiver_pincode_is_rejected_and_nothing_is_saved(client, make_user, db, uk_lane, bad):
    customer = make_user(role="customer")
    before = db.query(Shipment).count()
    r = client.post("/api/shipments", headers=customer["headers"], json=_payload(bad))
    assert r.status_code in (400, 422), (bad, r.status_code, r.text)
    assert db.query(Shipment).count() == before


def test_sender_pincode_behaviour_is_unchanged(client, make_user, db, uk_lane):
    customer = make_user(role="customer")
    r = client.post("/api/shipments", headers=customer["headers"], json=_payload("SW1A 1AA", sender_pincode="600032"))
    assert r.status_code == 201, r.text
    assert r.json()["sender_pincode"] == "600032"
