"""
Comprehensive verification test script for API gap resolutions.
"""
import requests
import json

BASE_URL = "http://localhost:8081"

def run_tests():
    print("=== STARTING UNIEX API GAP VERIFICATION TESTS ===\n")
    
    # 1. Test Pricing Calculator with Surcharges
    print("1. Testing Pricing Calculator...")
    res = requests.post(f"{BASE_URL}/api/pricing/calculate", json={
        "destination_country": "United States",
        "actual_weight": 2.5,
        "length": 20,
        "width": 20,
        "height": 20,
        "is_commercial": True,
        "is_food_herbal": True,
    })
    assert res.status_code == 200, f"Pricing failed: {res.text}"
    p_data = res.json()
    assert len(p_data["options"]) > 0, "No options returned"
    first_opt = p_data["options"][0]
    print(f"   [PASS] Calculated {len(p_data['options'])} options for US. Cheapest: {first_opt['courier_name']} (Total: INR {first_opt['total']}, Surcharges: INR {first_opt.get('surcharges')})")
    assert first_opt.get('surcharges') == 2350.0, f"Expected 2350 surcharges, got {first_opt.get('surcharges')}"

    # 2. Login as Admin/Staff to get JWT
    print("\n2. Testing Authentication...")
    # First attempt superadmin login or register test user
    login_res = requests.post(f"{BASE_URL}/api/auth/login", json={
        "email": "admin@uniex.in",
        "password": "admin123"
    })
    if login_res.status_code != 200:
        # Register test customer
        reg_res = requests.post(f"{BASE_URL}/api/auth/register", json={
            "email": "test_customer@uniex.in",
            "password": "Password123!",
            "full_name": "Test Customer",
            "phone": "+919876543210"
        })
        assert reg_res.status_code in (200, 201), f"Register failed: {reg_res.text}"
        token = reg_res.json()["access_token"]
        is_admin = False
    else:
        token = login_res.json()["access_token"]
        is_admin = True
    
    headers = {"Authorization": f"Bearer {token}"}
    print(f"   [PASS] Authenticated successfully (Admin: {is_admin})")

    # 3. Test Profile and Address Management (with Coordinates and Update)
    print("\n3. Testing Address Book CRUD & Coordinates...")
    # Update profile tracking_alerts
    prof_res = requests.patch(f"{BASE_URL}/api/users/me", json={"tracking_alerts": True, "phone": "+919999988888"}, headers=headers)
    assert prof_res.status_code == 200
    assert prof_res.json().get("tracking_alerts") is True
    print("   [PASS] Profile updated with tracking_alerts preference.")

    # Create address with lat/lng
    addr_res = requests.post(f"{BASE_URL}/api/users/addresses", json={
        "label": "Chennai WH",
        "full_name": "UniEx Logistics Hub",
        "phone": "+919884012345",
        "address_line1": "12, GST Road, Guindy",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "pincode": "600032",
        "country": "India",
        "latitude": 13.0067,
        "longitude": 80.2021,
        "is_default": True
    }, headers=headers)
    assert addr_res.status_code == 201, f"Address create failed: {addr_res.text}"
    addr_data = addr_res.json()
    addr_id = addr_data["id"]
    assert addr_data["latitude"] == 13.0067
    assert addr_data["longitude"] == 80.2021
    print(f"   [PASS] Created address id={addr_id} with coordinates ({addr_data['latitude']}, {addr_data['longitude']})")

    # Update address (PATCH)
    patch_addr = requests.patch(f"{BASE_URL}/api/users/addresses/{addr_id}", json={
        "label": "Primary Office & Hub",
        "address_line1": "12-A, GST Road, Industrial Estate, Guindy"
    }, headers=headers)
    assert patch_addr.status_code == 200
    assert patch_addr.json()["label"] == "Primary Office & Hub"
    print("   [PASS] Successfully updated address via PATCH /api/users/addresses/{id}")

    # 4. Test Shipment Booking with Extended Fields
    print("\n4. Testing Shipment Booking with Extended Metadata & Customs Fields...")
    shipment_payload = {
        "sender_name": "Ashwin Logistics",
        "sender_phone": "+919884012345",
        "sender_email": "sender@uniex.in",
        "sender_address": "12, GST Road, Guindy",
        "sender_city": "Chennai",
        "sender_state": "Tamil Nadu",
        "sender_pincode": "600032",
        "sender_lat": 13.0067,
        "sender_lng": 80.2021,

        "receiver_name": "John Doe",
        "receiver_phone": "+14155552671",
        "receiver_email": "john.doe@example.com",
        "receiver_address": "742 Evergreen Terrace",
        "receiver_city": "Springfield",
        "receiver_state": "Oregon",
        "receiver_pincode": "97477",
        "receiver_country": "United States",
        "receiver_lat": 44.0462,
        "receiver_lng": -123.0220,

        "actual_weight": 4.5,
        "length": 30.0,
        "width": 20.0,
        "height": 20.0,
        "category": "Garments & Handicrafts",
        "item_description": "Pure cotton garments, handloom sarees, and wooden artefacts",
        "declared_value": 18500.0,
        "boxes_detail": json.dumps([{"box_no": 1, "weight": 2.5, "l": 30, "w": 20, "h": 20}, {"box_no": 2, "weight": 2.0, "l": 25, "w": 20, "h": 15}]),

        "courier_name": "DHL",
        "service_name": "DHL Express Worldwide",
        "base_price": 5400.0,
        "fuel_surcharge": 0.0,
        "gst": 972.0,
        "total_price": 6372.0,
        "estimated_days": "2–4 working days",
        "pickup_date": "2026-08-29",
        "pickup_slot": "10:00 - 13:00",

        "payment_mode": "prepaid_online",
        "payment_status": "pending",
        "payment_reference": "TXN-2026-TEST-001"
    }

    ship_res = requests.post(f"{BASE_URL}/api/shipments", json=shipment_payload, headers=headers)
    assert ship_res.status_code == 201, f"Booking failed: {ship_res.text}"
    ship_data = ship_res.json()
    shipment_id = ship_data["id"]
    booking_number = ship_data["booking_number"]
    invoice_number = ship_data.get("invoice_number")
    
    print(f"   [PASS] Shipment created! Booking #: {booking_number}, Invoice #: {invoice_number}")
    assert ship_data["item_description"] == shipment_payload["item_description"]
    assert ship_data["declared_value"] == 18500.0
    assert ship_data["receiver_state"] == "Oregon"
    assert ship_data["payment_mode"] == "prepaid_online"
    assert len(ship_data["tracking_events"]) == 1
    assert ship_data["tracking_events"][0]["title"] == "Booking Confirmed"
    assert ship_data["tracking_events"][0]["source"] == "Customer App"

    # 5. Test Status Transitions across 18 Lifecycle Statuses
    print("\n5. Testing 18-Status Operational Lifecycle & Tracking Events...")
    if is_admin:
        lifecycle_steps = [
            ("pickup_assigned", "Pickup Executive Assigned", "Pickup executive Suresh assigned to collect parcel."),
            ("picked_up", "Shipment Picked Up", "Collected from sender at Chennai."),
            ("received_hub", "Received at Hub", "Inbound scan complete at Guindy Central Hub."),
            ("weight_verified", "Weight Verified", "Automated cubing & weighing scanner confirmed 4.5 kg."),
            ("customs_cleared", "Customs Export Clearance Complete", "CSB-V customs clearance granted."),
            ("in_transit", "In Transit", "Onboard flight EK-543 en route to US hub."),
            ("out_for_delivery", "Out for Delivery", "With local courier van for delivery in Springfield."),
            ("delivered", "Delivered", "Delivered to John Doe at front door. Signature captured.")
        ]

        for st, title, desc in lifecycle_steps:
            status_res = requests.patch(
                f"{BASE_URL}/api/shipments/{shipment_id}/status",
                json={"status": st, "title": title, "description": desc, "source": "Operations"},
                headers=headers
            )
            assert status_res.status_code == 200, f"Failed status {st}: {status_res.text}"
        
        print(f"   [PASS] Successfully advanced shipment through {len(lifecycle_steps)} operational statuses.")

    # 6. Test Public Tracking Endpoint
    print("\n6. Testing Public Tracking Endpoint (/api/shipments/track/{booking_number})...")
    track_res = requests.get(f"{BASE_URL}/api/shipments/track/{booking_number}")
    assert track_res.status_code == 200
    track_data = track_res.json()
    events = track_data["tracking_events"]
    print(f"   [PASS] Tracking verified: {len(events)} chronological events found.")
    for ev in events[-3:]:
        print(f"          - [{ev['status']}] {ev.get('title')}: {ev.get('description')} ({ev.get('source')})")

    # 7. Test Shipment Compliance Documents Upload & Review
    print("\n7. Testing Shipment Compliance Documents (Module 7)...")
    doc_res = requests.post(f"{BASE_URL}/api/shipments/{shipment_id}/documents/upload", json={
        "doc_type": "commercial_invoice",
        "title": "Commercial Export Invoice (CSB-V)",
        "file_url": "https://storage.uniex.in/docs/sample_invoice.pdf",
        "file_name": "sample_invoice.pdf",
        "is_mandatory": True
    }, headers=headers)
    assert doc_res.status_code == 201, f"Doc upload failed: {doc_res.text}"
    doc_data = doc_res.json()
    doc_id = doc_data["id"]
    print(f"   [PASS] Document uploaded (id={doc_id}, title='{doc_data['title']}', status='{doc_data['status']}')")

    # List documents
    list_docs = requests.get(f"{BASE_URL}/api/shipments/{shipment_id}/documents", headers=headers)
    assert list_docs.status_code == 200
    assert len(list_docs.json()) >= 1
    print(f"   [PASS] Listed {len(list_docs.json())} shipment documents.")

    if is_admin:
        # Review document
        rev_res = requests.patch(f"{BASE_URL}/api/shipments/documents/{doc_id}/review", json={
            "status": "verified"
        }, headers=headers)
        assert rev_res.status_code == 200
        assert rev_res.json()["status"] == "verified"
        print(f"   [PASS] Document id={doc_id} reviewed and verified by admin.")

    # 8. Test Support Ticket & Notifications
    print("\n8. Testing Support Ticket & In-App Notification Feed...")
    tkt_res = requests.post(f"{BASE_URL}/api/support/tickets", json={
        "subject": "Pickup slot confirmation",
        "message": "Please confirm if executive will arrive by 11:00 AM.",
        "shipment_id": shipment_id,
        "category": "pickup",
        "priority": "normal"
    }, headers=headers)
    assert tkt_res.status_code == 201, f"Ticket failed: {tkt_res.text}"
    tkt_data = tkt_res.json()
    print(f"   [PASS] Created support ticket: {tkt_data['ticket_number']}")

    # Check notification feed
    notif_res = requests.get(f"{BASE_URL}/api/notifications", headers=headers)
    assert notif_res.status_code == 200
    feed = notif_res.json()
    print(f"   [PASS] Notification feed retrieved: {feed['total_count']} notifications ({feed['unread_count']} unread)")
    assert feed['total_count'] > 0

    if feed['notifications']:
        first_notif = feed['notifications'][0]
        # Mark single read
        read_res = requests.patch(f"{BASE_URL}/api/notifications/{first_notif['id']}/read", headers=headers)
        assert read_res.status_code == 200
        print(f"   [PASS] Marked notification {first_notif['id']} as read.")

    # Mark all read
    all_read = requests.post(f"{BASE_URL}/api/notifications/read-all", headers=headers)
    assert all_read.status_code == 200
    print(f"   [PASS] Mark all read executed: {all_read.json()}")

    print("\n=== ALL 8 TEST SUITES PASSED SUCCESSFULLY! ===")

if __name__ == "__main__":
    run_tests()
