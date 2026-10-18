import sys
import os
import json

# Add backend directory to sys.path
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.shipment import ShipmentCreate, ShipmentMeasurementIn, BoxDimensionIn
from app.schemas.pricing import BoxDim
from app.services.shipment_service import create_shipment, update_shipment_measurements


def run_test():
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.role == "customer").first()
        if not user:
            user = User(
                email="multibox_tester@uniex.test",
                role="customer",
                tenant_id=1,
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        # 1. Simulate customer booking a multi-box shipment: 2 cartons
        # Box 1: 2.0 kg, 20x20x20 cm -> vol = 8000 / 5000 = 1.6 kg
        # Box 2: 3.0 kg, 30x30x30 cm -> vol = 27000 / 5000 = 5.4 kg
        # Total actual = 5.0 kg, Total volumetric = 7.0 kg -> Chargeable = 7.0 kg
        boxes_payload = [
            BoxDim(actual_weight=2.0, length=20.0, width=20.0, height=20.0),
            BoxDim(actual_weight=3.0, length=30.0, width=30.0, height=30.0),
        ]
        boxes_detail_json = json.dumps([
            {"box_no": 1, "actual_weight": 2.0, "length": 20.0, "width": 20.0, "height": 20.0, "volumetric_weight": 1.6},
            {"box_no": 2, "actual_weight": 3.0, "length": 30.0, "width": 30.0, "height": 30.0, "volumetric_weight": 5.4},
        ])

        req = ShipmentCreate(
            sender_name="MultiBox Shipper",
            sender_phone="9876543210",
            sender_email="multishipper@uniex.test",
            sender_address="45 Industrial Park, Ambattur",
            sender_city="Chennai",
            sender_state="Tamil Nadu",
            sender_pincode="600058",
            receiver_name="John Doe",
            receiver_phone="+12125551234",
            receiver_email="johndoe@example.com",
            receiver_address="350 5th Ave",
            receiver_city="New York",
            receiver_state="NY",
            receiver_pincode="10118",
            receiver_country="United States",
            actual_weight=5.0,
            boxes=boxes_payload,
            boxes_detail=boxes_detail_json,
            courier_name="FedEx",
            service_name="International Priority",
            payment_mode="prepaid_online",
        )

        shipment_out = create_shipment(db, req, customer_id=user.id, tenant_id=1)
        print(f"Created Multi-Box shipment id={shipment_out.id}, AWB={shipment_out.awb_number}")

        # Verify DB persistence
        shipment_row = db.query(Shipment).filter(Shipment.id == shipment_out.id).first()
        assert shipment_row is not None, "Shipment row not found in database"
        assert shipment_row.boxes_detail is not None, "boxes_detail was not persisted"
        parsed_boxes = json.loads(shipment_row.boxes_detail)
        assert len(parsed_boxes) == 2, f"Expected 2 boxes in boxes_detail, got {len(parsed_boxes)}"
        assert parsed_boxes[0]["actual_weight"] == 2.0
        assert parsed_boxes[1]["actual_weight"] == 3.0
        print(f"Verified DB boxes_detail: {shipment_row.boxes_detail}")

        # Check chargeable weight: max(5.0 actual, 7.0 volumetric) = 7.0 kg
        assert shipment_row.chargeable_weight >= 7.0, f"Expected chargeable >= 7.0, got {shipment_row.chargeable_weight}"
        initial_price = shipment_row.total_price
        print(f"Initial shipment price for 7.0kg chargeable: ₹{initial_price}")

        # 2. Simulate Warehouse Ops Physical Scale Measurement Verification:
        # Ops re-measures Box 2: actual weight is 4.0 kg instead of 3.0 kg, Box 1 is 2.5 kg
        # Total actual = 6.5 kg. Dimensions remain 20x20x20 (1.6kg) and 30x30x30 (5.4kg) -> vol = 7.0 kg.
        # Chargeable becomes max(6.5, 7.0) = 7.0 kg.
        # Or let's test larger weight: Box 2 is 6.0 kg, total actual = 8.5 kg -> Chargeable becomes 8.5 kg!
        meas_in = ShipmentMeasurementIn(
            actual_weight=8.5,
            volumetric_weight=7.0,
            chargeable_weight=8.5,
            boxes=[
                BoxDimensionIn(actual_weight=2.5, length=20.0, width=20.0, height=20.0),
                BoxDimensionIn(actual_weight=6.0, length=30.0, width=30.0, height=30.0),
            ],
            notes="Warehouse Hub Scale Verification - Box 2 had heavier industrial parts than booked."
        )

        updated_shipment = update_shipment_measurements(db, shipment=shipment_row, data=meas_in, user=user)
        assert updated_shipment.actual_weight == 8.5, f"Expected actual_weight=8.5, got {updated_shipment.actual_weight}"
        assert updated_shipment.chargeable_weight == 8.5, f"Expected chargeable_weight=8.5, got {updated_shipment.chargeable_weight}"

        # Repricing check: total price adjusted upward, advance_amount preserved, balance_due calculated
        db.refresh(shipment_row)
        print(f"Post-scale verification: total_price=₹{shipment_row.total_price}, advance_amount=₹{shipment_row.advance_amount}, balance_due=₹{shipment_row.balance_due}")
        assert shipment_row.total_price >= initial_price, "Total price should increase with higher chargeable weight"
        if shipment_row.advance_amount:
            expected_balance = round(shipment_row.total_price - shipment_row.advance_amount, 2)
            assert abs(shipment_row.balance_due - expected_balance) < 0.05, f"Expected balance_due={expected_balance}, got {shipment_row.balance_due}"

        # -------------------------------------------------------------
        # Test Case 2: Weight Pending Advance Payment & Balance Due
        # -------------------------------------------------------------
        print("\n--- Test Case 2: Weight Pending Booking & Scale Repricing ---")
        req_wp = ShipmentCreate(
            sender_name="Pending Weight Shipper",
            sender_phone="9876543210",
            sender_email="pending@uniex.test",
            sender_address="45 Industrial Park, Ambattur",
            sender_city="Chennai",
            sender_state="Tamil Nadu",
            sender_pincode="600058",
            receiver_name="Alice Smith",
            receiver_phone="+12125559876",
            receiver_email="alice@example.com",
            receiver_address="100 Broadway",
            receiver_city="New York",
            receiver_state="NY",
            receiver_pincode="10005",
            receiver_country="United States",
            weight_pending=True,
            courier_name="Atlantic Courier",
            service_name="Express",
            payment_mode="prepaid_online",
        )

        shipment_wp = create_shipment(db, req_wp, customer_id=user.id, tenant_id=1)
        # Advance payment of conservative 1kg price recorded upon online booking
        shipment_wp_row = db.query(Shipment).filter(Shipment.id == shipment_wp.id).first()
        initial_advance = shipment_wp_row.total_price
        shipment_wp_row.advance_amount = initial_advance
        db.commit()
        db.refresh(shipment_wp_row)
        print(f"Created Weight Pending shipment id={shipment_wp_row.id}, advance_amount=₹{shipment_wp_row.advance_amount}")

        # Ops weighs package at warehouse: 3.5 kg
        meas_wp = ShipmentMeasurementIn(
            actual_weight=3.5,
            volumetric_weight=2.0,
            chargeable_weight=3.5,
            notes="Hub physical weighing - actual weight 3.5 kg"
        )
        updated_wp = update_shipment_measurements(db, shipment=shipment_wp_row, data=meas_wp, user=user)
        db.refresh(shipment_wp_row)
        print(f"Updated measurements: total_price=₹{shipment_wp_row.total_price}, advance_amount=₹{shipment_wp_row.advance_amount}, balance_due=₹{shipment_wp_row.balance_due}")
        assert shipment_wp_row.actual_weight == 3.5
        assert shipment_wp_row.chargeable_weight == 3.5
        assert shipment_wp_row.total_price > initial_advance
        expected_balance = round(shipment_wp_row.total_price - initial_advance, 2)
        assert abs(shipment_wp_row.balance_due - expected_balance) < 0.05, f"Expected balance_due={expected_balance}, got {shipment_wp_row.balance_due}"

        print("ALL TESTS (MULTI-BOX & WEIGHT-PENDING ADVANCE REPRICING) PASSED 100%!")

    finally:
        db.close()


if __name__ == "__main__":
    run_test()
