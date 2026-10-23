"""A milestone's status is the one the staff member chose, and it is what the history returns."""
import pytest

pytestmark = pytest.mark.usefixtures("seeded_rates")


def book(client, user):
    payload = {
        "sender_name": "A", "receiver_name": "B",
        "receiver_country": "United Kingdom", "actual_weight": 5.0,
        "sender_address_pending": True,
        "receiver_address_pending": True,
    }
    response = client.post("/api/shipments", headers=user["headers"], json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_chosen_milestone_status_is_saved_and_listed(client, make_user):
    customer = make_user()
    admin = make_user(role="admin")
    shipment = book(client, customer)

    response = client.post(
        f"/api/shipments/{shipment['id']}/tracking",
        headers=admin["headers"],
        json={"status": "customs_cleared", "location": "Chennai Customs", "description": "Cleared"},
    )
    assert response.status_code == 201, response.text
    assert response.json()["status"] == "customs_cleared"

    history = client.get(f"/api/shipments/{shipment['id']}/events", headers=admin["headers"])
    assert history.status_code == 200, history.text
    latest = max(history.json(), key=lambda e: e["id"])
    assert latest["status"] == "customs_cleared"
    assert latest["location"] == "Chennai Customs"


def test_latest_selection_wins_when_status_changes_again(client, make_user):
    customer = make_user()
    admin = make_user(role="admin")
    shipment = book(client, customer)
    for status in ("customs_cleared", "out_for_delivery", "customs_cleared"):
        response = client.post(
            f"/api/shipments/{shipment['id']}/tracking",
            headers=admin["headers"],
            json={"status": status, "location": f"Hub {status}"},
        )
        assert response.status_code == 201, response.text
    events = client.get(f"/api/shipments/{shipment['id']}/events", headers=admin["headers"]).json()
    latest = max(events, key=lambda e: e["id"])
    assert latest["status"] == "customs_cleared"
    assert latest["location"] == "Hub customs_cleared"


def test_customer_cannot_add_a_milestone(client, make_user):
    customer = make_user()
    shipment = book(client, customer)
    response = client.post(
        f"/api/shipments/{shipment['id']}/tracking",
        headers=customer["headers"],
        json={"status": "customs_cleared"},
    )
    assert response.status_code == 403
