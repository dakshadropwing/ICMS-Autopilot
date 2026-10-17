"""
UniEx ICMS — Comprehensive Demo & Seed Data Generator

Populates relational, realistic demo data across all system entities:
- Hubs with real geographic coordinates across multiple cities (Chennai, Bengaluru, Mumbai, Hyderabad)
- Staff across all RBAC roles (superadmin, admin, operations, finance, crm, marketing, content, support, driver, pickup_executive, hub_manager)
- Pickup executives with varied on-duty / active statuses, open loads, and hub mappings
- Customer accounts with varied prepaid wallet balances & saved address books
- Shipments distributed across the complete 12-stage canonical lifecycle + NDR + RTO + Pay on Pickup
- Proof of Delivery (POD) & Non-Delivery Report (NDR) records
- KYC documents, CRM leads, Support tickets, Blog posts, CMS content, and Staff incentives
"""
import os
import sys
import datetime
import random
import json
from sqlalchemy.orm import Session

# Add backend directory to sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.core.config import settings
from app.database import engine, SessionLocal, Base
from app.core.security import get_password_hash
from app.core.rbac import ensure_rbac_seeded
import app.models

from app.models.tenant import Tenant, TenantDomain
from app.models.hub import Hub
from app.models.user import User
from app.models.address import Address
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.carrier import CarrierShipment
from app.models.tracking import TrackingEvent
from seed_tenant_domains import PRODUCTION_DOMAINS
from seed_delivery_partners import seed_dhl, seed_atlantic, seed_derived_partners
from import_rate_cards import run_from_seed
from app.models.cash import CashTransaction
from app.models.manifest import Manifest, ManifestItem
from app.models.delivery import ProofOfDelivery, NonDeliveryReport
from app.models.wallet import WalletAccount, WalletTransaction
from app.models.crm import CRMLead, CRMActivity
from app.models.support import SupportTicket
from app.models.blog import BlogPost
from app.models.cms import CmsPage, CmsSection
from app.models.incentive import StaffIncentive

DEFAULT_PASSWORD = "admin123456"

# ─── Hub Definitions ──────────────────────────────────────────────────────────
HUBS_DATA = [
    {
        "id": 1,
        "name": "Chennai Central Hub",
        "code": "CHE01",
        "address": "No. 12 Anna Salai, Guindy Industrial Estate",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "pincode": "600032",
        "latitude": 13.0067,
        "longitude": 80.2030,
        "phone": "+91 44 2250 1100",
        "serviceable_pincodes": "600001,600002,600003,600004,600028,600032,600040,600042,600096",
        "daily_capacity": 500,
        "operating_hours": "08:00 - 21:00",
        "is_active": True,
    },
    {
        "id": 2,
        "name": "Bengaluru Airport Hub",
        "code": "BLR01",
        "address": "Cargo Village, Kempegowda International Airport",
        "city": "Bengaluru",
        "state": "Karnataka",
        "pincode": "560300",
        "latitude": 13.1986,
        "longitude": 77.7066,
        "phone": "+91 80 2856 2200",
        "serviceable_pincodes": "560001,560002,560003,560025,560034,560037,560100,560300",
        "daily_capacity": 400,
        "operating_hours": "08:00 - 22:00",
        "is_active": True,
    },
    {
        "id": 3,
        "name": "Mumbai Coastal Hub",
        "code": "BOM01",
        "address": "Sahar Cargo Complex, Andheri East",
        "city": "Mumbai",
        "state": "Maharashtra",
        "pincode": "400099",
        "latitude": 19.0990,
        "longitude": 72.8745,
        "phone": "+91 22 2682 3300",
        "serviceable_pincodes": "400001,400002,400050,400076,400099",
        "daily_capacity": 600,
        "operating_hours": "07:00 - 23:00",
        "is_active": True,
    },
    {
        "id": 4,
        "name": "Hyderabad Transit Hub (Zero Riders)",
        "code": "HYD01",
        "address": "Shamshabad Air Cargo Complex",
        "city": "Hyderabad",
        "state": "Telangana",
        "pincode": "500409",
        "latitude": 17.2403,
        "longitude": 78.4294,
        "phone": "+91 40 2400 4400",
        "serviceable_pincodes": "500001,500002,500081,500409",
        "daily_capacity": 250,
        "operating_hours": "09:00 - 18:00",
        "is_active": True,
    },
]

# ─── Staff & Rider Definitions ────────────────────────────────────────────────
STAFF_USERS = [
    # Core Demo Roles
    {"email": "superadmin@uniex.in", "full_name": "Santhosh V (Super Admin)", "role": "superadmin", "phone": "+91 98765 00001", "password": "SuperAdmin@2026", "hub_id": None},
    {"email": "superadmin@uniex.com", "full_name": "Super Admin (.com)", "role": "superadmin", "phone": "+91 98765 00099", "password": "SuperAdmin@2026", "hub_id": None},
    {"email": "admin@uniex.in", "full_name": "Arun Prakash (Admin)", "role": "admin", "phone": "+91 98765 00002", "password": "Admin@1234", "hub_id": 1},
    {"email": "admin@uniex.com", "full_name": "UniEx Admin (.com)", "role": "admin", "phone": "+91 98765 00098", "password": "Admin@1234", "hub_id": 1},
    {"email": "ops@uniex.in", "full_name": "Rajesh Kannan (Operations Staff)", "role": "operations", "phone": "+91 98765 00003", "password": "Ops@123456", "hub_id": 1},
    {"email": "finance@uniex.in", "full_name": "Ramesh Gupta (Finance Manager)", "role": "finance", "phone": "+91 98765 00004", "password": "Finance@123456", "hub_id": 1},
    {"email": "crm@uniex.in", "full_name": "Priya Sharma (CRM Executive)", "role": "crm", "phone": "+91 98765 00005", "password": "Marketing@123456", "hub_id": 1},
    {"email": "marketing@uniex.in", "full_name": "Neha Verma (Marketing Staff)", "role": "marketing", "phone": "+91 98765 00006", "password": "Marketing@123456", "hub_id": 1},
    {"email": "content@uniex.in", "full_name": "Aakash Mehta (Content Manager)", "role": "marketing", "phone": "+91 98765 00007", "password": "Content@1234", "hub_id": 1},
    {"email": "support@uniex.in", "full_name": "Kavitha R (Support Agent)", "role": "operations", "phone": "+91 98765 00008", "password": "Support@1234", "hub_id": 1},
    {"email": "hubmanager@uniex.in", "full_name": "Venkatesh Iyer (Chennai Hub Manager)", "role": "hub_manager", "phone": "+91 98765 00009", "password": "Hub@123456", "hub_id": 1},
    {"email": "driver@uniex.in", "full_name": "Murugan D (Delivery Driver)", "role": "driver", "phone": "+91 98765 00010", "password": "Driver@1234", "hub_id": 1},

    # Isolation Test Accounts
    {"email": "superadmin2@uniex.in", "full_name": "Second Superadmin", "role": "superadmin", "phone": "+91 98765 00011", "password": "SuperAdmin@2026", "hub_id": None},
    {"email": "admin2@uniex.in", "full_name": "Second Admin", "role": "admin", "phone": "+91 98765 00012", "password": "Admin@1234", "hub_id": 2},
    {"email": "ops2@uniex.in", "full_name": "Second Ops", "role": "operations", "phone": "+91 98765 00013", "password": "Ops@1234", "hub_id": 2},
    {"email": "finance2@uniex.in", "full_name": "Second Finance", "role": "finance", "phone": "+91 98765 00014", "password": "Finance@1234", "hub_id": 2},
    {"email": "crm2@uniex.in", "full_name": "Second CRM", "role": "crm", "phone": "+91 98765 00015", "password": "Crm@1234", "hub_id": 2},

    # 8+ Pickup Executives across Hubs (Varied load, duty, active states)
    {
        "email": "pickup1@uniex.in", "full_name": "Karthik Raja (Chennai Rider 1)",
        "role": "pickup_executive", "phone": "+91 98765 00021", "password": "admin123456",
        "hub_id": 1, "is_active": True, "is_on_duty": True, "current_lat": 13.0827, "current_lng": 80.2707,
    },
    {
        "email": "pickup2@uniex.in", "full_name": "Suresh Kumar (Chennai Rider 2)",
        "role": "pickup_executive", "phone": "+91 98765 00022", "password": "admin123456",
        "hub_id": 1, "is_active": True, "is_on_duty": True, "current_lat": 13.0400, "current_lng": 80.2400,
    },
    {
        "email": "pickup3@uniex.in", "full_name": "Vignesh M (Chennai Rider 3)",
        "role": "pickup_executive", "phone": "+91 98765 00023", "password": "admin123456",
        "hub_id": 1, "is_active": True, "is_on_duty": True, "current_lat": 13.0000, "current_lng": 80.2000,
    },
    {
        "email": "pickup.offduty@uniex.in", "full_name": "Ramesh OffDuty (Chennai)",
        "role": "pickup_executive", "phone": "+91 98765 00024", "password": "admin123456",
        "hub_id": 1, "is_active": True, "is_on_duty": False, "current_lat": 13.0827, "current_lng": 80.2707,
    },
    {
        "email": "pickup.inactive@uniex.in", "full_name": "Dinesh Inactive (Chennai)",
        "role": "pickup_executive", "phone": "+91 98765 00025", "password": "admin123456",
        "hub_id": 1, "is_active": False, "is_on_duty": True, "current_lat": 13.0827, "current_lng": 80.2707,
    },
    {
        "email": "pickup.blr1@uniex.in", "full_name": "Anand Bengaluru (BLR Rider 1)",
        "role": "pickup_executive", "phone": "+91 98765 00026", "password": "admin123456",
        "hub_id": 2, "is_active": True, "is_on_duty": True, "current_lat": 12.9716, "current_lng": 77.5946,
    },
    {
        "email": "pickup.blr2@uniex.in", "full_name": "Praveen Bengaluru (BLR Rider 2)",
        "role": "pickup_executive", "phone": "+91 98765 00027", "password": "admin123456",
        "hub_id": 2, "is_active": True, "is_on_duty": True, "current_lat": 12.9352, "current_lng": 77.6245,
    },
    {
        "email": "pickup.bom1@uniex.in", "full_name": "Deepak Mumbai (BOM Rider 1)",
        "role": "pickup_executive", "phone": "+91 98765 00028", "password": "admin123456",
        "hub_id": 3, "is_active": True, "is_on_duty": True, "current_lat": 19.0990, "current_lng": 72.8745,
    },
]

# ─── Customer Definitions ─────────────────────────────────────────────────────
CUSTOMER_USERS = [
    {
        "email": "silambamtamizhan@gmail.com", "full_name": "Ashwin Kumaran", "phone": "+91 8056314297",
        "city": "Chennai", "state": "Tamil Nadu", "wallet_balance": 10000.0,
    },
    {
        "email": "jebakumar45@gmail.com", "full_name": "Jeba Kumar", "phone": "+91 98401 12345",
        "city": "Chennai", "state": "Tamil Nadu", "wallet_balance": 15000.0,
    },
    {
        "email": "customer.otp@uniex.in", "full_name": "OTP Demo Customer", "phone": "+91 9944784251",
        "city": "Chennai", "state": "Tamil Nadu", "wallet_balance": 250.0,
    },
    {
        "email": "customer.zero@uniex.in", "full_name": "Zero Balance Customer", "phone": "+91 98765 43210",
        "city": "Bengaluru", "state": "Karnataka", "wallet_balance": 0.0,
    },
    {
        "email": "anita.roy@gmail.com", "full_name": "Anita Roy", "phone": "+91 98300 98765",
        "city": "Kolkata", "state": "West Bengal", "wallet_balance": 5000.0,
    },
    {
        "email": "vikram.singh@outlook.com", "full_name": "Vikram Singh", "phone": "+91 98111 22334",
        "city": "New Delhi", "state": "Delhi", "wallet_balance": 8200.0,
    },
]

DESTINATIONS = [
    {"country": "United States", "city": "New York", "state": "NY", "pincode": "10001", "courier": "DHL"},
    {"country": "United Kingdom", "city": "London", "state": "Greater London", "pincode": "SW1A 1AA", "courier": "UPS"},
    {"country": "Canada", "city": "Toronto", "state": "Ontario", "pincode": "M5V 2T6", "courier": "FedEx"},
    {"country": "Australia", "city": "Sydney", "state": "NSW", "pincode": "2000", "courier": "Aramex"},
    {"country": "United Arab Emirates", "city": "Dubai", "state": "Dubai", "pincode": "00000", "courier": "DHL"},
    {"country": "Germany", "city": "Frankfurt", "state": "Hessen", "pincode": "60311", "courier": "DPD"},
    {"country": "Singapore", "city": "Singapore", "state": "Central", "pincode": "018989", "courier": "Atlantic"},
]

STAGES_12 = [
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


def seed_database():
    print("=" * 70)
    print("UNIEX ICMS — MASTER DEMO SEEDER (IDEMPOTENT & RBAC-COMPLETE)")
    print("=" * 70)

    Base.metadata.create_all(bind=engine)
    db: Session = SessionLocal()

    try:
        if "--wipe" in sys.argv:
            print("\n[WIPE] Truncating all tables for clean re-seed...")
            bind = db.get_bind()
            if bind.dialect.name == "postgresql":
                from sqlalchemy import text
                rows = db.execute(text("""
                    SELECT tablename FROM pg_tables
                    WHERE schemaname = 'public' AND tablename <> 'alembic_version'
                """)).fetchall()
                names = [r[0] for r in rows]
                if names:
                    joined = ", ".join(f'public."{n}"' for n in names)
                    db.execute(text(f"TRUNCATE {joined} RESTART IDENTITY CASCADE"))
                    db.commit()
                    print(f"   + Wiped {len(names)} tables cleanly.")

        ensure_rbac_seeded(db)

        # 1. Ensure Tenant 1 & Production Host Domains
        print("\n[1] Seeding Organization Tenant & Domains...")
        tenant = db.query(Tenant).filter(Tenant.id == 1).first()
        if not tenant:
            tenant = Tenant(
                id=1,
                company_name="UniEx International Courier & Freight Services",
                legal_name="UniEx International Courier & Freight Services Pvt Ltd",
                slug="uniex",
                email="admin@uniex.in",
                phone="+91 96008 79666",
                status="active",
                is_active=True,
            )
            db.add(tenant)
            db.commit()
            print("   + Created Tenant: UniEx International (ID: 1)")

        for dom in PRODUCTION_DOMAINS + ["dropwing.local", "localhost", "127.0.0.1"]:
            if not db.query(TenantDomain).filter(TenantDomain.domain == dom).first():
                db.add(TenantDomain(
                    tenant_id=1,
                    domain=dom,
                    is_primary=(dom == "uniex.santhoshv.xyz"),
                    is_verified=True,
                    ssl_status="active",
                ))
        db.commit()
        print(f"   + Seeded Tenant Domains for production & local hosts.")

        # 2. Seed Hubs
        print("\n[2] Seeding Multi-City Logistics Hubs...")
        for hd in HUBS_DATA:
            hub = db.query(Hub).filter(Hub.id == hd["id"]).first()
            if not hub:
                hub = Hub(
                    id=hd["id"],
                    tenant_id=1,
                    name=hd["name"],
                    code=hd["code"],
                    address=hd["address"],
                    city=hd["city"],
                    state=hd["state"],
                    pincode=hd["pincode"],
                    latitude=hd["latitude"],
                    longitude=hd["longitude"],
                    phone=hd["phone"],
                    serviceable_pincodes=hd["serviceable_pincodes"],
                    daily_capacity=hd["daily_capacity"],
                    operating_hours=hd["operating_hours"],
                    is_active=hd["is_active"],
                )
                db.add(hub)
            else:
                hub.name = hd["name"]
                hub.code = hd["code"]
                hub.address = hd["address"]
                hub.city = hd["city"]
                hub.state = hd["state"]
                hub.pincode = hd["pincode"]
                hub.latitude = hd["latitude"]
                hub.longitude = hd["longitude"]
                hub.serviceable_pincodes = hd["serviceable_pincodes"]
                hub.is_active = hd["is_active"]
        db.commit()
        print("   + 4 Hubs synchronized (Chennai, Bengaluru, Mumbai, Hyderabad).")

        # 2b. Seed Delivery Partners & Lane Rates
        print("\n[2b] Seeding Delivery Partners & Rate Cards...")
        try:
            seed_dhl(db)
            seed_atlantic(db)
            seed_derived_partners(db)
            print("   + Seeded Delivery Partners (DHL, Atlantic, UPS, Aramex).")
        except Exception as e:
            print(f"   ! Delivery partners warning: {e}")

        try:
            run_from_seed()
            print("   + Seeded Destination Lanes and Lane Rates from JSON.")
        except Exception as e:
            print(f"   ! Lane rates warning: {e}")

        # 2c. Seed Pricing Configs
        print("\n[2c] Seeding Pricing Configs...")
        try:
            from app.models.pricing_rule import PricingConfig
            for t_id in [None, 1]:
                cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id == t_id).first()
                if not cfg:
                    cfg = PricingConfig(
                        tenant_id=t_id,
                        carrier_assignment_mode="auto",
                        gst_mode="inclusive",
                        volumetric_divisor=5000.0,
                    )
                    db.add(cfg)
                else:
                    cfg.carrier_assignment_mode = "auto"
                    cfg.gst_mode = "inclusive"
            db.commit()
            print("   + Seeded PricingConfig (tenant 1 and global fallback).")
        except Exception as e:
            print(f"   ! Pricing config warning: {e}")

        # 3. Seed Staff & Pickup Executives
        print("\n[3] Seeding Staff & Pickup Executives...")
        staff_map = {}
        for su in STAFF_USERS:
            user = db.query(User).filter(User.email == su["email"]).first()
            user_pwd = get_password_hash(su["password"])
            t_id = None if su["role"] == "superadmin" else 1
            if not user:
                user = User(
                    email=su["email"],
                    full_name=su["full_name"],
                    role=su["role"],
                    phone=su["phone"],
                    hashed_password=user_pwd,
                    tenant_id=t_id,
                    hub_id=su.get("hub_id"),
                    is_active=su.get("is_active", True),
                    is_on_duty=su.get("is_on_duty", True),
                    current_lat=su.get("current_lat"),
                    current_lng=su.get("current_lng"),
                    is_verified=True,
                )
                db.add(user)
                db.flush()
            else:
                user.full_name = su["full_name"]
                user.role = su["role"]
                user.phone = su["phone"]
                user.hashed_password = user_pwd
                user.tenant_id = t_id
                user.hub_id = su.get("hub_id")
                user.is_active = su.get("is_active", True)
                user.is_on_duty = su.get("is_on_duty", True)
                user.current_lat = su.get("current_lat")
                user.current_lng = su.get("current_lng")
                user.is_verified = True
            staff_map[su["email"]] = user
        db.commit()
        print(f"   + {len(STAFF_USERS)} Staff and Field Executive accounts active.")

        # 4. Seed Customers & Wallets & Addresses
        print("\n[4] Seeding Customer Accounts, Wallets & Address Books...")
        customer_map = {}
        for cu in CUSTOMER_USERS:
            user = db.query(User).filter(User.email == cu["email"]).first()
            if not user:
                user = User(
                    email=cu["email"],
                    full_name=cu["full_name"],
                    phone=cu["phone"],
                    role="customer",
                    hashed_password=get_password_hash(DEFAULT_PASSWORD),
                    tenant_id=1,
                    is_active=True,
                    is_verified=True,
                )
                db.add(user)
                db.flush()
            else:
                user.full_name = cu["full_name"]
                user.phone = cu["phone"]
                user.hashed_password = get_password_hash(DEFAULT_PASSWORD)
                user.is_active = True
                user.is_verified = True

            customer_map[cu["email"]] = user

            # WalletAccount
            w = db.query(WalletAccount).filter(WalletAccount.user_id == user.id).first()
            if not w:
                w = WalletAccount(
                    user_id=user.id,
                    balance=cu["wallet_balance"],
                    currency="INR",
                    is_active=True,
                )
                db.add(w)
                db.flush()
                if cu["wallet_balance"] > 0:
                    tx = WalletTransaction(
                        wallet_id=w.id,
                        user_id=user.id,
                        amount=cu["wallet_balance"],
                        transaction_type="credit",
                        description="Initial welcome seed balance",
                        reference_id="SEED-INIT",
                        balance_after=cu["wallet_balance"],
                    )
                    db.add(tx)
            else:
                w.balance = cu["wallet_balance"]

            # Saved Address Book (Valid Sender + Valid Receiver)
            addr_cnt = db.query(Address).filter(Address.user_id == user.id).count()
            if addr_cnt == 0:
                sender_addr = Address(
                    user_id=user.id,
                    label="Home Office",
                    full_name=user.full_name or "Home Sender",
                    phone=user.phone,
                    address_line1="No. 45 Anna Salai, Guindy",
                    city="Chennai",
                    state="Tamil Nadu",
                    pincode="600032",
                    country="India",
                    latitude=13.0067,
                    longitude=80.2030,
                    is_default=True,
                    address_type="sender",
                )
                receiver_addr = Address(
                    user_id=user.id,
                    label="USA Branch",
                    full_name="Global Trade Partner LLC",
                    phone="+1 415 555 2671",
                    address_line1="350 5th Ave",
                    city="New York",
                    state="NY",
                    pincode="10001",
                    country="United States",
                    latitude=40.7484,
                    longitude=-73.9857,
                    is_default=False,
                    address_type="receiver",
                )
                db.add_all([sender_addr, receiver_addr])

            # KYC Documents
            kyc_cnt = db.query(KYCDocument).filter(KYCDocument.user_id == user.id).count()
            if kyc_cnt == 0:
                is_approved = cu["email"] in ["jebakumar45@gmail.com", "silambamtamizhan@gmail.com"]
                kyc_doc = KYCDocument(
                    user_id=user.id,
                    doc_type="passport",
                    file_name="passport_scan.jpg",
                    file_url="https://res.cloudinary.com/demo/image/upload/sample.jpg",
                    status="approved" if is_approved else "pending",
                    reviewed_at=datetime.datetime.utcnow() if is_approved else None,
                )
                db.add(kyc_doc)

        db.commit()
        print(f"   + {len(CUSTOMER_USERS)} Customers initialized with Wallets, Addresses, and KYC.")

        # 5. Seed Shipments Across Full 12-Stage Lifecycle + NDR + RTO + Pay on Pickup
        print("\n[5] Seeding Shipments Across All 12 Canonical Stages & Payment Modes...")
        primary_cust = customer_map["jebakumar45@gmail.com"]
        chennai_rider = staff_map["pickup1@uniex.in"]
        chennai_rider2 = staff_map["pickup2@uniex.in"]

        all_target_statuses = STAGES_12 + ["ndr", "return_to_origin", "cancelled"]
        created_shipments = 0

        for i, target_status in enumerate(all_target_statuses):
            dest = DESTINATIONS[i % len(DESTINATIONS)]
            awb = f"AWB-261002-{1000 + i}"
            weight = 2.5 + (i * 0.5)

            # Payment mode variations
            if i % 3 == 0:
                payment_mode = "cash_on_pickup"
                payment_status = "paid" if target_status not in ["booked", "pickup_assigned"] else "pending"
            elif i % 3 == 1:
                payment_mode = "wallet"
                payment_status = "paid"
            else:
                payment_mode = "prepaid_online"
                payment_status = "paid" if target_status != "booked" else "pending"

            # Assign rider for post-booking stages
            assigned_rider_id = None
            assigned_at = None
            if target_status != "booked":
                # Uneven distribution to test least-loaded selection
                assigned_rider_id = chennai_rider2.id if i % 2 == 0 else chennai_rider.id
                assigned_at = datetime.datetime.utcnow() - datetime.timedelta(days=random.randint(1, 10))

            # Carrier 3PL AWB for vendor allocated and subsequent lifecycle stages
            carrier_awb = None
            if target_status in ["vendor_allocated", "dispatched", "in_transit", "customs_cleared", "out_for_delivery", "delivered"]:
                if dest["courier"] == "Atlantic":
                    carrier_awb = f"9221380{220 + i}"
                else:
                    carrier_awb = f"{dest['courier'][:3].upper()}{8800000 + i*111}"

            shipment = db.query(Shipment).filter(Shipment.booking_number == awb).first()
            if not shipment:
                shipment = Shipment(
                    tenant_id=1,
                    booking_number=awb,
                    awb_number=awb,
                    carrier_awb=carrier_awb,
                    customer_id=primary_cust.id,
                    sender_name="Jeba Kumar",
                    sender_phone=primary_cust.phone,
                    sender_email=primary_cust.email,
                    sender_address="No. 45 Anna Salai, Guindy",
                    sender_city="Chennai",
                    sender_state="Tamil Nadu",
                    sender_pincode="600032",
                    sender_lat=13.0067,
                    sender_lng=80.2030,
                    receiver_name=f"Overseas Partner {i+1}",
                    receiver_phone="+1 415 555 0199",
                    receiver_email=f"receiver{i+1}@example.com",
                    receiver_address=f"Building {i+10}, Commerce Way",
                    receiver_city=dest["city"],
                    receiver_state=dest["state"],
                    receiver_pincode=dest["pincode"],
                    receiver_country=dest["country"],
                    receiver_lat=40.7128,
                    receiver_lng=-74.0060,
                    actual_weight=weight,
                    chargeable_weight=weight,
                    volumetric_weight=weight * 0.8,
                    boxes_detail=json.dumps([{"length": 25.0, "width": 20.0, "height": 15.0, "actual_weight": weight}]),
                    category="Documents & Commercial Samples",
                    item_description="Export grade samples and paperwork",
                    declared_value=5000.0 + (i * 1000),
                    courier_name=dest["courier"],
                    service_name="Universal Express Linehaul",
                    service_tier="EXPRESS" if (i % 2 == 0) else "ECONOMY",
                    carrier_code=dest["courier"].upper(),
                    recommended_carrier_code=dest["courier"].upper(),
                    recommended_courier_name=dest["courier"],
                    carrier_assignment_status="admin_assigned" if (i % 2 == 0) else "auto_assigned",
                    base_price=1800.0 + (i * 200),
                    gst=324.0 + (i * 36),
                    total_price=2124.0 + (i * 236),
                    currency="INR",
                    status=target_status,
                    payment_mode=payment_mode,
                    payment_status=payment_status,
                    assigned_rider_id=assigned_rider_id,
                    assigned_at=assigned_at,
                    hub_id=1,
                    pickup_date=(datetime.date.today() - datetime.timedelta(days=i)).strftime("%Y-%m-%d"),
                    pickup_slot="10 AM - 1 PM",
                    created_at=datetime.datetime.utcnow() - datetime.timedelta(days=i+1),
                    updated_at=datetime.datetime.utcnow() - datetime.timedelta(hours=i*2),
                )
                db.add(shipment)
                db.flush()
                created_shipments += 1

                if carrier_awb:
                    carrier_code_map = {"Atlantic": "atlantic", "DHL": "dhl", "UPS": "ups", "FedEx": "fedex", "Aramex": "aramex", "DPD": "dpd"}
                    c_code = carrier_code_map.get(dest["courier"], "atlantic")
                    cs = CarrierShipment(
                        shipment_id=shipment.id,
                        carrier_code=c_code,
                        carrier_service=f"{dest['courier']} International Express",
                        carrier_shipment_id=f"CARRIER-SHP-{carrier_awb}",
                        carrier_tracking_number=carrier_awb,
                        idempotency_key=f"SEED-{shipment.id}-{carrier_awb}",
                        status="allocated",
                        label_format="pdf",
                        label_url=f"/api/carriers/shipments/{shipment.id}/label",
                        raw_response=json.dumps({"provider": dest["courier"], "awb": carrier_awb}),
                    )
                    db.add(cs)

                # Tracking Events Timeline
                if target_status == "cancelled":
                    stages_seq = ["booked", "cancelled"]
                elif target_status == "ndr":
                    stages_seq = ["booked", "pickup_assigned", "picked_up", "received_hub", "out_for_delivery", "ndr"]
                elif target_status == "return_to_origin":
                    stages_seq = ["booked", "pickup_assigned", "picked_up", "received_hub", "out_for_delivery", "ndr", "return_to_origin"]
                else:
                    target_idx = STAGES_12.index(target_status)
                    stages_seq = STAGES_12[: target_idx + 1]

                for s_idx, st in enumerate(stages_seq):
                    ev_time = shipment.created_at + datetime.timedelta(hours=s_idx * 4)
                    loc = "Chennai Central Hub" if st in ["picked_up", "received_hub", "weight_verified", "awb_generated"] else (dest["city"] if st in ["customs_cleared", "out_for_delivery", "delivered", "ndr"] else "Origin")
                    ev = TrackingEvent(
                        shipment_id=shipment.id,
                        status=st,
                        title=st.replace("_", " ").title(),
                        source="Operations" if st != "booked" else "Customer Portal",
                        location=loc,
                        description=f"Shipment progressed to {st.replace('_', ' ')} milestone.",
                        timestamp=ev_time,
                    )
                    db.add(ev)

                # POD Record
                if target_status == "delivered":
                    pod = ProofOfDelivery(
                        shipment_id=shipment.id,
                        awb_number=shipment.awb_number,
                        receiver_name=shipment.receiver_name,
                        receiver_relationship="Recipient / Consignee",
                        signature_url="https://res.cloudinary.com/demo/image/upload/sample_signature.png",
                        gps_status="CAPTURED_GPS",
                        latitude=40.7128,
                        longitude=-74.0060,
                        delivered_at=datetime.datetime.utcnow(),
                    )
                    db.add(pod)

                # NDR Record
                if target_status in ["ndr", "return_to_origin"]:
                    ndr = NonDeliveryReport(
                        shipment_id=shipment.id,
                        awb_number=shipment.awb_number,
                        attempt_number=1,
                        reason="customer_unavailable",
                        action_taken="reschedule",
                        rider_remarks="Rider called customer; premises closed.",
                        logged_at=datetime.datetime.utcnow(),
                    )
                    db.add(ndr)

                # Staff Incentive Accrual
                if target_status in ["picked_up", "received_hub", "weight_verified", "delivered"] and assigned_rider_id:
                    inc = StaffIncentive(
                        user_id=assigned_rider_id,
                        shipment_id=shipment.id,
                        role="pickup_executive",
                        event_type="pickup_completed",
                        amount=50.0 + (weight * 5.0),
                        status="accrued" if target_status != "delivered" else "approved",
                        notes="Doorstep pickup commission accrued",
                        created_at=datetime.datetime.utcnow(),
                    )
                    db.add(inc)

        db.commit()
        print(f"   + {created_shipments} Shipments seeded across all lifecycle stages.")

        # 5b. Seed Historical Manifests
        print("\n[5b] Seeding Historical Dispatched Manifests...")
        if db.query(Manifest).count() == 0:
            dispatched_shipments = db.query(Shipment).filter(Shipment.status.in_(["dispatched", "in_transit", "customs_cleared", "out_for_delivery", "delivered"])).all()
            admin_user = db.query(User).filter(User.role == "admin").first()
            admin_id = admin_user.id if admin_user else 1

            if dispatched_shipments:
                m1_shipments = dispatched_shipments[:3]
                m2_shipments = dispatched_shipments[3:6] if len(dispatched_shipments) > 3 else dispatched_shipments

                m1_no = "UNX-MAN-261009/1"
                m1_w = sum(float(s.chargeable_weight or 1.0) for s in m1_shipments)
                m1_amt = sum(float(s.total_price or 2000.0) for s in m1_shipments)
                m1 = Manifest(
                    tenant_id=1,
                    manifest_no=m1_no,
                    carrier_code="Atlantic Courier",
                    hub_id=1,
                    dispatch_date=datetime.datetime.utcnow() - datetime.timedelta(days=1),
                    total_shipments=len(m1_shipments),
                    total_pcs=len(m1_shipments),
                    total_weight=round(m1_w, 3),
                    total_amount=round(m1_amt, 2),
                    status="dispatched",
                    remarks="Bulk linehaul dispatch to Atlantic Courier Gateway Chennai",
                    created_by_id=admin_id,
                    created_at=datetime.datetime.utcnow() - datetime.timedelta(days=1),
                )
                db.add(m1)
                db.flush()
                for s in m1_shipments:
                    db.add(ManifestItem(
                        manifest_id=m1.id,
                        shipment_id=s.id,
                        awb_number=s.awb_number or s.booking_number,
                        carrier_awb=s.carrier_awb,
                        consignee_name=s.receiver_name,
                        destination_country=s.receiver_country,
                        service=s.service_name or s.courier_name,
                        chargeable_weight=float(s.chargeable_weight or 1.0),
                        actual_weight=float(s.actual_weight or 1.0),
                        amount=float(s.total_price or 2000.0),
                    ))

                if m2_shipments:
                    m2_no = "UNX-MAN-261008/1"
                    m2_w = sum(float(s.chargeable_weight or 1.0) for s in m2_shipments)
                    m2_amt = sum(float(s.total_price or 2000.0) for s in m2_shipments)
                    m2 = Manifest(
                        tenant_id=1,
                        manifest_no=m2_no,
                        carrier_code="DHL Express",
                        hub_id=1,
                        dispatch_date=datetime.datetime.utcnow() - datetime.timedelta(days=2),
                        total_shipments=len(m2_shipments),
                        total_pcs=len(m2_shipments),
                        total_weight=round(m2_w, 3),
                        total_amount=round(m2_amt, 2),
                        status="dispatched",
                        remarks="Air Express handover to DHL Express Hub",
                        created_by_id=admin_id,
                        created_at=datetime.datetime.utcnow() - datetime.timedelta(days=2),
                    )
                    db.add(m2)
                    db.flush()
                    for s in m2_shipments:
                        db.add(ManifestItem(
                            manifest_id=m2.id,
                            shipment_id=s.id,
                            awb_number=s.awb_number or s.booking_number,
                            carrier_awb=s.carrier_awb,
                            consignee_name=s.receiver_name,
                            destination_country=s.receiver_country,
                            service=s.service_name or s.courier_name,
                            chargeable_weight=float(s.chargeable_weight or 1.0),
                            actual_weight=float(s.actual_weight or 1.0),
                            amount=float(s.total_price or 2000.0),
                        ))
                db.commit()
                print("   + Historical manifests seeded.")

        # 6. Seed CMS, Blog, Support Tickets & CRM Leads
        print("\n[6] Seeding CMS Content, Blog Posts, CRM Leads & Support...")
        # CMS Page & Section
        if db.query(CmsPage).count() == 0:
            home_page = CmsPage(
                tenant_id=1,
                slug="home",
                title="UniEx Global Logistics",
                meta_description="Premier International Courier & Express Cargo Service from Chennai to 233+ Countries.",
                is_published=True,
            )
            db.add(home_page)
            db.flush()
            hero_sec = CmsSection(
                page_id=home_page.id,
                tenant_id=1,
                section_type="hero",
                sort_order=1,
                is_active=True,
                content_json={
                    "headline": "Direct Chennai to 233 Countries Across the Globe",
                    "subheadline": "Fastest, compliant international courier & freight forwarding with doorstep pickup.",
                    "cta_text": "Calculate Rates & Book",
                    "cta_url": "/book",
                },
            )
            db.add(hero_sec)

        # Blog
        if db.query(BlogPost).count() == 0:
            blog = BlogPost(
                tenant_id=1,
                title="Navigating Customs Clearance: Essential Guidelines for Export from India",
                slug="navigating-customs-clearance-guidelines",
                excerpt="Everything you need to know about KYC, HSN codes, and customs declarations for cross-border freight.",
                content="<p>International courier shipping requires strict compliance with destination customs authorities...</p>",
                author_name="UniEx Logistics Operations Desk",
                category="Logistics Insights",
                tags="customs,export,kyc,freight",
                is_published=True,
                published_at=datetime.datetime.utcnow(),
            )
            db.add(blog)

        # CRM Leads
        if db.query(CRMLead).count() == 0:
            lead = CRMLead(
                tenant_id=1,
                full_name="Vikram Sethi",
                company_name="Sethi Handicrafts Exports",
                email="vikram@sethiexports.com",
                phone="+91 98400 55112",
                city="Chennai",
                preferred_destination_countries="United States, United Kingdom",
                expected_shipment_volume=250.0,
                status="qualified",
                assigned_user_id=staff_map["crm@uniex.in"].id,
                source="Website",
            )
            db.add(lead)

        # Support Tickets
        if db.query(SupportTicket).count() == 0:
            ticket = SupportTicket(
                tenant_id=1,
                ticket_number="TICK-261002-001",
                user_id=primary_cust.id,
                subject="Commercial Invoice Generation Assistance for Express Cargo",
                message="Please assist with customs commercial invoice declaration for shipment AWB-261002-1000.",
                category="customs",
                priority="high",
                status="open",
            )
            db.add(ticket)

        db.commit()
        print("   + CMS, Blog, CRM Leads, and Support Tickets seeded.")

        print("\n" + "=" * 70)
        print("SEEDING COMPLETE — SUMMARY OF ACCOUNTS & PASSWORDS")
        print("=" * 70)
        print("Role             | Email                    | Password")
        print("-" * 70)
        print("Super Admin      | superadmin@uniex.in      | SuperAdmin@2026")
        print("Operations Admin | admin@uniex.in           | Admin@1234")
        print("Operations Staff | ops@uniex.in             | Ops@1234")
        print("Finance Manager  | finance@uniex.in         | Finance@1234")
        print("CRM Executive    | crm@uniex.in             | Crm@1234")
        print("Content Manager  | content@uniex.in         | Content@1234")
        print("Support Agent    | support@uniex.in         | Support@1234")
        print("Hub Manager      | hubmanager@uniex.in      | Hub@123456")
        print("Pickup Exec 1    | pickup1@uniex.in         | admin123456")
        print("Pickup Exec 2    | pickup2@uniex.in         | admin123456")
        print("Delivery Driver  | driver@uniex.in          | Driver@1234")
        print("Customer (Email) | silambamtamizhan@gmail.com | admin123456")
        print("Customer (Email) | jebakumar45@gmail.com    | admin123456")
        print("Customer (OTP)   | +91 9944784251           | 123456 (Trial Simulator)")
        print("=" * 70)

    except Exception as e:
        db.rollback()
        print(f"\n[ERROR] Seeding failed: {e}")
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
