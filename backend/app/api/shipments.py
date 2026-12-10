import csv
import datetime
import io
import logging
import uuid
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status, Query, UploadFile, File
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from app.core.config import settings
from app.core.deps import get_db, get_current_user, get_current_user_optional, require_role, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.middleware import limiter
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.models.user import User
from app.schemas.shipment import (
    ShipmentCreate,
    ShipmentOut,
    StatusUpdate,
    TrackingEventCreate,
    TrackingEventUpdate,
    TrackingEventOut,
    AWBUpdate,
    ShipmentStatus,
    ShipmentMeasurementIn,
    ReceiverAddressUpdate,
    SenderAddressUpdate,
    CarrierAssignmentIn,
    AddressLockUpdate,
    BatchLabelsIn,
    BulkImportSummaryOut,
    BulkImportItemOut,
    BulkImportErrorOut,
)
from app.schemas.tracking import PublicTrackingOut
from app.services.shipment_service import (
    create_shipment,
    validate_customer_receiver_address,
    validate_customer_sender_address,
    get_user_shipments,
    get_shipment_by_id,
    get_public_tracking,
    allocate_awb,
    update_shipment_measurements,
    validate_status_transition,
    release_coupon_for_shipment,
    update_receiver_address,
    update_sender_address,
    set_address_lock,
)
from app.services.email_service import send_booking_confirmation, send_status_update
from app.services import notification_service, wallet_service, audit_service, cash_service
from app.services.notification_service import send_branded_shipment_notification
from app.services.status_guard import check_advancement_prerequisites, NON_FORWARD_STATUSES
from app.services import vendor_comparison_service
from app.services.vendor_assignment_service import (
    VENDOR_ASSIGN_ROLES, LOCKED_STATUSES as _VENDOR_LOCKED_STATUSES, assign_vendor, resolve_vendor,
)

logger = logging.getLogger("icms.api.shipments")

# Stages at or beyond doorstep pickup — cancelling from here incurs the
# configured cancellation fee; cancelling before pickup is free.
POST_PICKUP_STATUSES = {
    "picked_up", "received_hub", "weight_verified", "awb_generated",
    "vendor_allocated", "manifested", "dispatched", "in_transit",
    "arrived_destination", "customs_cleared", "out_for_delivery", "ndr", "on_hold",
}


def _refund_on_cancel(db: Session, shipment: Shipment, prev_status: str) -> Optional[dict]:
    """Refund a paid shipment to the customer's wallet when it is cancelled.

    Idempotent: the wallet credit is keyed on ``refund:{booking_number}`` so a
    repeated / concurrent cancellation never double-refunds. Cancelling before
    pickup is free; after pickup a configurable percentage of the total is
    withheld as a cancellation fee. Does NOT commit — folds into the caller's
    transaction. Returns a small summary dict, or None when nothing was paid.
    """
    pay_status = (shipment.payment_status or "").lower()
    pay_mode = (shipment.payment_mode or "").lower()

    if pay_mode in ("approved_credit", "credit"):
        if shipment.customer_id and pay_status not in ("refunded", "credit_released"):
            cust = db.query(User).filter(User.id == shipment.customer_id).first()
            if cust:
                cust.credit_used = max(0.0, round((cust.credit_used or 0.0) - (shipment.total_price or 0.0), 2))
            shipment.payment_status = "credit_released"
            return {"refund_amount": shipment.total_price or 0.0, "cancellation_fee": 0.0, "paid": 0.0, "credit_restored": True}
        return None

    if pay_status not in ("paid", "cash_collected"):
        # Not fully paid, but part of the price may already be held from the
        # customer's wallet (a partial wallet payment still awaiting the
        # gateway). Release it so cancelling never strands wallet money.
        held = round(shipment.wallet_amount_used or 0.0, 2)
        if held <= 0 or not shipment.customer_id or pay_status == "refunded":
            return None
        wallet_service.credit_wallet(
            db,
            user_id=shipment.customer_id,
            amount=held,
            transaction_type="refund",
            reference_id=f"refund:{shipment.booking_number}",
            description=f"Wallet amount released for cancelled shipment {shipment.booking_number}",
            tenant_id=shipment.tenant_id,
            commit=False,
        )
        shipment.payment_status = "refunded"
        return {"refund_amount": held, "cancellation_fee": 0.0, "paid": held}
    total = round(shipment.total_price or 0.0, 2)
    if (shipment.payment_mode or "") == "wallet":
        paid = round(shipment.wallet_amount_used or total, 2)
    else:
        paid = total
    if paid <= 0 or not shipment.customer_id:
        return None

    fee = 0.0
    if prev_status in POST_PICKUP_STATUSES:
        pct = float(getattr(settings, "CANCELLATION_FEE_PERCENT_AFTER_PICKUP", 0.0) or 0.0)
        fee = round(total * pct / 100.0, 2)
    refund_amount = round(max(paid - fee, 0.0), 2)

    if refund_amount > 0:
        desc = f"Refund for cancelled shipment {shipment.booking_number}"
        if fee:
            desc += f" (less ₹{fee:,.2f} cancellation fee)"
        wallet_service.credit_wallet(
            db,
            user_id=shipment.customer_id,
            amount=refund_amount,
            transaction_type="refund",
            reference_id=f"refund:{shipment.booking_number}",
            description=desc,
            tenant_id=shipment.tenant_id,
            commit=False,
        )
    shipment.payment_status = "refunded"
    return {"refund_amount": refund_amount, "cancellation_fee": fee, "paid": paid}


router = APIRouter(prefix="/shipments", tags=["shipments"])

ADMIN_OPS_ROLES = (
    "superadmin", "admin", "pickup_executive", "operations", "driver",
    "staff", "crm", "finance", "manager", "branch_admin", "tenant_admin",
)

# AWB assignment and manual tracking-event injection are admin/ops-grade
# actions — a pickup/delivery field role's job is scoped to completing a
# pickup via the OTP-gated /shipments/{id}/complete-pickup endpoint
# (fulfilment.py), not to allocating carrier AWB numbers or writing
# arbitrary tracking history. Excludes both field-tier roles — pickup_executive
# (collection leg) and driver (delivery leg) are symmetric here, as they are
# everywhere else in the codebase (FIELD_ROLES, BALANCE_CASH_ROLES, etc.).
AWB_TRACKING_ROLES = tuple(r for r in ADMIN_OPS_ROLES if r not in ("pickup_executive", "driver"))

# A pickup executive may use the generic status endpoint for exactly one
# purpose — marking a shipment picked up — everything else (delivered,
# on_hold, cancelled, stage-skipping, etc.) is admin/ops-only. See the
# in-function check in update_shipment_status below.
FIELD_ALLOWED_STATUS_TARGETS = {"picked_up", "received_hub"}

STATUS_INFO = {
    "booked": ("Booking Confirmed", "Shipment booked successfully. Awaiting pickup."),
    "pickup_assigned": ("Pickup Assigned", "Pickup executive assigned to collect package."),
    "picked_up": ("Shipment Picked Up", "Package successfully picked up from sender."),
    "received_hub": ("Received at Operations Hub", "Package received at central operations hub in Chennai."),
    "weight_verified": ("Weight & Dimensions Verified", "Package weight and volumetric dimensions verified."),
    "awb_generated": ("AWB Generated", "Air Waybill generated and label applied to shipment."),
    "vendor_allocated": ("Carrier Allocated", "Assigned to partner courier carrier for international linehaul."),
    "manifested": ("Manifested for Flight", "Shipment added to flight manifest."),
    "dispatched": ("Dispatched to Airport Hub", "Package handed over to air cargo departure terminal."),
    "in_transit": ("In Transit", "Shipment is in transit on international flight."),
    "arrived_destination": ("Arrived in Destination Country", "Aircraft landed and shipment received at port of entry."),
    "customs_cleared": ("Customs Cleared", "Customs duty assessment complete and cleared for import."),
    "out_for_delivery": ("Out for Delivery", "Shipment is out with courier executive for final delivery."),
    "delivered": ("Delivered", "Shipment successfully delivered to recipient."),
    "ndr": ("Delivery Attempt Failed (NDR)", "Non-delivery report logged. Rescheduling next delivery attempt."),
    "return_to_origin": ("Return to Origin (RTO)", "Shipment is being returned to origin hub."),
    "on_hold": ("Shipment On Hold", "Shipment held for compliance review or address confirmation."),
    "cancelled": ("Shipment Cancelled", "Shipment has been cancelled."),
    "pending": ("Pending Confirmation", "Shipment is pending confirmation."),
    "confirmed": ("Confirmed", "Shipment confirmed."),
}


def _get_shipment_or_404(db: Session, shipment_id: int, tenant_id: Optional[int] = None) -> Shipment:
    """Fetch shipment by ID. If tenant_id is provided, also verify tenant ownership.

    Returns 404 (not 403) on tenant mismatch to avoid disclosing shipment existence
    to cross-tenant callers.
    """
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    return shipment


def _authorize_shipment_access(shipment: Shipment, user: User) -> None:
    """Raise 404 unless `user` is permitted to view `shipment`.

    - superadmin: always
    - customer: only their own shipment
    - other staff roles: only within their own tenant

    Uses 404 (not 403) so cross-tenant / cross-customer callers cannot even
    confirm a shipment exists by id.
    """
    if user.role == "superadmin":
        return
    if user.role == "customer":
        if shipment.customer_id == user.id:
            return
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    # Staff: must be scoped to the shipment's tenant.
    if user.tenant_id is not None and shipment.tenant_id == user.tenant_id:
        return
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")


# ── Customer endpoints ────────────────────────────────────────────────────────

@router.post("", response_model=ShipmentOut, status_code=201)
def book_shipment(
    req: ShipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    # A retried confirm (lost response, double submit, page refresh) must not
    # create a second booking: replay the stored result for the same key.
    endpoint = "POST /shipments"
    body_bytes = req.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        _status, data = cached
        return data

    # KYC approval is no longer a precondition for booking — a customer can
    # book first and submit/complete KYC afterward. The document is still
    # reviewable and can be rejected at any time via the admin KYC queue
    # (app/api/internal.py); rejection just doesn't retroactively block a
    # booking that already exists. (Customs release itself is gated
    # separately by app/services/release_service.py, which checks
    # ShipmentDocument verification, not KYCDocument — unaffected by this.)
    #
    # No OTP is required to submit a booking (phone verification happens at
    # login instead) — but ops/pickup/notifications all depend on a contact
    # number existing on the account, so it must at least be on file.
    if not current_user.phone:
        raise HTTPException(
            status_code=400,
            detail="Add a mobile number to your account before booking. Update it in your profile.",
        )
    # Each validator no-ops when that side was explicitly marked pending
    # (sender_address_pending / receiver_address_pending), so a customer can
    # book now and supply the address later.
    validate_customer_receiver_address(req)
    validate_customer_sender_address(req)

    # ── Tenant Plan Quota Enforcement ──────────────────────────────────────────
    if tenant_id:
        from app.core.tenant import check_tenant_shipment_quota
        from app.models.tenant import Tenant
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            check_tenant_shipment_quota(t_obj, db)
    
    target_customer_id = current_user.id
    if getattr(current_user, "role", "") in ("admin", "superadmin", "operations", "hub_manager"):
        if req.customer_id:
            target_customer_id = req.customer_id
        else:
            # Find or auto-create customer based on sender email/phone
            from app.models.user import User
            from app.core.security import get_password_hash
            search_phone = req.sender_phone
            search_email = req.sender_email
            
            existing_cust = None
            if search_phone:
                existing_cust = db.query(User).filter(User.tenant_id == tenant_id, User.phone == search_phone).first()
            if not existing_cust and search_email:
                existing_cust = db.query(User).filter(User.tenant_id == tenant_id, User.email == search_email).first()
                
            if existing_cust:
                target_customer_id = existing_cust.id
            else:
                # Auto-create walk-in customer
                from app.core.tenant import check_tenant_customer_quota
                from app.models.tenant import Tenant
                t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first() if tenant_id else None
                if t_obj:
                    check_tenant_customer_quota(t_obj, db)
                new_cust = User(
                    tenant_id=tenant_id,
                    email=search_email or f"walkin_{uuid.uuid4().hex[:8]}@uniex.local",
                    phone=search_phone,
                    full_name=req.sender_name or "Walk-in Customer",
                    hashed_password=get_password_hash(uuid.uuid4().hex),
                    role="customer",
                    is_active=True,
                )
                db.add(new_cust)
                db.commit()
                db.refresh(new_cust)
                target_customer_id = new_cust.id

    shipment = create_shipment(
        db,
        req,
        target_customer_id,
        tenant_id=tenant_id,
        allow_admin_carrier_override=current_user.role in ("admin", "superadmin", "operations", "hub_manager"),
    )
    # Send confirmation email (no-op if EMAIL_ENABLED=false)
    if current_user.email:
        send_booking_confirmation(
            to_email=current_user.email,
            customer_name=current_user.full_name or current_user.email,
            booking_number=shipment.booking_number,
            receiver_name=shipment.receiver_name,
            receiver_country=shipment.receiver_country,
            tenant_id=tenant_id or getattr(shipment, "tenant_id", None),
            courier_name=shipment.courier_name,
            estimated_days=shipment.estimated_days,
            total_price=shipment.total_price,
            pickup_date=shipment.pickup_date,
        )
    out_data = ShipmentOut.model_validate(shipment)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 201, out_data.model_dump(mode="json"))
    return out_data


@router.get("/bulk-template")
def download_bulk_template():
    """Download a standardized CSV template for bulk shipment creation."""
    headers = [
        "sender_name", "sender_phone", "sender_email", "sender_address",
        "sender_city", "sender_state", "sender_pincode",
        "receiver_name", "receiver_phone", "receiver_email", "receiver_address",
        "receiver_city", "receiver_state", "receiver_pincode", "receiver_country",
        "actual_weight", "length", "width", "height", "category",
        "item_description", "declared_value", "courier_name", "payment_mode"
    ]
    sample_rows = [
        [
            "Alpha Logistics Sender", "+91 9876543210", "sender@company.com", "42 Mount Road, Guindy",
            "Chennai", "Tamil Nadu", "600032",
            "John Smith", "+44 7911 123456", "john.smith@ukclient.co.uk", "10 Downing Street, Westminster",
            "London", "Greater London", "SW1A 2AA", "United Kingdom",
            "2.5", "30", "20", "15", "Commercial Cargo",
            "Sample Garments & Fabric Swatches", "150.00", "DHL Express", "prepaid_online"
        ],
        [
            "Alpha Logistics Sender", "+91 9876543210", "sender@company.com", "42 Mount Road, Guindy",
            "Chennai", "Tamil Nadu", "600032",
            "Fatima Al-Mansoor", "+971 50 123 4567", "fatima@gulfretail.ae", "Flat 402, Marina Promenade",
            "Dubai", "Dubai", "00000", "United Arab Emirates",
            "1.2", "20", "15", "10", "Document",
            "Legal & Notarized Contracts", "50.00", "FedEx Priority", "prepaid_online"
        ]
    ]
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(headers)
    for row in sample_rows:
        writer.writerow(row)
    csv_bytes = output.getvalue().encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="uniex_bulk_shipments_template.csv"'},
    )


@router.post("/bulk-import", response_model=BulkImportSummaryOut)
async def bulk_import_shipments(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: Optional[int] = Depends(get_tenant_id),
):
    """Bulk import shipments via CSV file. Validates each row, creates shipments,
    enforces tenant plan quotas, and returns comprehensive row-by-row results."""
    contents = await file.read()
    try:
        text = contents.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = contents.decode("latin-1")

    reader = csv.DictReader(io.StringIO(text))
    rows = list(reader)
    if not rows:
        raise HTTPException(status_code=400, detail="The uploaded CSV file is empty.")

    if len(rows) > 500:
        raise HTTPException(status_code=400, detail="Bulk import is limited to 500 shipments per batch.")

    if tenant_id:
        from app.core.tenant import check_tenant_shipment_quota
        from app.models.tenant import Tenant
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            check_tenant_shipment_quota(t_obj, db, additional_count=len(rows))

    successes = []
    errors = []

    def _clean_val(d: dict, *keys) -> Optional[str]:
        for k in keys:
            for actual_k in d:
                if actual_k and actual_k.strip().lower() == k.lower():
                    v = d[actual_k]
                    if v is not None and str(v).strip():
                        return str(v).strip()
        return None

    for idx, raw_row in enumerate(rows, start=2):
        try:
            receiver_country = _clean_val(raw_row, "receiver_country", "destination_country", "country")
            if not receiver_country:
                raise ValueError("Missing mandatory column 'receiver_country'")

            receiver_name = _clean_val(raw_row, "receiver_name", "consignee_name", "to_name") or "Consignee"
            receiver_phone = _clean_val(raw_row, "receiver_phone", "to_phone", "phone") or ""
            receiver_email = _clean_val(raw_row, "receiver_email", "to_email", "email") or ""
            receiver_address = _clean_val(raw_row, "receiver_address", "to_address", "street_address") or "Street Address"
            receiver_city = _clean_val(raw_row, "receiver_city", "to_city", "city") or "City"
            receiver_state = _clean_val(raw_row, "receiver_state", "to_state", "state") or receiver_city
            receiver_pincode = _clean_val(raw_row, "receiver_pincode", "to_pincode", "pincode", "postal_code") or ""

            sender_name = _clean_val(raw_row, "sender_name", "shipper_name") or current_user.full_name or "Shipper"
            sender_phone = _clean_val(raw_row, "sender_phone", "shipper_phone") or current_user.phone or "+919876543210"
            sender_email = _clean_val(raw_row, "sender_email", "shipper_email") or current_user.email or ""
            sender_address = _clean_val(raw_row, "sender_address", "shipper_address") or "Hub Origin Address"
            sender_city = _clean_val(raw_row, "sender_city", "shipper_city") or "Chennai"
            sender_state = _clean_val(raw_row, "sender_state", "shipper_state") or "Tamil Nadu"
            sender_pincode = _clean_val(raw_row, "sender_pincode", "shipper_pincode") or "600001"

            weight_str = _clean_val(raw_row, "actual_weight", "weight_kg", "weight") or "1.0"
            try:
                actual_weight = float(weight_str)
                if actual_weight <= 0:
                    actual_weight = 1.0
            except ValueError:
                actual_weight = 1.0

            length_val = float(_clean_val(raw_row, "length") or 10.0)
            width_val = float(_clean_val(raw_row, "width") or 10.0)
            height_val = float(_clean_val(raw_row, "height") or 10.0)
            category = _clean_val(raw_row, "category", "shipment_category") or "Commercial Cargo"
            item_desc = _clean_val(raw_row, "item_description", "description", "contents") or "Merchandise Goods"
            decl_val = float(_clean_val(raw_row, "declared_value", "value") or 100.0)
            courier_name = _clean_val(raw_row, "courier_name", "carrier")
            payment_mode = _clean_val(raw_row, "payment_mode") or "prepaid_online"

            shipment_in = ShipmentCreate(
                sender_name=sender_name,
                sender_phone=sender_phone,
                sender_email=sender_email,
                sender_address=sender_address,
                sender_city=sender_city,
                sender_state=sender_state,
                sender_pincode=sender_pincode,
                receiver_name=receiver_name,
                receiver_phone=receiver_phone,
                receiver_email=receiver_email,
                receiver_address=receiver_address,
                receiver_city=receiver_city,
                receiver_state=receiver_state,
                receiver_pincode=receiver_pincode,
                receiver_country=receiver_country,
                actual_weight=actual_weight,
                length=length_val,
                width=width_val,
                height=height_val,
                category=category,
                item_description=item_desc,
                declared_value=decl_val,
                courier_name=courier_name,
                payment_mode=payment_mode,
            )

            target_customer_id = current_user.id
            if getattr(current_user, "role", "") in ("admin", "superadmin", "operations", "hub_manager"):
                existing = None
                if sender_phone:
                    existing = db.query(User).filter(User.tenant_id == tenant_id, User.phone == sender_phone).first()
                if not existing and sender_email:
                    existing = db.query(User).filter(User.tenant_id == tenant_id, User.email == sender_email).first()
                if existing:
                    target_customer_id = existing.id

            created = create_shipment(
                db,
                shipment_in,
                target_customer_id,
                tenant_id=tenant_id,
                allow_admin_carrier_override=current_user.role in ("admin", "superadmin", "operations", "hub_manager"),
            )
            successes.append(BulkImportItemOut(
                row=idx,
                id=created.id,
                booking_number=created.booking_number,
                awb_number=created.awb_number or created.booking_number,
                receiver_name=created.receiver_name,
                receiver_country=created.receiver_country,
                actual_weight=created.actual_weight,
                total_price=created.total_price,
                courier_name=created.courier_name,
                status=created.status,
            ))
        except Exception as e:
            errors.append(BulkImportErrorOut(
                row=idx,
                error=str(e),
                data=raw_row,
            ))

    return BulkImportSummaryOut(
        total_rows=len(rows),
        success_count=len(successes),
        error_count=len(errors),
        created_shipments=successes,
        errors=errors,
    )


@router.get("/{id}/thermal-zpl", dependencies=[Depends(require_tenant_feature("direct_thermal"))])
def get_shipment_thermal_zpl(
    id: int,
    db: Session = Depends(get_db),
    tenant_id: Optional[int] = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin", "operations", "hub_manager")),
):
    """MOD-PRINT: Generate industrial 203 DPI Zebra Programming Language (ZPL II) code for 4x6 direct thermal label printers.
    Gated by MOD-PRINT (direct_thermal) plugin entitlement.
    """
    q = db.query(Shipment).filter(Shipment.id == id)
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    awb = shipment.awb_number or shipment.carrier_awb or f"UNIEX-{shipment.id}"
    sender = shipment.sender_name or "Sender"
    receiver = shipment.receiver_name or "Consignee"
    dest = f"{shipment.receiver_city or ''}, {shipment.receiver_country or 'IN'}"
    weight = f"{float(shipment.chargeable_weight or shipment.actual_weight or 0.5):.2f} KG"
    svc = shipment.courier_name or "EXPRESS"

    zpl = (
        "^XA\n"
        "^PW812\n"
        "^LL1218\n"
        "^LH0,0\n"
        "^FO50,50^A0N,40,40^FDUNIEX EXPRESS - ICMS AUTOPILOT^FS\n"
        "^FO50,100^GB712,3,3^FS\n"
        f"^FO50,120^A0N,30,30^FDAWB: {awb}^FS\n"
        f"^FO50,170^BY3,3,100^BCN,100,Y,N,N^FD{awb}^FS\n"
        "^FO50,300^GB712,2,2^FS\n"
        f"^FO50,320^A0N,28,28^FDTO: {receiver}^FS\n"
        f"^FO50,360^A0N,24,24^FDDEST: {dest}^FS\n"
        f"^FO50,400^A0N,24,24^FDPIN: {shipment.receiver_pincode or ''}^FS\n"
        "^FO50,440^GB712,2,2^FS\n"
        f"^FO50,460^A0N,24,24^FDFROM: {sender} ({shipment.sender_city or 'IN'})^FS\n"
        f"^FO50,500^A0N,28,28^FDWEIGHT: {weight} | SERVICE: {svc}^FS\n"
        "^FO50,550^GB712,3,3^FS\n"
        "^FO50,580^A0N,22,22^FDDIRECT THERMAL 4X6 PRINT ENGINE (MOD-PRINT)^FS\n"
        "^XZ\n"
    )
    return Response(content=zpl, media_type="text/plain")


@router.post("/batch-labels", dependencies=[Depends(require_tenant_feature("direct_thermal"))])
def generate_batch_labels_pdf(
    body: BatchLabelsIn,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
    tenant_id: Optional[int] = Depends(get_tenant_id),
):
    """Generate and stream a merged 4\" x 6\" direct thermal shipping label roll PDF
    for multiple selected shipments."""
    if not body.shipment_ids:
        raise HTTPException(status_code=400, detail="No shipment IDs provided")

    q = db.query(Shipment).filter(Shipment.id.in_(body.shipment_ids))
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    if current_user and getattr(current_user, "role", "") == "customer":
        q = q.filter(Shipment.customer_id == current_user.id)

    shipments = q.all()
    if not shipments:
        raise HTTPException(status_code=404, detail="No valid shipments found for the provided IDs")

    from app.models.tenant import TenantBranding
    from app.services.shipment_service import allocate_awb
    from app.services.document_service import generate_awb_label_pdf
    from pypdf import PdfWriter, PdfReader

    writer = PdfWriter()
    count = 0

    for s in shipments:
        if not (s.awb_number or s.carrier_awb):
            s.awb_number = allocate_awb(db)
            db.commit()
            db.refresh(s)

        branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == s.tenant_id).first()
        try:
            pdf_bytes = generate_awb_label_pdf(s, branding=branding)
            reader = PdfReader(io.BytesIO(pdf_bytes))
            for page in reader.pages:
                writer.add_page(page)
            count += 1
        except Exception as exc:
            logging.getLogger(__name__).error(f"Error generating label for shipment {s.id}: {exc}", exc_info=True)
            continue

    if count == 0:
        raise HTTPException(status_code=400, detail="Failed to generate any thermal labels for the selected shipments")

    out_buf = io.BytesIO()
    writer.write(out_buf)
    pdf_output = out_buf.getvalue()

    filename = f"Batch_Labels_{datetime.date.today().isoformat()}_{count}_shipments.pdf"
    return Response(
        content=pdf_output,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/{shipment_id}/clone", response_model=ShipmentOut, status_code=201)
def clone_shipment(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Clone a shipment, creating a new draft with the same sender/receiver/package details but a fresh status."""
    if current_user.role not in ("admin", "superadmin", "operations", "hub_manager"):
        raise HTTPException(status_code=403, detail="Not authorized to clone shipments")

    original = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)

    cloned_req = ShipmentCreate(
        customer_id=original.customer_id,
        sender_name=original.sender_name,
        sender_phone=original.sender_phone,
        sender_email=original.sender_email,
        sender_address=original.sender_address,
        sender_pincode=original.sender_pincode,
        sender_city=original.sender_city,
        sender_state=original.sender_state,
        receiver_name=original.receiver_name,
        receiver_phone=original.receiver_phone,
        receiver_email=original.receiver_email,
        receiver_address=original.receiver_address,
        receiver_city=original.receiver_city,
        receiver_state=original.receiver_state,
        receiver_pincode=original.receiver_pincode,
        receiver_country=original.receiver_country,
        actual_weight=original.actual_weight,
        length=original.length,
        width=original.width,
        height=original.height,
        category=original.category,
        description=original.description,
        item_description=original.item_description,
        declared_value=original.declared_value,
        special_instructions=original.special_instructions,
        insurance=bool(original.insurance),
        insurance_value=original.insurance_value,
        courier_name=original.recommended_courier_name or original.courier_name,
        service_name=original.service_name,
        carrier_code=original.carrier_code or original.recommended_carrier_code,
        payment_mode=original.payment_mode or "prepaid_online",
    )

    return create_shipment(
        db,
        cloned_req,
        original.customer_id,
        tenant_id=tenant_id,
        allow_admin_carrier_override=False,
    )


@router.get("", response_model=List[ShipmentOut])
def list_shipments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: Optional[int] = None,
    skip: Optional[int] = None,
    date_from: Optional[datetime.date] = None,
    date_to: Optional[datetime.date] = None,
):
    return get_user_shipments(
        db,
        current_user.id,
        status=status,
        search=search,
        limit=limit,
        skip=skip,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/my-shipments", response_model=List[ShipmentOut])
def list_my_shipments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: Optional[int] = None,
    skip: Optional[int] = None,
    date_from: Optional[datetime.date] = None,
    date_to: Optional[datetime.date] = None,
):
    """Customer endpoint: retrieve own shipments."""
    return get_user_shipments(
        db,
        current_user.id,
        status=status,
        search=search,
        limit=limit,
        skip=skip,
        date_from=date_from,
        date_to=date_to,
    )


# Public tracking endpoint — must be defined before /{shipment_id} to avoid clash
@router.get("/track/{booking_number}", response_model=PublicTrackingOut, tags=["tracking"])
@limiter.limit(settings.TRACKING_RATE_LIMIT)
def track_by_booking_number(
    request: Request,
    booking_number: str,
    db: Session = Depends(get_db),
):
    """Public endpoint: status and route for a booking number."""
    from app.core.deps import resolve_tenant_from_request
    tenant_id = resolve_tenant_from_request(request, db)
    return get_public_tracking(db, booking_number, tenant_id=tenant_id)


@router.get("/{shipment_id}/proforma-data")
def get_shipment_proforma_data(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer endpoint to retrieve actual proforma invoice data."""
    from app.api.admin_invoices import _get_or_create_invoice, _to_detail_out

    shipment = get_shipment_by_id(db, shipment_id, current_user)
    invoice = _get_or_create_invoice(shipment, db, current_user.tenant_id)
    detail = _to_detail_out(invoice)
    result = detail.model_dump()

    # Suppress placeholder text that can appear in Quick Booking shipments
    _PH = {"to be filled", "admin/ops", "ops entry", "pending ops", "0000000000", "+0000", "consignee@example"}
    def _is_ph(v: str) -> bool:
        vl = (v or "").lower()
        return any(f in vl for f in _PH)

    if _is_ph(result.get("shipper_name") or ""):
        result["shipper_name"] = (current_user.full_name or "Shipper").upper()
    if _is_ph(result.get("shipper_address") or ""):
        result["shipper_address"] = ""
    if _is_ph(result.get("shipper_phone") or ""):
        result["shipper_phone"] = ""

    if shipment.receiver_address_pending or _is_ph(result.get("consignee_name") or ""):
        result["consignee_name"] = "DETAILS TO BE CONFIRMED"
        result["consignee_address"] = ""
        result["consignee_phone"] = ""

    # Expose category so the frontend can decide whether to show the FREE SAMPLE notice
    result["shipment_category"] = shipment.category or ""

    # Expose actual package dimensions from shipment
    result["length"] = shipment.length
    result["width"] = shipment.width
    result["height"] = shipment.height
    l = int(round(shipment.length)) if shipment.length else None
    w = int(round(shipment.width)) if shipment.width else None
    h = int(round(shipment.height)) if shipment.height else None
    if l and w and h:
        result["box_dimensions"] = f"{l}x{w}x{h} CM"
    else:
        result["box_dimensions"] = "20x20x20 CM"

    return result


@router.get("/receipt/{query}", response_model=ShipmentOut)
def get_shipment_receipt(
    query: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Retrieve full shipment data for printable tax invoice and consignment receipt.
    Allows query by booking_number, AWB, invoice_number, or numeric ID.

    Requires authentication for numeric ID lookups, but allows exact secret booking_number
    or AWB lookups so customer receipt and proforma links work seamlessly.
    """
    clean_q = query.strip()
    shipment = None
    if clean_q.isdigit():
        shipment = db.query(Shipment).filter(Shipment.id == int(clean_q)).first()
    if not shipment:
        upper_q = clean_q.upper()
        shipment = db.query(Shipment).filter(
            (Shipment.booking_number == upper_q) |
            (Shipment.awb_number == upper_q) |
            (Shipment.invoice_number == upper_q) |
            (Shipment.booking_number == clean_q)
        ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment receipt not found")

    is_exact_code = clean_q.upper() in (
        shipment.booking_number.upper(),
        (shipment.awb_number or "").upper(),
        (shipment.invoice_number or "").upper()
    )
    if not is_exact_code:
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication required")
        _authorize_shipment_access(shipment, current_user)
    elif current_user:
        # Staff users must NEVER view receipts belonging to another tenant
        if current_user.role not in ("customer", "superadmin"):
            if current_user.tenant_id is not None and shipment.tenant_id != current_user.tenant_id:
                raise HTTPException(status_code=404, detail="Shipment receipt not found")
        else:
            try:
                _authorize_shipment_access(shipment, current_user)
            except HTTPException:
                pass

    # Auto-allocate AWB if not yet present
    if not shipment.awb_number:
        shipment.awb_number = allocate_awb(db)
        shipment.updated_at = datetime.datetime.utcnow()
        db.commit()
        db.refresh(shipment)

    return ShipmentOut.model_validate(shipment)


@router.get("/{shipment_id}", response_model=ShipmentOut)
def get_shipment(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_shipment_by_id(db, shipment_id, current_user)


# A parcel must not be labelled, manifested or flown without a delivery address.
# Everything up to and including hub intake is allowed while it is outstanding,
# which is what makes "book now, address later" safe.
ADDRESS_REQUIRED_STATUSES = {
    "awb_generated", "vendor_allocated", "manifested", "dispatched", "in_transit",
    "arrived_destination", "customs_cleared", "out_for_delivery", "delivered",
}


# ── Admin / Operations endpoints ──────────────────────────────────────────────

@router.post("/{shipment_id}/switch-to-cod", response_model=ShipmentOut)
def switch_to_cash_on_pickup(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("customer")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Let a customer whose online payment failed keep the booking by paying cash
    at pickup instead. Only an unpaid, not-yet-confirmed booking of their own can
    be switched; the result matches a booking that was made as Cash on Pickup."""
    from app.services.shipment_service import auto_assign_pickup

    shipment = (
        db.query(Shipment)
        .filter(Shipment.id == shipment_id, Shipment.tenant_id == tenant_id)
        .with_for_update()
        .first()
    )
    if not shipment or shipment.customer_id != current_user.id:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    if (shipment.payment_mode or "").lower() in ("cash_on_pickup", "pay_on_pickup"):
        db.commit()  # release the lock; already switched — safe to call twice
        return ShipmentOut.model_validate(shipment)
    if (shipment.payment_status or "").lower() == "paid":
        raise HTTPException(status_code=400, detail="This booking is already paid.")
    if (shipment.status or "").lower() not in ("payment_pending", "pending"):
        raise HTTPException(status_code=400, detail="The payment method can no longer be changed for this booking.")
    if (shipment.wallet_amount_used or 0) > 0:
        raise HTTPException(
            status_code=400,
            detail="Part of this booking was paid from your wallet. Please contact support to change the payment method.",
        )

    shipment.payment_mode = "cash_on_pickup"
    shipment.status = "booked"
    shipment.updated_at = datetime.datetime.utcnow()
    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="booked",
        title="Booking Confirmed (Cash on Pickup)",
        source="Customer App",
        location="India",
        description="Online payment was not completed; the customer chose Cash on Pickup. Awaiting doorstep collection.",
        timestamp=datetime.datetime.utcnow(),
    ))
    db.add(Notification(
        user_id=current_user.id,
        title="Shipment Booked",
        message=f"Your booking {shipment.booking_number} is confirmed with Cash on Pickup.",
        type="shipment",
        reference_id=shipment.booking_number,
    ))
    auto_assign_pickup(db, shipment)
    db.commit()
    db.refresh(shipment)

    try:
        notification_service.send_booking_confirmation(
            phone=shipment.sender_phone,
            booking_number=shipment.booking_number,
            courier_name=shipment.courier_name or "TBD",
            total_price=shipment.total_price or 0.0,
            receiver_country=shipment.receiver_country,
        )
    except Exception:
        pass
    audit_service.record(
        db,
        action="SHIPMENT_SWITCHED_TO_COD",
        actor=current_user,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={"booking_number": shipment.booking_number, "payment_mode": "cash_on_pickup"},
        commit=True,
    )
    return ShipmentOut.model_validate(shipment)


@router.patch("/{shipment_id}/measurements", response_model=ShipmentOut)
def update_measurements(
    shipment_id: int,
    body: ShipmentMeasurementIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OPS_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Set verified actual weight, volumetric weight, and box dimensions for a shipment."""
    endpoint = f"PATCH /shipments/{shipment_id}/measurements"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    check_advancement_prerequisites(db, shipment, "weight_verified")
    updated = update_shipment_measurements(db, shipment, body, current_user)
    out_data = ShipmentOut.model_validate(updated)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, out_data.model_dump(mode="json"))
    return out_data


def _auto_book_atlantic_if_needed(db: Session, shipment: Shipment) -> None:
    """Automatically books consignment with Atlantic Courier Cloud API if assigned to Atlantic and real AWB not yet generated."""
    try:
        import json
        from app.carriers.base import CarrierShipmentRequest, CredentialStatus
        from app.carriers.registry import carrier_registry
        from app.models.carrier import CarrierShipment

        c_code = carrier_registry.resolve_carrier_code(shipment.carrier_code or shipment.courier_name)
        if c_code != "atlantic":
            return

        adapter = carrier_registry.get("atlantic")
        if not adapter or adapter.get_credential_status() != CredentialStatus.LIVE:
            return

        has_real_awb = bool(
            shipment.carrier_awb
            and not (shipment.carrier_awb.startswith("ATL") and len(shipment.carrier_awb) == 10)
            and not shipment.carrier_awb.startswith("MANUAL")
        )
        if has_real_awb:
            return

        boxes = []
        if shipment.boxes_detail:
            try:
                raw_b = json.loads(shipment.boxes_detail) if isinstance(shipment.boxes_detail, str) else shipment.boxes_detail
                if isinstance(raw_b, list):
                    boxes = raw_b
            except Exception:
                pass

        idemp_key = f"AUTO-ATL-{shipment.id}-{shipment.booking_number}"[:128]
        existing_cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment.id).first()
        if existing_cs and existing_cs.status == "pending_confirmation":
            return
        req_c = CarrierShipmentRequest(
            shipment_id=shipment.id,
            booking_number=shipment.booking_number,
            master_awb=shipment.awb_number or shipment.booking_number,
            service_code=shipment.service_name or "FEDEX",
            sender_name=shipment.sender_name or "UniEx Shipper",
            sender_phone=shipment.sender_phone or "9840012345",
            sender_address=shipment.sender_address or "12 Anna Salai",
            sender_city=shipment.sender_city or "Chennai",
            sender_pincode=shipment.sender_pincode or "600001",
            receiver_name=shipment.receiver_name or "Consignee",
            receiver_phone=shipment.receiver_phone or "9876543210",
            receiver_address=shipment.receiver_address or "Destination Address",
            receiver_city=shipment.receiver_city or "Destination City",
            receiver_country=shipment.receiver_country or "US",
            receiver_pincode=shipment.receiver_pincode or "10001",
            actual_weight=float(shipment.actual_weight or 1.0),
            chargeable_weight=float(shipment.chargeable_weight or shipment.actual_weight or 1.0),
            category=shipment.category or "parcel",
            item_description=shipment.item_description or shipment.description or "General Goods",
            declared_value=float(shipment.declared_value or 500.0),
            currency=shipment.currency or "INR",
            boxes=boxes if boxes else None,
            idempotency_key=idemp_key,
        )
        c_resp = adapter.create_shipment(req_c)
        if c_resp.success and c_resp.carrier_awb:
            shipment.carrier_awb = c_resp.carrier_awb
            shipment.carrier_code = "ATLANTIC"
            shipment.courier_name = adapter.display_name
            cs = existing_cs or CarrierShipment(
                shipment_id=shipment.id,
                idempotency_key=idemp_key,
            )
            cs.carrier_code = "atlantic"
            cs.carrier_service = c_resp.service_name
            cs.carrier_shipment_id = c_resp.carrier_shipment_id
            cs.carrier_tracking_number = c_resp.carrier_awb
            cs.status = c_resp.status
            cs.label_format = c_resp.label_format or "pdf"
            cs.label_data = c_resp.label_data
            cs.label_url = c_resp.label_url
            cs.raw_response = json.dumps(c_resp.raw_response) if c_resp.raw_response else None
            if not existing_cs:
                db.add(cs)
            logger.info("Auto-booked shipment %s with Atlantic. Carrier AWB: %s", shipment.id, c_resp.carrier_awb)
        elif not c_resp.success:
            shipment.assignment_pending_reason = c_resp.error_message or "Carrier booking could not be completed."
            logger.warning("carrier_request_failed carrier=atlantic operation=create_shipment outcome=%s shipment_id=%s", c_resp.status, shipment.id)
            if c_resp.status == "pending_confirmation":
                pending = existing_cs or CarrierShipment(shipment_id=shipment.id, idempotency_key=idemp_key)
                pending.carrier_code = "atlantic"
                pending.carrier_service = adapter.display_name
                pending.carrier_tracking_number = pending.carrier_tracking_number or f"PENDING-{shipment.id}"
                pending.status = "pending_confirmation"
                pending.last_sync_status = "PENDING"
                pending.last_sync_error = "Carrier booking outcome is being verified."
                pending.raw_response = json.dumps({"outcome": "unknown", "retry_safe": False})
                if not existing_cs:
                    db.add(pending)
    except Exception as exc:
        logger.warning("carrier_request_failed carrier=atlantic operation=create_shipment failure_type=%s shipment_id=%s", type(exc).__name__, shipment.id)
        shipment.assignment_pending_reason = "Carrier booking outcome is being verified."
        pending_key = f"AUTO-ATL-{shipment.id}-{shipment.booking_number}"[:128]
        pending = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment.id).first()
        if not pending:
            pending = CarrierShipment(shipment_id=shipment.id, idempotency_key=pending_key, carrier_code="atlantic", carrier_service="Atlantic Courier", carrier_tracking_number=f"PENDING-{shipment.id}", status="pending_confirmation", last_sync_status="PENDING", last_sync_error="Carrier booking outcome is being verified.", raw_response=json.dumps({"outcome": "unknown", "retry_safe": False}))
            db.add(pending)


@router.post("/{shipment_id}/assign-carrier", response_model=ShipmentOut)
def assign_carrier_endpoint(
    shipment_id: int,
    body: CarrierAssignmentIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin / Ops: assign or approve 3PL carrier for a shipment.
    Supports 1-click approval of recommended least-cost vendor or manual vendor override.
    """
    if current_user.role not in VENDOR_ASSIGN_ROLES:
        raise HTTPException(status_code=403, detail="Only admin or operations users can assign a vendor.")
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    resolve_vendor(db, body.carrier_code)  # reject an unknown / blank / inactive vendor before anything else
    target_st = "vendor_allocated" if shipment.status in ("received_hub", "weight_verified", "awb_generated") else shipment.status
    check_advancement_prerequisites(db, shipment, target_st)

    # Validates the vendor, persists it, advances status and writes the audit entry.
    assign_vendor(
        db, shipment, body.carrier_code, current_user,
        courier_name=body.courier_name, service_name=body.service_name, source="assign-carrier",
        # Booking with the vendor an admin just assigned (e.g. Atlantic live API) is part of this explicit action.
        after_assign=lambda s: _auto_book_atlantic_if_needed(db, s),
    )
    db.commit()

    db.refresh(shipment)
    return shipment


class VendorSelectionConfirmIn(BaseModel):
    """An admin's confirmation of one reviewed vendor + service from the comparison."""
    carrier_code: str
    service_name: str
    # The vendor cost the admin reviewed; a change since then is reported instead of silently applied.
    reviewed_vendor_cost: Optional[float] = None
    # Required when the chosen rate card is flagged stale.
    acknowledge_stale: bool = False


@router.get("/{shipment_id}/vendor-options")
def get_vendor_options(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin / Ops: eligible vendors and services for this shipment, side by side.

    Read-only: nothing is assigned. Values a rate card does not provide are returned as null.
    """
    if current_user.role not in VENDOR_ASSIGN_ROLES:
        raise HTTPException(status_code=403, detail="Only admin or operations users can compare vendors.")
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    try:
        comparison = vendor_comparison_service.compare_vendors(db, shipment, tenant_id=tenant_id)
    except HTTPException:
        raise
    except Exception as exc:  # quote engine / rate data failure: retryable, never a partial guess
        logger.warning("Vendor comparison failed for shipment %s: %s", shipment_id, exc)
        raise HTTPException(status_code=503, detail="Vendor rates could not be loaded. Try again.")
    comparison["assignable"] = shipment.status not in _VENDOR_LOCKED_STATUSES
    comparison["shipment_status"] = shipment.status
    return comparison


@router.post("/{shipment_id}/confirm-vendor", response_model=ShipmentOut)
def confirm_vendor_selection(
    shipment_id: int,
    body: VendorSelectionConfirmIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin / Ops: confirm the reviewed vendor + service. Re-checks it against the current rate
    cards, then persists that exact vendor and service (booking, dispatch and audit use them)."""
    if current_user.role not in VENDOR_ASSIGN_ROLES:
        raise HTTPException(status_code=403, detail="Only admin or operations users can assign a vendor.")
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    resolve_vendor(db, body.carrier_code)
    try:
        comparison = vendor_comparison_service.compare_vendors(db, shipment, tenant_id=tenant_id)
    except Exception as exc:
        logger.warning("Vendor re-check failed for shipment %s: %s", shipment_id, exc)
        raise HTTPException(status_code=503, detail="Vendor rates could not be re-checked. Nothing was changed; try again.")
    option = vendor_comparison_service.find_option(comparison, body.carrier_code, body.service_name)
    if option is None:
        raise HTTPException(
            status_code=409,
            detail="The selected vendor and service are no longer available for this shipment. Refresh the comparison and choose again.",
        )
    if option["rate_stale"] and not body.acknowledge_stale:
        raise HTTPException(
            status_code=409,
            detail=f"The {option['courier_name']} rate card was last updated {option['rate_age_days']} days ago. Confirm that you accept a possibly outdated rate.",
        )
    if (body.reviewed_vendor_cost is not None and option["vendor_cost"] is not None
            and abs(option["vendor_cost"] - body.reviewed_vendor_cost) > vendor_comparison_service.COST_TOLERANCE):
        raise HTTPException(
            status_code=409,
            detail=f"The rate changed from {body.reviewed_vendor_cost:.2f} to {option['vendor_cost']:.2f} since you reviewed it. Review the comparison again.",
        )
    target_st = "vendor_allocated" if shipment.status in ("received_hub", "weight_verified", "awb_generated") else shipment.status
    check_advancement_prerequisites(db, shipment, target_st)

    # If Atlantic Courier is selected, allow admin to override the underlying linehaul (e.g. FEDEX or UPS)
    chosen_service = body.service_name if (option["carrier_code"] == "ATLANTIC" and body.service_name) else option["service_name"]

    assign_vendor(
        db, shipment, option["carrier_code"], current_user,
        courier_name=option["courier_name"], service_name=chosen_service,
        service_tier=option["service_tier"], source="vendor-comparison",
        audit_extra={
            "selected_vendor_cost": option["vendor_cost"],
            "selected_transit": option["transit"],
            "rate_as_of": option["rate_as_of"],
            "rate_stale_acknowledged": bool(option["rate_stale"] and body.acknowledge_stale),
            "was_recommended": option["recommended"],
            "options_compared": len(comparison["options"]),
        },
        after_assign=lambda s: _auto_book_atlantic_if_needed(db, s),
    )
    db.commit()
    db.refresh(shipment)
    return shipment


@router.patch("/{shipment_id}/status", response_model=ShipmentOut)
def update_shipment_status(
    shipment_id: int,
    body: StatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OPS_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Update shipment status and auto-create a rich tracking event."""
    endpoint = f"PATCH /shipments/{shipment_id}/status"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    prev_status = shipment.status

    # Extract string status value and validate transition
    raw_status = body.status.value if isinstance(body.status, ShipmentStatus) else str(body.status)
    status_str = validate_status_transition(shipment.status, raw_status)

    if current_user.role in ("pickup_executive", "driver"):
        if status_str == "delivered" and not shipment.pod:
            raise HTTPException(
                status_code=403,
                detail="Proof of delivery (POD) is required before field roles can mark a shipment as delivered. Use POST /shipments/{id}/pod.",
            )
        if status_str not in FIELD_ALLOWED_STATUS_TARGETS:
            raise HTTPException(
                status_code=403,
                detail="Field roles may only transition shipments to specific field statuses.",
            )
        if status_str == "picked_up" and not getattr(shipment, "is_pickup_otp_verified", False) and not settings.ALLOW_DEV_OTP:
            raise HTTPException(
                status_code=403,
                detail="Pickup Executives must verify the Customer Handover OTP before marking as picked up. Please use the Field Operations / Delivery workspace.",
            )

    # When ops/admin (or in test dev OTP mode) advances a cash-on-pickup shipment to/past picked_up,
    # record cash collection so the universal advancement prerequisite passes.
    if (shipment.payment_mode or "").lower() in ("cash_on_pickup", "pay_on_pickup"):
        if status_str not in ("pickup_assigned", "assigned", "driver_assigned", "booked"):
            if current_user.role in ("operations", "admin", "hub_manager", "superadmin", "pickup_executive") or settings.ALLOW_DEV_OTP:
                if (shipment.payment_status or "").lower() not in ("paid", "cash_collected"):
                    shipment.payment_status = "cash_collected"
                    cash_service.record_cod_collection(db, shipment, current_user.id, "Recorded when staff advanced the shipment")

    # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
    check_advancement_prerequisites(db, shipment, status_str)

    if status_str in ("vendor_allocated", "dispatched", "manifested", "carrier_handed_over", "in_transit"):
        from app.services.release_service import evaluate_release_gate
        gate = evaluate_release_gate(db, shipment, commit=False)
        if not gate.is_ready_for_release and not gate.is_overridden:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot dispatch shipment {shipment.booking_number}: release gate blocked ({gate.failure_notes}).",
            )

    shipment.status = status_str
    shipment.updated_at = datetime.datetime.utcnow()

    # Automatically book with live carrier (e.g. Atlantic) if advancing to carrier allocated/dispatched
    if status_str in ("vendor_allocated", "carrier_handed_over", "dispatched"):
        _auto_book_atlantic_if_needed(db, shipment)

    # Mark cash-on-pickup shipments as cash_collected upon delivery or pickup.
    _CASH_MODES_DEL = {"cash_on_pickup", "pay_on_pickup"}
    if status_str in ("delivered", "picked_up") and (shipment.payment_mode or "").lower() in _CASH_MODES_DEL:
        if (shipment.payment_status or "").lower() not in ("paid", "cash_collected"):
            shipment.payment_status = "cash_collected"
            cash_service.record_cod_collection(db, shipment, current_user.id, "Recorded on delivery / pickup status update")

    # Cancelling a paid shipment refunds the customer's wallet (idempotently),
    # withholding a cancellation fee only when it was already picked up. This is
    # folded into the same commit as the status change so the refund and the
    # cancelled state land atomically. No-op when nothing was paid or when this
    # is a repeat cancellation (the refund credit is deduped by reference).
    refund_summary = None
    if status_str == "cancelled" and prev_status != "cancelled":
        refund_summary = _refund_on_cancel(db, shipment, prev_status)
        release_coupon_for_shipment(db, shipment)

    default_title, default_desc = STATUS_INFO.get(
        status_str, (status_str.replace("_", " ").title(), f"Status updated to {status_str}.")
    )
    title = body.title or default_title
    description = body.description or default_desc
    if refund_summary and refund_summary.get("refund_amount", 0) > 0:
        fee = refund_summary.get("cancellation_fee", 0.0)
        description = (
            f"{description} Refund of ₹{refund_summary['refund_amount']:,.2f} credited to wallet"
            + (f" (₹{fee:,.2f} cancellation fee withheld)." if fee else ".")
        )
    location = body.location or ("Chennai Hub" if "hub" in status_str else shipment.receiver_country)
    source = body.source or "Operations"

    # Deduplicate rapid repeated clicks / status updates for same status within 60s
    last_event = db.query(TrackingEvent).filter(
        TrackingEvent.shipment_id == shipment.id
    ).order_by(TrackingEvent.id.desc()).first()

    is_duplicate = (
        last_event is not None
        and last_event.status == status_str
        and last_event.timestamp is not None
        and (datetime.datetime.utcnow() - last_event.timestamp).total_seconds() < 60
    )

    if not is_duplicate:
        event = TrackingEvent(
            shipment_id=shipment.id,
            status=status_str,
            title=title,
            source=source,
            location=location,
            description=description,
            timestamp=datetime.datetime.utcnow(),
        )
        db.add(event)

    # In-app notification for the customer
    notif = Notification(
        user_id=shipment.customer_id,
        title=f"Shipment {title}",
        message=f"{shipment.booking_number}: {description}",
        type="shipment",
        reference_id=shipment.booking_number,
    )
    db.add(notif)

    db.commit()
    db.refresh(shipment)

    if refund_summary is not None:
        audit_service.record(
            db,
            action="SHIPMENT_CANCELLED_REFUND",
            actor=current_user,
            entity_type="shipment",
            entity_id=shipment.id,
            new_value={
                "booking_number": shipment.booking_number,
                "prev_status": prev_status,
                "refund_amount": refund_summary.get("refund_amount"),
                "cancellation_fee": refund_summary.get("cancellation_fee"),
                "payment_status": shipment.payment_status,
            },
            commit=True,
        )

    # Notify customer by email + WhatsApp/SMS (no-ops if not configured)
    customer = db.query(User).filter(User.id == shipment.customer_id).first()
    if customer:
        if customer.email and getattr(customer, 'tracking_alerts', True):
            send_status_update(
                to_email=customer.email,
                customer_name=customer.full_name or customer.email,
                booking_number=shipment.booking_number,
                new_status=status_str,
                receiver_name=shipment.receiver_name,
                receiver_country=shipment.receiver_country,
            )
        # WhatsApp / SMS fallback — sender phone preferred, customer phone as fallback
        phone = shipment.sender_phone or getattr(customer, 'phone', None)
        if phone:
            try:
                send_branded_shipment_notification(
                    tenant_id=tenant_id,
                    to_phone=phone,
                    awb=shipment.booking_number,
                    event=status_str,
                    extra={},
                )
            except Exception:
                pass

    # Outbound Webhook Dispatch
    try:
        from app.services.webhook_service import dispatch_webhook_event
        dispatch_webhook_event(
            tenant_id=tenant_id,
            event_type="shipment.status_updated",
            data={
                "id": shipment.id,
                "booking_number": shipment.booking_number,
                "status": status_str,
                "prev_status": prev_status,
                "awb_number": shipment.awb_number,
                "courier_name": shipment.courier_name,
            },
            db=db,
        )
        if status_str == "delivered":
            dispatch_webhook_event(
                tenant_id=tenant_id,
                event_type="shipment.delivered",
                data={
                    "id": shipment.id,
                    "booking_number": shipment.booking_number,
                    "awb_number": shipment.awb_number,
                    "delivered_at": datetime.datetime.utcnow().isoformat() + "Z",
                },
                db=db,
            )
    except Exception as e:
        logger.warning("Failed to dispatch shipment webhook: %s", e)

    out_data = ShipmentOut.model_validate(shipment)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, out_data.model_dump(mode="json"))
    return out_data


@router.post("/{shipment_id}/tracking", response_model=TrackingEventOut, status_code=201)
def add_tracking_event(
    shipment_id: int,
    body: TrackingEventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Manually add a tracking event to a shipment (tenant-scoped)."""
    endpoint = f"POST /shipments/{shipment_id}/tracking"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    prev_status = shipment.status

    # Clean and normalize status string
    raw_status = (body.status or "").strip().lower().replace(" ", "_").replace("-", "_")
    if raw_status == "assigned":
        status_str = "pickup_assigned"
    elif raw_status in ("returned", "rto"):
        status_str = "return_to_origin"
    elif raw_status:
        status_str = raw_status
    else:
        status_str = shipment.status or "in_transit"

    # Enforce state machine advancement if this event transitions lifecycle status.
    # If the milestone status is a valid next state, we advance shipment.status.
    # If it is an informational milestone or cannot legally advance the primary lifecycle
    # (e.g. stage skip or backward note), we preserve the verified shipment.status
    # without breaking or crashing the tracking timeline.
    can_advance = False
    status_note: Optional[str] = None
    try:
        adv_status = validate_status_transition(shipment.status, status_str)
        # Same rule as PATCH /status: when ops/admin advance a cash-on-pickup shipment
        # to or past pickup, the cash is being handled at that step, so record it as
        # collected instead of leaving the shipment stuck behind "payment pending".
        prev_payment_status = shipment.payment_status
        if (shipment.payment_mode or "").lower() in ("cash_on_pickup", "pay_on_pickup"):
            if adv_status not in ("pickup_assigned", "assigned", "driver_assigned", "booked") and adv_status not in NON_FORWARD_STATUSES:
                if (shipment.payment_status or "").lower() not in ("paid", "cash_collected"):
                    shipment.payment_status = "cash_collected"
        try:
            check_advancement_prerequisites(db, shipment, adv_status)
        except HTTPException:
            shipment.payment_status = prev_payment_status
            raise
        status_str = adv_status
        can_advance = True
        if (shipment.payment_status or "").lower() == "cash_collected" and prev_payment_status != shipment.payment_status:
            cash_service.record_cod_collection(db, shipment, current_user.id, "Recorded when staff logged a milestone")
    except HTTPException as exc:
        # Keep verified lifecycle status on the shipment; record checkpoint as logged,
        # and tell the caller exactly why the shipment status did not change.
        status_note = str(exc.detail)

    if can_advance:
        shipment.status = status_str
        shipment.updated_at = datetime.datetime.utcnow()

        # Keep refund semantics consistent with PATCH /status: a cancellation here
        # still refunds the customer (idempotently).
        if status_str == "cancelled" and prev_status != "cancelled":
            _refund_on_cancel(db, shipment, prev_status)
            release_coupon_for_shipment(db, shipment)

    default_title, default_desc = STATUS_INFO.get(
        status_str, (status_str.replace("_", " ").title(), body.description or f"Status updated to {status_str.replace('_', ' ')}.")
    )
    title = body.title or default_title
    description = body.description or default_desc

    source = body.source or "Operations"
    if source == "System" and getattr(current_user, "role", None):
        source = f"Manual ({current_user.role.replace('_', ' ').title()})"

    location = body.location or (
        shipment.sender_city if status_str in ("booked", "pending", "confirmed", "pickup_assigned", "picked_up", "received_hub")
        else (shipment.receiver_city or shipment.receiver_country)
    )

    # Deduplicate: skip if the exact same status and checkpoint were logged within the last 60 seconds.
    _last_evt = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shipment_id)
        .order_by(TrackingEvent.id.desc())
        .first()
    )
    _is_dupe = (
        _last_evt is not None
        and _last_evt.status == status_str
        and _last_evt.location == location
        and _last_evt.description == description
        and _last_evt.timestamp is not None
        and (datetime.datetime.utcnow() - _last_evt.timestamp).total_seconds() < 60
    )
    if _is_dupe:
        return _last_evt

    # Mark cash-on-pickup shipments as cash_collected when delivered.
    _cash_modes = {"cash_on_pickup", "pay_on_pickup"}
    if status_str == "delivered" and (shipment.payment_mode or "").lower() in _cash_modes:
        if (shipment.payment_status or "").lower() not in ("paid", "cash_collected"):
            shipment.payment_status = "cash_collected"
            cash_service.record_cod_collection(db, shipment, current_user.id, "Recorded on delivery milestone")

    event = TrackingEvent(
        shipment_id=shipment_id,
        status=status_str,
        title=title,
        source=source,
        location=location,
        description=description,
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)

    # Add in-app notification
    if shipment.customer_id:
        notif = Notification(
            user_id=shipment.customer_id,
            title=f"Shipment Update: {title}",
            message=f"{shipment.booking_number}: {description}",
            type="shipment",
            reference_id=shipment.booking_number,
        )
        db.add(notif)

    db.commit()
    db.refresh(event)
    db.refresh(shipment)

    # Customer notifications (Email & SMS/WhatsApp)
    if shipment.customer_id:
        customer = db.query(User).filter(User.id == shipment.customer_id).first()
        if customer:
            if customer.email and getattr(customer, "tracking_alerts", True):
                try:
                    send_status_update(
                        to_email=customer.email,
                        customer_name=customer.full_name or customer.email,
                        booking_number=shipment.booking_number,
                        new_status=status_str,
                        receiver_name=shipment.receiver_name,
                        receiver_country=shipment.receiver_country,
                    )
                except Exception:
                    pass
            phone = shipment.sender_phone or getattr(customer, "phone", None)
            if phone:
                try:
                    send_branded_shipment_notification(
                        tenant_id=tenant_id,
                        to_phone=phone,
                        awb=shipment.booking_number,
                        event=status_str,
                        extra={},
                    )
                except Exception:
                    pass

    out_data = TrackingEventOut.model_validate(event).model_copy(update={
        "shipment_status": shipment.status,
        "status_advanced": can_advance,
        "status_note": None if can_advance else status_note,
    })
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 201, out_data.model_dump(mode="json"))
    return out_data


@router.get("/{shipment_id}/events", response_model=List[TrackingEventOut])
def list_shipment_events(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve chronological tracking events for a shipment, deduplicated."""
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    raw_events = sorted(
        shipment.tracking_events or [],
        key=lambda e: (e.timestamp or datetime.datetime.min, e.id),
    )
    events = []
    for e in raw_events:
        if events:
            last = events[-1]
            if last.status == e.status and (last.title == e.title or last.description == e.description):
                time_diff = abs((e.timestamp - last.timestamp).total_seconds()) if (e.timestamp and last.timestamp) else 0
                if time_diff < 180:
                    continue
        events.append(e)
    return [TrackingEventOut.model_validate(e) for e in events]


@router.patch("/{shipment_id}/tracking/{event_id}", response_model=TrackingEventOut)
def update_tracking_event(
    shipment_id: int,
    event_id: int,
    body: TrackingEventUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Bug #14: Allow editing existing tracking timeline events at any time."""
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    event = db.query(TrackingEvent).filter(
        TrackingEvent.id == event_id,
        TrackingEvent.shipment_id == shipment.id,
    ).first()
    if not event:
        raise HTTPException(status_code=404, detail="Tracking event not found")

    if body.status is not None:
        event.status = body.status
    if body.title is not None:
        event.title = body.title
    if body.location is not None:
        event.location = body.location
    if body.description is not None:
        event.description = body.description
    if body.timestamp is not None:
        event.timestamp = body.timestamp

    db.commit()
    db.refresh(event)
    return TrackingEventOut.model_validate(event)


@router.delete("/{shipment_id}/tracking/{event_id}", status_code=204)
def delete_tracking_event(
    shipment_id: int,
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Delete an accidental or duplicate tracking event."""
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    event = db.query(TrackingEvent).filter(
        TrackingEvent.id == event_id,
        TrackingEvent.shipment_id == shipment.id,
    ).first()
    if not event:
        raise HTTPException(status_code=404, detail="Tracking event not found")
    db.delete(event)
    db.commit()


@router.patch("/{shipment_id}/awb", response_model=ShipmentOut)
def update_awb(
    shipment_id: int,
    body: AWBUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Set or auto-generate the AWB number for a shipment.

    Omit `awb_number` to have one allocated. The spec requires AWB uniqueness
    to be enforced at database level; a duplicate is rejected here so the
    caller gets a clear 409 rather than an integrity error.
    AWB uniqueness is global across tenants (carrier-issued numbers).
    """
    shipment = _get_shipment_or_404(db, shipment_id, tenant_id=tenant_id)

    awb = (body.awb_number or "").strip()
    if not awb:
        awb = allocate_awb(db)
    else:
        clash = (
            db.query(Shipment)
            .filter(Shipment.awb_number == awb, Shipment.id != shipment.id)
            .first()
        )
        if clash:
            raise HTTPException(
                status_code=409,
                detail="AWB {0} is already assigned to booking {1}.".format(
                    awb, clash.booking_number),
            )

    shipment.awb_number = awb
    if body.courier_name is not None:
        shipment.courier_name = body.courier_name
    shipment.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(shipment)
    return ShipmentOut.model_validate(shipment)


@router.patch("/{shipment_id}/receiver-address", response_model=ShipmentOut)
def update_shipment_receiver_address(
    shipment_id: int,
    body: ReceiverAddressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin / Ops endpoint: update or complete the destination receiver address."""
    updated = update_receiver_address(
        db, shipment_id=shipment_id, data=body, actor=current_user, tenant_id=tenant_id
    )
    return ShipmentOut.model_validate(updated)


@router.patch("/{shipment_id}/sender-address", response_model=ShipmentOut)
def update_shipment_sender_address(
    shipment_id: int,
    body: SenderAddressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin / Ops endpoint: update or complete the pickup sender address."""
    updated = update_sender_address(
        db, shipment_id=shipment_id, data=body, actor=current_user, tenant_id=tenant_id
    )
    return ShipmentOut.model_validate(updated)


@router.patch("/{shipment_id}/lock-address", response_model=ShipmentOut)
def lock_shipment_address(
    shipment_id: int,
    body: AddressLockUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*AWB_TRACKING_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin / Ops endpoint: lock or unlock sender/receiver addresses against modifications."""
    updated = set_address_lock(
        db,
        shipment_id=shipment_id,
        address_type=body.address_type,
        locked=body.locked,
        actor=current_user,
        tenant_id=tenant_id,
    )
    return ShipmentOut.model_validate(updated)


@router.get("/{shipment_id}/generate-aero-bill")
@router.post("/{shipment_id}/generate-aero-bill")
def generate_aero_bill(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Generate (or retrieve) the Aero Bill for a shipment.

    Auto-allocates an AWB number if one hasn't been assigned yet.
    Returns a structured payload that the frontend renders as a
    printable Air Waybill document.
    """
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")

    # Authorized only if:
    # 1. The caller proves knowledge of the (non-enumerable) booking number, OR
    # 2. Staff scoped to the shipment's tenant, OR
    # 3. The customer who owns this shipment.
    # There is deliberately NO anonymous default-allow: this payload contains
    # full sender/receiver PII and pricing, so an unauthenticated caller with
    # neither a matching booking number nor a session is refused.
    is_authorized = False
    if booking_number and booking_number.strip().upper() == shipment.booking_number.strip().upper():
        is_authorized = True
    elif current_user:
        if current_user.role in ("superadmin", "admin", "operations", "driver", "pickup_executive"):
            if current_user.role == "superadmin" or not current_user.tenant_id or current_user.tenant_id == shipment.tenant_id:
                is_authorized = True
        elif current_user.role == "customer" and shipment.customer_id == current_user.id:
            is_authorized = True

    if not is_authorized:
        raise HTTPException(status_code=403, detail="Not authorised to view this Aerobill.")

    # Auto-allocate AWB if not yet assigned
    if not shipment.awb_number:
        shipment.awb_number = allocate_awb(db)
        shipment.updated_at = datetime.datetime.utcnow()
        db.commit()
        db.refresh(shipment)

    # Build chargeable weight
    chargeable_weight = shipment.chargeable_weight or shipment.actual_weight or 0
    volumetric_weight = None
    if shipment.length and shipment.width and shipment.height:
        volumetric_weight = round((shipment.length * shipment.width * shipment.height) / 5000.0, 3)

    # Get KYC data
    from app.models.kyc import KYCDocument
    kyc_docs = db.query(KYCDocument).filter(
        KYCDocument.user_id == shipment.customer_id,
        KYCDocument.status == "approved"
    ).all()
    kyc_info = None
    if kyc_docs:
        # Just grab the first approved one, or format them all
        # For printouts, the ID number (often extracted via OCR or inputted by admin) 
        # is what's usually needed. If they don't have an ID number field, we just show doc_type
        # Actually, let's just pass the doc_type and status
        primary = kyc_docs[0]
        kyc_info = {
            "doc_type": primary.doc_type,
            "status": primary.status,
            "verified_at": primary.updated_at.isoformat() if primary.updated_at else None
        }

    # Resolve display values — suppress Quick Booking placeholders
    from app.models.user import User as _UserModel
    _PLACEHOLDER_FRAGS = {"to be filled", "admin/ops", "ops entry", "pending ops", "0000000000", "+0000", "consignee@example"}

    def _is_placeholder_aero(v: str) -> bool:
        vl = (v or "").lower()
        return any(f in vl for f in _PLACEHOLDER_FRAGS)

    # Sender: when address is pending, use customer account name
    sender_display_name = shipment.sender_name
    if shipment.sender_address_pending and shipment.customer_id:
        _cu = db.query(_UserModel).filter(_UserModel.id == shipment.customer_id).first()
        if _cu and _cu.full_name:
            sender_display_name = _cu.full_name
    elif _is_placeholder_aero(shipment.sender_name or ""):
        if shipment.customer_id:
            _cu = db.query(_UserModel).filter(_UserModel.id == shipment.customer_id).first()
            if _cu and _cu.full_name:
                sender_display_name = _cu.full_name
    sender_phone_display = None if _is_placeholder_aero(shipment.sender_phone or "") else shipment.sender_phone
    sender_addr_display = "" if _is_placeholder_aero(shipment.sender_address or "") else shipment.sender_address

    # Receiver: when pending, show neutral label instead of placeholder text
    if shipment.receiver_address_pending:
        receiver_name_display = "Details to be confirmed before dispatch"
        receiver_phone_display = None
        receiver_addr_display = "To be provided by our operations team"
        receiver_city_display = shipment.receiver_city if not _is_placeholder_aero(shipment.receiver_city or "") else ""
    else:
        receiver_name_display = shipment.receiver_name if not _is_placeholder_aero(shipment.receiver_name or "") else "Consignee"
        receiver_phone_display = None if _is_placeholder_aero(shipment.receiver_phone or "") else shipment.receiver_phone
        receiver_addr_display = shipment.receiver_address if not _is_placeholder_aero(shipment.receiver_address or "") else ""
        receiver_city_display = shipment.receiver_city if not _is_placeholder_aero(shipment.receiver_city or "") else ""

    return {
        "id": shipment.id,
        "awb_number": shipment.awb_number,
        "booking_number": shipment.booking_number,
        "status": shipment.status,
        "kyc": kyc_info,
        "created_at": (
            shipment.created_at.replace(tzinfo=datetime.timezone.utc).isoformat()
            if (shipment.created_at and shipment.created_at.tzinfo is None)
            else (shipment.created_at.isoformat() if shipment.created_at else None)
        ),
        "estimated_days": shipment.estimated_days,
        "estimated_delivery_date": shipment.estimated_delivery_date.isoformat() if shipment.estimated_delivery_date else None,
        "pickup_date": str(shipment.pickup_date) if getattr(shipment, "pickup_date", None) else None,
        "pickup_slot": getattr(shipment, "pickup_slot", None),

        # Carrier info
        "carrier_name": shipment.courier_name,
        "service_name": shipment.service_name,
        "service_tier": shipment.service_tier,
        "service_tier_title": (
            "Express Priority" if (shipment.service_tier or "").upper() == "EXPRESS"
            else "Standard Air" if (shipment.service_tier or "").upper() == "STANDARD"
            else "Economy Saver" if (shipment.service_tier or "").upper() == "ECONOMY"
            else (shipment.service_name or "Express Priority")
        ),
        "carrier_awb": shipment.carrier_awb,

        # Sender
        "sender": {
            "name": sender_display_name,
            "phone": sender_phone_display,
            "email": shipment.sender_email if not _is_placeholder_aero(shipment.sender_email or "") else None,
            "address": sender_addr_display,
            "city": shipment.sender_city if not _is_placeholder_aero(shipment.sender_city or "") else "",
            "state": shipment.sender_state,
            "pincode": shipment.sender_pincode,
            "country": "India",
        },

        # Receiver
        "receiver": {
            "name": receiver_name_display,
            "phone": receiver_phone_display,
            "email": shipment.receiver_email if not _is_placeholder_aero(shipment.receiver_email or "") else None,
            "address": receiver_addr_display,
            "city": receiver_city_display,
            "state": shipment.receiver_state,
            "pincode": shipment.receiver_pincode,
            "country": shipment.receiver_country,
        },

        # Package
        "package": {
            "actual_weight_kg": shipment.actual_weight,
            "volumetric_weight_kg": volumetric_weight,
            "chargeable_weight_kg": chargeable_weight,
            "length_cm": shipment.length,
            "width_cm": shipment.width,
            "height_cm": shipment.height,
            "category": shipment.category,
            "description": shipment.description,
            "declared_value_inr": shipment.declared_value,
            "insurance": shipment.insurance,
            "insurance_value_inr": shipment.insurance_value,
        },

        # Pricing
        "pricing": {
            "base_price": shipment.base_price,
            "fuel_surcharge": shipment.fuel_surcharge,
            "remote_area_surcharge": shipment.remote_area_surcharge,
            "medicine_surcharge": shipment.medicine_surcharge,
            "electronics_surcharge": shipment.electronics_surcharge,
            "gst": shipment.gst,
            "total_price": shipment.total_price,
            "currency": shipment.currency or "INR",
            "payment_mode": shipment.payment_mode,
            "payment_status": shipment.payment_status,
            "invoice_number": shipment.invoice_number,
        },
    }

