import datetime
import pytest
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.live_support import SupportConversation, SupportMessage


def test_bot_awb_telemetry(client, make_user, db):
    customer = make_user()
    
    # Create a shipment for this customer
    shipment = Shipment(
        tenant_id=1,
        booking_number="BK-TEST-1001",
        awb_number="UNX-998877",
        customer_id=customer["user_id"],
        sender_name="John Doe",
        sender_city="Mumbai",
        receiver_name="Alice Smith",
        receiver_city="London",
        receiver_country="United Kingdom",
        actual_weight=2.5,
        status="in_transit",
        courier_name="DHL Express",
        estimated_delivery_date=datetime.date(2026, 10, 15),
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # Add a tracking event
    ev = TrackingEvent(
        shipment_id=shipment.id,
        status="in_transit",
        location="Heathrow Hub, London",
        description="Shipment arrived at transit sorting facility",
        timestamp=datetime.datetime(2026, 10, 7, 10, 30),
    )
    db.add(ev)
    db.commit()

    # Customer starts a live support chat asking for this AWB
    res = client.post(
        "/api/support/live/conversations",
        headers=customer["headers"],
        json={
            "subject": "Shipment status inquiry",
            "message": "Where is my parcel? AWB is UNX-998877 please",
            "priority": "normal",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert len(data["messages"]) == 2  # Customer message + Bot reply

    user_msg = data["messages"][0]
    bot_msg = data["messages"][1]

    assert user_msg["sender_role"] == "customer"
    assert bot_msg["sender_role"] == "bot"
    assert "Live Shipment Telemetry Report" in bot_msg["body"]
    assert "BK-TEST-1001" in bot_msg["body"]
    assert "UNX-998877" in bot_msg["body"]
    assert "Mumbai → London" in bot_msg["body"]
    assert "DHL Express" in bot_msg["body"]
    assert "✈️ IN TRANSIT" in bot_msg["body"]
    assert "Heathrow Hub, London" in bot_msg["body"]
    assert "15 Oct 2026" in bot_msg["body"]


def test_bot_natural_language_tracking(client, make_user, db):
    customer = make_user()

    shipment = Shipment(
        tenant_id=1,
        booking_number="BK-TEST-1002",
        awb_number="UNX-554433",
        customer_id=customer["user_id"],
        sender_name="Jane Doe",
        sender_city="Delhi",
        receiver_name="Bob Brown",
        receiver_city="New York",
        receiver_country="United States",
        actual_weight=1.2,
        status="out_for_delivery",
        courier_name="FedEx International",
    )
    db.add(shipment)
    db.commit()

    # Customer starts chat with just natural language intent
    res = client.post(
        "/api/support/live/conversations",
        headers=customer["headers"],
        json={
            "subject": "Delivery question",
            "message": "Can you track my courier package please?",
            "priority": "normal",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert len(data["messages"]) == 2
    bot_msg = data["messages"][1]
    assert "Live Shipment Telemetry Report" in bot_msg["body"]
    assert "BK-TEST-1002" in bot_msg["body"]
    assert "🚚 OUT FOR DELIVERY" in bot_msg["body"]


def test_bot_exception_ndr_guidance(client, make_user, db):
    customer = make_user()

    shipment = Shipment(
        tenant_id=1,
        booking_number="BK-TEST-1003",
        awb_number="UNX-112233",
        customer_id=customer["user_id"],
        sender_name="Karan",
        receiver_name="Sara",
        receiver_country="UAE",
        actual_weight=1.0,
        status="ndr",
    )
    db.add(shipment)
    db.commit()

    res = client.post(
        "/api/support/live/conversations",
        headers=customer["headers"],
        json={
            "subject": "Delivery failed?",
            "message": "What happened to UNX-112233?",
        },
    )
    assert res.status_code == 201
    data = res.json()
    bot_msg = data["messages"][1]
    assert "⚠️ DELIVERY EXCEPTION" in bot_msg["body"]
    assert "Action Required" in bot_msg["body"]
    assert "delivery partner recorded an unfulfilled delivery attempt" in bot_msg["body"]


def test_bot_rates_inquiry(client, make_user, db):
    customer = make_user()

    res = client.post(
        "/api/support/live/conversations",
        headers=customer["headers"],
        json={
            "subject": "Tariff inquiry",
            "message": "How much does it cost to send to United States?",
        },
    )
    assert res.status_code == 201
    data = res.json()
    bot_msg = data["messages"][1]
    assert "UniEx Express Rates & Tariffs" in bot_msg["body"]
    assert "United States" in bot_msg["body"]
