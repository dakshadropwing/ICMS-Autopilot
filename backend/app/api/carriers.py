"""Universal Carrier Layer — REST Endpoints."""
import datetime
import json
import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.carriers.base import CarrierQuoteRequest, CarrierShipmentRequest, CarrierShipmentResponse, CredentialStatus
from app.carriers.registry import carrier_registry
from app.models.carrier import CarrierShipment
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services.carrier_sync_service import ingest_checkpoint, verify_signature
from app.services.vendor_assignment_service import assign_vendor, vendor_assigned

logger = logging.getLogger("icms.carrier.api")
router = APIRouter(prefix="/carriers", tags=["Carriers"])


def _get_carrier_shipment_or_404(db: Session, shipment_id: int, current_user: User) -> Shipment:
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if current_user.tenant_id is not None:
        q = q.filter(Shipment.tenant_id == current_user.tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return shipment


class CarrierAllocateRequest(BaseModel):
    carrier_code: str
    service_code: Optional[str] = None
    idempotency_key: Optional[str] = None


class CarrierCreateShipmentRequest(BaseModel):
    carrier_code: Optional[str] = None
    service_code: Optional[str] = None
    idempotency_key: Optional[str] = None
    force: Optional[bool] = False


# ---------------------------------------------------------------------------
# 1. Registry & Health
# ---------------------------------------------------------------------------

@router.get("/registry")
def list_registered_carriers():
    """List all registered carriers in the Universal Carrier Layer with dynamic capabilities."""
    return {"carriers": carrier_registry.list_carriers()}


@router.post("/{carrier_code}/test-connection")
def test_carrier_connection(
    carrier_code: str,
    x_tenant_id: Optional[int] = Header(default=None, alias="X-Tenant-ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Health check for external carrier API pipe (Operations / Superadmin)."""
    if current_user.role not in ("superadmin", "operations", "admin"):
        raise HTTPException(status_code=403, detail="Not authorized to test carrier connections")

    tenant_id = current_user.tenant_id
    if current_user.role == "superadmin" and x_tenant_id is not None:
        tenant_id = x_tenant_id
    adapter = carrier_registry.get_for_tenant(db, tenant_id, carrier_code)
    if not adapter:
        raise HTTPException(status_code=404, detail=f"Carrier '{carrier_code}' is not registered")

    health = adapter.health_check()
    return health.dict()


# ---------------------------------------------------------------------------
# 2. Eligible Carrier Options & Quotes (Post-Pickup)
# ---------------------------------------------------------------------------

@router.get("/shipments/{shipment_id}/eligible-options")
def get_eligible_carrier_options(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve normalized quotes and capabilities across all eligible carriers for a post-pickup shipment."""
    shipment = _get_carrier_shipment_or_404(db, shipment_id, current_user)

    weight = shipment.actual_weight or 1.0
    req = CarrierQuoteRequest(
        origin_country="India",
        origin_pincode=shipment.sender_pincode,
        destination_country=shipment.receiver_country,
        destination_pincode=shipment.receiver_pincode,
        weight_kg=weight,
        category=shipment.category or "parcel",
        currency=shipment.currency or "INR",
    )

    quotes = carrier_registry.get_quotes_for_all_carriers(req, db=db, tenant_id=shipment.tenant_id)
    existing_cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()

    return {
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "current_status": shipment.status,
        "master_awb": shipment.awb_number,
        "carrier_awb": shipment.carrier_awb or (existing_cs.carrier_tracking_number if existing_cs else None),
        "selected_carrier": shipment.courier_name,
        "carrier_shipment": {
            "carrier_code": existing_cs.carrier_code,
            "carrier_service": existing_cs.carrier_service,
            "carrier_tracking_number": existing_cs.carrier_tracking_number,
            "status": existing_cs.status,
            "label_format": existing_cs.label_format,
            "label_url": existing_cs.label_url,
        } if existing_cs else None,
        "options": [q.dict() for q in quotes],
    }


# ---------------------------------------------------------------------------
# 3. Carrier Allocation (Post-Pickup)
# ---------------------------------------------------------------------------

@router.post("/shipments/{shipment_id}/allocate")
def allocate_carrier(
    shipment_id: int,
    body: CarrierAllocateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allocate an eligible carrier to a post-pickup shipment."""
    if current_user.role not in ("superadmin", "operations", "admin"):
        raise HTTPException(status_code=403, detail="Not authorized to allocate carrier")

    shipment = _get_carrier_shipment_or_404(db, shipment_id, current_user)

    # The carrier layer starts AFTER pickup
    allowed_pre_statuses = ("picked_up", "received_hub", "weight_verified", "awb_generated", "vendor_allocated")
    if shipment.status not in allowed_pre_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Carrier allocation can only be performed after pickup (current status: '{shipment.status}')",
        )

    adapter = carrier_registry.get_for_tenant(db, current_user.tenant_id, body.carrier_code)
    if not adapter:
        raise HTTPException(status_code=400, detail=f"Unsupported carrier code '{body.carrier_code}'")

    # Explicit admin/ops allocation: validated, persisted, status-advanced and audited by the service.
    assign_vendor(
        db, shipment, adapter.carrier_code, current_user,
        courier_name=adapter.display_name,
        service_name=body.service_code or adapter.display_name,
        source="allocate",
        advance_status=False,  # status advances when the carrier booking succeeds
    )
    db.commit()
    db.refresh(shipment)

    return {
        "success": True,
        "shipment_id": shipment.id,
        "courier_name": shipment.courier_name,
        "service_name": shipment.service_name,
        "status": shipment.status,
    }


# ---------------------------------------------------------------------------
# 4. Create Carrier Shipment & Receive Carrier AWB (Post-Pickup)
# ---------------------------------------------------------------------------

@router.post("/shipments/{shipment_id}/create-shipment")
def create_carrier_shipment(
    shipment_id: int,
    body: Optional[CarrierCreateShipmentRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Idempotently book the consignment with the allocated carrier and record carrier AWB."""
    if current_user.role not in ("superadmin", "operations", "admin"):
        raise HTTPException(status_code=403, detail="Not authorized to create carrier shipment")

    shipment = _get_carrier_shipment_or_404(db, shipment_id, current_user)

    # Verify existing carrier shipment for idempotency
    existing = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()
    if existing and existing.status == "pending_confirmation":
        raise HTTPException(
            status_code=409,
            detail="Carrier booking outcome is being verified. Do not retry this booking yet.",
        )
    is_placeholder = existing and (
        ((existing.carrier_tracking_number or "").startswith("ATL") and len(existing.carrier_tracking_number or "") == 10)
        or (existing.carrier_shipment_id or "").startswith("MANUAL")
        or (existing.carrier_tracking_number or "").startswith("UNI")
    )
    force_booking = bool(body and getattr(body, "force", False))
    if existing and not is_placeholder and not force_booking:
        return {
            "success": True,
            "message": "Carrier shipment already exists (idempotent reconciliation)",
            "carrier_code": existing.carrier_code,
            "carrier_awb": existing.carrier_tracking_number,
            "carrier_shipment_id": existing.carrier_shipment_id,
            "status": existing.status,
            "label_url": existing.label_url,
        }

    # Resolve carrier code from body.carrier_code, shipment.carrier_code, or shipment.courier_name
    carrier_code = None
    if body and body.carrier_code:
        carrier_code = carrier_registry.resolve_carrier_code(body.carrier_code)
    if not carrier_code and getattr(shipment, "carrier_code", None):
        code_cand = getattr(shipment, "carrier_code", None)
        if code_cand and str(code_cand).lower() not in ("uniex", "internal"):
            carrier_code = carrier_registry.resolve_carrier_code(code_cand)
    if not carrier_code and vendor_assigned(shipment) and shipment.courier_name:
        carrier_code = carrier_registry.resolve_carrier_code(shipment.courier_name)
    if not carrier_code:
        # Never default to a vendor: someone must assign one first.
        raise HTTPException(
            status_code=409,
            detail="No vendor is assigned to this shipment. Assign a vendor before creating a carrier shipment.",
        )

    adapter = carrier_registry.get_for_tenant(db, shipment.tenant_id, carrier_code)
    if not adapter:
        raise HTTPException(status_code=400, detail=f"No carrier adapter available for '{shipment.courier_name or carrier_code}'")

    caps = adapter.get_capabilities()
    if not caps.create_shipment:
        from app.services.exception_service import create_carrier_exception_ticket
        reason = f"Carrier '{carrier_code}' is non-live (rate-card only / live shipment creation disabled)."
        exc_ticket = create_carrier_exception_ticket(
            db, shipment=shipment, carrier_code=carrier_code, reason=reason, actor=current_user,
        )
        db.commit()
        raise HTTPException(
            status_code=502,
            detail=f"Carrier integration error ({carrier_code}): live shipment creation is not supported. Exception ticket #{exc_ticket.id} created.",
        )

    # Parse boxes if available in shipment.boxes_detail
    boxes = []
    if shipment.boxes_detail:
        try:
            raw_boxes = json.loads(shipment.boxes_detail) if isinstance(shipment.boxes_detail, str) else shipment.boxes_detail
            if isinstance(raw_boxes, list):
                boxes = raw_boxes
        except Exception as exc:
            logger.warning("Failed to parse boxes_detail for shipment %s: %s", shipment.id, exc)

    idemp_key = (body.idempotency_key if body else None) or f"SHP-{shipment.id}-{shipment.booking_number}"
    req = CarrierShipmentRequest(
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        master_awb=shipment.awb_number or shipment.booking_number,
        service_code=(body.service_code if body and body.service_code else shipment.service_name),
        sender_name=shipment.sender_name or "UniEx Sender",
        sender_phone=shipment.sender_phone or "+919876543210",
        sender_address=shipment.sender_address or "Bangalore Hub",
        sender_city=shipment.sender_city or "Bangalore",
        sender_pincode=shipment.sender_pincode or "560001",
        receiver_name=shipment.receiver_name or "Receiver",
        receiver_phone=shipment.receiver_phone or "+1234567890",
        receiver_address=shipment.receiver_address or "Destination Address",
        receiver_city=shipment.receiver_city or "Destination City",
        receiver_country=shipment.receiver_country,
        receiver_pincode=shipment.receiver_pincode,
        actual_weight=shipment.actual_weight or 1.0,
        chargeable_weight=shipment.chargeable_weight or shipment.actual_weight or 1.0,
        category=shipment.category or "parcel",
        item_description=shipment.item_description or shipment.description or "General Goods",
        declared_value=shipment.declared_value or shipment.customer_product_value or 500.0,
        currency=shipment.currency or "INR",
        idempotency_key=idemp_key,
        boxes=boxes if boxes else None,
        invoice_number=shipment.invoice_number,
    )

    # Direct carrier only — bookings no longer fall back to Shiprocket;
    # quotes come from UniEx's own imported rate cards.
    try:
        resp = carrier_registry.create_shipment_with_fallback(
            carrier_code=carrier_code,
            request=req,
            fallback_to_shiprocket=False,
            db=db,
            tenant_id=shipment.tenant_id,
        )
    except Exception as exc:
        logger.warning("carrier_request_failed carrier=%s operation=create_shipment failure_type=%s shipment_id=%s", carrier_code, type(exc).__name__, shipment.id)
        from app.services.exception_service import create_carrier_exception_ticket
        exc_ticket = create_carrier_exception_ticket(
            db, shipment=shipment, carrier_code=carrier_code, reason=f"Carrier integration error: {exc}", actor=current_user,
        )
        db.commit()
        raise HTTPException(
            status_code=502,
            detail=f"Carrier integration error ({carrier_code}): {exc}. Exception ticket #{exc_ticket.id} created.",
        )

    if resp.status == "pending_confirmation":
        from app.services.exception_service import create_carrier_exception_ticket
        pending = existing or CarrierShipment(shipment_id=shipment.id, idempotency_key=idemp_key)
        pending.carrier_code = carrier_code
        pending.carrier_service = adapter.display_name
        pending.carrier_tracking_number = pending.carrier_tracking_number or f"PENDING-{shipment.id}"
        pending.status = "pending_confirmation"
        pending.last_sync_status = "PENDING"
        pending.last_sync_error = "Carrier booking outcome is being verified."
        pending.raw_response = json.dumps({"outcome": "unknown", "retry_safe": False})
        create_carrier_exception_ticket(
            db, shipment=shipment, carrier_code=carrier_code,
            reason="Carrier booking outcome is pending confirmation.", actor=current_user,
        )
        if not existing:
            db.add(pending)
        db.commit()
        raise HTTPException(
            status_code=409,
            detail="Carrier booking outcome is being verified. Do not retry this booking yet.",
        )

    if not resp.success:
        from app.services.exception_service import create_carrier_exception_ticket
        err_reason = resp.error_message or "Carrier booking could not be completed."
        exc_ticket = create_carrier_exception_ticket(
            db, shipment=shipment, carrier_code=carrier_code, reason=err_reason, actor=current_user,
        )
        db.commit()
        status_out = 400 if resp.error_message and "UNAVAILABLE" not in (resp.integration_mode or "") else 502
        raise HTTPException(
            status_code=status_out,
            detail=f"Carrier integration error ({carrier_code}): {err_reason} (Exception ticket #{exc_ticket.id})",
        )

    # Update carrier_code to reflect which carrier actually booked it (may differ after fallback)
    carrier_code = resp.carrier_code

    cs = existing or CarrierShipment(
        shipment_id=shipment.id,
        idempotency_key=idemp_key,
    )
    cs.carrier_code = carrier_code
    cs.carrier_service = resp.service_name
    cs.carrier_shipment_id = resp.carrier_shipment_id
    cs.carrier_tracking_number = resp.carrier_awb
    cs.status = resp.status
    cs.label_format = resp.label_format or "pdf"
    cs.label_data = resp.label_data
    cs.label_url = resp.label_url
    cs.raw_response = json.dumps(resp.raw_response)
    if not existing:
        db.add(cs)
    shipment.carrier_awb = resp.carrier_awb
    shipment.carrier_code = carrier_code.upper()
    shipment.courier_name = adapter.display_name

    # Advance status to vendor_allocated if currently at weight_verified / awb_generated / received_hub
    if shipment.status in ("received_hub", "weight_verified", "awb_generated"):
        shipment.status = "vendor_allocated"
        shipment.updated_at = datetime.datetime.utcnow()
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="vendor_allocated",
            title=f"Allocated to {adapter.display_name}",
            source=f"{adapter.display_name} Gateway",
            location="Origin Hub",
            description=f"Consignment allocated to {adapter.display_name}. Carrier Tracking AWB: {resp.carrier_awb}",
            timestamp=datetime.datetime.utcnow(),
        ))

    db.commit()
    db.refresh(shipment)

    return {
        "success": True,
        "carrier_code": carrier_code,
        "carrier_awb": resp.carrier_awb,
        "carrier_shipment_id": resp.carrier_shipment_id,
        "status": cs.status,
        "label_url": resp.label_url,
        "integration_mode": resp.integration_mode,
    }


# ---------------------------------------------------------------------------
# 5. Label Retrieval
# ---------------------------------------------------------------------------

@router.get("/shipments/{shipment_id}/label")
def get_carrier_label(
    shipment_id: int,
    format: str = "pdf",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve shipping label in PDF/ZPL/PNG format."""
    shipment = _get_carrier_shipment_or_404(db, shipment_id, current_user)

    cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()
    carrier_awb = shipment.carrier_awb or (cs.carrier_tracking_number if cs else shipment.awb_number)
    if not carrier_awb:
        raise HTTPException(status_code=400, detail="No carrier AWB has been allocated for this shipment yet")

    courier_str = (shipment.courier_name or "dhl").lower()
    carrier_code = "dhl"
    for code in ("dhl", "fedex", "ups", "aramex", "dpd", "atlantic", "test_carrier"):
        if code in courier_str:
            carrier_code = code
            break

    adapter = carrier_registry.get_for_tenant(db, shipment.tenant_id, carrier_code) or carrier_registry.get_for_tenant(db, shipment.tenant_id, "dhl")
    label_resp = adapter.generate_label(carrier_awb, format=format)

    return {
        "shipment_id": shipment.id,
        "carrier_code": carrier_code,
        "carrier_awb": carrier_awb,
        "format": label_resp.format,
        "content": label_resp.content,
        "url": label_resp.url,
    }


# ---------------------------------------------------------------------------
# 6. Live Tracking Synchronization & Automated Worker Integration
# ---------------------------------------------------------------------------

@router.post("/shipments/{shipment_id}/sync-tracking")
def sync_carrier_tracking(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Polls external carrier for new tracking checkpoints, normalizes, deduplicates, and updates telemetry."""
    shipment = _get_carrier_shipment_or_404(db, shipment_id, current_user)

    cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()
    if not cs:
        raise HTTPException(status_code=400, detail="No carrier shipment allocated for this shipment yet")

    from app.services.carrier_tracking_worker import poll_carrier_shipment
    result = poll_carrier_shipment(db, cs.id)
    return result


@router.get("/shipments/{shipment_id}/tracking-status")
def get_carrier_shipment_tracking_status(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Real-time carrier tracking telemetry and state for a single shipment."""
    shipment = _get_carrier_shipment_or_404(db, shipment_id, current_user)

    cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()
    events = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shipment_id)
        .order_by(TrackingEvent.timestamp.desc())
        .all()
    )

    return {
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "master_awb": shipment.awb_number,
        "uniex_status": shipment.status,
        "carrier_code": cs.carrier_code if cs else None,
        "carrier_name": shipment.courier_name,
        "carrier_awb": cs.carrier_tracking_number if cs else shipment.carrier_awb,
        "carrier_raw_status": cs.carrier_raw_status if cs else None,
        "last_sync_at": cs.last_sync_at.isoformat() if (cs and cs.last_sync_at) else None,
        "last_successful_sync_at": cs.last_successful_sync_at.isoformat() if (cs and cs.last_successful_sync_at) else None,
        "sync_status": cs.last_sync_status if cs else "NOT_CONFIGURED",
        "sync_error": cs.last_sync_error if cs else None,
        "is_terminal": cs.is_terminal if cs else (shipment.status in ("delivered", "cancelled", "return_to_origin")),
        "next_sync_at": cs.next_sync_at.isoformat() if (cs and cs.next_sync_at) else None,
        "timeline_events_count": len(events),
        "latest_checkpoint": {
            "status": events[0].status,
            "title": events[0].title,
            "location": events[0].location,
            "timestamp": events[0].timestamp.isoformat(),
            "source": events[0].source,
            "raw_status": events[0].raw_status,
        } if events else None,
    }


@router.post("/tracking/poll-active")
def trigger_automated_tracking_poll(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Trigger an automated polling cycle across all active non-terminal carrier shipments (Admin / Superadmin)."""
    if current_user.role not in ("superadmin", "operations", "admin"):
        raise HTTPException(status_code=403, detail="Not authorized to trigger automated tracking cycles")

    from app.services.carrier_tracking_worker import poll_active_shipments_batch
    batch_result = poll_active_shipments_batch(db, limit=limit)
    return batch_result


@router.get("/tracking/telemetry")
def get_carrier_tracking_telemetry_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Superadmin & Admin telemetry: overall active syncing metrics and health breakdown."""
    if current_user.role not in ("superadmin", "operations", "admin"):
        raise HTTPException(status_code=403, detail="Not authorized to view tracking telemetry")

    from app.services.carrier_tracking_worker import get_carrier_tracking_telemetry
    return get_carrier_tracking_telemetry(db)


# ---------------------------------------------------------------------------
# 7. Secured Carrier Webhook Ingestion
# ---------------------------------------------------------------------------

@router.post("/{carrier_code}/webhook")
@router.post("/{carrier_code}/tracking/webhook")
@router.post("/webhook/{carrier_code}")
async def carrier_webhook(
    carrier_code: str,
    request: Request,
    db: Session = Depends(get_db),
    x_carrier_signature: Optional[str] = Header(None, alias="X-Carrier-Signature"),
    aftership_signature: Optional[str] = Header(None, alias="aftership-hmac-sha256"),
):
    """Secure endpoint for receiving inbound carrier webhook events with automatic normalization & state gating."""
    carrier_code = carrier_code.lower().strip()
    raw_body = await request.body()

    # Authenticate signature where secret is configured
    if carrier_code == "aftership" or aftership_signature:
        from app.carriers.aftership import verify_aftership_webhook_signature
        sig = aftership_signature or x_carrier_signature
        if not verify_aftership_webhook_signature(raw_body, sig):
            logger.warning("AFTERSHIP_WEBHOOK_AUTH_FAILED")
            raise HTTPException(status_code=401, detail="Invalid AfterShip webhook signature")
    elif not verify_signature(carrier_code, raw_body, x_carrier_signature or ""):
        logger.warning(f"CARRIER_WEBHOOK_AUTH_FAILED carrier={carrier_code}")
        raise HTTPException(status_code=401, detail="Invalid carrier webhook signature")

    try:
        data = json.loads(raw_body.decode("utf-8"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    from app.services.carrier_tracking_worker import ingest_carrier_tracking_milestone

    # Handle AfterShip native webhook structure: {"event": "tracking_update", "msg": {...}}
    if carrier_code == "aftership" or "msg" in data:
        msg = data.get("msg", {})
        awb = msg.get("tracking_number") or data.get("tracking_number")
        if not awb:
            raise HTTPException(status_code=400, detail="Missing tracking_number in AfterShip webhook")

        raw_tag = msg.get("tag") or data.get("status") or "InTransit"
        checkpoints = msg.get("checkpoints", [])
        last_event = None
        last_outcome = "accepted"

        if checkpoints:
            for cp in checkpoints:
                time_str = cp.get("checkpoint_time") or cp.get("created_at")
                loc_parts = [cp.get("city"), cp.get("state"), cp.get("country_name") or cp.get("location")]
                loc = ", ".join([p for p in loc_parts if p]) or cp.get("location")
                dt = None
                if time_str:
                    try:
                        dt = datetime.datetime.fromisoformat(time_str.replace("Z", "+00:00"))
                    except Exception:
                        pass

                outcome, ev = ingest_carrier_tracking_milestone(
                    db=db,
                    carrier_code="aftership",
                    tracking_number=awb,
                    raw_status=cp.get("tag") or raw_tag,
                    event_code=cp.get("subtag"),
                    location=loc,
                    description=cp.get("message") or cp.get("subtag_message"),
                    external_event_id=cp.get("checkpoint_id"),
                    occurred_at=dt,
                    source="AfterShip Webhook",
                )
                if ev:
                    last_event = ev
                    last_outcome = outcome
        else:
            outcome, last_event = ingest_carrier_tracking_milestone(
                db=db,
                carrier_code="aftership",
                tracking_number=awb,
                raw_status=raw_tag,
                event_code=msg.get("subtag"),
                description=msg.get("subtag_message") or f"AfterShip Status: {raw_tag}",
                source="AfterShip Webhook",
            )
            last_outcome = outcome

        return {
            "status": "ok",
            "carrier": "aftership",
            "outcome": last_outcome,
            "event_id": last_event.id if last_event else None,
        }

    awb = data.get("awb") or data.get("tracking_number") or data.get("airway_bill") or data.get("trackingNumber")
    raw_status = data.get("status") or data.get("checkpoint_status") or data.get("event_description") or "in_transit"
    event_code = data.get("event_code") or data.get("statusCode") or data.get("eventCode")
    location = data.get("location") or data.get("city") or data.get("facility")
    description = data.get("description") or data.get("details") or data.get("remarks")
    external_event_id = data.get("event_id") or data.get("external_event_id") or data.get("checkpoint_id")

    if not awb:
        raise HTTPException(status_code=400, detail="Missing AWB or tracking number in webhook payload")

    outcome, event = ingest_carrier_tracking_milestone(
        db=db,
        carrier_code=carrier_code,
        tracking_number=awb,
        raw_status=raw_status,
        event_code=event_code,
        location=location,
        description=description,
        external_event_id=external_event_id,
        source="Webhook",
    )

    return {"status": "ok", "outcome": outcome, "event_id": event.id if event else None}


# ---------------------------------------------------------------------------
# 8. Dedicated AfterShip Actions
# ---------------------------------------------------------------------------

@router.post("/aftership/register/{shipment_id}")
def register_aftership_tracking(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Register a consignment with AfterShip to track carrier checkpoints automatically."""
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    adapter = carrier_registry.get("aftership")
    if not adapter:
        raise HTTPException(status_code=500, detail="AfterShip adapter not available")

    from app.carriers.base import CarrierShipmentRequest
    req = CarrierShipmentRequest(
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        master_awb=shipment.awb_number,
        service_code=shipment.courier_name,
        sender_name=shipment.sender_name or "Sender",
        sender_phone=shipment.sender_phone or "",
        sender_address=shipment.sender_address or "",
        sender_city=shipment.sender_city or "",
        sender_pincode=shipment.sender_pincode or "",
        receiver_name=shipment.receiver_name or "Receiver",
        receiver_phone=shipment.receiver_phone or "",
        receiver_address=shipment.receiver_address or "",
        receiver_city=shipment.receiver_city or "",
        receiver_country=shipment.receiver_country,
        actual_weight=shipment.actual_weight or 1.0,
        chargeable_weight=shipment.chargeable_weight or shipment.actual_weight or 1.0,
        idempotency_key=f"aftership_reg_{shipment.id}",
    )

    resp = adapter.create_shipment(req)
    if resp.success:
        # Check or create CarrierShipment record
        cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment.id).first()
        if not cs:
            cs = CarrierShipment(
                shipment_id=shipment.id,
                carrier_code="aftership",
                carrier_shipment_id=resp.carrier_shipment_id,
                carrier_tracking_number=resp.carrier_awb,
                carrier_service=resp.service_name,
                idempotency_key=f"aftership_cs_{shipment.id}",
                label_url=resp.label_url,
                status="registered",
            )
            db.add(cs)
        else:
            cs.label_url = resp.label_url or cs.label_url
            cs.carrier_shipment_id = resp.carrier_shipment_id or cs.carrier_shipment_id
        db.commit()

    return {
        "success": resp.success,
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "tracking_number": resp.carrier_awb,
        "carrier_code": "aftership",
        "aftership_id": resp.carrier_shipment_id,
        "tracking_url": resp.label_url,
        "mode": resp.integration_mode,
        "status": resp.status,
    }


@router.get("/aftership/track/{tracking_number}")
def get_aftership_tracking(
    tracking_number: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve real-time checkpoints for an AWB via AfterShip."""
    adapter = carrier_registry.get("aftership")
    if not adapter:
        raise HTTPException(status_code=500, detail="AfterShip adapter not available")

    events = adapter.get_tracking(carrier_awb=tracking_number)
    return {
        "tracking_number": tracking_number,
        "carrier": "aftership",
        "events_count": len(events),
        "events": [e.dict() for e in events],
    }


class BulkCreateCarrierShipmentRequest(BaseModel):
    shipment_ids: List[int]
    carrier_code: Optional[str] = None

@router.post("/shipments/bulk/create")
def bulk_create_carrier_shipment(
    body: BulkCreateCarrierShipmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Bulk dispatch selected shipments to a specific vendor (e.g. Shiprocket, Aftership, DHL)."""
    if current_user.role not in ("superadmin", "operations", "admin", "hub_manager"):
        raise HTTPException(status_code=403, detail="Not authorized to dispatch bulk shipments")

    from app.carriers.base import CarrierShipmentRequest
    from app.services.shipment_service import validate_status_transition
    from app.services.status_guard import check_advancement_prerequisites

    results = []
    for shipment_id in dict.fromkeys(body.shipment_ids):  # de-duplicate, keep order
        q = db.query(Shipment).filter(Shipment.id == shipment_id)
        if current_user.tenant_id is not None:
            q = q.filter(Shipment.tenant_id == current_user.tenant_id)
        shipment = q.first()
        if not shipment:
            results.append({"shipment_id": shipment_id, "success": False, "error": "Shipment not found"})
            continue

        existing = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()
        if existing and existing.status == "pending_confirmation":
            results.append({"shipment_id": shipment_id, "booking_number": shipment.booking_number, "success": False, "status": "pending_confirmation", "error": "Carrier booking outcome is being verified. Do not retry this booking yet."})
            continue
        if existing and existing.carrier_tracking_number:
            results.append({
                "shipment_id": shipment_id,
                "booking_number": shipment.booking_number,
                "success": True,
                "carrier_code": existing.carrier_code,
                "carrier_awb": existing.carrier_tracking_number,
                "message": "Already dispatched",
            })
            continue

        # Check the shipment can legally move to "dispatched" BEFORE booking anything
        # with a carrier: lifecycle order, then address / KYC / payment (cash-on-pickup
        # aware) prerequisites — the same rules every other status change obeys.
        try:
            validate_status_transition(shipment.status, "dispatched")
            check_advancement_prerequisites(db, shipment, "dispatched")
            from app.services.release_service import evaluate_release_gate
            gate = evaluate_release_gate(db, shipment, commit=False)
            if not gate.is_ready_for_release and not gate.is_overridden:
                raise HTTPException(
                    status_code=400,
                    detail=f"Release gate blocked: {gate.failure_notes}",
                )
        except HTTPException as exc:
            results.append({
                "shipment_id": shipment_id,
                "booking_number": shipment.booking_number,
                "success": False,
                "error": str(exc.detail),
            })
            continue

        target_carrier = (body.carrier_code or shipment.carrier_code or "").strip()
        if not target_carrier:
            results.append({
                "shipment_id": shipment_id,
                "booking_number": shipment.booking_number,
                "success": False,
                "error": "No carrier selected for this shipment",
            })
            continue

        try:
            req = CarrierShipmentRequest(
                shipment_id=shipment.id,
                booking_number=shipment.booking_number,
                master_awb=shipment.awb_number or shipment.booking_number,
                service_code=shipment.service_name,
                sender_name=shipment.sender_name or "UniEx Sender",
                sender_phone=shipment.sender_phone or "+919876543210",
                sender_address=shipment.sender_address or "Bangalore Hub",
                sender_city=shipment.sender_city or "Bangalore",
                sender_pincode=shipment.sender_pincode or "560001",
                receiver_name=shipment.receiver_name or "Receiver",
                receiver_phone=shipment.receiver_phone or "+1234567890",
                receiver_address=shipment.receiver_address or "Destination Address",
                receiver_city=shipment.receiver_city or "Destination City",
                receiver_country=shipment.receiver_country,
                receiver_pincode=shipment.receiver_pincode,
                actual_weight=shipment.actual_weight or 1.0,
                chargeable_weight=shipment.chargeable_weight or shipment.actual_weight or 1.0,
                category=shipment.category or "parcel",
                item_description=shipment.item_description or "General Goods",
                declared_value=shipment.declared_value or 500.0,
                currency=shipment.currency or "INR",
                idempotency_key=f"bulk_dispatch_{shipment.id}_{shipment.booking_number}",
                invoice_number=shipment.invoice_number,
            )
            # Direct carrier only — no silent fallback to another vendor, matching
            # single-shipment dispatch.
            resp = carrier_registry.create_shipment_with_fallback(
                carrier_code=target_carrier.lower().replace(" ", ""),
                request=req,
                fallback_to_shiprocket=False,
                db=db,
                tenant_id=shipment.tenant_id,
            )
        except Exception as exc:
            logger.warning("carrier_request_failed carrier=%s operation=create_shipment failure_type=%s shipment_id=%s", target_carrier, type(exc).__name__, shipment.id)
            resp = CarrierShipmentResponse(
                success=False, carrier_code=target_carrier, status="pending_confirmation",
                error_message="Carrier booking outcome is being verified.",
                raw_response={"outcome": "unknown", "retry_safe": False},
            )

        if resp.status == "pending_confirmation":
            pending_key = f"bulk_dispatch_{shipment.id}_{shipment.booking_number}"
            pending = existing or CarrierShipment(shipment_id=shipment.id, idempotency_key=pending_key)
            pending.carrier_code = target_carrier.lower()
            pending.carrier_service = target_carrier
            pending.carrier_tracking_number = pending.carrier_tracking_number or f"PENDING-{shipment.id}"
            pending.status = "pending_confirmation"
            pending.last_sync_status = "PENDING"
            pending.last_sync_error = "Carrier booking outcome is being verified."
            pending.raw_response = json.dumps({"outcome": "unknown", "retry_safe": False})
            shipment.assignment_pending_reason = "Carrier booking outcome is being verified."
            if not existing:
                db.add(pending)
            db.commit()
            results.append({"shipment_id": shipment_id, "booking_number": shipment.booking_number, "success": False, "status": "pending_confirmation", "error": "Carrier booking outcome is being verified. Do not retry this booking yet."})
            continue

        if not resp.success:
            from app.services.exception_service import create_carrier_exception_ticket
            err_reason = resp.error_message or "Carrier booking could not be completed."
            exc_ticket = create_carrier_exception_ticket(
                db, shipment=shipment, carrier_code=target_carrier, reason=err_reason, actor=current_user,
            )
            db.commit()
            results.append({
                "shipment_id": shipment_id,
                "booking_number": shipment.booking_number,
                "success": False,
                "exception_id": exc_ticket.id,
                "error": err_reason,
            })
            continue

        try:
            cs = existing or CarrierShipment(
                shipment_id=shipment.id,
                idempotency_key=f"bulk_dispatch_{shipment.id}_{datetime.datetime.utcnow().timestamp()}",
            )
            cs.carrier_code = resp.carrier_code
            cs.carrier_shipment_id = resp.carrier_shipment_id
            cs.carrier_tracking_number = resp.carrier_awb
            cs.carrier_service = resp.service_name
            cs.label_url = resp.label_url
            if not existing:
                db.add(cs)

            shipment.carrier_awb = resp.carrier_awb
            shipment.status = "dispatched"
            shipment.updated_at = datetime.datetime.utcnow()
            db.add(TrackingEvent(
                shipment_id=shipment.id,
                status="dispatched",
                title="Dispatched to carrier",
                source="Operations",
                location="Hub",
                description=f"Dispatched via {(resp.carrier_code or target_carrier).upper()} (AWB: {resp.carrier_awb})",
                timestamp=datetime.datetime.utcnow(),
            ))
            db.commit()
        except Exception as e:
            db.rollback()
            logger.error("Bulk dispatch could not save %s after the carrier accepted it: %s", shipment_id, e)
            results.append({
                "shipment_id": shipment_id,
                "booking_number": shipment.booking_number,
                "success": False,
                "error": f"Carrier accepted the shipment (AWB {resp.carrier_awb}) but it could not be saved: {e}",
            })
            continue

        results.append({
            "shipment_id": shipment_id,
            "booking_number": shipment.booking_number,
            "success": True,
            "carrier_code": resp.carrier_code,
            "carrier_awb": resp.carrier_awb,
        })

    return {"results": results}
