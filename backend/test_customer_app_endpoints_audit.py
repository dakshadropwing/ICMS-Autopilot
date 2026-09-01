"""
Verification of Customer App Endpoints Against the Backend.
Tests all customer-facing routes end-to-end.
"""
import io
from fastapi.testclient import TestClient
from app.main import app
from app.database import Base, engine, SessionLocal
from app.models.user import User
from app.models.pricing_rule import PricingConfig
from app.core.security import get_password_hash, create_access_token

def run_audit():
    # Setup tables
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    
    # Ensure test user
    email = "test_customer_audit@uniex.in"
    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            email=email,
            hashed_password=get_password_hash("Password123!"),
            full_name="Test Customer Audit",
            phone="+919876543210",
            role="customer",
            is_active=True,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    
    # Ensure PricingConfig exists
    if not db.query(PricingConfig).first():
        db.add(PricingConfig(
            margin_percentage=22.0,
            gst_percentage=18.0,
            min_margin_floor_pct=3.0,
            volumetric_divisor=5000.0,
            min_chargeable_weight_kg=0.5,
        ))
        db.commit()
        
    db.close()

    token = create_access_token({"sub": str(user.id), "email": user.email, "role": user.role})
    headers = {"Authorization": f"Bearer {token}"}
    client = TestClient(app)

    print("=== STARTING CUSTOMER APP API ENDPOINTS AUDIT ===")
    results = []

    def check(name, status_ok, code, note=""):
        res_str = "PASS" if status_ok else "FAIL"
        results.append((name, res_str, code, note))
        print(f"[{res_str}] {name:50} -> HTTP {code} {note}")

    # 1. Auth & Me
    r = client.get("/api/users/me", headers=headers)
    check("GET /api/users/me", r.status_code == 200, r.status_code)
    
    r = client.patch("/api/users/me", headers=headers, json={"full_name": "Test Customer Audit Updated"})
    check("PATCH /api/users/me", r.status_code == 200, r.status_code)

    r = client.get("/api/auth/me", headers=headers)
    check("GET /api/auth/me", r.status_code == 200, r.status_code)

    # 2. Saved Addresses
    r = client.get("/api/users/addresses", headers=headers)
    check("GET /api/users/addresses", r.status_code == 200, r.status_code)

    r = client.post("/api/users/addresses", headers=headers, json={
        "full_name": "Audit Sender",
        "phone": "9876543210",
        "address_line1": "123 MG Road",
        "city": "Mumbai",
        "state": "Maharashtra",
        "pincode": "400001",
        "country": "India",
        "is_default": True
    })
    check("POST /api/users/addresses", r.status_code in (200, 201), r.status_code)
    addr_id = r.json().get("id") if r.status_code in (200, 201) else None

    if addr_id:
        r = client.patch(f"/api/users/addresses/{addr_id}", headers=headers, json={"address_line1": "123 Updated Road"})
        check(f"PATCH /api/users/addresses/{addr_id}", r.status_code == 200, r.status_code)

    # 3. Rate Calculator / Pricing Quote
    r = client.post("/api/pricing/calculate", json={
        "destination_country": "United Kingdom",
        "actual_weight": 5.0,
        "length": 30,
        "width": 20,
        "height": 20
    })
    check("POST /api/pricing/calculate", r.status_code == 200 and len(r.json().get("options", [])) > 0, r.status_code)

    # 4. Coupon Validation
    r = client.post("/api/coupons/validate", json={"code": "WELCOME10", "order_amount": 5000})
    check("POST /api/coupons/validate", r.status_code == 200, r.status_code)

    # 5. Create Shipment / Booking
    r = client.post("/api/shipments", headers=headers, json={
        "sender_name": "Audit Customer",
        "sender_phone": "9876543210",
        "sender_email": "customer@audit.in",
        "sender_address": "123 Express Tower",
        "sender_city": "Mumbai",
        "sender_state": "Maharashtra",
        "sender_pincode": "400001",
        "receiver_name": "John Doe UK",
        "receiver_phone": "+447911123456",
        "receiver_email": "john@audit.uk",
        "receiver_address": "10 Downing St",
        "receiver_city": "London",
        "receiver_state": "Greater London",
        "receiver_pincode": "SW1A 2AA",
        "receiver_country": "United Kingdom",
        "category": "personal_effects",
        "item_description": "Clothes and books",
        "declared_value": 10000,
        "actual_weight": 5.0,
        "length": 30,
        "width": 20,
        "height": 20,
        "payment_mode": "prepaid_online"
    })
    check("POST /api/shipments", r.status_code in (200, 201), r.status_code)
    shipment_data = r.json() if r.status_code == 200 else {}
    sid = shipment_data.get("id")
    booking_number = shipment_data.get("booking_number")

    # 6. List Shipments
    r = client.get("/api/shipments", headers=headers)
    check("GET /api/shipments", r.status_code == 200, r.status_code)

    r = client.get("/api/shipments/my-shipments", headers=headers)
    check("GET /api/shipments/my-shipments", r.status_code == 200, r.status_code)

    if sid:
        r = client.get(f"/api/shipments/{sid}", headers=headers)
        check(f"GET /api/shipments/{sid}", r.status_code == 200, r.status_code)

        r = client.get(f"/api/shipments/{sid}/release-gate", headers=headers)
        check(f"GET /api/shipments/{sid}/release-gate", r.status_code == 200, r.status_code)

        r = client.get(f"/api/shipments/{sid}/documents", headers=headers)
        check(f"GET /api/shipments/{sid}/documents", r.status_code == 200, r.status_code)

        # Document Upload
        dummy_file = io.BytesIO(b"%PDF-1.4 dummy document content")
        r = client.post(
            f"/api/shipments/{sid}/documents/upload",
            headers=headers,
            data={"doc_type": "passport", "title": "Passport Copy", "is_mandatory": "true"},
            files={"file": ("passport.pdf", dummy_file, "application/pdf")}
        )
        check(f"POST /api/shipments/{sid}/documents/upload", r.status_code in (200, 201), r.status_code)

        # PDF Downloads
        r = client.get(f"/api/shipments/{sid}/awb", headers=headers)
        check(f"GET /api/shipments/{sid}/awb (PDF Stream)", r.status_code == 200 and b"%PDF" in r.content[:10], r.status_code)

        r = client.get(f"/api/shipments/{sid}/invoice", headers=headers)
        check(f"GET /api/shipments/{sid}/invoice (PDF Stream)", r.status_code == 200 and b"%PDF" in r.content[:10], r.status_code)

        # Payment Order & Status
        r = client.post("/api/payments/create-order", headers=headers, json={"shipment_id": sid})
        check("POST /api/payments/create-order", r.status_code == 200, r.status_code)

        r = client.get(f"/api/payments/{sid}", headers=headers)
        check(f"GET /api/payments/{sid}", r.status_code == 200, r.status_code)

        r = client.post("/api/payments/verify", headers=headers, json={
            "razorpay_order_id": "order_test_123",
            "razorpay_payment_id": "pay_test_123",
            "razorpay_signature": ""
        })
        check("POST /api/payments/verify (Mock Mode)", r.status_code == 200, r.status_code)

    if booking_number:
        r = client.get(f"/api/shipments/track/{booking_number}")
        check(f"GET /api/shipments/track/{booking_number}", r.status_code == 200, r.status_code)

        r = client.get(f"/api/tracking/{booking_number}")
        check(f"GET /api/tracking/{booking_number}", r.status_code == 200, r.status_code)

    # 7. Support Tickets
    r = client.get("/api/support/tickets", headers=headers)
    check("GET /api/support/tickets", r.status_code == 200, r.status_code)

    r = client.post("/api/support/tickets", headers=headers, json={
        "subject": "Delivery Query Audit",
        "message": "When will the package be dispatched?",
        "category": "general",
        "priority": "normal",
        "shipment_id": sid
    })
    check("POST /api/support/tickets", r.status_code in (200, 201), r.status_code)
    ticket_id = r.json().get("id") if r.status_code in (200, 201) else None

    if ticket_id:
        r = client.get(f"/api/support/tickets/{ticket_id}", headers=headers)
        check(f"GET /api/support/tickets/{ticket_id}", r.status_code == 200, r.status_code)

        r = client.post(f"/api/support/tickets/{ticket_id}/reply", headers=headers, json={
            "message": "Customer follow-up message"
        })
        check(f"POST /api/support/tickets/{ticket_id}/reply", r.status_code in (200, 201), r.status_code)

    # 8. KYC
    r = client.get("/api/kyc/", headers=headers)
    check("GET /api/kyc/", r.status_code == 200, r.status_code)

    r = client.get("/api/kyc/status", headers=headers)
    check("GET /api/kyc/status", r.status_code == 200, r.status_code)

    # 9. Notifications Feed
    r = client.get("/api/notifications", headers=headers)
    check("GET /api/notifications", r.status_code == 200, r.status_code)

    r = client.post("/api/notifications/read-all", headers=headers)
    check("POST /api/notifications/read-all", r.status_code == 200, r.status_code)

    # 10. Wallet
    r = client.get("/api/wallet/balance", headers=headers)
    check("GET /api/wallet/balance", r.status_code == 200, r.status_code)

    r = client.get("/api/wallet/transactions", headers=headers)
    check("GET /api/wallet/transactions", r.status_code == 200, r.status_code)

    print("\n=== SUMMARY ===")
    passed = [r for r in results if r[1] == "PASS"]
    failed = [r for r in results if r[1] == "FAIL"]
    print(f"Total Customer Endpoints Tested: {len(results)}")
    print(f"PASSED: {len(passed)}")
    print(f"FAILED: {len(failed)}")

if __name__ == "__main__":
    run_audit()
