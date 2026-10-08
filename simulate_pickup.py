import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "backend")))

from app.database import SessionLocal
from app.models.shipment import Shipment
from app.models.user import User
from app.models.tenant import Tenant
from fastapi.testclient import TestClient
from app.main import app

def run_simulation():
    db = SessionLocal()
    
    # 1. Find a customer and a pickup executive
    customer = db.query(User).filter(User.role == "customer").first()
    rider = db.query(User).filter(User.role == "pickup_executive").first()
    if not customer or not rider:
        print("Missing customer or rider for simulation.")
        # If no rider, just find any ops user to act as rider
        rider = db.query(User).filter(User.role.in_(["pickup_executive", "operations", "driver"])).first()
        if not rider:
            print("No ops/rider user found either.")
            return

    # 2. Create a dummy shipment
    import datetime
    from app.services.shipment_service import _unique
    import random
    
    shipment = Shipment(
        tenant_id=customer.tenant_id,
        booking_number=_unique(db, Shipment, Shipment.booking_number, lambda: str(random.randint(100000, 999999))),
        customer_id=customer.id,
        sender_name="Simulated Sender",
        receiver_name="Simulated Receiver",
        receiver_country="IN",
        actual_weight=1.0,
        status="pickup_assigned",
        payment_mode="prepaid_online",
        payment_status="paid",
        assigned_rider_id=rider.id,
        is_pickup_otp_verified=True, # bypass OTP for simulation
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)
    
    print(f"Created Simulated Shipment: {shipment.booking_number} (ID: {shipment.id})")
    
    # 3. Simulate API Call
    client = TestClient(app)
    
    # Authenticate as the rider
    from app.core.security import create_access_token
    token = create_access_token(
        subject=str(rider.id),
        role=rider.role,
        tenant_id=rider.tenant_id
    )
    
    headers = {"Authorization": f"Bearer {token}"}
    
    payload = {
        "actual_weight": 4.5,
        "package_photo_url": "https://example.com/simulated_package_photo_from_app.jpg",
        "scale_photo_url": "https://example.com/simulated_scale_display.jpg",
        "notes": "Rider arrived at 10 AM. Box had a minor dent on the corner, sender authorized it."
    }
    
    print(f"Sending complete-pickup payload as {rider.email} ({rider.role}): {payload}")
    response = client.post(
        f"/api/shipments/{shipment.id}/complete-pickup",
        json=payload,
        headers=headers
    )
    
    print(f"Response Status: {response.status_code}")
    print(f"Response Body: {response.json()}")
    
    # 4. Verify in DB
    db.refresh(shipment)
    print("\n--- DB VERIFICATION ---")
    print(f"Status: {shipment.status}")
    print(f"Actual Weight: {shipment.actual_weight}")
    print(f"Package Photo URL: {shipment.package_photo_url}")
    print(f"Scale Photo URL: {shipment.scale_photo_url}")
    print(f"Notes: {shipment.pickup_notes}")
    
    if (
        shipment.status == "picked_up" and
        shipment.actual_weight == 4.5 and
        shipment.package_photo_url == "https://example.com/simulated_package_photo_from_app.jpg" and
        shipment.pickup_notes == "Rider arrived at 10 AM. Box had a minor dent on the corner, sender authorized it."
    ):
        print("\nSUCCESS: Pickup logic successfully consumed and recorded all field details!")
    else:
        print("\nFAILURE: Some fields were not recorded correctly.")

if __name__ == "__main__":
    run_simulation()
