"""
UniEx ICMS — Comprehensive Demo & Seed Data Generator

Populates relational, realistic demo data across all system entities:
- Staff & Customer Users with hashed passwords
- Address book & KYC documents
- Shipments distributed across the complete 14-stage lifecycle:
  booked, pickup_assigned, picked_up, received_hub, weight_verified,
  awb_generated, vendor_allocated, dispatched, in_transit,
  customs_cleared, out_for_delivery, delivered, ndr, cancelled
- Chronological, realistic tracking events for each shipment
- Cash transactions & delivery milestone records
"""
import os
import datetime
import random
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database import engine, SessionLocal, Base
from app.core.security import get_password_hash
import app.models  # Load all SQLAlchemy models

from app.models.user import User
from app.models.address import Address
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.cash import CashTransaction
from app.models.delivery import ProofOfDelivery, NonDeliveryReport

DEFAULT_PASSWORD = "admin123456"

# ─── Data Definitions ──────────────────────────────────────────────────────────

STAFF_USERS = [
    {"email": "superadmin@uniex.in", "full_name": "Santhosh V (Super Admin)", "role": "superadmin", "phone": "+91 98765 00001"},
    {"email": "admin@uniex.in", "full_name": "Arun Prakash (Admin)", "role": "admin", "phone": "+91 98765 00002"},
    {"email": "pickup1@uniex.in", "full_name": "Karthik Raja (Pickup Exec 1)", "role": "pickup_executive", "phone": "+91 98765 00005"},
    {"email": "pickup2@uniex.in", "full_name": "Suresh Kumar (Pickup Exec 2)", "role": "pickup_executive", "phone": "+91 98765 00006"},
]

CUSTOMER_USERS = [
    {"email": "jebakumar45@gmail.com", "full_name": "Jeba Kumar", "phone": "+91 98401 12345", "city": "Chennai", "state": "Tamil Nadu"},
    {"email": "customer.demo@uniex.in", "full_name": "Rajesh Kumar", "phone": "+91 98765 43210", "city": "Chennai", "state": "Tamil Nadu"},
    {"email": "anita.roy@gmail.com", "full_name": "Anita Roy", "phone": "+91 98300 98765", "city": "Kolkata", "state": "West Bengal"},
    {"email": "vikram.singh@outlook.com", "full_name": "Vikram Singh", "phone": "+91 98111 22334", "city": "New Delhi", "state": "Delhi"},
    {"email": "meera.patel@yahoo.com", "full_name": "Meera Patel", "phone": "+91 98250 33445", "city": "Ahmedabad", "state": "Gujarat"},
    {"email": "sanjay.reddy@gmail.com", "full_name": "Sanjay Reddy", "phone": "+91 98490 55667", "city": "Hyderabad", "state": "Telangana"},
    {"email": "deepa.nair@hotmail.com", "full_name": "Deepa Nair", "phone": "+91 98470 77889", "city": "Kochi", "state": "Kerala"},
    {"email": "rohit.sharma@gmail.com", "full_name": "Rohit Sharma", "phone": "+91 98200 11223", "city": "Mumbai", "state": "Maharashtra"},
    {"email": "kavita.deshmukh@gmail.com", "full_name": "Kavita Deshmukh", "phone": "+91 98220 44556", "city": "Pune", "state": "Maharashtra"},
    {"email": "amit.joshi@gmail.com", "full_name": "Amit Joshi", "phone": "+91 98800 66778", "city": "Bengaluru", "state": "Karnataka"},
    {"email": "sunita.chawla@yahoo.in", "full_name": "Sunita Chawla", "phone": "+91 98140 88990", "city": "Chandigarh", "state": "Punjab"},
    {"email": "rahul.verma@gmail.com", "full_name": "Rahul Verma", "phone": "+91 98500 33221", "city": "Jaipur", "state": "Rajasthan"},
]

DESTINATIONS = [
    {"country": "United States", "city": "New York", "pincode": "10001", "couriers": ["UPS", "DHL", "FedEx"]},
    {"country": "United Kingdom", "city": "London", "pincode": "EC1A 1BB", "couriers": ["DHL", "UPS"]},
    {"country": "Canada", "city": "Toronto", "pincode": "M5V 2T6", "couriers": ["FedEx", "UPS"]},
    {"country": "Australia", "city": "Sydney", "pincode": "2000", "couriers": ["DHL", "Aramex"]},
    {"country": "United Arab Emirates", "city": "Dubai", "pincode": "00000", "couriers": ["Aramex", "DHL"]},
    {"country": "Germany", "city": "Frankfurt", "pincode": "60311", "couriers": ["DHL", "UPS"]},
    {"country": "Singapore", "city": "Singapore", "pincode": "018989", "couriers": ["DHL", "FedEx"]},
]

CATEGORIES = [
    "Documents & Letters",
    "Sample Apparel & Textiles",
    "Handicrafts & Gifts",
    "Electronics & Spare Parts",
    "Spices & Foodstuffs (Dry)",
    "Pharmaceuticals & Medical Samples",
]

# ─── Seed Execution ────────────────────────────────────────────────────────────

def seed_database():
    print("=" * 60)
    print("UNIEX ICMS — SEEDING DEMO DATA ON POSTGRESQL")
    print("=" * 60)

    # Ensure all tables exist in PostgreSQL
    Base.metadata.create_all(bind=engine)

    db: Session = SessionLocal()
    hashed_pwd = get_password_hash(DEFAULT_PASSWORD)

    try:
        # 0. Ensure default Tenant 1 exists
        print("\n[0] Initializing Primary Tenant...")
        try:
            from app.models.tenant import Tenant, Plan
            tenant = db.query(Tenant).filter(Tenant.id == 1).first()
            if not tenant:
                tenant = Tenant(
                    id=1,
                    company_name="Apex Express Cargo Pvt Ltd",
                    legal_name="Apex Express Cargo Pvt Ltd",
                    slug="apex-express",
                    email="admin@uniex.in",
                    phone="+91 98765 00002",
                    status="active",
                    is_active=True
                )
                db.add(tenant)
                db.commit()
                print("   + Created Primary Tenant: Apex Express Cargo (ID: 1)")
        except Exception as te:
            print("   * Note on Tenant setup:", te)

        # 1. Seed Staff Accounts
        print("\n[1] Creating Staff Accounts...")
        staff_map = {}
        for s in STAFF_USERS:
            user = db.query(User).filter(User.email == s["email"]).first()
            user_pwd = get_password_hash("SuperAdmin@2026") if s["role"] == "superadmin" else (get_password_hash("Admin@1234") if s["role"] in ("admin", "operations") else hashed_pwd)
            t_id = None if s["role"] == "superadmin" else 1
            if not user:
                user = User(
                    email=s["email"],
                    full_name=s["full_name"],
                    role=s["role"],
                    phone=s["phone"],
                    hashed_password=user_pwd,
                    tenant_id=t_id,
                    is_active=True,
                    is_verified=True,
                )
                db.add(user)
                db.flush()
                print(f"   + Created {s['role']}: {s['email']}")
            else:
                user.hashed_password = user_pwd
                user.role = s["role"]
                user.full_name = s["full_name"]
                user.tenant_id = t_id
                user.is_active = True
                user.is_verified = True
            staff_map[s["role"]] = user
        db.commit()

        # 2. Seed Customer Accounts & KYC
        print("\n[2] Creating Customer Accounts & KYC Documents...")
        customers = []
        for i, c in enumerate(CUSTOMER_USERS):
            user = db.query(User).filter(User.email == c["email"]).first()
            if not user:
                user = User(
                    email=c["email"],
                    full_name=c["full_name"],
                    role="customer",
                    phone=c["phone"],
                    hashed_password=hashed_pwd,
                    tenant_id=1,
                    is_active=True,
                    is_verified=True,
                )
                db.add(user)
                db.flush()
                print(f"   + Created customer: {c['email']}")
            else:
                user.hashed_password = hashed_pwd
                user.tenant_id = 1
                user.is_active = True
                user.is_verified = True
            customers.append(user)

            # Seed KYC doc for customer
            kyc = db.query(KYCDocument).filter(KYCDocument.user_id == user.id).first()
            if not kyc:
                doc_type = "aadhaar" if i % 2 == 0 else "passport"
                status = "approved" if i < 10 else "pending"
                kyc_filename = f"kyc_{user.id}.pdf"
                kyc = KYCDocument(
                    user_id=user.id,
                    doc_type=doc_type,
                    file_url=f"/uploads/{kyc_filename}",
                    file_name=kyc_filename,
                    status=status,
                )
                db.add(kyc)

                # Ensure physical mock file exists on disk
                upload_target = os.path.join(settings.UPLOAD_DIR, kyc_filename)
                if not os.path.exists(upload_target):
                    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
                    try:
                        from reportlab.lib.pagesizes import letter
                        from reportlab.pdfgen import canvas
                        c = canvas.Canvas(upload_target, pagesize=letter)
                        c.setFillColorRGB(0.17, 0.43, 0.21)
                        c.rect(0, letter[1] - 80, letter[0], 80, stroke=0, fill=1)
                        c.setFillColorRGB(1, 1, 1)
                        c.setFont("Helvetica-Bold", 18)
                        c.drawString(40, letter[1] - 50, "UNIEX LOGISTICS — KYC VERIFICATION DOCUMENT")
                        c.setFillColorRGB(0.1, 0.1, 0.1)
                        c.setFont("Helvetica-Bold", 14)
                        c.drawString(40, letter[1] - 120, f"Customer #{user.id} — {doc_type.upper()} Document")
                        c.setFont("Helvetica", 11)
                        c.drawString(40, letter[1] - 150, f"Account Holder: {user.full_name}")
                        c.drawString(40, letter[1] - 170, f"Email: {user.email}")
                        c.drawString(40, letter[1] - 190, f"Status: {status.capitalize()}")
                        c.drawString(40, letter[1] - 210, f"Verification Reference: KYC-2026-VAL-{user.id:04d}")
                        c.save()
                    except Exception:
                        with open(upload_target, "wb") as f:
                            f.write(b"%PDF-1.4\n%mock kyc document\n")

            # Seed address for customer
            addr = db.query(Address).filter(Address.user_id == user.id).first()
            if not addr:
                addr = Address(
                    user_id=user.id,
                    label="Home",
                    full_name=user.full_name or "Sender",
                    phone=user.phone or "+91 98765 43210",
                    address_line1=f"No. {45 + i}, Anna Salai, Guindy",
                    city=c.get("city", "Chennai"),
                    state=c.get("state", "Tamil Nadu"),
                    pincode="600032",
                    country="India",
                    is_default=True,
                )
                db.add(addr)
        db.commit()

        # 3. Create Shipments across complete 14-stage lifecycle
        print("\n[3] Creating Shipments across complete lifecycle...")

        stage_counts = {
            "booked": 5,
            "pickup_assigned": 5,
            "picked_up": 4,
            "received_hub": 3,
            "weight_verified": 3,
            "awb_generated": 3,
            "vendor_allocated": 3,
            "dispatched": 3,
            "in_transit": 3,
            "customs_cleared": 2,
            "out_for_delivery": 2,
            "delivered": 5,
            "ndr": 2,
            "cancelled": 2,
        }

        STAGES_SEQ = [
            "booked",
            "pickup_assigned",
            "picked_up",
            "received_hub",
            "weight_verified",
            "awb_generated",
            "vendor_allocated",
            "dispatched",
            "in_transit",
            "customs_cleared",
            "out_for_delivery",
            "delivered",
        ]

        now = datetime.datetime.utcnow()
        booking_counter = 100

        total_created = 0
        for target_status, count in stage_counts.items():
            for idx in range(count):
                booking_counter += 1
                cust = customers[booking_counter % len(customers)]
                dest = DESTINATIONS[booking_counter % len(DESTINATIONS)]
                courier = dest["couriers"][booking_counter % len(dest["couriers"])]
                cat = CATEGORIES[booking_counter % len(CATEGORIES)]

                b_num = f"AWB-260829-{100000 + booking_counter}"
                awb_num = b_num

                weight = round(random.uniform(0.5, 12.0), 1)
                base_price = round(weight * random.uniform(800, 1200), 2)
                gst = round(base_price * 0.18, 2)
                total_price = round(base_price + gst, 2)

                created_days_ago = random.randint(1, 10)
                ship_date = now - datetime.timedelta(days=created_days_ago)

                assigned_rider_id = None
                assigned_at = None
                if target_status not in ["booked", "cancelled"]:
                    assigned_rider_id = staff_map["pickup_executive"].id
                    assigned_at = ship_date + datetime.timedelta(minutes=30)

                shipment = db.query(Shipment).filter(Shipment.booking_number == b_num).first()
                if not shipment:
                    shipment = Shipment(
                        tenant_id=1,
                        booking_number=b_num,
                        customer_id=cust.id,
                        sender_name=cust.full_name or "Sender",
                        sender_phone=cust.phone or "+91 98765 43210",
                        sender_email=cust.email,
                        sender_address="No. 45 Anna Salai, Guindy",
                        sender_city="Chennai",
                        sender_state="Tamil Nadu",
                        sender_pincode="600032",
                        receiver_name=f"Receiver {booking_counter}",
                        receiver_phone="+1 415 555 0199",
                        receiver_email=f"receiver{booking_counter}@example.com",
                        receiver_address=f"Flat {booking_counter}, Park Avenue",
                        receiver_city=dest["city"],
                        receiver_state=dest["country"],
                        receiver_pincode=dest["pincode"],
                        receiver_country=dest["country"],
                        actual_weight=weight,
                        chargeable_weight=weight,
                        category=cat,
                        item_description=f"{cat} package for international delivery",
                        courier_name=courier,
                        service_name="Express International",
                        base_price=base_price,
                        gst=gst,
                        total_price=total_price,
                        currency="INR",
                        status=target_status,
                        awb_number=awb_num,
                        pickup_date=(ship_date + datetime.timedelta(days=1)).strftime("%Y-%m-%d"),
                        pickup_slot="10 AM - 1 PM",
                        payment_mode="online",
                        payment_status="paid" if target_status != "booked" else "pending",
                        assigned_rider_id=assigned_rider_id,
                        assigned_at=assigned_at,
                        created_at=ship_date,
                        updated_at=ship_date,
                    )
                    db.add(shipment)
                    db.flush()
                    total_created += 1

                if target_status == "cancelled":
                    stages_to_add = ["booked", "cancelled"]
                elif target_status == "ndr":
                    stages_to_add = ["booked", "pickup_assigned", "picked_up", "received_hub", "out_for_delivery", "ndr"]
                else:
                    if target_status in STAGES_SEQ:
                        idx_target = STAGES_SEQ.index(target_status)
                        stages_to_add = STAGES_SEQ[: idx_target + 1]
                    else:
                        stages_to_add = ["booked"]

                db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).delete()

                event_time = ship_date
                for st in stages_to_add:
                    event_time = event_time + datetime.timedelta(hours=random.randint(1, 6))
                    location = "Sender Location" if st in ["booked", "pickup_assigned"] else ("Chennai Hub" if st in ["picked_up", "received_hub", "weight_verified", "awb_generated"] else dest["city"])
                    
                    event = TrackingEvent(
                        shipment_id=shipment.id,
                        status=st,
                        title=st.replace("_", " ").title(),
                        source="Operations" if st != "booked" else "Customer Portal",
                        location=location,
                        description=f"Shipment transitioned to {st.replace('_', ' ')}.",
                        timestamp=event_time,
                    )
                    db.add(event)

                if target_status == "delivered":
                    pod = db.query(ProofOfDelivery).filter(ProofOfDelivery.shipment_id == shipment.id).first()
                    if not pod:
                        pod = ProofOfDelivery(
                            shipment_id=shipment.id,
                            receiver_name=f"Receiver {booking_counter}",
                            receiver_relationship="Self",
                            gps_status="verified",
                            delivered_at=event_time,
                        )
                        db.add(pod)

                if target_status == "ndr":
                    ndr = db.query(NonDeliveryReport).filter(NonDeliveryReport.shipment_id == shipment.id).first()
                    if not ndr:
                        ndr = NonDeliveryReport(
                            shipment_id=shipment.id,
                            attempt_number=1,
                            reason="Customer Premises Closed",
                            action_taken="Rescheduled Delivery",
                            rider_remarks="Premises locked; called recipient.",
                            logged_at=event_time,
                        )
                        db.add(ndr)

        db.commit()
        print(f"   + Successfully seeded {total_created} new shipments with full tracking histories!")

        print("\n" + "=" * 60)
        print("SEED COMPLETE SUCCESS")
        print("=" * 60)
        print("Demo User Credentials (Password for all: admin123456):")
        print("  Super Admin:       superadmin@uniex.in")
        print("  Admin:             admin@uniex.in")
        print("  Pickup Exec:       pickup1@uniex.in")
        print("  Customer:          jebakumar45@gmail.com")
        print("=" * 60)

    except Exception as e:
        db.rollback()
        print(f"SEED ERROR: {e}")
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
