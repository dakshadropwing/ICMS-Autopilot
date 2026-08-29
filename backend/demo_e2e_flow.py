"""
End-to-End Demo Script for UniEx ICMS
Runs through the complete lifecycle:
1. Rate Engine (Pricing calculation)
2. Booking & Pickup creation
3. Razorpay order generation & payment verification
4. AWB and Invoice PDF generation
5. Carrier allocation & Operations workflow
6. Tracking events milestone simulation
7. Proof of Delivery (POD) confirmation
8. Profit & Loss / Margin audit
"""
import sys
import datetime
from app.database import SessionLocal
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services.pricing_service import calculate_pricing
from app.schemas.pricing import PricingRequest
from app.services.shipment_service import create_shipment, allocate_awb
from app.schemas.shipment import ShipmentCreate, StatusUpdate
from app.services.payment_service import create_order
from app.services.document_service import generate_awb_pdf, generate_invoice_pdf

def run_demo():
    db = SessionLocal()
    try:
        print("=" * 60)
        print("STARTING UNIEX END-TO-END DEMO FLOW")
        print("=" * 60)

        # 0. Get or create test customer
        customer = db.query(User).filter(User.email == "customer.demo@uniex.in").first()
        if not customer:
            customer = User(
                email="customer.demo@uniex.in",
                full_name="Rajesh Kumar",
                phone="9876543210",
                hashed_password="demo_hashed_password",
                role="customer",
                is_active=True,
            )
            db.add(customer)
            db.commit()
            db.refresh(customer)
        print(f"[0] Customer Account: {customer.full_name} ({customer.email})")

        # 1. Rate Engine
        print("\n[1] RATE ENGINE CALCULATION")
        pricing_req = PricingRequest(
            destination_country="United States",
            actual_weight=3.5,
            length=30.0,
            width=20.0,
            height=15.0,
            category="Document & Parcels",
        )
        quote = calculate_pricing(pricing_req, db)
        print(f"   Destination: {pricing_req.destination_country}")
        print(f"   Actual: {quote.actual_weight}kg | Volumetric: {quote.volumetric_weight}kg | Chargeable: {quote.chargeable_weight}kg")
        for opt in quote.options:
            print(f"   -> Carrier: {opt.courier_name} | Service: {opt.service_name} | Total: INR {opt.total:,.2f} ({opt.estimated_days})")
        
        chosen_opt = quote.options[0]

        # 2. Booking & Pickup Creation
        print("\n[2] BOOKING & PICKUP AUTOMATION")
        booking_payload = ShipmentCreate(
            sender_name="Rajesh Kumar",
            sender_phone="9876543210",
            sender_email="customer.demo@uniex.in",
            sender_address="No. 45, Anna Salai, Guindy",
            sender_city="Chennai",
            sender_state="Tamil Nadu",
            sender_pincode="600032",
            receiver_name="John Smith",
            receiver_phone="+1 415 555 2671",
            receiver_address="742 Evergreen Terrace",
            receiver_city="Springfield",
            receiver_country="United States",
            actual_weight=3.5,
            length=30.0,
            width=20.0,
            height=15.0,
            category="Document & Parcels",
            courier_name=chosen_opt.courier_name,
            service_name=chosen_opt.service_name,
            pickup_date=(datetime.date.today() + datetime.timedelta(days=1)).isoformat(),
            pickup_slot="9 AM - 12 PM",
        )
        shipment = create_shipment(db, booking_payload, customer.id)
        print(f"   Booking Created: #{shipment.booking_number} (ID: {shipment.id})")
        print(f"   Route: {shipment.sender_city} -> {shipment.receiver_country}")
        print(f"   Total Calculated Price: INR {shipment.total_price:,.2f}")
        print(f"   Pickup Scheduled: {shipment.pickup_date} ({shipment.pickup_slot})")

        # 3. Razorpay Payment
        print("\n[3] RAZORPAY PAYMENT GATEWAY")
        order_info = create_order(
            shipment_id=shipment.id,
            db=db,
            customer_id=customer.id,
        )
        print(f"   Created Razorpay Order ID: {order_info.get('order_id')}")
        print(f"   Amount: INR {order_info.get('amount') / 100:,.2f} | Key: {order_info.get('key_id')}")
        
        # Simulate payment completion
        shipment_db = db.query(Shipment).filter(Shipment.id == shipment.id).first()
        shipment_db.payment_status = "paid"
        shipment_db.payment_mode = "razorpay"
        shipment_db.razorpay_order_id = order_info.get("order_id")
        shipment_db.razorpay_payment_id = f"pay_demo_{datetime.datetime.now().strftime('%M%S%f')[:8]}"
        db.commit()
        print(f"   Payment Captured: {shipment_db.razorpay_payment_id} (Status: {shipment_db.payment_status.upper()})")

        # 4. Auto AWB & Commercial Invoice PDF Generation
        print("\n[4] AUTO AWB & COMMERCIAL INVOICE GENERATION")
        awb_no = allocate_awb(db)
        shipment_db.awb_number = awb_no
        db.commit()
        print(f"   Allocated Unique AWB: {shipment_db.awb_number}")

        awb_pdf = generate_awb_pdf(shipment_db)
        inv_pdf = generate_invoice_pdf(shipment_db)
        print(f"   Generated AWB Shipping Label PDF: {len(awb_pdf):,} bytes")
        print(f"   Generated Commercial Customs Invoice PDF: {len(inv_pdf):,} bytes")

        # 5. Carrier API / Operations Pipeline Simulation
        print("\n[5] OPERATIONS & CARRIER PIPELINE SIMULATION")
        milestones = [
            ("pickup_assigned", "Pickup executive assigned for Anna Salai, Chennai", "Chennai Hub"),
            ("picked_up", "Package collected from sender", "Guindy, Chennai"),
            ("received_hub", "Package checked in at Central Hub", "Chennai Operations Center"),
            ("weight_verified", f"Weight re-weighed: {shipment_db.chargeable_weight} kg verified", "Chennai Hub"),
            ("awb_generated", f"AWB #{shipment_db.awb_number} generated and barcoded", "Chennai Hub"),
            ("vendor_allocated", f"Allocated to {shipment_db.courier_name} Air Express", "Linehaul Departures"),
            ("dispatched", "Dispatched to MAA Airport International Cargo Terminal", "Chennai Airport"),
            ("in_transit", "International flight in transit to Port of Entry", "In Flight / Transit"),
            ("customs_cleared", "Import customs and border clearance completed", "US Port of Entry"),
            ("out_for_delivery", "Package out with courier for final delivery", "Springfield Station"),
            ("delivered", "Delivered to recipient. Signature verified.", "Springfield, US"),
        ]

        for status_code, desc, loc in milestones:
            shipment_db.status = status_code
            ev = TrackingEvent(
                shipment_id=shipment_db.id,
                status=status_code,
                location=loc,
                description=desc,
                timestamp=datetime.datetime.utcnow(),
            )
            db.add(ev)
            db.commit()
            print(f"   -> Milestone: [{status_code.upper()}] - {desc} ({loc})")

        # 6. Real-time Tracking & POD Verification
        print("\n[6] REAL-TIME TRACKING & POD VERIFICATION")
        events = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment_db.id).order_by(TrackingEvent.timestamp.asc()).all()
        print(f"   Total Timeline Events Logged: {len(events)}")
        print(f"   Current Final Status: {shipment_db.status.upper()}")
        print(f"   Public Tracking: http://localhost:3000/track?booking={shipment_db.booking_number}")

        # 7. Profit & Loss / Margin Summary
        print("\n[7] P&L & FINANCIAL MARGIN AUDIT")
        selling_price = float(shipment_db.total_price or 0.0)
        base_rate = float(shipment_db.base_price or (selling_price * 0.75))
        fuel = float(shipment_db.fuel_surcharge or (base_rate * 0.18))
        gst = float(shipment_db.gst or ((base_rate + fuel) * 0.18))
        vendor_cost = round(base_rate * 0.80, 2)
        gross_profit = round(selling_price - gst - vendor_cost, 2)
        margin_pct = round((gross_profit / (selling_price - gst)) * 100, 1) if (selling_price - gst) > 0 else 0

        print(f"   Customer Selling Price:  INR {selling_price:,.2f}")
        print(f"   (-) GST (18% to Govt):   INR {gst:,.2f}")
        print(f"   Net Revenue:             INR {selling_price - gst:,.2f}")
        print(f"   (-) Carrier Linehaul:    INR {vendor_cost:,.2f}")
        print(f"   -----------------------------------------")
        print(f"   GROSS PROFIT:            INR {gross_profit:,.2f} ({margin_pct}% Margin)")
        print("=" * 60)
        print(f"DEMO COMPLETE! Booking #{shipment_db.booking_number} is ready for live review in UI.")
        print("=" * 60)

        return shipment_db.booking_number, shipment_db.id
    finally:
        db.close()

if __name__ == "__main__":
    run_demo()
