import sys
import os

# Add backend directory to sys.path
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.shipment import ShipmentCreate, ReceiverAddressUpdate
from app.services.shipment_service import create_shipment, update_receiver_address


def run_test():
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.role == "customer").first()
        if not user:
            user = User(
                email="test_quick_book@uniex.test",
                role="customer",
                tenant_id=1,
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        req = ShipmentCreate(
            sender_name="Quick Sender",
            sender_phone="9876543210",
            sender_email="sender@uniex.test",
            sender_address="123 Main Road",
            sender_city="Chennai",
            sender_state="Tamil Nadu",
            sender_pincode="600001",
            receiver_country="United Arab Emirates",
            receiver_pincode="00000",
            receiver_address_pending=True,
            actual_weight=2.0,
            courier_name="DHL",
            service_name="Express Worldwide",
            payment_mode="cash_on_pickup",
        )

        shipment_out = create_shipment(db, req, customer_id=user.id, tenant_id=1)
        assert shipment_out.receiver_address_pending is True, "Expected receiver_address_pending to be True"
        assert shipment_out.receiver_country == "United Arab Emirates"
        assert "Pending" in (shipment_out.receiver_name or "")
        print(f"Created Quick Booking shipment id={shipment_out.id} with receiver_address_pending=True")

        # Admin updates the receiver address
        admin_user = db.query(User).filter(User.role == "superadmin").first()
        update_data = ReceiverAddressUpdate(
            receiver_name="Ahmed Al-Mansoor",
            receiver_phone="+971501234567",
            receiver_email="ahmed@example.ae",
            receiver_address="Flat 402, Al-Barsha Tower 2",
            receiver_city="Dubai",
            receiver_state="Dubai",
            receiver_pincode="00000",
            receiver_country="United Arab Emirates",
        )

        updated_shipment = update_receiver_address(
            db,
            shipment_id=shipment_out.id,
            data=update_data,
            actor=admin_user,
            tenant_id=1,
        )

        assert updated_shipment.receiver_address_pending is False, "Expected receiver_address_pending to be False after update"
        assert updated_shipment.receiver_name == "Ahmed Al-Mansoor"
        assert updated_shipment.receiver_phone == "+971501234567"
        assert updated_shipment.receiver_address == "Flat 402, Al-Barsha Tower 2"
        assert updated_shipment.receiver_city == "Dubai"
        print(f"Updated receiver address for shipment id={shipment_out.id}: receiver_address_pending is now False")
        print("ALL TESTS PASSED SUCCESSFULLY!")
    finally:
        db.close()


if __name__ == "__main__":
    run_test()

