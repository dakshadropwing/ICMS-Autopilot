import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.middleware import limiter
from app.schemas.tracking import PublicTrackingOut
from app.services.carrier_sync_service import (
    carrier_secret,
    ingest_checkpoint,
    verify_signature,
)
from app.services.shipment_service import get_public_tracking

router = APIRouter(prefix="/tracking", tags=["tracking"])


class PublicNdrActionIn(BaseModel):
    action: str  # 'reschedule', 'update_address', 'rto'
    rescheduled_date: Optional[datetime.date] = None
    alternate_phone: Optional[str] = None
    alternate_address: Optional[str] = None
    remarks: Optional[str] = None


@router.post("/{booking_number}/ndr-action")
def public_ndr_action(
    booking_number: str,
    body: PublicNdrActionIn,
    db: Session = Depends(get_db),
):
    """Public consignee action to reschedule a failed delivery attempt."""
    clean_bn = booking_number.strip().upper()
    shipment = db.query(Shipment).filter(
        (Shipment.booking_number == clean_bn) | (Shipment.awb_number == clean_bn)
    ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if shipment.status not in ("ndr", "undelivered_attempted", "held_customs", "out_for_delivery"):
        raise HTTPException(
            status_code=400,
            detail=f"Shipment is currently in '{shipment.status}' status, NDR resolution not applicable."
        )

    now = datetime.datetime.utcnow()
    action = body.action.strip().lower()

    if action in ("reschedule", "reattempt"):
        shipment.status = "out_for_delivery"
        shipment.updated_at = now
        date_str = body.rescheduled_date.isoformat() if body.rescheduled_date else "Next business day"
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="out_for_delivery",
            title="Delivery Rescheduled by Consignee",
            source="Tracking Portal (Consignee)",
            location=shipment.receiver_city or "Destination",
            description=f"Consignee requested delivery reattempt for {date_str}. Instructions: {body.remarks or 'None'}",
            timestamp=now,
        ))
        db.add(Notification(
            user_id=shipment.customer_id,
            title="Consignee Rescheduled Delivery",
            message=f"Consignee for #{shipment.booking_number} requested delivery on {date_str}.",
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
            title="Consignee Updated Contact Details",
            source="Tracking Portal (Consignee)",
            location=shipment.receiver_city or "Destination",
            description=f"Destination contact/address updated. Reattempt scheduled. {body.remarks or ''}".strip(),
            timestamp=now,
        ))
    elif action in ("rto", "return"):
        shipment.status = "return_to_origin"
        shipment.updated_at = now
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="return_to_origin",
            title="Return to Origin Confirmed by Consignee",
            source="Tracking Portal (Consignee)",
            location=shipment.receiver_city or "Destination Hub",
            description=f"Consignee declined delivery. Return initiated: {body.remarks or 'Consignee request'}",
            timestamp=now,
        ))
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported action: '{body.action}'")

    db.commit()
    db.refresh(shipment)
    return {
        "success": True,
        "booking_number": shipment.booking_number,
        "status": shipment.status,
        "message": "Your delivery preference has been recorded successfully.",
    }


@router.get("/{query}", response_model=PublicTrackingOut)
@limiter.limit(settings.TRACKING_RATE_LIMIT)
def track_shipment(
    request: Request,
    query: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Public tracking by booking number, AWB, invoice number or id.

    Returns status and route only — no PII, no pricing.

    Rate limited because booking numbers are guessable (ICMS-YYYYMMDD-NNNN,
    10,000 combinations per day) and this endpoint needs no authentication.
    """
    from app.core.deps import resolve_tenant_from_request
    tenant_id = (
        current_user.tenant_id
        if current_user and current_user.tenant_id is not None
        else resolve_tenant_from_request(request, db)
    )
    if tenant_id is None:
        host = (request.headers.get("host") or "").split(":")[0].strip().lower()
        if host in ("localhost", "127.0.0.1", "testclient", "testserver", "") and not settings.is_production:
            tenant_id = settings.DEFAULT_TENANT_ID

    if tenant_id is None:
        # Unknown or invalid domain
        raise HTTPException(status_code=404, detail="Shipment not found")

    from app.services.usage_service import record_usage_event
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        record_usage_event(tenant_id, "tracking_queries", request_id)

    return get_public_tracking(db, query, tenant_id=tenant_id, current_user=current_user)


# ---------------------------------------------------------------------------
# Carrier webhook ingestion
# ---------------------------------------------------------------------------

class CarrierCheckpoint(BaseModel):
    awb: str
    status: str
    occurred_at: Optional[datetime.datetime] = None
    location: Optional[str] = None
    description: Optional[str] = None


class CarrierWebhookIn(BaseModel):
    checkpoints: List[CarrierCheckpoint]


@router.post("/webhook/{carrier}")
@limiter.limit(settings.WEBHOOK_RATE_LIMIT)
async def carrier_webhook(
    request: Request,
    carrier: str,
    x_uniex_signature: str = Header(None),
    db: Session = Depends(get_db),
):
    """Receive tracking checkpoints from a carrier.

    Requires an `X-Uniex-Signature` header: HMAC-SHA256 of the raw request
    body using that carrier's shared secret. Checkpoints are deduplicated by
    hash, so carrier retries are safe.
    """
    raw = await request.body()

    if not carrier_secret(carrier):
        raise HTTPException(status_code=404, detail="Unknown carrier.")
    if not verify_signature(carrier, raw, x_uniex_signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    try:
        payload = CarrierWebhookIn.model_validate_json(raw)
    except Exception:
        raise HTTPException(status_code=422, detail="Malformed webhook payload.")

    results = {"accepted": 0, "duplicate": 0, "unknown_awb": 0}
    for checkpoint in payload.checkpoints:
        outcome, _ = ingest_checkpoint(
            db, carrier, checkpoint.awb, checkpoint.status,
            occurred_at=checkpoint.occurred_at,
            location=checkpoint.location,
            description=checkpoint.description,
        )
        results[outcome] = results.get(outcome, 0) + 1

    return results
