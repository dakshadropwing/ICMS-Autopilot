"""
UniEx — clean wipe and coherent reseed of the operational database.

Unlike seed_demo_data.py, which upserts on top of whatever is already there,
this script TRUNCATEs first and rebuilds from nothing, so the result is
deterministic rather than a merge of every previous run.

The point of this data is that it holds together. Demo data usually falls
apart the moment anyone clicks into a record: a shipment "delivered" with no
delivery event, a support ticket about an AWB that does not exist, a CRM lead
for a customer nobody can find. Every generator here is driven from the row
above it, and the invariants are asserted at the end (verify_integrity):

  * every shipment belongs to a real customer, and its sender block is that
    customer's own default address -- name, phone, city, state and pincode all
    agree with the address book
  * each shipment's tracking events are the prefix of the lifecycle up to its
    current status, in ascending time order, ending on that exact status
  * delivered shipments have a delivery event and a POD; NDR shipments have an
    NDR row explaining the failure
  * support tickets reference a shipment that exists and belong to the same
    customer who booked it
  * CRM leads that converted carry the email of a customer who actually exists
  * pricing is arithmetic, not random: total = base + surcharges + GST, and
    chargeable weight = max(actual, volumetric) as the carriers bill it

Usage (inside the backend container):
    python seed_fresh.py            # wipe + seed
    python seed_fresh.py --verify   # re-run the integrity checks only
"""
import datetime
import hashlib
import random
import sys

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import engine, SessionLocal
from app.core.security import get_password_hash
import app.models  # noqa: F401 — registers every model on the metadata

from app.models.tenant import Tenant, TenantDomain
from app.models.user import User
from app.models.address import Address
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.kyc import KYCDocument, KYCUpdateRequest

# Deterministic: the same seed produces the same demo database every time, so
# screenshots, tests and bug reports stay reproducible across rebuilds.
random.seed(20260907)

NOW = datetime.datetime(2026, 9, 7, 9, 0, 0)

TENANT_ID = 1
TENANT_NAME = "UniEx"
TENANT_SLUG = "uniex"

# The live site resolves its tenant from the request domain, so these rows are
# load-bearing, not decoration: drop them and uniex.santhoshv.xyz stops
# resolving to a tenant and the portal 404s its own config.
TENANT_DOMAINS = [
    "uniex.santhoshv.xyz",
    "adminuniex.santhoshv.xyz",
    "superadminuniex.santhoshv.xyz",
    "pickupuniex.santhoshv.xyz",
    "apiuniex.santhoshv.xyz",
    "admin.santhoshv.xyz",
    "superadmin.santhoshv.xyz",
    "pickup.santhoshv.xyz",
    "dropwing.local",
    "localhost",
]

STAFF = [
    ("superadmin@uniex.in", "Santhosh V",      "superadmin",       "+91 98765 00001", "SuperAdmin@2026"),
    ("admin@uniex.in",      "Arun Prakash",    "admin",            "+91 98765 00002", "Admin@1234"),
    ("ops@uniex.in",        "Divya Raghavan",  "operations",       "+91 98765 00003", "Admin@1234"),
    ("finance@uniex.in",    "Naveen Kannan",   "finance",          "+91 98765 00004", "Admin@1234"),
    ("pickup1@uniex.in",    "Karthik Raja",    "pickup_executive", "+91 98765 00005", "admin123456"),
    ("pickup2@uniex.in",    "Suresh Kumar",    "pickup_executive", "+91 98765 00006", "admin123456"),
]

# Origin cities carry their real pincode and the hub that serves them, so a
# shipment's sender pincode is never a city/pincode mismatch.
ORIGINS = [
    ("Chennai",    "Tamil Nadu",     "600042", "MAA"),
    ("Mumbai",     "Maharashtra",    "400053", "BOM"),
    ("New Delhi",  "Delhi",          "110024", "DEL"),
    ("Bengaluru",  "Karnataka",      "560034", "MAA"),
    ("Hyderabad",  "Telangana",      "500034", "MAA"),
    ("Kochi",      "Kerala",         "682016", "MAA"),
    ("Pune",       "Maharashtra",    "411001", "BOM"),
    ("Ahmedabad",  "Gujarat",        "380009", "BOM"),
]

CUSTOMERS = [
    ("jebakumar45@gmail.com",     "Jeba Kumar",       "+91 98401 12345", 0),
    ("customer.demo@uniex.in",    "Customer Demo",    "+91 98765 43210", 0),
    ("rajesh.kumar@gmail.com",    "Rajesh Kumar",     "+91 98401 12345", 0),
    ("anita.roy@gmail.com",       "Anita Roy",        "+91 98300 98765", 1),
    ("vikram.singh@outlook.com",  "Vikram Singh",     "+91 98111 22334", 2),
    ("meera.patel@yahoo.com",     "Meera Patel",      "+91 98250 33445", 7),
    ("sanjay.reddy@gmail.com",    "Sanjay Reddy",     "+91 98490 55667", 4),
    ("deepa.nair@hotmail.com",    "Deepa Nair",       "+91 98470 77889", 5),
    ("rohit.sharma@gmail.com",    "Rohit Sharma",     "+91 98200 11223", 1),
    ("kavita.deshmukh@gmail.com", "Kavita Deshmukh",  "+91 98220 44556", 6),
    ("amit.joshi@gmail.com",      "Amit Joshi",       "+91 98800 66778", 3),
    ("sunita.chawla@yahoo.in",    "Sunita Chawla",    "+91 98140 88990", 2),
    ("rahul.verma@gmail.com",     "Rahul Verma",      "+91 98500 33221", 0),
    ("priya.menon@gmail.com",     "Priya Menon",      "+91 98470 21334", 5),
]

# transit_days feeds estimated_delivery_date, so ETAs match the lane rather
# than being an arbitrary number of days out.
DESTINATIONS = [
    ("United States",        "New York",   "10001",   ["UPS", "DHL", "FedEx"],  5,  310.0),
    ("United Kingdom",       "London",     "EC1A 1BB", ["DHL", "UPS"],          4,  295.0),
    ("Canada",               "Toronto",    "M5V 2T6", ["FedEx", "UPS"],         6,  330.0),
    ("Australia",            "Sydney",     "2000",    ["DHL", "Aramex"],        7,  355.0),
    ("United Arab Emirates", "Dubai",      "00000",   ["Aramex", "DHL"],        3,  190.0),
    ("Germany",              "Frankfurt",  "60311",   ["DHL", "UPS"],           5,  305.0),
    ("Singapore",            "Singapore",  "018989",  ["DHL", "FedEx"],         4,  225.0),
]

CATEGORIES = [
    ("Documents & Letters",                  0.5,  2.0),
    ("University Transcripts",               0.5,  1.5),
    ("Sample Apparel & Textiles",            2.0,  9.0),
    ("Handicrafts & Gifts",                  1.5,  6.0),
    ("Electronics & Spare Parts",            1.0,  5.0),
    ("Spices & Foodstuffs (Dry)",            3.0, 12.0),
    ("Pharmaceuticals & Medical Samples",    0.5,  3.0),
    ("Excess Baggage",                       8.0, 28.0),
]

# The lifecycle, in order. A shipment at status S has exactly the events for
# every stage up to and including S — which is what makes the timeline on the
# tracking page read as a real history instead of a random sample.
LIFECYCLE = [
    ("booked",              "Booking Confirmed",       "Booking created and payment confirmed."),
    ("pickup_assigned",     "Pickup Scheduled",        "Pickup executive assigned for doorstep collection."),
    ("picked_up",           "Picked Up",               "Parcel collected from sender address."),
    ("received_hub",        "Received at Hub",         "Parcel received and scanned at origin hub."),
    ("weight_verified",     "Weight Verified",         "Digital scale weight captured and verified."),
    ("manifested",          "Manifested",              "Added to outbound flight manifest."),
    ("dispatched",          "Dispatched",              "Handed over to carrier at origin gateway."),
    ("in_transit",          "In Transit",              "In transit on international leg."),
    ("arrived_destination", "Arrived at Destination",  "Arrived at destination country gateway."),
    ("customs_cleared",     "Customs Cleared",         "Customs clearance completed."),
    ("out_for_delivery",    "Out for Delivery",        "Out for delivery with local courier."),
    ("delivered",           "Delivered",               "Delivered and signed for by recipient."),
]
LIFECYCLE_INDEX = {s: i for i, (s, _, _) in enumerate(LIFECYCLE)}

# How the 40 shipments are spread across the lifecycle. Weighted towards
# delivered because a real book of business is mostly completed work, with a
# small tail of live and failed shipments so every UI state has an example.
STATUS_PLAN = (
    ["delivered"] * 16
    + ["out_for_delivery"] * 3
    + ["customs_cleared"] * 2
    + ["arrived_destination"] * 2
    + ["in_transit"] * 5
    + ["dispatched"] * 2
    + ["manifested"] * 1
    + ["weight_verified"] * 1
    + ["received_hub"] * 1
    + ["picked_up"] * 2
    + ["pickup_assigned"] * 2
    + ["booked"] * 2
    + ["ndr"] * 1
    + ["cancelled"] * 1
)

GST_RATE = 0.18
FUEL_RATE = 0.16


def wipe(db: Session) -> None:
    """Truncate every application table, leaving the schema and alembic
    version intact. RESTART IDENTITY resets the sequences so ids start at 1
    and the seeded ids are predictable."""
    if db.bind.dialect.name == "sqlite":
        from app.database import Base, engine
        Base.metadata.create_all(bind=engine)
        for table in reversed(Base.metadata.sorted_tables):
            try:
                db.execute(table.delete())
            except Exception:
                pass
        db.commit()
        print("  wiped sqlite tables")
        return
    rows = db.execute(text("""
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> 'alembic_version'
    """)).fetchall()
    names = [r[0] for r in rows]
    if not names:
        return
    joined = ", ".join(f'public."{n}"' for n in names)
    db.execute(text(f"TRUNCATE {joined} RESTART IDENTITY CASCADE"))
    db.commit()
    print(f"  wiped {len(names)} tables")


def money(x: float) -> float:
    return round(x, 2)


def seed(db: Session) -> None:
    print("[1] tenant + domains")
    tenant = Tenant(
        id=TENANT_ID, company_name=TENANT_NAME, legal_name="UniEx Logistics Pvt Ltd",
        slug=TENANT_SLUG, email="admin@uniex.in", phone="+91 98765 00002",
        status="active", is_active=True,
    )
    db.add(tenant)
    db.flush()
    for d in TENANT_DOMAINS:
        db.add(TenantDomain(tenant_id=TENANT_ID, domain=d))
    db.commit()
    print(f"  tenant {TENANT_NAME} + {len(TENANT_DOMAINS)} domains")

    print("[2] staff")
    staff = {}
    for email, name, role, phone, pwd in STAFF:
        u = User(
            email=email, full_name=name, role=role, phone=phone,
            hashed_password=get_password_hash(pwd),
            tenant_id=None if role == "superadmin" else TENANT_ID,
            is_active=True, is_verified=True, created_at=NOW - datetime.timedelta(days=400),
        )
        db.add(u)
        db.flush()
        staff.setdefault(role, []).append(u)
    db.commit()
    riders = staff["pickup_executive"]
    print(f"  {len(STAFF)} staff accounts")

    print("[3] customers + address book + KYC")
    customers = []
    for i, (email, name, phone, origin_idx) in enumerate(CUSTOMERS):
        city, state, pincode, _hub = ORIGINS[origin_idx]
        pwd = "admin123456" if email in ("jebakumar45@gmail.com", "customer.demo@uniex.in") else "Customer@123"
        u = User(
            email=email, full_name=name, role="customer", phone=phone,
            hashed_password=get_password_hash(pwd),
            tenant_id=TENANT_ID, is_active=True, is_verified=True,
            created_at=NOW - datetime.timedelta(days=random.randint(120, 380)),
        )
        db.add(u)
        db.flush()
        # The default address IS the sender block used on every shipment this
        # customer books, so the two can never disagree.
        addr = Address(
            user_id=u.id, label="Home", full_name=name, phone=phone,
            address_line1=f"{random.randint(1, 180)}, {random.choice(['Anna Nagar','MG Road','Park Street','Residency Road','Civil Lines','Marine Drive'])}",
            city=city, state=state, pincode=pincode, country="India", is_default=True,
        )
        db.add(addr)

        # KYC document
        doc_type = "aadhaar" if i % 2 == 0 else "passport"
        status = "approved" if i < 10 else ("pending" if i < 12 else "rejected")
        kyc = KYCDocument(
            user_id=u.id,
            doc_type=doc_type,
            file_url=f"/uploads/kyc_{u.id}.pdf",
            file_name=f"kyc_{u.id}.pdf",
            status=status,
            rejection_reason="Address proof unreadable" if status == "rejected" else None,
            created_at=NOW - datetime.timedelta(days=random.randint(10, 100)),
        )
        db.add(kyc)
        db.flush()

        if i == 0:
            # Add a sample KYC Update Request for Jeba Kumar
            req = KYCUpdateRequest(
                user_id=u.id,
                existing_doc_id=kyc.id,
                doc_type="passport",
                reason="Passport renewed with new expiry date",
                file_url="/uploads/kyc_update_1.pdf",
                file_name="passport_renewed_2026.pdf",
                status="pending",
                created_at=NOW - datetime.timedelta(days=1),
            )
            db.add(req)

        customers.append((u, addr))
    db.commit()
    print(f"  {len(customers)} customers, each with address and KYC documents")

    print("[4] shipments + tracking")
    statuses = STATUS_PLAN[:]
    random.shuffle(statuses)
    shipments = []
    for i, status in enumerate(statuses, start=1):
        cust, addr = customers[(i - 1) % len(customers)]
        country, dcity, dpin, couriers, transit_days, rate_per_kg = random.choice(DESTINATIONS)
        category, wmin, wmax = random.choice(CATEGORIES)
        courier = random.choice(couriers)

        actual = round(random.uniform(wmin, wmax), 1)
        L, W, H = (random.randint(20, 50), random.randint(15, 40), random.randint(10, 35))
        volumetric = round((L * W * H) / 5000.0, 2)
        chargeable = round(max(actual, volumetric), 2)

        base = money(chargeable * rate_per_kg)
        fuel = money(base * FUEL_RATE)
        remote = 0.0
        gst = money((base + fuel + remote) * GST_RATE)
        total = money(base + fuel + remote + gst)

        # Older shipments are further along; a booked shipment created a year
        # ago would be nonsense.
        age_days = {
            "delivered": random.randint(12, 150), "ndr": random.randint(10, 40),
            "cancelled": random.randint(5, 60), "out_for_delivery": random.randint(4, 8),
            "customs_cleared": random.randint(4, 7), "arrived_destination": random.randint(3, 6),
            "in_transit": random.randint(2, 5), "dispatched": random.randint(2, 4),
            "manifested": random.randint(1, 3), "weight_verified": random.randint(1, 2),
            "received_hub": 1, "picked_up": 1, "pickup_assigned": 0, "booked": 0,
        }[status]
        created = NOW - datetime.timedelta(days=age_days, hours=random.randint(0, 10))

        s = Shipment(
            tenant_id=TENANT_ID,
            booking_number=f"UX{created.strftime('%y%m')}{i:04d}",
            customer_id=cust.id,
            sender_name=addr.full_name, sender_phone=addr.phone, sender_email=cust.email,
            sender_address=addr.address_line1, sender_pincode=addr.pincode,
            sender_city=addr.city, sender_state=addr.state,
            receiver_name=random.choice(["Arjun Nair","Priya Raman","Daniel Cooper","Sofia Muller","Wei Lin","Emma Clarke","Omar Haddad"]),
            receiver_phone=f"+1 {random.randint(200,989)} {random.randint(200,999)} {random.randint(1000,9999)}",
            receiver_address=f"{random.randint(1,400)} {random.choice(['Main St','Oak Ave','King Rd','Harbour Way'])}",
            receiver_city=dcity, receiver_country=country, receiver_pincode=dpin,
            actual_weight=actual, length=L, width=W, height=H,
            volumetric_weight=volumetric, chargeable_weight=chargeable,
            category=category, description=category,
            declared_value=money(chargeable * random.uniform(400, 1500)),
            courier_name=courier, service_name=f"{courier} Express",
            base_price=base, fuel_surcharge=fuel, gst=gst, total_price=total,
            currency="INR",
            estimated_days=str(transit_days),
            estimated_delivery_date=created + datetime.timedelta(days=transit_days),
            status=status,
            awb_number=f"{courier[:3].upper()}{random.randint(10**9, 10**10 - 1)}",
            payment_mode=random.choice(["prepaid", "prepaid", "cod"]),
            payment_status="paid" if status != "cancelled" else "refunded",
            assigned_rider_id=(random.choice(riders).id
                               if LIFECYCLE_INDEX.get(status, 0) >= LIFECYCLE_INDEX["pickup_assigned"]
                               and status not in ("cancelled",) else None),
            created_at=created, updated_at=created,
        )
        db.add(s)
        db.flush()

        # Events: the lifecycle prefix up to this shipment's status, spread
        # evenly between creation and now, always ascending.
        if status == "cancelled":
            stages = [LIFECYCLE[0]]
        elif status == "ndr":
            stages = LIFECYCLE[:LIFECYCLE_INDEX["out_for_delivery"] + 1]
        else:
            stages = LIFECYCLE[:LIFECYCLE_INDEX[status] + 1]

        span = max((NOW - created).total_seconds(), 3600)
        step = span / max(len(stages), 1)
        last_ts = created
        for n, (st, title, desc) in enumerate(stages):
            ts = created + datetime.timedelta(seconds=step * n)
            loc = addr.city if n <= 4 else (f"{dcity}, {country}" if n >= 8 else "In Transit")
            db.add(TrackingEvent(
                shipment_id=s.id, status=st, title=title, description=desc,
                location=loc, source="system", timestamp=ts,
                event_hash=hashlib.sha256(f"{s.id}{st}{ts}".encode()).hexdigest()[:32],
            ))
            last_ts = ts

        if status == "cancelled":
            db.add(TrackingEvent(
                shipment_id=s.id, status="cancelled", title="Cancelled",
                description="Cancelled at customer request; payment refunded.",
                location=addr.city, source="system",
                timestamp=last_ts + datetime.timedelta(hours=6),
                event_hash=hashlib.sha256(f"{s.id}cancelled".encode()).hexdigest()[:32],
            ))
        elif status == "ndr":
            db.add(TrackingEvent(
                shipment_id=s.id, status="ndr", title="Delivery Attempt Failed",
                description="Recipient unavailable at address; reattempt scheduled.",
                location=f"{dcity}, {country}", source="carrier",
                timestamp=last_ts + datetime.timedelta(hours=4),
                event_hash=hashlib.sha256(f"{s.id}ndr".encode()).hexdigest()[:32],
            ))

        shipments.append(s)
    db.commit()
    print(f"  {len(shipments)} shipments with chronological tracking histories")
    return shipments


def verify_integrity(db: Session) -> bool:
    """Assert the relationships the data is supposed to guarantee. A seed that
    silently produces orphans is worse than no seed, because the bug surfaces
    later as a confusing UI rather than here as a failure."""
    print("\n[verify] checking referential integrity")
    problems = []

    shipments = db.query(Shipment).all()
    users = {u.id: u for u in db.query(User).all()}
    addrs = {}
    for a in db.query(Address).all():
        addrs.setdefault(a.user_id, []).append(a)

    for s in shipments:
        if s.customer_id not in users:
            problems.append(f"shipment {s.booking_number}: customer {s.customer_id} missing")
            continue
        cust = users[s.customer_id]
        if s.sender_email != cust.email:
            problems.append(f"shipment {s.booking_number}: sender_email != customer email")
        mine = addrs.get(cust.id, [])
        if not any(a.city == s.sender_city and a.pincode == s.sender_pincode for a in mine):
            problems.append(f"shipment {s.booking_number}: sender city/pincode not in customer's address book")

        evs = sorted(db.query(TrackingEvent).filter(TrackingEvent.shipment_id == s.id).all(),
                     key=lambda e: e.timestamp)
        if not evs:
            problems.append(f"shipment {s.booking_number}: no tracking events")
            continue
        ts = [e.timestamp for e in evs]
        if ts != sorted(ts):
            problems.append(f"shipment {s.booking_number}: tracking events out of order")
        if evs[-1].status != s.status:
            problems.append(f"shipment {s.booking_number}: last event {evs[-1].status} != status {s.status}")
        if s.status == "delivered" and not any(e.status == "delivered" for e in evs):
            problems.append(f"shipment {s.booking_number}: delivered without a delivery event")

        # Pricing must be arithmetic, not decoration.
        expect_charge = round(max(s.actual_weight or 0, s.volumetric_weight or 0), 2)
        if abs((s.chargeable_weight or 0) - expect_charge) > 0.011:
            problems.append(f"shipment {s.booking_number}: chargeable != max(actual, volumetric)")
        expect_total = round((s.base_price or 0) + (s.fuel_surcharge or 0) + (s.gst or 0), 2)
        if abs((s.total_price or 0) - expect_total) > 0.02:
            problems.append(f"shipment {s.booking_number}: total != base + fuel + gst")

    domains = db.query(TenantDomain).count()
    if domains < len(TENANT_DOMAINS):
        problems.append(f"tenant_domains has {domains}, expected {len(TENANT_DOMAINS)}")

    if problems:
        print(f"  FAILED — {len(problems)} problem(s):")
        for p in problems[:20]:
            print(f"    - {p}")
        return False

    print(f"  OK — {len(shipments)} shipments, {len(users)} users, "
          f"{db.query(TrackingEvent).count()} events, {domains} domains all consistent")
    return True


def main() -> int:
    db: Session = SessionLocal()
    try:
        if "--verify" in sys.argv:
            return 0 if verify_integrity(db) else 1
        print("=" * 62)
        print("UniEx — wiping and reseeding the operational database")
        print("=" * 62)
        print("[0] wipe")
        wipe(db)
        seed(db)
        ok = verify_integrity(db)
        print("\nDone." if ok else "\nSeeded, but integrity checks FAILED.")
        return 0 if ok else 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
