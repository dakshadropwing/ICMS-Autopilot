"""Release gate, POD, NDR and cash-on-pickup endpoints.

Implements project-details.pdf 5.7 (NDR), 5.8 (POD), 7.1 (release control)
and 7.3 (cash control).
"""
import datetime
import logging
from typing import List, Optional

logger = logging.getLogger("icms.fulfilment")

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
from app.core.tenant import require_tenant_feature

from app.core.storage import get_storage
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.models.cash import CashTransaction, Exception_
from app.models.delivery import NdrAction, NdrReason, NonDeliveryReport, ProofOfDelivery
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service, cash_service, notification_service, pickup_otp_service, incentive_service
from app.services.shipment_service import _mask_name
from app.services.release_service import evaluate_release_gate, override_release_gate
from app.services.status_guard import check_advancement_prerequisites

router = APIRouter(prefix="/shipments", tags=["fulfilment"])

OPS_ROLES = ("superadmin", "operations", "admin", "hub_manager")
FIELD_ROLES = ("superadmin", "operations", "pickup_executive", "driver", "admin", "hub_manager")
FINANCE_ROLES = ("superadmin", "finance", "admin", "hub_manager", "operations")


# --------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------

class PickupOtpIn(BaseModel):
    otp: str


class PickupOtpOut(BaseModel):
    booking_number: str
    is_pickup_otp_verified: bool
    verified_at: Optional[datetime.datetime] = None
    message: str


class PickupOtpRequestOut(BaseModel):
    booking_number: str
    status: str
    channel: str
    expires_in_seconds: int
    resends_remaining: int


class CashOtpRequestOut(BaseModel):
    booking_number: str
    amount_due: float
    status: str
    channel: str
    expires_in_seconds: int
    resends_remaining: int



class CompletePickupIn(BaseModel):
    actual_weight: Optional[float] = None
    package_photo_url: Optional[str] = None
    scale_photo_url: Optional[str] = None
    notes: Optional[str] = None

class CompletePickupOut(BaseModel):
    shipment_id: int
    booking_number: str
    status: str
    is_pickup_otp_verified: bool
    payment_status: str
    picked_up_at: datetime.datetime
    whatsapp_status: str
    message: str


class RetryNotificationOut(BaseModel):
    shipment_id: int
    booking_number: str
    whatsapp_status: str
    channel: str
    message_id: Optional[str] = None
    error: Optional[str] = None

class ReleaseGateOut(BaseModel):
    shipment_id: int
    is_payment_verified: bool
    is_weight_verified: bool
    is_destination_valid: bool
    is_carrier_assigned: bool
    is_documents_verified: bool
    is_no_exception_hold: bool
    is_ready_for_release: bool
    is_overridden: bool
    override_reason: Optional[str] = None
    failure_notes: Optional[str] = None
    released_at: Optional[datetime.datetime] = None
    evaluated_at: Optional[datetime.datetime] = None


class ReleaseOverrideIn(BaseModel):
    reason: str = Field(min_length=5)


class PodIn(BaseModel):
    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_relationship: Optional[str] = None
    signature_url: Optional[str] = None
    photo_url: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    vendor_name: Optional[str] = None
    remarks: Optional[str] = None
    delivery_otp: Optional[str] = None



class PodOut(BaseModel):
    shipment_id: int
    awb_number: Optional[str] = None
    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_relationship: Optional[str] = None
    signature_url: Optional[str] = None
    photo_url: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    gps_status: str
    remarks: Optional[str] = None
    delivered_at: datetime.datetime

    model_config = {"from_attributes": True}


class NdrIn(BaseModel):
    reason: NdrReason
    action_taken: NdrAction
    location: Optional[str] = None
    rider_remarks: Optional[str] = None
    vendor_name: Optional[str] = None
    rescheduled_date: Optional[datetime.date] = None


class NdrOut(BaseModel):
    id: int
    shipment_id: int
    awb_number: Optional[str] = None
    attempt_number: int
    reason: str
    action_taken: str
    location: Optional[str] = None
    rider_remarks: Optional[str] = None
    rescheduled_date: Optional[datetime.date] = None
    logged_at: datetime.datetime

    model_config = {"from_attributes": True}


class NdrResolveIn(BaseModel):
    action: str  # 'reschedule', 'update_address', 'reattempt', 'return_to_origin'
    rescheduled_date: Optional[datetime.date] = None
    alternate_phone: Optional[str] = None
    alternate_address: Optional[str] = None
    remarks: Optional[str] = None


class NdrQueueItemOut(BaseModel):
    shipment_id: int
    booking_number: str
    awb_number: Optional[str] = None
    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_address: str
    receiver_city: str
    receiver_country: str
    courier_name: Optional[str] = None
    status: str
    total_attempts: int
    latest_reason: str
    latest_action: str
    rider_remarks: Optional[str] = None
    rescheduled_date: Optional[datetime.date] = None
    last_attempt_at: datetime.datetime

    model_config = {"from_attributes": True}


class CashOtpVerifyIn(BaseModel):
    otp: str
    amount: Optional[float] = None
    branch: Optional[str] = None
    receipt_number: Optional[str] = None
    remarks: Optional[str] = None


class CashTxnOut(BaseModel):
    id: int
    transaction_ref: str
    shipment_id: int
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    amount: float
    collector_id: Optional[int] = None
    branch: Optional[str] = None
    receipt_number: Optional[str] = None
    remarks: Optional[str] = None
    is_otp_verified: bool
    is_handed_over: bool = False
    handed_over_at: Optional[datetime.datetime] = None
    handed_over_to_id: Optional[int] = None
    is_reconciled: bool
    collected_at: datetime.datetime

    model_config = {"from_attributes": True}


class CashHandoverIn(BaseModel):
    transaction_ids: List[int]
    # P1-G fix: require an authenticated hub-manager user ID instead of a free-text name.
    # The name is derived from the looked-up user so it cannot be forged.
    hub_manager_id: int
    note: Optional[str] = None


class ReconcileIn(BaseModel):
    transaction_ids: List[int]
    note: Optional[str] = None



# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def _shipment_or_404(db: Session, shipment_id: int, tenant_id: Optional[int] = None) -> Shipment:
    """Fetch shipment by ID. If tenant_id is provided, also enforce tenant boundary.

    Returns 404 on mismatch (not 403) to avoid cross-tenant data disclosure.
    """
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return shipment


def _gate_out(gate) -> ReleaseGateOut:
    return ReleaseGateOut(
        shipment_id=gate.shipment_id,
        is_payment_verified=gate.is_payment_verified,
        is_weight_verified=gate.is_weight_verified,
        is_destination_valid=gate.is_destination_valid,
        is_carrier_assigned=gate.is_carrier_assigned,
        is_documents_verified=gate.is_documents_verified,
        is_no_exception_hold=gate.is_no_exception_hold,
        is_ready_for_release=gate.is_ready_for_release,
        is_overridden=gate.is_overridden,
        override_reason=gate.override_reason,
        failure_notes=gate.failure_notes,
        released_at=gate.released_at,
        evaluated_at=gate.evaluated_at,
    )


# --------------------------------------------------------------------------
# Release gate (spec 7.1)
# --------------------------------------------------------------------------

@router.get("/{shipment_id}/release-gate", response_model=ReleaseGateOut)
def get_release_gate(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Six-condition release status. Customers may view their own shipment."""
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return _gate_out(evaluate_release_gate(db, shipment))


@router.post("/{shipment_id}/release-gate/override", response_model=ReleaseGateOut)
def override_gate(
    shipment_id: int,
    body: ReleaseOverrideIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Authorised override of a failing release gate.

    Spec 7.1 requires reason, authorised user, date, time and an audit log.
    """
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    gate = override_release_gate(db, shipment, body.reason, current_user)
    audit_service.record(
        db, action="release_gate.override", actor=current_user,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"reason": body.reason,
                   "booking_number": shipment.booking_number},
        reason=body.reason, commit=True,
    )
    return _gate_out(gate)


# --------------------------------------------------------------------------
# Proof of delivery (spec 5.8)
# --------------------------------------------------------------------------

# --------------------------------------------------------------------------
# Proof of delivery & POD Assets (spec 5.8)
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/pod/assets")
def upload_pod_asset(
    shipment_id: int,
    file: UploadFile = File(...),
    kind: str = Form("signature"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Upload signature or parcel photo asset for Proof of Delivery."""
    _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    storage = get_storage()
    stored = storage.save(file, subdir=f"pod/{shipment_id}")
    return {"url": stored.url, "kind": kind, "file_name": stored.file_name, "size_bytes": stored.size_bytes}


@router.post("/{shipment_id}/delivery-otp")
def issue_delivery_otp(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Issue a customer confirmation OTP for final delivery."""
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    length = int(getattr(settings, "CASH_OTP_LENGTH", 4))
    code = cash_service._generate(length)
    shipment.delivery_otp_hash = cash_service._hash(code)
    shipment.delivery_otp_expires_at = datetime.datetime.utcnow() + datetime.timedelta(hours=24)
    shipment.delivery_otp_attempts = 0
    db.commit()

    # Send OTP to customer out-of-band only — NEVER return it in the response.
    # Returning it to the field executive would defeat the security purpose of the OTP.
    try:
        notification_service.send_cash_otp_notification(
            phone=shipment.receiver_phone or shipment.sender_phone,
            otp_code=code,
            booking_number=shipment.booking_number,
            amount=shipment.total_price or 0.0,
            fallback_email=shipment.receiver_email or shipment.sender_email,
            tenant_id=shipment.tenant_id,
        )
    except Exception as exc:
        logger.warning("Delivery OTP notification failed for %s: %s", shipment.booking_number, exc)

    res = {
        "booking_number": shipment.booking_number,
        "status": "otp_sent",
        "message": "Delivery OTP sent to the customer's registered phone. Ask the customer to share it.",
        "expires_at": shipment.delivery_otp_expires_at,
    }
    if getattr(settings, "OTP_DEBUG_LOG", False):
        res["otp"] = code
    return res


@router.post("/{shipment_id}/pod", response_model=PodOut, status_code=201)
def record_pod(
    shipment_id: int,
    body: PodIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Record proof of delivery and move the shipment to delivered."""
    endpoint = f"POST /shipments/{shipment_id}/pod"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    if shipment.pod:
        raise HTTPException(status_code=409, detail="POD already recorded for this shipment.")

    # Validate delivery OTP if one was issued for this shipment
    if shipment.delivery_otp_hash:
        if not body.delivery_otp:
            raise HTTPException(status_code=400, detail="Delivery OTP required for this shipment.")
        if (shipment.delivery_otp_attempts or 0) >= 5:
            raise HTTPException(status_code=429, detail="Too many incorrect delivery OTP attempts.")
        shipment.delivery_otp_attempts = (shipment.delivery_otp_attempts or 0) + 1
        db.commit()
        if not cash_service.hmac.compare_digest(
            shipment.delivery_otp_hash, cash_service._hash(body.delivery_otp.strip())
        ):
            raise HTTPException(status_code=400, detail="Incorrect Delivery OTP.")
        shipment.delivery_otp_hash = None
        shipment.delivery_otp_expires_at = None

    has_gps = body.latitude is not None and body.longitude is not None
    now = datetime.datetime.utcnow()

    pod = ProofOfDelivery(
        shipment_id=shipment.id,
        awb_number=shipment.awb_number,
        receiver_name=body.receiver_name,
        receiver_phone=body.receiver_phone,
        receiver_relationship=body.receiver_relationship,
        signature_url=body.signature_url,
        photo_url=body.photo_url,
        latitude=body.latitude,
        longitude=body.longitude,
        gps_status="CAPTURED_GPS" if has_gps else "FALLBACK_MANUAL",
        delivered_at=now,
        delivered_by_id=current_user.id,
        vendor_name=body.vendor_name,
        remarks=body.remarks,
    )
    db.add(pod)

    shipment.status = "delivered"
    shipment.updated_at = now

    db.add(TrackingEvent(
        shipment_id=shipment.id, status="delivered", title="Delivered",
        source="Rider App",
        description="Delivered to {0}.".format(_mask_name(body.receiver_name)),
        timestamp=now,
    ))
    db.add(Notification(
        user_id=shipment.customer_id, title="Shipment Delivered",
        message="Booking {0} was delivered to {1}.".format(
            shipment.booking_number, body.receiver_name),
        type="shipment", reference_id=shipment.booking_number,
    ))
    audit_service.record(
        db, action="pod.record", actor=current_user,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"receiver_name": body.receiver_name,
                   "gps_status": pod.gps_status},
    )

    # Award Delivery Executive Incentive
    incentive_service.award_incentive(
        db=db,
        user_id=current_user.id,
        event_type="delivery_completed",
        shipment_id=shipment.id,
        notes=f"Delivery bonus for #{shipment.booking_number}",
    )

    db.commit()
    db.refresh(pod)

    out_data = PodOut.model_validate(pod)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 201, out_data.model_dump(mode="json"))
    return out_data


@router.get("/{shipment_id}/pod", response_model=PodOut)
def get_pod(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if not shipment.pod:
        raise HTTPException(status_code=404, detail="No POD recorded")
    return shipment.pod


# --------------------------------------------------------------------------
# Non-delivery report (spec 5.7)
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/ndr", response_model=NdrOut, status_code=201)
def log_ndr(
    shipment_id: int,
    body: NdrIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Log a failed delivery attempt."""
    endpoint = f"POST /shipments/{shipment_id}/ndr"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    now = datetime.datetime.utcnow()

    attempts = (
        db.query(NonDeliveryReport)
        .filter(NonDeliveryReport.shipment_id == shipment.id)
        .count()
    )

    ndr = NonDeliveryReport(
        shipment_id=shipment.id,
        awb_number=shipment.awb_number,
        attempt_number=attempts + 1,
        reason=body.reason.value,
        action_taken=body.action_taken.value,
        location=body.location,
        rider_remarks=body.rider_remarks,
        vendor_name=body.vendor_name,
        rescheduled_date=body.rescheduled_date,
        logged_by_id=current_user.id,
        logged_at=now,
    )
    db.add(ndr)

    shipment.status = ("return_to_origin"
                       if body.action_taken == NdrAction.RETURN_TO_ORIGIN
                       else "ndr")
    shipment.updated_at = now

    db.add(TrackingEvent(
        shipment_id=shipment.id, status=shipment.status,
        title="Delivery Attempt Failed", source="Rider App",
        location=body.location,
        description="Attempt {0}: {1}. Action: {2}.".format(
            ndr.attempt_number,
            body.reason.value.replace("_", " ").title(),
            body.action_taken.value.replace("_", " ").title()),
        timestamp=now,
    ))
    db.add(Notification(
        user_id=shipment.customer_id, title="Delivery Attempt Failed",
        message="We could not deliver booking {0}: {1}. Next step: {2}.".format(
            shipment.booking_number,
            body.reason.value.replace("_", " "),
            body.action_taken.value.replace("_", " ")),
        type="shipment", reference_id=shipment.booking_number,
    ))
    db.add(Exception_(
        exception_type="ndr",
        severity="high" if ndr.attempt_number >= 2 else "medium",
        shipment_id=shipment.id,
        title="NDR attempt {0} on {1}".format(
            ndr.attempt_number, shipment.booking_number),
        detail=body.rider_remarks,
    ))

    db.commit()
    db.refresh(ndr)

    out_data = NdrOut.model_validate(ndr)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 201, out_data.model_dump(mode="json"))
    return out_data


@router.get("/{shipment_id}/ndr", response_model=List[NdrOut])
def list_ndr(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return shipment.ndr_reports


@router.get("/ndr-queue", response_model=List[NdrQueueItemOut])
@router.get("/ndr/queue", response_model=List[NdrQueueItemOut])
def get_ndr_queue(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve all consignments currently held in NDR exception status."""
    q = db.query(Shipment).filter(
        Shipment.status.in_(["ndr", "undelivered_attempted", "held_customs"]),
    )
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    if current_user.role == "customer":
        q = q.filter(Shipment.customer_id == current_user.id)

    shipments = q.order_by(Shipment.updated_at.desc()).all()
    queue = []
    for s in shipments:
        latest_ndr = (
            db.query(NonDeliveryReport)
            .filter(NonDeliveryReport.shipment_id == s.id)
            .order_by(NonDeliveryReport.attempt_number.desc())
            .first()
        )
        total_attempts = (
            db.query(NonDeliveryReport)
            .filter(NonDeliveryReport.shipment_id == s.id)
            .count()
        )
        queue.append(NdrQueueItemOut(
            shipment_id=s.id,
            booking_number=s.booking_number,
            awb_number=s.awb_number,
            receiver_name=s.receiver_name or "Consignee",
            receiver_phone=s.receiver_phone,
            receiver_address=s.receiver_address or "",
            receiver_city=s.receiver_city or "",
            receiver_country=s.receiver_country or "",
            courier_name=s.courier_name,
            status=s.status,
            total_attempts=total_attempts or 1,
            latest_reason=latest_ndr.reason if latest_ndr else "customer_unavailable",
            latest_action=latest_ndr.action_taken if latest_ndr else "reschedule",
            rider_remarks=latest_ndr.rider_remarks if latest_ndr else None,
            rescheduled_date=latest_ndr.rescheduled_date if latest_ndr else None,
            last_attempt_at=latest_ndr.logged_at if latest_ndr else s.updated_at,
        ))
    return queue


@router.post("/{shipment_id}/ndr/resolve")
def resolve_ndr(
    shipment_id: int,
    body: NdrResolveIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Resolve an NDR exception: reschedule delivery, update destination address,
    or authorize return-to-origin."""
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")

    now = datetime.datetime.utcnow()
    action = body.action.strip().lower()

    if action in ("reschedule", "reattempt"):
        shipment.status = "out_for_delivery"
        shipment.updated_at = now
        date_str = body.rescheduled_date.isoformat() if body.rescheduled_date else "Next business day"
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="out_for_delivery",
            title="Delivery Rescheduled",
            source="Operations Console" if current_user.role != "customer" else "Consignee Request",
            location=shipment.receiver_city or "Destination",
            description=f"Delivery reattempt authorized for {date_str}. {body.remarks or ''}".strip(),
            timestamp=now,
        ))
        db.add(Notification(
            user_id=shipment.customer_id,
            title="Delivery Rescheduled",
            message=f"Booking #{shipment.booking_number} has been rescheduled for {date_str}.",
            type="shipment",
            reference_id=shipment.booking_number,
        ))
    elif action == "update_address":
        if body.alternate_address:
            shipment.receiver_address = body.alternate_address.strip()
        if body.alternate_phone:
            shipment.receiver_phone = body.alternate_phone.strip()
        shipment.status = "out_for_delivery"
        shipment.updated_at = now
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="out_for_delivery",
            title="Destination Address Updated",
            source="Operations Console" if current_user.role != "customer" else "Consignee Request",
            location=shipment.receiver_city or "Destination",
            description=f"Destination contact updated. Reattempt scheduled. {body.remarks or ''}".strip(),
            timestamp=now,
        ))
    elif action in ("return_to_origin", "rto"):
        shipment.status = "return_to_origin"
        shipment.updated_at = now
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="return_to_origin",
            title="Return to Origin (RTO) Initiated",
            source="Operations Console" if current_user.role != "customer" else "Consignee Request",
            location=shipment.receiver_city or "Destination Hub",
            description=f"Consignment marked for RTO. Reason: {body.remarks or 'Exceeded delivery attempts / Customer refused'}",
            timestamp=now,
        ))
        db.add(Notification(
            user_id=shipment.customer_id,
            title="Return to Origin Initiated",
            message=f"Consignment #{shipment.booking_number} is returning to origin.",
            type="shipment",
            reference_id=shipment.booking_number,
        ))
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported NDR action: '{body.action}'")

    db.commit()
    db.refresh(shipment)
    return {
        "success": True,
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "status": shipment.status,
        "action": action,
        "message": f"NDR resolved successfully with action '{action}'.",
    }



# --------------------------------------------------------------------------
# Pickup OTP & Customer Handover Authorization
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/pickup-otp", response_model=PickupOtpRequestOut)
def issue_pickup_otp(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Issue customer Pickup Authorization OTP sent via WhatsApp/SMS."""
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    res = pickup_otp_service.issue_pickup_otp(db, shipment, current_user)
    return PickupOtpRequestOut.model_validate(res)


@router.post("/{shipment_id}/verify-pickup-otp", response_model=PickupOtpOut)
def verify_pickup_otp(
    shipment_id: int,
    body: PickupOtpIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Pickup executive verifies customer Pickup OTP to authorize parcel handover."""
    endpoint = f"POST /shipments/{shipment_id}/verify-pickup-otp"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    res = pickup_otp_service.verify_pickup_otp(db, shipment, body.otp, current_user)
    out_data = PickupOtpOut.model_validate(res)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, out_data.model_dump(mode="json"))
    return out_data


# --------------------------------------------------------------------------
# Cash on pickup (spec 7.3)
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/cash-otp", response_model=CashOtpRequestOut)
def issue_cash_otp(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Issue customer Cash Verification OTP sent via WhatsApp/SMS."""
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    res = cash_service.issue_cash_otp(db, shipment, current_user)
    return CashOtpRequestOut.model_validate(res)


@router.post("/{shipment_id}/verify-cash-otp", response_model=CashTxnOut)
def verify_cash_otp(
    shipment_id: int,
    body: CashOtpVerifyIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Rider confirms the customer's cash code and records the cash collected."""
    endpoint = f"POST /shipments/{shipment_id}/verify-cash-otp"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    txn = cash_service.verify_cash_otp(
        db, shipment, body.otp, current_user,
        amount=body.amount, branch=body.branch,
        receipt_number=body.receipt_number, remarks=body.remarks,
    )
    audit_service.record(
        db, action="cash.collect", actor=current_user,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"transaction_ref": txn.transaction_ref, "amount": txn.amount},
        commit=True,
    )
    evaluate_release_gate(db, shipment)
    out_data = CashTxnOut.model_validate(txn)
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, out_data.model_dump(mode="json"))
    return out_data


# --------------------------------------------------------------------------
# Complete Pickup Endpoint
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/complete-pickup", response_model=CompletePickupOut)
def complete_pickup(
    shipment_id: int,
    body: Optional[CompletePickupIn] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    tenant_id: int = Depends(get_tenant_id),
):
    """Transition shipment to 'picked_up' once Pickup OTP and Cash conditions are satisfied."""
    endpoint = f"POST /shipments/{shipment_id}/complete-pickup"
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, b"{}")
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    now = datetime.datetime.utcnow()

    # Idempotency: already picked_up → return success (safe to retry)
    if shipment.status == "picked_up":
        out_data = CompletePickupOut(
            shipment_id=shipment.id,
            booking_number=shipment.booking_number,
            status=shipment.status,
            is_pickup_otp_verified=bool(shipment.is_pickup_otp_verified),
            payment_status=shipment.payment_status or "pending",
            picked_up_at=shipment.updated_at or now,
            whatsapp_status=shipment.whatsapp_pickup_status or "NOT_CONFIGURED",
            message="Shipment pickup already completed.",
        )
        return out_data

    # P1-B fix: post-hub states (received_hub, weight_verified, awb_generated, …) mean
    # the shipment has been processed at the hub — a fresh complete_pickup call is a logic
    # error, not an idempotent retry. Raise 409 so the caller gets a visible error instead
    # of a silent "already done" that hides the inconsistency.
    _HUB_PROCESSED = {"received_hub", "weight_verified", "awb_generated", "vendor_allocated",
                      "manifested", "dispatched", "in_transit", "customs_cleared",
                      "arrived_destination", "out_for_delivery", "delivered",
                      "return_to_origin"}
    if shipment.status in _HUB_PROCESSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Shipment is already in '{shipment.status}' state — it has been processed "
                "at the hub and is past the pickup stage. complete_pickup cannot be called again."
            ),
        )
    # Gate 1: Pickup OTP Verification Check
    if not shipment.is_pickup_otp_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pickup Authorization OTP must be verified before completing pickup.",
        )

    # Gate 2: Cash Collection Check (for cash shipments)
    if (shipment.payment_mode or "").lower() in cash_service.CASH_MODES:
        if (shipment.payment_status or "").lower() != "cash_collected":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cash must be collected and verified via Cash OTP before completing pickup.",
            )

    # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
    check_advancement_prerequisites(db, shipment, "picked_up")

    # Apply submitted details
    if body:
        if body.actual_weight:
            shipment.actual_weight = body.actual_weight
        if body.package_photo_url:
            shipment.package_photo_url = body.package_photo_url
        if body.scale_photo_url:
            shipment.scale_photo_url = body.scale_photo_url
        if body.notes:
            shipment.pickup_notes = body.notes

    # Atomic state transition
    shipment.status = "picked_up"
    shipment.updated_at = now

    db.add(
        TrackingEvent(
            shipment_id=shipment.id,
            status="picked_up",
            title="Shipment Picked Up",
            source="Rider App",
            description=f"Package collected by pickup executive.",
            location=shipment.sender_city or "Origin Hub",
            timestamp=now,
        )
    )

    db.add(
        Notification(
            user_id=shipment.customer_id,
            title="Shipment Picked Up",
            message=f"Booking {shipment.booking_number} has been picked up from sender.",
            type="shipment",
            reference_id=shipment.booking_number,
        )
    )

    audit_service.record(
        db,
        action="PICKUP_COMPLETED",
        actor=current_user,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={"booking_number": shipment.booking_number, "status": "picked_up"},
        commit=True,
    )

    # Award Pickup Executive Incentive
    incentive_service.award_incentive(
        db=db,
        user_id=current_user.id,
        event_type="pickup_completed",
        shipment_id=shipment.id,
        notes=f"Doorstep pickup bonus for #{shipment.booking_number}",
    )

    # Post-Commit: Dispatch WhatsApp Pickup Confirmation
    pickup_time_str = now.strftime("%d %b %Y, %I:%M %p UTC")
    recipient_phone = shipment.sender_phone or getattr(shipment.customer, "phone", None)
    notif_res = notification_service.send_pickup_confirmed_notification(
        phone=recipient_phone,
        booking_number=shipment.booking_number,
        pickup_time_str=pickup_time_str,
        tenant_id=shipment.tenant_id,
    )

    # Update notification delivery tracking on shipment
    shipment.whatsapp_pickup_status = notif_res.get("status", "NOT_CONFIGURED")
    shipment.whatsapp_pickup_msg_id = notif_res.get("message_id")
    shipment.whatsapp_pickup_error = notif_res.get("error")
    db.commit()

    out_data = CompletePickupOut(
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        status="picked_up",
        is_pickup_otp_verified=True,
        payment_status=shipment.payment_status,
        picked_up_at=now,
        whatsapp_status=shipment.whatsapp_pickup_status,
        message="Pickup completed successfully.",
    )
    save_idempotency_response(db, current_user.id, endpoint, idempotency_key, b"{}", 200, out_data.model_dump(mode="json"))
    return out_data


# --------------------------------------------------------------------------
# Retry WhatsApp Notification Endpoint
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/retry-notification", response_model=RetryNotificationOut)
def retry_notification(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Safely retry failed WhatsApp notification without modifying shipment or cash state."""
    shipment = _shipment_or_404(db, shipment_id, tenant_id=tenant_id)
    recipient_phone = shipment.sender_phone or getattr(shipment.customer, "phone", None)
    if not recipient_phone:
        raise HTTPException(status_code=400, detail="No recipient phone number on file.")

    pickup_time_str = (shipment.updated_at or datetime.datetime.utcnow()).strftime("%d %b %Y, %I:%M %p UTC")
    notif_res = notification_service.send_pickup_confirmed_notification(
        phone=recipient_phone,
        booking_number=shipment.booking_number,
        pickup_time_str=pickup_time_str,
        tenant_id=shipment.tenant_id,
    )

    shipment.whatsapp_pickup_status = notif_res.get("status", "NOT_CONFIGURED")
    shipment.whatsapp_pickup_msg_id = notif_res.get("message_id")
    shipment.whatsapp_pickup_error = notif_res.get("error")
    db.commit()

    audit_service.record(
        db,
        action="WHATSAPP_RETRY",
        actor=current_user,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={
            "booking_number": shipment.booking_number,
            "status": shipment.whatsapp_pickup_status,
            "channel": notif_res.get("channel"),
        },
        commit=True,
    )

    return RetryNotificationOut(
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        whatsapp_status=shipment.whatsapp_pickup_status,
        channel=notif_res.get("channel", "whatsapp"),
        message_id=shipment.whatsapp_pickup_msg_id,
        error=shipment.whatsapp_pickup_error,
    )


cash_router = APIRouter(prefix="/cash", tags=["cash"])

# Tenant-wide reconciliation ledger — distinct from FIELD_ROLES above, which
# governs a rider's own /my-transactions. This is the finance/ops-facing view
# across every rider's collections.
CASH_LEDGER_ROLES = ("superadmin", "admin", "finance", "operations", "hub_manager")


@cash_router.get("/my-transactions", response_model=List[CashTxnOut])
def get_my_cash_transactions(
    collected_on: Optional[datetime.date] = None,
    reconciled: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Retrieve cash transactions collected by the current rider."""
    return cash_service.get_rider_cash_transactions(
        db=db,
        collector_id=current_user.id,
        collected_on=collected_on,
        reconciled=reconciled,
    )


@cash_router.get("/transactions", response_model=List[CashTxnOut], dependencies=[Depends(require_tenant_feature("branch_cod_reconciliation"))])
def list_cash_transactions(
    collected_on: Optional[datetime.date] = None,
    reconciled: Optional[bool] = None,
    collector_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*CASH_LEDGER_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Tenant-wide cash reconciliation ledger (finance/admin/ops/hub-manager).

    Unlike /my-transactions (one rider's own collections), this lists every
    cash transaction across the tenant, optionally filtered to one rider via
    collector_id.
    """
    return cash_service.list_tenant_cash_transactions(
        db=db,
        tenant_id=tenant_id,
        collected_on=collected_on,
        reconciled=reconciled,
        collector_id=collector_id,
    )


@cash_router.post("/handover")
def handover_cash(
    body: CashHandoverIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Hand over collected cash to an authenticated hub manager.

    P1-G fix: hub_manager_id must resolve to a real user with role 'hub_manager'
    or 'admin' in the same tenant — prevents forged free-text names.
    """
    hub_manager = (
        db.query(User)
        .filter(
            User.id == body.hub_manager_id,
            User.tenant_id == tenant_id,
            User.role.in_(["hub_manager", "admin", "operations"]),
            User.is_active.is_(True),
        )
        .first()
    )
    if not hub_manager:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="hub_manager_id does not match an active hub manager in this tenant.",
        )

    hub_manager_name = hub_manager.full_name or hub_manager.email or str(body.hub_manager_id)
    res = cash_service.handover_rider_cash(
        db=db,
        collector_id=current_user.id,
        transaction_ids=body.transaction_ids,
        hub_manager_id=body.hub_manager_id,
        hub_manager_name=hub_manager_name,
        note=body.note,
    )
    audit_service.record(
        db, action="cash.handover", actor=current_user,
        entity_type="cash_transaction",
        new_value={"ids": body.transaction_ids, "hub_manager_id": body.hub_manager_id,
                   "hub_manager": hub_manager_name},
        reason=body.note, commit=True,
    )
    return res


@cash_router.get("/transactions", response_model=List[CashTxnOut], dependencies=[Depends(require_tenant_feature("branch_cod_reconciliation"))])
def list_cash(
    reconciled: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES, "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    query = db.query(CashTransaction).join(Shipment, CashTransaction.shipment_id == Shipment.id).filter(Shipment.tenant_id == tenant_id)
    
    # Hub Managers should only see cash transactions for shipments originating from or handled by their hub
    # Since cash is collected by drivers assigned to hubs, we can join User to check the collector's hub_id
    if current_user.role == "hub_manager":
        from app.models.user import User as UserModel
        query = query.join(UserModel, CashTransaction.collector_id == UserModel.id).filter(UserModel.hub_id == current_user.hub_id)
        
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    return query.order_by(CashTransaction.collected_at.desc()).limit(500).all()


@cash_router.get("/summary", dependencies=[Depends(require_tenant_feature("branch_cod_reconciliation"))])
def cash_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*CASH_LEDGER_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """COD cash the ledger itself cannot show: settled-but-unledgered and still outstanding."""
    return cash_service.cod_cash_summary(db, tenant_id)


@cash_router.post("/backfill", dependencies=[Depends(require_tenant_feature("branch_cod_reconciliation"))])
def backfill_cash_ledger(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create ledger entries for COD shipments already marked paid that have none."""
    created = cash_service.backfill_cod_ledger(db, tenant_id, current_user)
    audit_service.record(
        db, action="cash.backfill", actor=current_user,
        entity_type="cash_transaction", new_value={"created": created}, commit=True,
    )
    return {"created": created}


@cash_router.post("/reconcile", dependencies=[Depends(require_tenant_feature("branch_cod_reconciliation"))])
def reconcile_cash(
    body: ReconcileIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Spec 7.3: cash must be reconciled daily."""
    count = cash_service.reconcile(db, body.transaction_ids, current_user, body.note, tenant_id=tenant_id)
    audit_service.record(
        db, action="cash.reconcile", actor=current_user,
        entity_type="cash_transaction",
        new_value={"ids": body.transaction_ids, "count": count},
        reason=body.note, commit=True,
    )
    return {"reconciled": count}


@cash_router.post("/sweep-unreconciled", dependencies=[Depends(require_tenant_feature("branch_cod_reconciliation"))])
def sweep_unreconciled(
    older_than_hours: int = 24,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
):
    """Spec 7.3: "Unreconciled cash automatically creates an Exception." """
    created = cash_service.raise_exceptions_for_unreconciled(db, older_than_hours)
    return {"exceptions_created": created}

