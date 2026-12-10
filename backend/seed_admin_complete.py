"""Additive, idempotent seeder populating every Admin Portal module in ICMS-AUTOPILOT.

Populates realistic, relationally consistent operational, finance, CRM, KYC, support,
pricing, hub, manifest, vendor billing, marketing, retention, and SaaS billing data
anchored to existing tenants, staff, customers, delivery partners, and shipments.

Never wipes existing user/shipment/order data. Safe to re-run at any time.

Usage:
    cd backend && python3 seed_admin_complete.py
"""
import datetime
import hashlib
import json
from collections import defaultdict
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.database import SessionLocal
from app.models.tenant import Tenant, Plan, TenantSubscription, TenantBranding
from app.models.user import User
from app.models.shipment import Shipment
from app.models.hub import Hub
from app.models.manifest import Manifest, ManifestItem
from app.models.payment import Payment
from app.models.wallet import WalletAccount, WalletTransaction
from app.models.cash import CashTransaction, Exception_
from app.models.vendor_bill import VendorBill, VendorBillPayment
from app.models.shipment_balance_payment import ShipmentBalancePayment
from app.models.package_category import PackageCategory
from app.models.pricing_rule import CountryRateOverride, CustomerPricingRule
from app.models.delivery_partner import PartnerZoneRule
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.crm import CRMLead, CRMFollowUp, CRMTask, CRMQuotation
from app.models.quotation_followup import QuotationFollowupAttempt
from app.models.lead import Lead
from app.models.quotation import Quotation
from app.models.claim import Claim
from app.models.delivery import ProofOfDelivery, NonDeliveryReport
from app.models.shipment_assignment_alert import ShipmentAssignmentAlert
from app.models.shipment_document import ShipmentDocument
from app.models.rider_application import RiderApplication
from app.models.incentive import StaffIncentive
from app.models.carrier import CarrierShipment, CarrierIntegrationConfig
from app.models.carrier_performance import CarrierPerformanceSnapshot
from app.models.kyc import KYCDocument, KYCUpdateRequest
from app.models.support import SupportTicket, SupportTicketReply
from app.models.live_support import SupportConversation, SupportMessage
from app.models.marketing_campaign import MarketingCampaign, MarketingCampaignRecipient
from app.models.marketing_consent import MarketingConsent
from app.models.retention import RetentionSettings, RetentionAssessment
from app.models.coupon import Coupon, CouponApproval, CouponRedemption
from app.models.blog import BlogPost
from app.models.billing_invoice import BillingInvoice
from app.models.tenant_settings import TenantSetting, UserSetting
from app.models.user_security_preferences import UserSecurityPreferences
from app.models.legal_consent import UserPolicyConsent
from app.models.api_key import ApiKey
from app.models.webhook import WebhookSubscription, WebhookDeliveryLog
from app.models.announcement import SystemAnnouncement
from app.models.admin_ai import AdminAIWorkSession, AdminAIWorkTaskState, AdminAIPendingAction


def _now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


def _today() -> datetime.date:
    return datetime.date.today()


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def seed_plans_billing_and_settings(db: Session, tenant: Tenant, admin: User, all_staff: list[User]) -> None:
    if db.query(Plan).count() == 0:
        plans_data = [
            Plan(
                name="Starter Courier",
                code="starter",
                price_monthly=4999.0,
                price_annual=49990.0,
                max_users=10,
                max_shipments_per_month=500,
                max_customers=500,
                features=json.dumps({"ai_copilot": False, "custom_domain": False, "api_access": False}),
                is_active=True,
            ),
            Plan(
                name="Growth Logistics",
                code="growth",
                price_monthly=14999.0,
                price_annual=149990.0,
                max_users=50,
                max_shipments_per_month=3000,
                max_customers=5000,
                features=json.dumps({"ai_copilot": True, "custom_domain": True, "api_access": True}),
                is_active=True,
            ),
            Plan(
                name="Enterprise Autopilot",
                code="enterprise",
                price_monthly=34999.0,
                price_annual=349990.0,
                max_users=250,
                max_shipments_per_month=25000,
                max_customers=50000,
                features=json.dumps({"ai_copilot": True, "ai_agent": True, "custom_domain": True, "api_access": True, "multi_hub": True}),
                is_active=True,
            ),
        ]
        db.add_all(plans_data)
        db.flush()

    enterprise = db.query(Plan).filter(Plan.code == "enterprise").first() or db.query(Plan).first()
    if enterprise and not tenant.plan_id:
        tenant.plan_id = enterprise.id
        db.flush()

    sub = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == tenant.id).first()
    if not sub and enterprise:
        sub = TenantSubscription(
            tenant_id=tenant.id,
            plan_id=enterprise.id,
            status="active",
            billing_cycle="monthly",
            duration_months=12,
            amount=enterprise.price_monthly,
            currency="INR",
            start_date=_now() - datetime.timedelta(days=75),
            renewal_date=_now() + datetime.timedelta(days=20),
            gateway="razorpay",
            auto_renew=True,
        )
        db.add(sub)
        db.flush()

    if sub and db.query(BillingInvoice).filter(BillingInvoice.tenant_id == tenant.id).count() == 0:
        for idx, (days_ago, status) in enumerate([(62, "paid"), (31, "paid"), (1, "paid")], start=1):
            d = (_now() - datetime.timedelta(days=days_ago)).date()
            subtotal = round(enterprise.price_monthly / 1.18, 2)
            cgst = round(subtotal * 0.09, 2)
            sgst = round(subtotal * 0.09, 2)
            db.add(BillingInvoice(
                tenant_id=tenant.id,
                subscription_id=sub.id,
                invoice_number=f"INV-SAAS-2026-{9 + idx:02d}",
                invoice_date=d,
                period_start=_now() - datetime.timedelta(days=days_ago),
                period_end=_now() - datetime.timedelta(days=max(0, days_ago - 30)),
                subtotal=subtotal,
                tax_rate=18.0,
                cgst_amount=cgst,
                sgst_amount=sgst,
                igst_amount=0.0,
                total_amount=round(subtotal + cgst + sgst, 2),
                currency="INR",
                status=status,
                gateway="razorpay",
                gateway_payment_id=f"pay_saas_seed_{idx:03d}",
                hsn_sac_code="998314",
                company_name="UniEx International Express Pvt Ltd",
                company_gstin="33AABCU9603R1ZM",
                billing_address="18/2 Greams Road, Thousand Lights, Chennai, Tamil Nadu 600006",
            ))

    if not db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant.id).first():
        db.add(TenantBranding(
            tenant_id=tenant.id,
            primary_color="#166534",
            secondary_color="#0f172a",
            white_label_portal_name="ICMS-AUTOPILOT",
        ))

    if db.query(TenantSetting).filter(TenantSetting.tenant_id == tenant.id).count() == 0:
        for k, v in [
            ("company_name", "UniEx International Express"),
            ("company_gstin", "33AABCU9603R1ZM"),
            ("invoice_prefix", "UNX-INV"),
            ("default_currency", "INR"),
            ("support_phone", "+91 98765 00002"),
            ("support_email", "admin@uniex.in"),
            ("auto_assign_hub", "true"),
        ]:
            db.add(TenantSetting(
                tenant_id=tenant.id,
                key=k,
                value=v,
                updated_by_email=admin.email,
            ))

    if db.query(UserSetting).count() == 0:
        db.add(UserSetting(user_id=admin.id, key="dashboard_default_range", value="30d"))
        db.add(UserSetting(user_id=admin.id, key="compact_tables", value="false"))

    if db.query(UserSecurityPreferences).count() == 0:
        for staff in all_staff:
            db.add(UserSecurityPreferences(
                user_id=staff.id,
                session_timeout_minutes=480,
                suspicious_login_alerts=True,
                single_device_enforcement=False,
                strict_ip_check=False,
            ))

    if db.query(UserPolicyConsent).count() == 0:
        for staff in all_staff:
            db.add(UserPolicyConsent(
                user_id=staff.id,
                document_type="terms_of_service",
                version="2026.1",
                ip_address="127.0.0.1",
            ))

    if db.query(SystemAnnouncement).count() == 0:
        db.add_all([
            SystemAnnouncement(
                title="Peak Season International Linehaul Cutoffs",
                message="MAA, BOM, and DEL Gateway manifests dispatch at 20:30 IST daily through December.",
                severity="info",
                target_tenant_id=tenant.id,
                is_active=True,
                is_dismissible=True,
                link_url="/manifest/",
                link_label="Open Manifests",
                created_by=admin.email,
            ),
            SystemAnnouncement(
                title="KYC Compliance Verification Active",
                message="All corporate parcel exports above INR 15,000 require verified Aadhaar/PAN or IEC.",
                severity="warning",
                target_tenant_id=tenant.id,
                target_role="admin",
                is_active=True,
                is_dismissible=True,
                link_url="/kyc/",
                link_label="Review KYC Queue",
                created_by=admin.email,
            ),
        ])

    if db.query(ApiKey).filter(ApiKey.tenant_id == tenant.id).count() == 0:
        db.add(ApiKey(
            tenant_id=tenant.id,
            user_id=admin.id,
            name="ERP Dispatch Read-Only Integration",
            key_prefix="unx_dev_",
            hashed_key=_sha256("seed-non-secret-placeholder-key"),
            scopes=["shipments:read", "tracking:read"],
            is_active=True,
            expires_at=_now() + datetime.timedelta(days=180),
        ))

    if db.query(WebhookSubscription).filter(WebhookSubscription.tenant_id == tenant.id).count() == 0:
        sub_wh = WebhookSubscription(
            tenant_id=tenant.id,
            url="https://hooks.example.com/uniex/shipment-events",
            secret=_sha256("seed-webhook-placeholder"),
            description="Warehouse ERP milestone webhook",
            events=["shipment.booked", "shipment.in_transit", "shipment.delivered"],
            is_active=True,
            last_delivery_at=_now() - datetime.timedelta(hours=2),
        )
        db.add(sub_wh)
        db.flush()
        db.add(WebhookDeliveryLog(
            tenant_id=tenant.id,
            subscription_id=sub_wh.id,
            event_type="shipment.delivered",
            payload={"awb": "UNX100001", "status": "delivered"},
            response_status_code=200,
            response_body="ok",
            execution_duration_ms=142,
            status="delivered",
            attempt_number=1,
        ))


def seed_hubs_and_assignments(
    db: Session, tenant: Tenant, admin: User, ops: User, pickups: list[User], shipments: list[Shipment]
) -> dict[str, Hub]:
    hub_specs = [
        ("Chennai Gateway Hub", "MAA", "42 GST Road, Guindy Industrial Estate", "Chennai", "Tamil Nadu", "600032", "+91 44 4201 8800", "600001-600130", 350, 13.0068, 80.2206),
        ("Mumbai Air Cargo Hub", "BOM", "Unit 14, Andheri Air Cargo Complex, Sahar", "Mumbai", "Maharashtra", "400099", "+91 22 4890 1120", "400001-400105,411001-411060", 320, 19.0974, 72.8745),
        ("Bengaluru Export Center", "BLR", "Plot 28, Peenya 2nd Stage", "Bengaluru", "Karnataka", "560058", "+91 80 4123 7740", "560001-560110", 240, 13.0285, 77.5197),
        ("Delhi IGI Cargo Hub", "DEL", "Block C, Mahipalpur Extension", "New Delhi", "Delhi", "110037", "+91 11 4560 9900", "110001-110097", 280, 28.5482, 77.1203),
        ("Hyderabad Express Hub", "HYD", "5-9-112, Begumpet Air Cargo Park", "Hyderabad", "Telangana", "500016", "+91 40 4321 5510", "500001-500095", 190, 17.4448, 78.4664),
    ]
    hubs_by_code: dict[str, Hub] = {}
    for name, code, addr, city, state, pin, phone, serv, cap, lat, lng in hub_specs:
        hub = db.query(Hub).filter(Hub.tenant_id == tenant.id, Hub.code == code).first()
        if not hub:
            hub = Hub(
                tenant_id=tenant.id,
                name=name,
                code=code,
                address=addr,
                city=city,
                state=state,
                pincode=pin,
                phone=phone,
                serviceable_pincodes=serv,
                daily_capacity=cap,
                operating_hours="07:00 - 22:00 IST",
                latitude=lat,
                longitude=lng,
                dispatch_mode="automated",
                is_active=True,
            )
            db.add(hub)
            db.flush()
        hubs_by_code[code] = hub

    city_to_hub = {
        "Chennai": "MAA",
        "Kochi": "MAA",
        "Mumbai": "BOM",
        "Pune": "BOM",
        "Ahmedabad": "BOM",
        "Goa": "BOM",
        "Bengaluru": "BLR",
        "New Delhi": "DEL",
        "Hyderabad": "HYD",
    }
    hub_codes_cycle = ["MAA", "BOM", "BLR", "DEL", "HYD"]
    for idx, p in enumerate(pickups):
        if p.hub_id is None:
            p.hub_id = hubs_by_code[hub_codes_cycle[idx % len(hub_codes_cycle)]].id
    for idx, s in enumerate(shipments):
        if s.hub_id is None:
            hcode = city_to_hub.get(s.sender_city or "", "MAA")
            s.hub_id = hubs_by_code[hcode].id
        if s.assigned_rider_id is None and s.status != "booked" and pickups:
            s.assigned_rider_id = pickups[idx % len(pickups)].id
    db.flush()

    if db.query(RiderApplication).count() == 0 and pickups:
        db.add_all([
            RiderApplication(
                user_id=pickups[0].id,
                full_name=pickups[0].full_name,
                email=pickups[0].email,
                phone=pickups[0].phone or "+91 98765 00005",
                city="Chennai",
                hub_id=hubs_by_code["MAA"].id,
                vehicle_type="Two-Wheeler Cargo EV",
                vehicle_number="TN09CZ4421",
                licence_number="TN0920210045123",
                emergency_contact_name="Raja Subramanian",
                emergency_contact_phone="+91 98401 99110",
                status="approved",
                reviewed_by_id=ops.id,
                reviewed_at=_now() - datetime.timedelta(days=20),
            ),
            RiderApplication(
                user_id=pickups[-1].id,
                full_name=pickups[-1].full_name,
                email=pickups[-1].email,
                phone=pickups[-1].phone or "+91 98765 00006",
                city="Mumbai",
                hub_id=hubs_by_code["BOM"].id,
                vehicle_type="Compact Cargo Van",
                vehicle_number="MH02DN7821",
                licence_number="MH0220200088192",
                emergency_contact_name="Lakshmi Kumar",
                emergency_contact_phone="+91 98200 77441",
                status="pending",
            ),
        ])

    if db.query(StaffIncentive).count() == 0 and pickups:
        delivered = [s for s in shipments if s.status == "delivered"][:8]
        for idx, s in enumerate(delivered):
            exec_u = pickups[idx % len(pickups)]
            is_paid = idx < 5
            db.add(StaffIncentive(
                user_id=exec_u.id,
                shipment_id=s.id,
                role="pickup_executive",
                event_type="pickup_sla_bonus" if idx % 2 == 0 else "on_time_handover",
                amount=120.0 if idx % 2 == 0 else 85.0,
                status="paid" if is_paid else "approved",
                notes=f"SLA bonus for {s.booking_number}",
                paid_at=_now() - datetime.timedelta(days=2) if is_paid else None,
            ))

    if db.query(ShipmentAssignmentAlert).filter(ShipmentAssignmentAlert.tenant_id == tenant.id).count() == 0:
        unassigned = [s for s in shipments if s.assigned_rider_id is None][:2]
        for s in unassigned:
            db.add(ShipmentAssignmentAlert(
                tenant_id=tenant.id,
                shipment_id=s.id,
                reason="High-priority pickup window approaching without executive assignment",
                source="dispatch_monitor",
                delivery_status="pending_review",
                attempts=1,
                recipient_count=1,
                last_attempt_at=_now() - datetime.timedelta(minutes=25),
            ))
    return hubs_by_code


def seed_manifests(db: Session, tenant: Tenant, ops: User, hubs_by_code: dict[str, Hub], shipments: list[Shipment]) -> list[Manifest]:
    if db.query(Manifest).filter(Manifest.tenant_id == tenant.id).count() > 0:
        return db.query(Manifest).filter(Manifest.tenant_id == tenant.id).all()

    hub_id_to_code = {h.id: c for c, h in hubs_by_code.items()}
    eligible = [
        s for s in shipments
        if s.status in {"manifested", "dispatched", "in_transit", "customs_cleared", "arrived_destination", "out_for_delivery", "delivered"}
        and (s.courier_name or "").upper() in {"DHL", "UPS", "ARAMEX", "FEDEX"}
    ]
    groups: dict[tuple[int, str], list[Shipment]] = defaultdict(list)
    for s in eligible:
        groups[(s.hub_id or hubs_by_code["MAA"].id, (s.courier_name or "DHL").upper())].append(s)

    manifests: list[Manifest] = []
    idx = 0
    for (hub_id, carrier), grp in list(groups.items())[:5]:
        idx += 1
        hcode = hub_id_to_code.get(hub_id, "MAA")
        m_no = f"MAN-{hcode}-{carrier}-202612{idx:02d}"
        st = "DISPATCHED" if any(s.status in {"dispatched", "in_transit"} for s in grp) else ("CLOSED" if all(s.status == "delivered" for s in grp) else "OPEN")
        m = Manifest(
            tenant_id=tenant.id,
            manifest_no=m_no,
            carrier_code=carrier,
            hub_id=hub_id,
            dispatch_date=_now() - datetime.timedelta(days=idx),
            total_shipments=len(grp),
            total_pcs=sum(getattr(s, "num_packages", 1) or 1 for s in grp),
            total_weight=round(sum(float(s.chargeable_weight or s.actual_weight or 1.0) for s in grp), 2),
            total_amount=round(sum(float(s.total_price or 0.0) for s in grp), 2),
            status=st,
            remarks=f"Daily international export bag for {carrier} ex-{hcode}",
            created_by_id=ops.id,
        )
        db.add(m)
        db.flush()
        for s in grp:
            db.add(ManifestItem(
                manifest_id=m.id,
                shipment_id=s.id,
                awb_number=s.awb_number or s.booking_number,
                carrier_awb=f"{carrier[:3]}{s.id:07d}",
                consignee_name=s.receiver_name or "Consignee",
                destination_country=s.receiver_country,
                service=s.service_name or "Express Priority",
                chargeable_weight=float(s.chargeable_weight or s.actual_weight or 1.0),
                actual_weight=float(s.actual_weight or 1.0),
                amount=float(s.total_price or 0.0),
            ))
        manifests.append(m)
    db.flush()
    return manifests


def seed_pricing_categories_and_lanes(db: Session, tenant: Tenant, customers: list[User]) -> None:
    if db.query(PackageCategory).filter(PackageCategory.tenant_id == tenant.id).count() == 0:
        cats = [
            ("Document & Parcels", "Documents & Correspondence", "Non-commercial university transcripts, passports & legal papers", False, False),
            ("General Cargo", "General Parcel Goods", "Standard personal effects, gifts & household goods", False, False),
            ("Apparel & Textiles", "Apparel & Garments", "Cotton wear, ethnic clothing, shoes & fabrics", False, False),
            ("Electronics & Spares", "Electronics & Gadgets", "Consumer electronics, accessories & spare parts (<100Wh battery)", False, True),
            ("Pharmaceuticals & Medicine", "Medicines & Healthcare", "Personal prescription medicines up to 90 days supply with RX", True, False),
            ("Food & Groceries", "Packaged Food & Spices", "Commercially sealed snacks, spices & dry groceries", False, False),
            ("Artificial Jewellery", "Fashion & Handicrafts", "Non-precious imitation jewellery & handicrafts", False, False),
        ]
        for code, label, desc, is_med, is_elec in cats:
            db.add(PackageCategory(
                tenant_id=tenant.id,
                code=code,
                label=label,
                description=desc,
                is_med=is_med,
                is_elec=is_elec,
                is_active=True,
            ))

    if db.query(CountryRateOverride).count() == 0:
        overrides = [
            ("United States", 1250.0, 1650.0, "3-5 Business Days"),
            ("United Kingdom", 1120.0, 1450.0, "3-5 Business Days"),
            ("United Arab Emirates", 740.0, 980.0, "2-4 Business Days"),
            ("Singapore", 790.0, 1050.0, "2-4 Business Days"),
            ("Germany", 1180.0, 1520.0, "3-6 Business Days"),
            ("Australia", 1290.0, 1690.0, "4-6 Business Days"),
        ]
        for cname, per_kg, doc_rate, eta in overrides:
            db.add(CountryRateOverride(
                tenant_id=tenant.id,
                country_name=cname,
                per_kg_rate=per_kg,
                documents_base_rate=doc_rate,
                estimated_days=eta,
                is_active=True,
            ))

    if db.query(PartnerZoneRule).count() == 0:
        rules = [
            ("DHL", "12", 0.0, 0.0, 1200.0, 28.0, 150.0, 65.0),
            ("DHL", "7", 0.0, 0.0, 1000.0, 26.0, 120.0, 55.0),
            ("ATLANTIC", "USA_GROUND", 0.0, 0.0, 950.0, 24.0, 100.0, 45.0),
            ("UPS", "12", 2.0, 0.0, 1100.0, 25.0, 140.0, 50.0),
            ("ARAMEX", "7", 0.0, 0.0, 900.0, 24.0, 100.0, 40.0),
        ]
        for pcode, z, psur, kgsur, minc, mpct, mflat, mkg in rules:
            db.add(PartnerZoneRule(
                partner_code=pcode,
                zone=z,
                percentage_surcharge=psur,
                per_kg_surcharge=kgsur,
                min_cost=minc,
                margin_percentage=mpct,
                margin_flat_inr=mflat,
                margin_per_kg_inr=mkg,
            ))

    if db.query(CustomerPricingRule).count() == 0 and customers:
        for cust, pcode, disc in [(customers[0], "DHL", 8.0), (customers[1], "UPS", 5.0)]:
            db.add(CustomerPricingRule(
                customer_id=cust.id,
                tenant_id=tenant.id,
                partner_code=pcode,
                margin_override_percentage=22.0,
                discount_percentage=disc,
            ))

    if db.query(DestinationLane).count() == 0:
        lanes = [
            ("US-EXP", "North America Express Lane", "DHL", "Express Priority", "3-5 Business Days", "Z-NA", ["United States", "Canada"], [(1.0, 1850.0), (5.0, 1240.0), (20.0, 960.0)]),
            ("UK-EU", "UK & Western Europe Priority", "UPS", "UPS Express Saver", "3-5 Business Days", "Z-EU", ["United Kingdom", "Germany", "France"], [(1.0, 1620.0), (5.0, 1090.0), (20.0, 880.0)]),
            ("GCC-EXP", "Middle East Express Corridor", "Aramex", "Aramex Priority Express", "2-4 Business Days", "Z-GCC", ["United Arab Emirates", "Saudi Arabia", "Qatar"], [(1.0, 1050.0), (5.0, 720.0), (20.0, 560.0)]),
            ("APAC-EXP", "Asia-Pacific Express", "DHL", "DHL Express Worldwide", "2-4 Business Days", "Z-APAC", ["Singapore", "Australia", "Malaysia"], [(1.0, 1180.0), (5.0, 840.0), (20.0, 680.0)]),
        ]
        for lcode, lname, carrier, svc, eta, dz, countries, slabs in lanes:
            db.add(DestinationLane(code=lcode, name=lname, carrier=carrier, service_name=svc, transit_days=eta, default_zone=dz, is_active=True))
            for cname in countries:
                db.add(LaneCountry(country_name=cname, lane_code=lcode))
            for w, r in slabs:
                db.add(LaneRate(lane_code=lcode, zone=dz, upto_weight_kg=w, rate_per_kg=r, source="admin_seed", is_active=True))


def seed_finance_ledgers(
    db: Session,
    tenant: Tenant,
    finance: User,
    pickups: list[User],
    customers: list[User],
    shipments: list[Shipment],
    hubs_by_code: dict[str, Hub],
    manifests: list[Manifest],
) -> None:
    if db.query(Payment).count() == 0:
        methods = ["razorpay_upi", "razorpay_card", "netbanking", "wallet"]
        for idx, s in enumerate(shipments):
            if s.payment_status in ("paid", "refunded"):
                db.add(Payment(
                    payment_reference=f"PAY-UNX-{s.id:05d}",
                    shipment_id=s.id,
                    booking_number=s.booking_number,
                    transaction_id=s.payment_id or f"pay_rzp_{s.id:06d}",
                    amount=round(float(s.total_price or 0.0), 2),
                    currency="INR",
                    payment_method=methods[idx % len(methods)],
                    gateway="razorpay",
                    status="refunded" if s.payment_status == "refunded" else "captured",
                    notes="Settled during booking checkout",
                    created_at=s.created_at or _now(),
                ))

    if db.query(WalletTransaction).count() == 0:
        wallets = db.query(WalletAccount).all()
        for idx, w in enumerate(wallets[:4]):
            credit_amt = [5000.0, 10000.0, 2500.0, 4000.0][idx]
            debit_amt = [1500.0, 1750.0, 1300.0, 800.0][idx]
            w.balance = round(credit_amt - debit_amt, 2)
            db.add(WalletTransaction(
                wallet_id=w.id,
                user_id=w.user_id,
                amount=credit_amt,
                transaction_type="credit",
                reference_id=f"TOPUP-2026-{idx + 101}",
                description="Prepaid wallet top-up via UPI",
                balance_after=credit_amt,
                created_at=_now() - datetime.timedelta(days=12 - idx),
            ))
            db.add(WalletTransaction(
                wallet_id=w.id,
                user_id=w.user_id,
                amount=-debit_amt,
                transaction_type="debit",
                reference_id=f"SHIP-DEBIT-{idx + 101}",
                description="Applied toward international freight booking",
                balance_after=w.balance,
                created_at=_now() - datetime.timedelta(days=5 - idx),
            ))

    if db.query(CashTransaction).count() == 0 and pickups:
        for idx, s in enumerate(shipments[:4]):
            is_reconciled = idx < 2
            is_handed = idx < 3
            db.add(CashTransaction(
                transaction_ref=f"CASH-UNX-{202601 + idx}",
                shipment_id=s.id,
                booking_number=s.booking_number,
                awb_number=s.awb_number or s.booking_number,
                customer_id=s.customer_id,
                collector_id=pickups[idx % len(pickups)].id,
                amount=round(float(s.total_price or 1850.0), 2),
                branch=s.sender_city or "Chennai",
                receipt_number=f"RCPT-{8801 + idx}",
                remarks="Doorstep cash pickup collection",
                is_otp_verified=True,
                collected_at=_now() - datetime.timedelta(days=4 - idx),
                is_handed_over=is_handed,
                handed_over_at=_now() - datetime.timedelta(days=3 - idx) if is_handed else None,
                handed_over_to_id=finance.id if is_handed else None,
                is_reconciled=is_reconciled,
                reconciled_at=_now() - datetime.timedelta(days=2) if is_reconciled else None,
                reconciled_by_id=finance.id if is_reconciled else None,
                reconciliation_date=_today() - datetime.timedelta(days=2) if is_reconciled else None,
            ))

    if db.query(ShipmentBalancePayment).count() == 0:
        wv = [s for s in shipments if s.status in ("weight_verified", "manifested")][:2]
        for idx, s in enumerate(wv):
            db.add(ShipmentBalancePayment(
                shipment_id=s.id,
                amount=480.0 + idx * 170.0,
                method="upi" if idx == 0 else "wallet",
                status="paid",
                notes="Volumetric weight audit difference settled before dispatch",
                recorded_by_user_id=finance.id,
                paid_at=_now() - datetime.timedelta(days=1),
            ))

    if db.query(VendorBill).filter(VendorBill.tenant_id == tenant.id).count() == 0:
        bill_specs = [
            ("DHL", "DHL Express Worldwide", "DHL-INV-2026-1142", 84500.0, 84500.0, "paid", -20, -5),
            ("UPS", "UPS Express Saver", "UPS-BL-2026-0891", 62400.0, 35000.0, "partially_paid", -14, 16),
            ("ARAMEX", "Aramex Priority Express", "ARX-2026-5520", 41200.0, 0.0, "unpaid", -8, 22),
            ("FEDEX", "FedEx International Priority", "FDX-2026-3309", 53800.0, 0.0, "overdue", -38, -8),
            ("ATLANTIC", "Atlantic Courier", "ATL-2026-1904", 29400.0, 29400.0, "paid", -25, -10),
        ]
        default_hub_id = next(iter(hubs_by_code.values())).id if hubs_by_code else None
        for idx, (vcode, vname, bnum, total, paid, pst, bdays, ddays) in enumerate(bill_specs):
            subtotal = round(total / 1.18, 2)
            tax = round(total - subtotal, 2)
            bal = round(total - paid, 2)
            m_no = manifests[idx].manifest_no if idx < len(manifests) else None
            vb = VendorBill(
                tenant_id=tenant.id,
                hub_id=manifests[idx].hub_id if idx < len(manifests) else default_hub_id,
                vendor_code=vcode,
                vendor_name=vname,
                bill_number=bnum,
                bill_date=_today() + datetime.timedelta(days=bdays),
                due_date=_today() + datetime.timedelta(days=ddays),
                period_start=_today() - datetime.timedelta(days=30),
                period_end=_today() - datetime.timedelta(days=1),
                currency="INR",
                subtotal=subtotal,
                tax_amount=tax,
                other_charges=0.0,
                total_amount=total,
                paid_amount=paid,
                balance_amount=bal,
                payment_status=pst,
                payment_method="neft_rtgs" if paid > 0 else None,
                payment_reference=f"UTR202612{idx + 10:04d}" if paid > 0 else None,
                paid_at=_now() - datetime.timedelta(days=3) if paid > 0 else None,
                notes=f"Consolidated export linehaul invoice for {vname}",
                awb_count=manifests[idx].total_shipments if idx < len(manifests) else 4,
                manifest_no=m_no,
                created_by_user_id=finance.id,
            )
            db.add(vb)
            db.flush()
            if paid > 0:
                db.add(VendorBillPayment(
                    vendor_bill_id=vb.id,
                    amount_paid=paid,
                    payment_method="neft_rtgs",
                    transaction_reference=f"UTR202612{idx + 10:04d}",
                    payment_date=_today() - datetime.timedelta(days=3),
                    notes="Settled via HDFC corporate current account",
                    recorded_by_user_id=finance.id,
                ))


def seed_operations_carriers_and_claims(
    db: Session,
    tenant: Tenant,
    admin: User,
    ops: User,
    pickups: list[User],
    shipments: list[Shipment],
) -> None:
    if db.query(CarrierIntegrationConfig).count() == 0:
        for code, name in [
            ("DHL", "DHL Express API"),
            ("FEDEX", "FedEx Ship & Track API"),
            ("UPS", "UPS Developer Kit"),
            ("ARAMEX", "Aramex Shipping Services"),
            ("ATLANTIC", "Atlantic Linehaul Feed"),
        ]:
            db.add(CarrierIntegrationConfig(
                carrier_code=code,
                display_name=name,
                enabled=True,
                is_live_api_active=False,
                environment="sandbox",
                health_status="configured",
                last_health_check_at=_now() - datetime.timedelta(hours=4),
            ))

    if db.query(CarrierShipment).count() == 0:
        for s in shipments:
            cname = (s.courier_name or "").upper()
            if cname in {"DHL", "UPS", "ARAMEX", "FEDEX", "ATLANTIC"} and s.status not in {"booked", "cancelled"}:
                db.add(CarrierShipment(
                    shipment_id=s.id,
                    carrier_code=cname,
                    carrier_service=s.service_name or "Express Priority",
                    carrier_shipment_id=f"{cname[:3]}-SHP-{s.id:05d}",
                    carrier_tracking_number=f"{cname[:3]}8800{s.id:04d}",
                    idempotency_key=f"carrier-seed-{s.id}",
                    status=s.status.upper(),
                    last_sync_at=_now() - datetime.timedelta(hours=1),
                    last_successful_sync_at=_now() - datetime.timedelta(hours=1),
                    last_sync_status="ok",
                    is_terminal=(s.status == "delivered"),
                ))

    if db.query(CarrierPerformanceSnapshot).filter(CarrierPerformanceSnapshot.tenant_id == tenant.id).count() == 0:
        snaps = [
            ("DHL", "DHL Express Worldwide", 13, 6, 0, 0, 0, 7, 13, 12, 92.3, 3.4, 1, "A", 84500.0, 84500.0, 0.0, "Strong North America & EU transit SLA performance."),
            ("UPS", "UPS Express Saver", 13, 5, 1, 0, 0, 7, 12, 10, 83.3, 4.2, 2, "B+", 62400.0, 35000.0, 27400.0, "Competitive UK/Canada pricing; minor Frankfurt customs queue delays."),
            ("ARAMEX", "Aramex Priority Express", 8, 3, 0, 0, 1, 4, 7, 6, 85.7, 3.9, 1, "A-", 41200.0, 0.0, 41200.0, "Reliable GCC express corridor; 1 pending NDR address clarification."),
            ("FEDEX", "FedEx International Priority", 7, 2, 0, 0, 0, 5, 6, 5, 83.3, 4.1, 1, "B+", 53800.0, 0.0, 53800.0, "Consistent priority delivery; one overdue linehaul invoice pending settlement."),
        ]
        for vc, vn, tot, deliv, canc, rto, ndr, inprog, elig, ontime, rate, days, bre, grade, billed, paid, outst, summ in snaps:
            db.add(CarrierPerformanceSnapshot(
                tenant_id=tenant.id,
                vendor_code=vc,
                vendor_name=vn,
                period_start=_today() - datetime.timedelta(days=30),
                period_end=_today(),
                total_shipments=tot,
                delivered_count=deliv,
                cancelled_count=canc,
                rto_count=rto,
                ndr_count=ndr,
                in_progress_count=inprog,
                on_time_eligible_count=elig,
                on_time_count=ontime,
                sla_on_time_rate=rate,
                average_transit_days=days,
                sla_breaches_count=bre,
                weight_verification_eligible_count=tot,
                weight_mismatch_count=1 if vc in ("UPS", "FEDEX") else 0,
                bill_count=1,
                total_billed_amount=billed,
                total_paid_amount=paid,
                total_outstanding_amount=outst,
                sample_count_audited=tot,
                scorecard_grade=grade,
                executive_summary=summ,
                computed_by_user_id=admin.id,
            ))

    if db.query(ProofOfDelivery).count() == 0:
        delivered = [s for s in shipments if s.status == "delivered"][:8]
        for idx, s in enumerate(delivered):
            db.add(ProofOfDelivery(
                shipment_id=s.id,
                awb_number=s.awb_number or s.booking_number,
                receiver_name=s.receiver_name or "Recipient",
                receiver_phone=s.receiver_phone,
                receiver_relationship="Self" if idx % 2 == 0 else "Front Desk Reception",
                is_otp_verified=True,
                gps_status="verified",
                delivered_at=s.updated_at or _now() - datetime.timedelta(days=2),
                delivered_by_id=pickups[idx % len(pickups)].id if pickups else ops.id,
                vendor_name=s.courier_name or "DHL",
                remarks="Delivered intact against recipient signature",
            ))

    if db.query(NonDeliveryReport).count() == 0:
        ndr_ships = [s for s in shipments if s.status == "ndr"] or shipments[:1]
        for s in ndr_ships:
            db.add(NonDeliveryReport(
                shipment_id=s.id,
                awb_number=s.awb_number or s.booking_number,
                attempt_number=1,
                reason="Consignee unavailable at delivery building — apartment unit buzzer unanswered",
                action_taken="reschedule_requested",
                location=f"{s.receiver_city or 'Destination'}, {s.receiver_country}",
                rider_remarks="Left door notice; customer requested evening re-attempt",
                vendor_name=s.courier_name or "Aramex",
                rescheduled_date=_today() + datetime.timedelta(days=1),
                logged_by_id=ops.id,
            ))

    if db.query(Exception_).count() == 0 and len(shipments) >= 4:
        ex_specs = [
            ("weight_mismatch", "high", "open", shipments[0], "Volumetric weight variance +1.8 kg at BOM Hub", "Declared 2.0 kg vs laser dimension scan 3.8 kg; awaiting customer confirmation."),
            ("ndr", "medium", "open", shipments[1], "First delivery attempt unsuccessful — apartment gate code missing", "Recipient contacted via email and WhatsApp for alternate access pin."),
            ("customs_hold", "critical", "open", shipments[2], "Customs commercial invoice clarification requested", "Destination broker requested itemized HS code declaration."),
            ("delay", "low", "resolved", shipments[3], "Weather hold at transit gateway cleared", "Flight uplifted after 12h European hub de-icing delay."),
        ]
        for etype, sev, st, s, title, detail in ex_specs:
            db.add(Exception_(
                exception_type=etype,
                severity=sev,
                status=st,
                shipment_id=s.id,
                title=title,
                detail=detail,
                assigned_to_id=ops.id,
                assigned_at=_now() - datetime.timedelta(hours=6),
                resolved_by_id=ops.id if st == "resolved" else None,
                resolved_at=_now() - datetime.timedelta(hours=1) if st == "resolved" else None,
                resolution_note="Cleared and uplifted on morning widebody cargo." if st == "resolved" else None,
            ))

    if db.query(Claim).filter(Claim.tenant_id == tenant.id).count() == 0 and len(shipments) >= 6:
        deliv_or_all = [s for s in shipments if s.status == "delivered"] + shipments
        claim_specs = [
            ("CLM-2026-0001", deliv_or_all[0], "DAMAGED", "SUBMITTED", 4500.0, None, None, "Outer carton crushed on arrival; customer attached unboxing photos."),
            ("CLM-2026-0002", deliv_or_all[1], "DELAYED", "UNDER_REVIEW", 1200.0, None, None, "Express guarantee SLA missed by 48 hours due to transit misroute."),
            ("CLM-2026-0003", deliv_or_all[2], "DAMAGED", "APPROVED", 3200.0, 2800.0, "CREDIT_NOTE", "Approved partial damage settlement following carrier inspection."),
        ]
        for cnum, s, ctype, st, amt_clm, amt_app, stype, desc in claim_specs:
            db.add(Claim(
                tenant_id=tenant.id,
                claim_number=cnum,
                shipment_id=s.id,
                customer_id=s.customer_id or admin.id,
                claim_type=ctype,
                status=st,
                amount_claimed=amt_clm,
                amount_approved=amt_app,
                currency="INR",
                description=desc,
                evidence_urls=[],
                settlement_type=stype,
                adjudicated_by_id=admin.id if st == "APPROVED" else None,
                adjudicated_at=_now() - datetime.timedelta(days=1) if st == "APPROVED" else None,
            ))

    if db.query(ShipmentDocument).count() == 0:
        for s in shipments[:6]:
            db.add(ShipmentDocument(
                shipment_id=s.id,
                user_id=s.customer_id or admin.id,
                doc_type="commercial_invoice",
                title=f"Commercial Invoice — {s.booking_number}",
                file_url=f"/api/documents/placeholder/{s.booking_number}-invoice.pdf",
                file_name=f"{s.booking_number}-invoice.pdf",
                mime_type="application/pdf",
                size_bytes=48210,
                status="approved",
                reviewed_by_id=ops.id,
                reviewed_at=_now() - datetime.timedelta(days=1),
                is_mandatory=True,
            ))


def seed_crm_marketing_and_retention(
    db: Session,
    tenant: Tenant,
    admin: User,
    ops: User,
    customers: list[User],
    shipments: list[Shipment],
) -> None:
    crm_leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant.id).all()
    if len(crm_leads) < 6:
        extra_leads = [
            ("Arvind Krishnan", "+91 98409 11220", "arvind.k@medexport.example.com", "MedExport Lifesciences", "corporate", "United States", "Pharmaceuticals & Medicine", "Quotation Sent", "open", "high", 82, "Hot"),
            ("Meenakshi Sundaram", "+91 98204 55331", "meenakshi@fabloom.example.com", "Fabloom Textiles", "sme", "United Kingdom", "Apparel & Textiles", "Negotiation", "qualified", "high", 78, "Hot"),
            ("Farhan Qureshi", "+91 98118 77662", "farhan@craftbazaar.example.com", "CraftBazaar India", "ecommerce", "United Arab Emirates", "Artificial Jewellery", "Contacted", "open", "medium", 55, "Warm"),
        ]
        for fname, phone, email, comp, ctype, dest, cat, stage, st, prio, score, scat in extra_leads:
            exists = db.query(CRMLead).filter(CRMLead.tenant_id == tenant.id, CRMLead.email == email).first()
            if not exists:
                lead = CRMLead(
                    tenant_id=tenant.id,
                    full_name=fname,
                    phone=phone,
                    email=email,
                    company_name=comp,
                    customer_type=ctype,
                    origin_country="India",
                    destination_country=dest,
                    shipment_category=cat,
                    expected_monthly_shipments=25,
                    estimated_monthly_value=45000.0,
                    source="Website",
                    assigned_user_id=admin.id,
                    pipeline_stage=stage,
                    status=st,
                    priority=prio,
                    lead_score=score,
                    score_category=scat,
                    created_by_id=admin.id,
                )
                db.add(lead)
                db.flush()
                crm_leads.append(lead)

    if db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant.id).count() == 0 and crm_leads:
        for idx, l in enumerate(crm_leads[:4]):
            db.add(CRMFollowUp(
                tenant_id=tenant.id,
                lead_id=l.id,
                title=f"Follow up on {l.destination_country or 'US'} rate card with {l.full_name}",
                type="Call" if idx % 2 == 0 else "Email",
                assigned_user_id=admin.id if idx % 2 == 0 else ops.id,
                due_date=_now() + datetime.timedelta(days=idx),
                due_time="11:30",
                priority="high" if idx == 0 else "medium",
                status="pending",
                notes="Share contract slab discount for 15+ monthly shipments.",
            ))

    if db.query(CRMTask).filter(CRMTask.tenant_id == tenant.id).count() == 0 and crm_leads:
        for idx, l in enumerate(crm_leads[:4]):
            db.add(CRMTask(
                tenant_id=tenant.id,
                lead_id=l.id,
                title=f"Prepare custom lane quote for {l.company_name or l.full_name}",
                description="Review DHL & UPS volume discounts and send PDF quotation.",
                assigned_user_id=admin.id,
                priority="high" if idx == 0 else "medium",
                due_date=_now() + datetime.timedelta(days=idx + 1),
                status="in_progress" if idx == 0 else "pending",
                created_by_id=admin.id,
            ))

    if db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant.id).count() == 0 and crm_leads:
        created_quotes = []
        for idx, (l, dest, wt, base, st) in enumerate([
            (crm_leads[0], "United States", 12.0, 14800.0, "sent"),
            (crm_leads[-1], "United Kingdom", 8.5, 9600.0, "negotiation"),
            (crm_leads[-2] if len(crm_leads) > 2 else crm_leads[0], "United Arab Emirates", 20.0, 13400.0, "accepted"),
        ], start=1):
            fuel = round(base * 0.15, 2)
            gst = round((base + fuel) * 0.18, 2)
            q = CRMQuotation(
                tenant_id=tenant.id,
                quote_number=f"CRM-QT-2026-{idx:04d}",
                lead_id=l.id,
                customer_id=customers[idx % len(customers)].id if customers else None,
                origin_country="India",
                destination_country=dest,
                actual_weight=wt,
                chargeable_weight=wt,
                category=l.shipment_category or "General Cargo",
                courier_name="DHL" if idx != 2 else "UPS",
                service_name="Express Priority",
                base_rate=base,
                fuel_surcharge=fuel,
                gst_amount=gst,
                final_total=round(base + fuel + gst, 2),
                status=st,
                valid_until=_now() + datetime.timedelta(days=14),
                created_by_id=admin.id,
            )
            db.add(q)
            db.flush()
            created_quotes.append(q)

        fups = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant.id).all()
        if created_quotes and fups and db.query(QuotationFollowupAttempt).count() == 0:
            db.add(QuotationFollowupAttempt(
                tenant_id=tenant.id,
                quotation_id=created_quotes[0].id,
                followup_id=fups[0].id,
                channel="email",
                identifier=crm_leads[0].email or "client@example.com",
                status="sent",
            ))

    if db.query(Lead).count() == 0:
        for idx, (num, name, city, dest, wt, st, sc) in enumerate([
            ("LD-2026-0101", "Vikramaditya Exports", "Chennai", "United States", 18.0, "qualified", 85),
            ("LD-2026-0102", "Nandini Boutique", "Bengaluru", "United Kingdom", 6.5, "new", 60),
            ("LD-2026-0103", "Saffron Foods Co", "Mumbai", "United Arab Emirates", 25.0, "contacted", 72),
        ]):
            db.add(Lead(
                lead_number=num,
                name=name,
                email=f"lead{idx + 1}@example.com",
                phone=f"+91 98400 1001{idx}",
                company_name=name,
                origin_city=city,
                destination_country=dest,
                estimated_weight=wt,
                cargo_type="General Cargo",
                source="Rate Calculator",
                status=st,
                score=sc,
                priority="high" if sc >= 75 else "medium",
                assigned_to=admin.full_name,
            ))

    if db.query(Quotation).count() == 0:
        for idx, (qnum, cname, dest, wt, courier, base, st) in enumerate([
            ("QT-2026-0501", "Vikramaditya Exports", "United States", 18.0, "DHL", 21500.0, "sent"),
            ("QT-2026-0502", "Nandini Boutique", "United Kingdom", 6.5, "UPS", 7850.0, "draft"),
        ]):
            fuel = round(base * 0.14, 2)
            sub = round(base + fuel, 2)
            gst = round(sub * 0.18, 2)
            db.add(Quotation(
                quote_number=qnum,
                customer_name=cname,
                customer_email=f"quote{idx + 1}@example.com",
                origin_city="Chennai",
                destination_country=dest,
                actual_weight=wt,
                chargeable_weight=wt,
                courier_name=courier,
                service_name="Express Priority",
                base_rate=base,
                fuel_surcharge=fuel,
                subtotal=sub,
                gst=gst,
                total_price=round(sub + gst, 2),
                status=st,
                valid_until=_now() + datetime.timedelta(days=10),
            ))

    if not db.query(Coupon).filter(Coupon.code == "WELCOME15").first():
        db.add(Coupon(
            tenant_id=tenant.id,
            code="WELCOME15",
            description="15% off first international parcel booking",
            discount_type="percentage",
            discount_value=15.0,
            min_order_amount=1500.0,
            max_uses=500,
            is_active=True,
        ))
    student30 = db.query(Coupon).filter(Coupon.code == "STUDENT30").first()
    if student30 and db.query(CouponApproval).filter(CouponApproval.tenant_id == tenant.id).count() == 0:
        db.add(CouponApproval(
            tenant_id=tenant.id,
            approval_code="CAP-2026-001",
            requested_by_user_id=ops.id,
            approved_by_user_id=admin.id,
            coupon_code=student30.code,
            discount_type=student30.discount_type,
            discount_value=student30.discount_value,
            min_order_amount=student30.min_order_amount or 1000.0,
            max_uses=student30.max_uses or 100,
            valid_days=90,
            payload_hash=_sha256("STUDENT30:30:percentage"),
            status="consumed",
            expires_at=_now() + datetime.timedelta(days=90),
            consumed_at=_now() - datetime.timedelta(days=10),
            consumed_coupon_id=student30.id,
            reason="Approved Student Transcript Seasonal Offer",
        ))
    if student30 and db.query(CouponRedemption).filter(CouponRedemption.tenant_id == tenant.id).count() == 0 and customers and shipments:
        db.add(CouponRedemption(
            coupon_id=student30.id,
            user_id=customers[0].id,
            shipment_id=shipments[0].id,
            tenant_id=tenant.id,
            discount_amount=420.0,
        ))

    if db.query(MarketingConsent).filter(MarketingConsent.tenant_id == tenant.id).count() == 0:
        for c in customers[:8]:
            db.add(MarketingConsent(
                tenant_id=tenant.id,
                channel="email",
                identifier=c.email,
                user_id=c.id,
                status="opted_in",
                source="signup_consent",
            ))

    if db.query(MarketingCampaign).filter(MarketingCampaign.tenant_id == tenant.id).count() == 0:
        camp = MarketingCampaign(
            tenant_id=tenant.id,
            name="Year-End Student & NRI Express Offer",
            channel="email",
            segment_filter=json.dumps({"role": "customer", "min_shipments": 1}),
            subject="Save 30% on US/UK University & Gift Express Shipments",
            body_template="Use code STUDENT30 at checkout for priority DHL/UPS delivery from India.",
            discount_code="STUDENT30",
            status="completed",
            created_by_id=admin.id,
            approved_by_id=admin.id,
            approved_at=_now() - datetime.timedelta(days=5),
            sent_at=_now() - datetime.timedelta(days=4),
            completed_at=_now() - datetime.timedelta(days=4),
            total_recipients=min(4, len(customers)),
        )
        db.add(camp)
        db.flush()
        for c in customers[:4]:
            db.add(MarketingCampaignRecipient(
                campaign_id=camp.id,
                tenant_id=tenant.id,
                user_id=c.id,
                identifier=c.email,
                display_name=c.full_name,
                status="sent",
                attempted_at=_now() - datetime.timedelta(days=4),
            ))
        db.add(MarketingCampaign(
            tenant_id=tenant.id,
            name="January Corporate Corridor Winback",
            channel="whatsapp",
            segment_filter=json.dumps({"churn_risk": "high"}),
            subject="Exclusive Corporate Ratecard Refresh",
            body_template="Hi {{name}}, enjoy volume rates on US & EU exports with UniEx.",
            discount_code="WELCOME15",
            status="draft",
            created_by_id=admin.id,
            total_recipients=0,
        ))

    if not db.query(RetentionSettings).filter(RetentionSettings.tenant_id == tenant.id).first():
        db.add(RetentionSettings(tenant_id=tenant.id, inactivity_threshold_days=45, updated_by_id=admin.id))

    if db.query(RetentionAssessment).filter(RetentionAssessment.tenant_id == tenant.id).count() == 0:
        by_cust = defaultdict(list)
        for s in shipments:
            if s.customer_id:
                by_cust[s.customer_id].append(s)
        for idx, c in enumerate(customers[:10]):
            cships = by_cust.get(c.id, [])
            tot = round(sum(float(s.total_price or 0.0) for s in cships), 2)
            freq = len(cships)
            inact = 12 + idx * 7
            risk = "high" if inact >= 50 or freq <= 1 else ("medium" if inact >= 30 else "low")
            db.add(RetentionAssessment(
                tenant_id=tenant.id,
                customer_id=c.id,
                rule_id="rfm_inactivity_v1",
                evaluation_date=_today(),
                inactive_days=inact,
                frequency_count=freq,
                monetary_total_inr=tot,
                avg_order_interval_days=28.0 if freq > 1 else None,
                has_insufficient_history=(freq == 0),
                churn_probability=0.72 if risk == "high" else (0.41 if risk == "medium" else 0.14),
                churn_risk_level=risk,
                action_recommendation="send_winback_coupon" if risk == "high" else "account_check_in",
                winback_discount_code="WELCOME15" if risk != "low" else None,
                reasoning=f"{freq} shipments totaling INR {tot:,.0f}; last activity {inact}d ago.",
                consent_channel_eligible=True,
                eligible_channel="email",
            ))


def seed_kyc_support_blog_and_ai(
    db: Session,
    tenant: Tenant,
    admin: User,
    ops: User,
    pickups: list[User],
    customers: list[User],
    shipments: list[Shipment],
) -> None:
    if db.query(KYCDocument).count() == 0 and len(customers) >= 4:
        kyc_rows = [
            (customers[0], "pan", "rajesh-pan.pdf", "approved", ops.id, None),
            (customers[1], "passport", "anita-passport.pdf", "pending", None, None),
            (customers[2], "aadhaar", "vikram-aadhaar.pdf", "pending", None, None),
            (customers[3], "pan", "meera-pan-blurry.jpg", "rejected", ops.id, "PAN number obscured by glare; please re-upload clear scan."),
        ]
        if pickups:
            kyc_rows.append((pickups[0], "driving_license", "karthik-dl.pdf", "approved", ops.id, None))
            if len(pickups) > 1:
                kyc_rows.append((pickups[1], "driving_license", "suresh-dl.pdf", "pending", None, None))
        created_docs = []
        for u, dtype, fname, st, rev, rej in kyc_rows:
            doc = KYCDocument(
                user_id=u.id,
                doc_type=dtype,
                file_url=f"/api/kyc/files/{fname}",
                file_name=fname,
                mime_type="application/pdf" if fname.endswith(".pdf") else "image/jpeg",
                size_bytes=184320,
                status=st,
                reviewed_by_id=rev,
                reviewed_at=_now() - datetime.timedelta(days=3) if rev else None,
                rejection_reason=rej,
            )
            db.add(doc)
            db.flush()
            created_docs.append(doc)

        if created_docs and db.query(KYCUpdateRequest).count() == 0:
            db.add(KYCUpdateRequest(
                user_id=customers[0].id,
                existing_doc_id=created_docs[0].id,
                doc_type="passport",
                reason="Updated passport renewal for high-value US shipments",
                file_url="/api/kyc/files/rajesh-passport-new.pdf",
                file_name="rajesh-passport-new.pdf",
                mime_type="application/pdf",
                size_bytes=210400,
                status="pending",
            ))

    if db.query(SupportTicket).count() == 0 and customers and shipments:
        t_specs = [
            ("TKT-2026-0001", customers[0], shipments[0], "Request copy of customs commercial invoice", "Could you share the signed customs invoice for our accounts filing?", "open", "high", "documentation"),
            ("TKT-2026-0002", customers[1], shipments[1], "Address apartment number correction before OFD", "Please add Suite 4B to the receiver address before delivery attempt.", "in_progress", "high", "delivery"),
            ("TKT-2026-0003", customers[2], shipments[2], "Weight discrepancy clarification", "Booked 2 kg; invoice reflects volumetric 3.5 kg. Please explain dimensions.", "resolved", "normal", "billing"),
        ]
        for tnum, u, s, subj, msg, st, prio, cat in t_specs:
            tkt = SupportTicket(
                tenant_id=tenant.id,
                ticket_number=tnum,
                user_id=u.id,
                shipment_id=s.id,
                subject=subj,
                message=msg,
                status=st,
                priority=prio,
                category=cat,
                assigned_to_id=ops.id,
                assigned_at=_now() - datetime.timedelta(hours=12),
                sla_deadline=_now() + datetime.timedelta(hours=24),
                resolved_at=_now() - datetime.timedelta(hours=2) if st == "resolved" else None,
                resolution_summary="Shared volumetric dimension breakdown (L*W*H/5000)." if st == "resolved" else None,
            )
            db.add(tkt)
            db.flush()
            db.add(SupportTicketReply(
                ticket_id=tkt.id,
                user_id=ops.id,
                message="Our operations team has picked up your request and updated the shipment notes.",
                is_staff_reply=1,
            ))

    if db.query(SupportConversation).count() == 0 and customers:
        for idx, (subj, st, prio, cmsg, smsg) in enumerate([
            ("US Customs Clearance Update", "open", "high", "Hi, my parcel shows customs inspection at JFK. Anything needed?", "Checking with DHL customs broker now — invoice & KYC are complete."),
            ("Pickup Time Slot Reschedule", "open", "normal", "Can pickup executive come after 4 PM today?", "Yes, updated your pickup slot to Evening (4 PM - 7 PM)."),
        ]):
            cust = customers[idx % len(customers)]
            conv = SupportConversation(
                tenant_id=tenant.id,
                customer_id=cust.id,
                subject=subj,
                status=st,
                priority=prio,
                assigned_agent_id=ops.id,
                last_message_at=_now() - datetime.timedelta(minutes=20 + idx * 15),
            )
            db.add(conv)
            db.flush()
            db.add_all([
                SupportMessage(conversation_id=conv.id, sender_id=cust.id, sender_role="customer", sender_name=cust.full_name, is_staff=False, body=cmsg),
                SupportMessage(conversation_id=conv.id, sender_id=ops.id, sender_role="operations", sender_name=ops.full_name, is_staff=True, body=smsg),
            ])

    if db.query(BlogPost).filter(BlogPost.tenant_id == tenant.id).count() == 0:
        posts = [
            ("india-to-usa-courier-customs-checklist-2026", "India to USA Courier & Customs Checklist (2026)", "Everything required for smooth US customs clearance from Chennai, Mumbai, and Bengaluru.", "Shipping internationally to the United States requires accurate KYC, itemized contents, and compliant HS classifications. Always avoid prohibited aerosols, loose batteries, and undeclared liquids...", "Customs & Compliance", "usa,customs,kyc,dhl"),
            ("shipping-medicines-abroad-india-guide", "How to Ship Prescription Medicines Internationally from India", "90-day personal supply rules, doctor prescription formatting, and cold-chain tips.", "Prescription medicines for personal family use are permitted to the US, UK, UAE, and Australia when paired with an original doctor prescription, pharmacy GST bill, and recipient ID...", "Pharmaceuticals", "medicine,healthcare,rx"),
            ("volumetric-vs-actual-weight-explained", "Volumetric Weight vs Actual Weight: How Courier Billing Works", "Understand the L x W x H / 5000 IATA formula and optimize box sizing.", "International express airlines charge by the greater of dead weight or dimensional weight using (Length x Width x Height in cm) / 5000. Right-sizing cartons saves up to 25%...", "Pricing & Packaging", "volumetric,tariff,packaging"),
            ("university-transcript-express-shipping", "Fast Track University Transcripts & Admission Dossiers", "3-5 day guaranteed delivery to US, UK, and Canadian university admissions offices.", "Meeting university application deadlines requires reliable tracking and tamper-evident document envelopes. Use promo code STUDENT30 on UniEx...", "Student Express", "transcripts,student,usa,uk"),
        ]
        for idx, (slug, title, ex, content, cat, tags) in enumerate(posts):
            db.add(BlogPost(
                tenant_id=tenant.id,
                slug=slug,
                title=title,
                excerpt=ex,
                content=content,
                author_name=admin.full_name,
                category=cat,
                tags=tags,
                is_published=True,
                published_at=_now() - datetime.timedelta(days=15 - idx * 3),
                view_count=120 + idx * 45,
            ))

    if db.query(AdminAIWorkSession).filter(AdminAIWorkSession.tenant_id == tenant.id).count() == 0:
        ws = AdminAIWorkSession(
            session_id="ws-seed-ops-001",
            tenant_id=tenant.id,
            admin_user_id=admin.id,
            title="Morning Operations & Exceptions Queue",
            status="active",
            timezone="Asia/Kolkata",
            current_task_id="tsk-exc-001",
            task_order=["tsk-exc-001", "tsk-kyc-002", "tsk-clm-003"],
        )
        db.add(ws)
        db.flush()
        db.add_all([
            AdminAIWorkTaskState(
                work_session_id=ws.id,
                tenant_id=tenant.id,
                task_id="tsk-exc-001",
                source_module="exceptions",
                record_type="exception",
                record_id="1",
                record_url="/exceptions/",
                title="Resolve Volumetric Weight Mismatch (+1.8 kg)",
                description="Review hub dimension scan and confirm balance payment.",
                business_impact="INR 480 recoverable freight variance",
                recommended_action="Send customer balance notification",
                priority="high",
                priority_score=88.0,
                status="pending",
            ),
            AdminAIWorkTaskState(
                work_session_id=ws.id,
                tenant_id=tenant.id,
                task_id="tsk-kyc-002",
                source_module="kyc",
                record_type="kyc_document",
                record_id="2",
                record_url="/kyc/",
                title="Verify Pending Customer & Rider KYC Submissions",
                description="3 pending KYC documents awaiting compliance review.",
                business_impact="Unblocks international customs release",
                recommended_action="Approve verified documents in KYC queue",
                priority="high",
                priority_score=82.0,
                status="pending",
            ),
            AdminAIWorkTaskState(
                work_session_id=ws.id,
                tenant_id=tenant.id,
                task_id="tsk-clm-003",
                source_module="claims",
                record_type="claim",
                record_id="1",
                record_url="/claims/",
                title="Review Submitted Damage Claim CLM-2026-0001",
                description="Customer submitted INR 4,500 claim with photos.",
                business_impact="INR 4,500 exposure — SLA 24h",
                recommended_action="Inspect unboxing evidence and approve/adjust",
                priority="medium",
                priority_score=70.0,
                status="pending",
            ),
        ])
        db.add(AdminAIPendingAction(
            action_id="act-seed-approval-001",
            tenant_id=tenant.id,
            user_id=admin.id,
            work_session_id=ws.id,
            task_id="tsk-clm-003",
            action_type="claim_settlement",
            tool_name="approve_claim_credit",
            intent="approve_claim",
            summary="Issue INR 2,800 wallet credit for approved damage claim CLM-2026-0003",
            payload_json={"claim_number": "CLM-2026-0003", "amount_inr": 2800.0},
            payload_hash=_sha256("CLM-2026-0003:2800"),
            status="pending",
            expires_at=_now() + datetime.timedelta(days=7),
        ))


def main() -> None:
    db = SessionLocal()
    try:
        tenant = db.query(Tenant).order_by(Tenant.id.asc()).first()
        if not tenant:
            raise RuntimeError("No tenant found in DB. Run seed_fresh.py first.")

        admin = db.query(User).filter(User.role == "admin").first() or db.query(User).first()
        ops = db.query(User).filter(User.role == "operations").first() or admin
        finance = db.query(User).filter(User.role == "finance").first() or admin
        pickups = db.query(User).filter(User.role.in_(["pickup_executive", "driver"])).all()
        customers = db.query(User).filter(User.role == "customer").order_by(User.id.asc()).all()
        all_staff = db.query(User).filter(User.role != "customer").all()
        shipments = db.query(Shipment).order_by(Shipment.id.asc()).all()

        seed_plans_billing_and_settings(db, tenant, admin, all_staff)
        hubs = seed_hubs_and_assignments(db, tenant, admin, ops, pickups, shipments)
        manifests = seed_manifests(db, tenant, ops, hubs, shipments)
        seed_pricing_categories_and_lanes(db, tenant, customers)
        seed_finance_ledgers(db, tenant, finance, pickups, customers, shipments, hubs, manifests)
        seed_operations_carriers_and_claims(db, tenant, admin, ops, pickups, shipments)
        seed_crm_marketing_and_retention(db, tenant, admin, ops, customers, shipments)
        seed_kyc_support_blog_and_ai(db, tenant, admin, ops, pickups, customers, shipments)

        db.commit()
        print("Admin portal database enrichment complete (committed cleanly).")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
