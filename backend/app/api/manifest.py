"""
Dispatch Manifest API Router.

Supports querying candidate shipments by carrier & timeline, generating pixel-perfect
ReportLab dispatch manifest PDFs, and recording carrier dispatch handovers.
"""
import datetime
from typing import Any, Dict, List, Optional
import logging
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, func

from app.core.deps import get_current_user, get_db, get_tenant_id, require_role
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services.document_service import generate_dispatch_manifest_pdf

logger = logging.getLogger("icms.manifest.api")
router = APIRouter(prefix="/manifest", tags=["Dispatch Manifest"])

ALLOWED_MANIFEST_ROLES = ["admin", "superadmin", "operations", "pickup_executive", "driver", "finance", "hub_manager"]

# Shipments in these statuses are done; dispatching a manifest must never
# touch them (a "Dispatched" event appearing after "Delivered" on a public
# tracking timeline is a data-integrity bug, not a re-dispatch).
_TERMINAL_STATUSES = {"delivered", "return_to_origin", "cancelled"}


def _scope_to_actor(q, current_user: User):
    """Restrict the shipment query to what this role is actually allowed to
    touch. Mirrors the scoping already enforced elsewhere in the codebase:
    hub_manager is confined to require_hub_access's single hub, and field
    roles' run-sheet is confined to their own assigned_rider_id. Manifest
    had neither, letting a pickup_executive or driver view/PDF/dispatch any
    shipment tenant-wide, and a hub_manager act outside their own hub."""
    if current_user.role == "hub_manager":
        return q.filter(Shipment.hub_id == current_user.hub_id)
    if current_user.role in ("pickup_executive", "driver"):
        return q.filter(Shipment.assigned_rider_id == current_user.id)
    return q


class ManifestShipmentItem(BaseModel):
    id: int
    awb: str
    booking_number: str
    awb_number: Optional[str] = None
    carrier_awb: Optional[str] = None
    consignee: str
    phone: Optional[str] = None
    city: str
    postal_code: str
    destination: str
    service: str
    actual_weight: float
    chargeable_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    pcs: int
    amount: float = 0.0
    status: str
    created_at: Optional[str] = None


class GenerateManifestPdfRequest(BaseModel):
    manifest_no: Optional[str] = None
    date: Optional[str] = None
    carrier_code: Optional[str] = "ALL"
    company_name: Optional[str] = None
    company_address: Optional[str] = None
    shipment_ids: Optional[List[int]] = None
    from_date: Optional[datetime.date] = None
    to_date: Optional[datetime.date] = None
    status_filter: Optional[str] = None
    hub_id: Optional[int] = None
    search: Optional[str] = None


class DispatchManifestRequest(BaseModel):
    shipment_ids: List[int]
    carrier_code: Optional[str] = None
    manifest_no: Optional[str] = None
    remarks: Optional[str] = None


@router.get("/shipments")
def list_manifest_candidate_shipments(
    carrier_code: Optional[str] = Query(None, description="Carrier / co-loader name filter (e.g. DHL, FedEx, UPS, Aramex, or ALL)"),
    status: Optional[str] = Query(None, description="Specific shipment status filter"),
    from_date: Optional[datetime.date] = Query(None, description="Start date (inclusive, YYYY-MM-DD)"),
    to_date: Optional[datetime.date] = Query(None, description="End date (inclusive, YYYY-MM-DD)"),
    hub_id: Optional[int] = Query(None, description="Origin hub filter"),
    search: Optional[str] = Query(None, description="Search term across AWB, booking number, consignee, or country"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Fetch shipments available for manifest creation, filtered by carrier and timeline."""
    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    q = _scope_to_actor(q, current_user)

    # Carrier filter
    if carrier_code and carrier_code.strip() and carrier_code.upper() != "ALL":
        c_raw = carrier_code.strip()
        if c_raw.lower() in ("self", "universal", "uniex"):
            q = q.filter(
                or_(
                    Shipment.courier_name.ilike("%Universal%"),
                    Shipment.courier_name.ilike("%UniEx%"),
                    Shipment.courier_name.ilike("%Self%"),
                    Shipment.service_name.ilike("%Universal%"),
                    Shipment.service_name.ilike("%Linehaul%"),
                )
            )
        else:
            c_term = f"%{c_raw}%"
            q = q.filter(
                or_(
                    Shipment.courier_name.ilike(c_term),
                    Shipment.service_name.ilike(c_term),
                    Shipment.carrier_awb.ilike(c_term),
                )
            )

    # Enforce payment logic: Allow fully paid shipments, COD / cash on pickup, or zero balance due
    q = q.filter(
        or_(
            Shipment.payment_status == "paid",
            Shipment.payment_mode.in_(["cash_on_pickup", "cod"]),
            Shipment.balance_due == None,
            Shipment.balance_due <= 0.0,
        )
    )

    # Status filter: If explicit status given, use it; otherwise allow dispatchable statuses
    if status and status.strip() and status.upper() != "ALL":
        s_val = status.strip().lower()
        if s_val == "hub_inward":
            q = q.filter(Shipment.status.in_(["received_hub", "weight_verified"]))
        elif s_val in ("in_transit", "dispatched"):
            q = q.filter(Shipment.status.in_(["dispatched", "in_transit"]))
        else:
            q = q.filter(Shipment.status == status.strip())
    else:
        # Default active dispatch candidate statuses
        q = q.filter(
            Shipment.status.in_([
                "booked", "confirmed", "pickup_assigned", "picked_up",
                "received_hub", "weight_verified", "awb_generated", "vendor_allocated", "dispatched", "in_transit"
            ])
        )

    # Date Range filter
    if from_date:
        start_dt = datetime.datetime.combine(from_date, datetime.time.min)
        q = q.filter(Shipment.created_at >= start_dt)
    if to_date:
        end_dt = datetime.datetime.combine(to_date, datetime.time.max)
        q = q.filter(Shipment.created_at <= end_dt)

    # Hub filter
    if hub_id:
        q = q.filter(Shipment.hub_id == hub_id)

    # Search query
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Shipment.booking_number.ilike(term),
                Shipment.awb_number.ilike(term),
                Shipment.carrier_awb.ilike(term),
                Shipment.receiver_name.ilike(term),
                Shipment.receiver_city.ilike(term),
                Shipment.receiver_country.ilike(term),
            )
        )

    shipments = q.order_by(Shipment.created_at.desc()).limit(200).all()

    results = []
    total_pcs = 0
    total_weight = 0.0
    total_amount = 0.0

    for s in shipments:
        awb_display = s.awb_number or s.carrier_awb or s.booking_number or f"SHP-{s.id}"
        consignee = s.receiver_name or "Consignee"
        city = s.receiver_city or ""
        postal = s.receiver_pincode or ""
        country = s.receiver_country or "-"
        service = s.service_name or s.courier_name or "Air Express"
        act_w = float(s.actual_weight or 0.0)
        chg_w = float(s.chargeable_weight or act_w)
        pcs = 1
        amt = float(s.total_price or s.base_price or 0.0)

        total_pcs += pcs
        total_weight += chg_w
        total_amount += amt

        results.append({
            "id": s.id,
            "awb": awb_display,
            "booking_number": s.booking_number,
            "awb_number": s.awb_number,
            "carrier_awb": s.carrier_awb,
            "consignee": consignee,
            "phone": s.receiver_phone,
            "city": city,
            "postal_code": postal,
            "destination": country,
            "service": service,
            "actual_weight": act_w,
            "chargeable_weight": chg_w,
            "length": s.length,
            "width": s.width,
            "height": s.height,
            "pcs": pcs,
            "amount": round(amt, 2),
            "status": s.status,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })

    return {
        "shipments": results,
        "total_count": len(results),
        "total_pcs": total_pcs,
        "total_weight": round(total_weight, 3),
        "total_amount": round(total_amount, 2),
    }


@router.post("/pdf")
def generate_manifest_pdf_endpoint(
    req: GenerateManifestPdfRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Generate and stream the ReportLab Dispatch Manifest PDF."""
    shipments_list = []

    if req.shipment_ids:
        # Fetch specific selected shipments
        q = db.query(Shipment).filter(
            Shipment.tenant_id == tenant_id,
            Shipment.id.in_(req.shipment_ids),
        )
        shipments_list = _scope_to_actor(q, current_user).order_by(Shipment.created_at.asc()).all()
    else:
        # Build query based on filters
        q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
        q = _scope_to_actor(q, current_user)
        if req.carrier_code and req.carrier_code.strip() and req.carrier_code.upper() != "ALL":
            c_term = f"%{req.carrier_code.strip()}%"
            q = q.filter(
                or_(
                    Shipment.courier_name.ilike(c_term),
                    Shipment.service_name.ilike(c_term),
                    Shipment.carrier_awb.ilike(c_term),
                )
            )
        if req.status_filter and req.status_filter.strip() and req.status_filter.upper() != "ALL":
            q = q.filter(Shipment.status == req.status_filter.strip())
        if req.from_date:
            start_dt = datetime.datetime.combine(req.from_date, datetime.time.min)
            q = q.filter(Shipment.created_at >= start_dt)
        if req.to_date:
            end_dt = datetime.datetime.combine(req.to_date, datetime.time.max)
            q = q.filter(Shipment.created_at <= end_dt)
        if req.hub_id:
            q = q.filter(Shipment.hub_id == req.hub_id)

        shipments_list = q.order_by(Shipment.created_at.asc()).limit(150).all()

    if not shipments_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shipments found for the specified manifest criteria",
        )

    manifest_no = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    manifest_date = req.date or datetime.date.today().strftime("%d-%m-%Y")

    manifest_meta = {
        "manifest_no": manifest_no,
        "date": manifest_date,
        "carrier_code": req.carrier_code or "ALL",
        "company_name": req.company_name or "UNIEX COURIER",
        "company_address": req.company_address or "POOMAGAL 1ST STREET AMBAL NAGAR EKKATTUTHANGAL, Chennai, Tamil Nadu, India",
    }

    try:
        pdf_bytes = generate_dispatch_manifest_pdf(
            manifest_meta=manifest_meta,
            shipments=shipments_list,
        )
    except Exception as exc:
        logger.error(f"Error generating dispatch manifest PDF: {exc}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate manifest PDF: {str(exc)}",
        )

    filename = f"manifest_{manifest_no.replace('/', '_')}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-cache",
        },
    )


@router.post("/dispatch")
def dispatch_manifest_shipments(
    req: DispatchManifestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Mark selected manifest shipments as dispatched to carrier."""
    if not req.shipment_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shipment IDs provided for dispatch handover",
        )

    q = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.id.in_(req.shipment_ids),
    )
    shipments = _scope_to_actor(q, current_user).all()

    if not shipments:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No matching shipments found in tenant scope",
        )

    manifest_id_str = req.manifest_no or f"MAN-{datetime.date.today().strftime('%Y%m%d')}"
    carrier_name = req.carrier_code or "Carrier Linehaul"
    dispatched_count = 0
    skipped_terminal = []

    now = datetime.datetime.utcnow()
    for s in shipments:
        if s.status in _TERMINAL_STATUSES:
            # Already delivered / returned / cancelled -- never write a
            # "Dispatched" event onto a closed shipment's timeline.
            skipped_terminal.append(s.id)
            continue

        if s.payment_status != "paid" and s.payment_mode not in ("cash_on_pickup", "cod") and (s.balance_due and s.balance_due > 0):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot dispatch shipment {s.awb_number or s.booking_number} because payment is pending or there is a balance due."
            )

        # If not yet in transit / dispatched, move forward
        if s.status not in _TERMINAL_STATUSES and s.status not in ("in_transit", "customs_cleared", "out_for_delivery"):
            s.status = "dispatched"

        # Log dispatch tracking event
        event = TrackingEvent(
            shipment_id=s.id,
            status="dispatched",
            location="Origin Gateway / Hub",
            description=f"Dispatched & handed over to {carrier_name} under Manifest {manifest_id_str}. {req.remarks or ''}".strip(),
            timestamp=now,
        )
        db.add(event)
        dispatched_count += 1

    db.commit()

    message = f"Successfully recorded dispatch handover for {dispatched_count} shipment(s)."
    if skipped_terminal:
        message += f" Skipped {len(skipped_terminal)} already-closed shipment(s)."

    return {
        "success": True,
        "dispatched_count": dispatched_count,
        "skipped_terminal_ids": skipped_terminal,
        "manifest_no": manifest_id_str,
        "carrier_code": carrier_name,
        "message": message,
    }
