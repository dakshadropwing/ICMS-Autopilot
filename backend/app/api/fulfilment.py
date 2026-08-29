"""Release gate, POD, NDR and cash-on-pickup endpoints.

Implements project-details.pdf 5.7 (NDR), 5.8 (POD), 7.1 (release control)
and 7.3 (cash control).
"""
import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user, require_role

from app.core.storage import get_storage
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.models.cash import CashTransaction, Exception_
from app.models.delivery import NdrAction, NdrReason, NonDeliveryReport, ProofOfDelivery
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service, cash_service
from app.services.shipment_service import _mask_name
from app.services.release_service import evaluate_release_gate, override_release_gate

router = APIRouter(prefix="/shipments", tags=["fulfilment"])

OPS_ROLES = ("superadmin", "operations")
FIELD_ROLES = ("superadmin", "operations", "pickup_executive", "driver")
FINANCE_ROLES = ("superadmin", "finance")


# --------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------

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
    is_reconciled: bool
    collected_at: datetime.datetime

    model_config = {"from_attributes": True}


class CashHandoverIn(BaseModel):
    transaction_ids: List[int]
    hub_manager_name: str
    note: Optional[str] = None


class ReconcileIn(BaseModel):
    transaction_ids: List[int]
    note: Optional[str] = None



# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def _shipment_or_404(db: Session, shipment_id: int) -> Shipment:
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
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
):
    """Six-condition release status. Customers may view their own shipment."""
    shipment = _shipment_or_404(db, shipment_id)
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return _gate_out(evaluate_release_gate(db, shipment))


@router.post("/{shipment_id}/release-gate/override", response_model=ReleaseGateOut)
def override_gate(
    shipment_id: int,
    body: ReleaseOverrideIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
):
    """Authorised override of a failing release gate.

    Spec 7.1 requires reason, authorised user, date, time and an audit log.
    """
    shipment = _shipment_or_404(db, shipment_id)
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
):
    """Upload signature or parcel photo asset for Proof of Delivery."""
    _shipment_or_404(db, shipment_id)
    storage = get_storage()
    stored = storage.save(file, subdir=f"pod/{shipment_id}")
    return {"url": stored.url, "kind": kind, "file_name": stored.file_name, "size_bytes": stored.size_bytes}


@router.post("/{shipment_id}/delivery-otp")
def issue_delivery_otp(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Issue a customer confirmation OTP for final delivery."""
    shipment = _shipment_or_404(db, shipment_id)
    length = int(getattr(settings, "CASH_OTP_LENGTH", 4))
    code = cash_service._generate(length)
    shipment.delivery_otp_hash = cash_service._hash(code)
    shipment.delivery_otp_expires_at = datetime.datetime.utcnow() + datetime.timedelta(hours=24)
    shipment.delivery_otp_attempts = 0
    db.commit()
    return {
        "booking_number": shipment.booking_number,
        "otp": code,
        "expires_at": shipment.delivery_otp_expires_at,
    }


@router.post("/{shipment_id}/pod", response_model=PodOut, status_code=201)
def record_pod(
    shipment_id: int,
    body: PodIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    """Record proof of delivery and move the shipment to delivered."""
    endpoint = f"POST /shipments/{shipment_id}/pod"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id)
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
):
    shipment = _shipment_or_404(db, shipment_id)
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
):
    """Log a failed delivery attempt."""
    endpoint = f"POST /shipments/{shipment_id}/ndr"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id)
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
):
    shipment = _shipment_or_404(db, shipment_id)
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return shipment.ndr_reports


# --------------------------------------------------------------------------
# Cash on pickup (spec 7.3)
# --------------------------------------------------------------------------

@router.post("/{shipment_id}/cash-otp")
def issue_cash_otp(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
):
    """Issue the customer confirmation code for a cash pickup."""
    shipment = _shipment_or_404(db, shipment_id)
    if (shipment.payment_mode or "").lower() not in cash_service.CASH_MODES:
        raise HTTPException(
            status_code=400,
            detail="Shipment is not a cash-on-pickup booking.")
    code = cash_service.issue_cash_otp(db, shipment)
    return {"booking_number": shipment.booking_number, "otp": code,
            "expires_at": shipment.cash_otp_expires_at}


@router.post("/{shipment_id}/verify-cash-otp", response_model=CashTxnOut)
def verify_cash_otp(
    shipment_id: int,
    body: CashOtpVerifyIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    """Rider confirms the customer's code and records the cash collected."""
    endpoint = f"POST /shipments/{shipment_id}/verify-cash-otp"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        status_code, data = cached
        return data

    shipment = _shipment_or_404(db, shipment_id)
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


cash_router = APIRouter(prefix="/cash", tags=["cash"])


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


@cash_router.post("/handover")
def handover_cash(
    body: CashHandoverIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Hand over collected cash to a hub manager."""
    res = cash_service.handover_rider_cash(
        db=db,
        collector_id=current_user.id,
        transaction_ids=body.transaction_ids,
        hub_manager_name=body.hub_manager_name,
        note=body.note,
    )
    audit_service.record(
        db, action="cash.handover", actor=current_user,
        entity_type="cash_transaction",
        new_value={"ids": body.transaction_ids, "hub_manager": body.hub_manager_name},
        reason=body.note, commit=True,
    )
    return res


@cash_router.get("/transactions", response_model=List[CashTxnOut])
def list_cash(
    reconciled: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES, "operations")),
):
    query = db.query(CashTransaction)
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    return query.order_by(CashTransaction.collected_at.desc()).limit(500).all()


@cash_router.post("/reconcile")
def reconcile_cash(
    body: ReconcileIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
):
    """Spec 7.3: cash must be reconciled daily."""
    count = cash_service.reconcile(db, body.transaction_ids, current_user, body.note)
    audit_service.record(
        db, action="cash.reconcile", actor=current_user,
        entity_type="cash_transaction",
        new_value={"ids": body.transaction_ids, "count": count},
        reason=body.note, commit=True,
    )
    return {"reconciled": count}


@cash_router.post("/sweep-unreconciled")
def sweep_unreconciled(
    older_than_hours: int = 24,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
):
    """Spec 7.3: "Unreconciled cash automatically creates an Exception." """
    created = cash_service.raise_exceptions_for_unreconciled(db, older_than_hours)
    return {"exceptions_created": created}

