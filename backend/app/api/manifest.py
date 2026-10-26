"""
Dispatch Manifest API Router.

Supports querying candidate shipments by carrier & timeline, generating pixel-perfect
ReportLab dispatch manifest PDFs, persistent storage in database and disk, re-downloading
historical manifests, and recording carrier dispatch handovers.
"""
import datetime
import os
import re
from typing import Any, Dict, List, Optional
import logging
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, func, desc

from app.core.config import settings
from app.core.deps import get_current_user, get_db, get_tenant_id, require_role
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.models.manifest import Manifest, ManifestItem
from app.models.hub import Hub
from app.services.document_service import generate_dispatch_manifest_pdf

logger = logging.getLogger("icms.manifest.api")
router = APIRouter(prefix="/manifest", tags=["Dispatch Manifest"])

ALLOWED_MANIFEST_ROLES = ["admin", "superadmin", "operations", "pickup_executive", "driver", "finance", "hub_manager"]

_TERMINAL_STATUSES = {"delivered", "return_to_origin", "cancelled"}


def _scope_to_actor(q, current_user: User):
    """Restrict the shipment query to what this role is actually allowed to touch."""
    if current_user.role == "hub_manager":
        return q.filter(Shipment.hub_id == current_user.hub_id)
    if current_user.role in ("pickup_executive", "driver"):
        return q.filter(Shipment.assigned_rider_id == current_user.id)
    return q


def _resolve_hub_id(db: Session, tenant_id: int, current_user: User, requested_hub_id: Optional[int], shipments: List[Shipment]) -> int:
    """Resolve and validate the single hub that owns a manifest."""
    if current_user.role == "hub_manager":
        if not current_user.hub_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to a hub")
        if requested_hub_id is not None and requested_hub_id != current_user.hub_id:
            raise HTTPException(status_code=403, detail="You can only manage manifests for your assigned hub")
        hub_id = current_user.hub_id
    else:
        shipment_hubs = {shipment.hub_id for shipment in shipments}
        shipment_hubs.discard(None)
        if requested_hub_id is not None:
            hub_id = requested_hub_id
        elif len(shipment_hubs) == 1 and all(shipment.hub_id is not None for shipment in shipments):
            hub_id = next(iter(shipment_hubs))
        else:
            raise HTTPException(status_code=400, detail="Select one hub and include only shipments assigned to that hub")
    hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).first()
    if not hub:
        raise HTTPException(status_code=404, detail="Hub not found")
    if any(shipment.hub_id != hub_id for shipment in shipments):
        raise HTTPException(status_code=400, detail="All manifest shipments must belong to the selected hub")
    return hub_id


def _scope_manifest_query(q, current_user: User):
    if current_user.role == "hub_manager":
        if not current_user.hub_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to a hub")
        return q.filter(Manifest.hub_id == current_user.hub_id)
    if current_user.role in ("pickup_executive", "driver"):
        return q.join(ManifestItem).join(Shipment).filter(
            Shipment.assigned_rider_id == current_user.id,
            ~Manifest.items.any(ManifestItem.shipment.has(or_(
                Shipment.assigned_rider_id.is_(None),
                Shipment.assigned_rider_id != current_user.id,
            ))),
        ).distinct()
    return q


def _get_accessible_manifest(db: Session, manifest_id: int, tenant_id: int, current_user: User) -> Manifest:
    manifest = _scope_manifest_query(db.query(Manifest), current_user).filter(
        Manifest.id == manifest_id, Manifest.tenant_id == tenant_id
    ).first()
    if not manifest:
        raise HTTPException(status_code=404, detail="Manifest not found")
    return manifest


def _sanitize_filename(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_\-\.]", "_", name)


def _persist_manifest_record(
    db: Session,
    tenant_id: int,
    manifest_no: str,
    carrier_code: str,
    shipments: List[Shipment],
    current_user: User,
    hub_id: Optional[int] = None,
    remarks: Optional[str] = None,
    pdf_bytes: Optional[bytes] = None,
    status_val: str = "generated",
    dispatch_date: Optional[datetime.datetime] = None,
) -> Manifest:
    """Helper to persist or update Manifest and ManifestItem records and save PDF to disk."""
    safe_no = _sanitize_filename(manifest_no)
    filename = f"manifest_{hub_id or 'unassigned'}_{safe_no}.pdf"

    pdf_rel_path = None
    pdf_abs_path = None
    pdf_url = None

    if pdf_bytes:
        manifest_dir = os.path.join(settings.UPLOAD_DIR, "manifests")
        os.makedirs(manifest_dir, exist_ok=True)
        pdf_abs_path = os.path.join(manifest_dir, filename)
        with open(pdf_abs_path, "wb") as f:
            f.write(pdf_bytes)
        pdf_rel_path = f"manifests/{filename}"
        pdf_url = f"/api/uploads/manifests/{filename}"

    manifest = db.query(Manifest).filter(
        Manifest.tenant_id == tenant_id,
        Manifest.manifest_no == manifest_no,
        Manifest.hub_id == hub_id,
    ).first()

    total_pcs = len(shipments)
    total_weight = sum(float(s.chargeable_weight or s.actual_weight or 1.0) for s in shipments)
    total_amount = sum(float(s.total_price or s.base_price or 0.0) for s in shipments)

    now = datetime.datetime.utcnow()

    if not manifest:
        manifest = Manifest(
            tenant_id=tenant_id,
            manifest_no=manifest_no,
            carrier_code=carrier_code or "ALL",
            hub_id=hub_id,
            dispatch_date=dispatch_date,
            total_shipments=len(shipments),
            total_pcs=total_pcs,
            total_weight=round(total_weight, 3),
            total_amount=round(total_amount, 2),
            status=status_val,
            pdf_path=pdf_abs_path,
            pdf_url=pdf_url,
            remarks=remarks,
            created_by_id=current_user.id,
            created_at=now,
            updated_at=now,
        )
        db.add(manifest)
        db.flush()
    else:
        manifest.carrier_code = carrier_code or manifest.carrier_code
        if hub_id:
            manifest.hub_id = hub_id
        if dispatch_date:
            manifest.dispatch_date = dispatch_date
        manifest.total_shipments = len(shipments)
        manifest.total_pcs = total_pcs
        manifest.total_weight = round(total_weight, 3)
        manifest.total_amount = round(total_amount, 2)
        manifest.status = status_val
        if pdf_abs_path:
            manifest.pdf_path = pdf_abs_path
            manifest.pdf_url = pdf_url
        if remarks:
            manifest.remarks = remarks
        manifest.updated_at = now
        # Clear existing items to re-sync
        db.query(ManifestItem).filter(ManifestItem.manifest_id == manifest.id).delete()
        db.flush()

    for s in shipments:
        item = ManifestItem(
            manifest_id=manifest.id,
            shipment_id=s.id,
            awb_number=s.awb_number or s.booking_number or f"SHP-{s.id}",
            carrier_awb=s.carrier_awb,
            consignee_name=s.receiver_name or "Consignee",
            destination_country=s.receiver_country or "-",
            service=s.service_name or s.courier_name or "Air Express",
            chargeable_weight=float(s.chargeable_weight or s.actual_weight or 1.0),
            actual_weight=float(s.actual_weight or 1.0),
            amount=float(s.total_price or s.base_price or 0.0),
            created_at=now,
        )
        db.add(item)

    db.commit()
    db.refresh(manifest)
    return manifest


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
    remarks: Optional[str] = None


class DispatchManifestRequest(BaseModel):
    shipment_ids: List[int]
    carrier_code: Optional[str] = None
    manifest_no: Optional[str] = None
    remarks: Optional[str] = None
    hub_id: Optional[int] = None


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
        if s_val in ("hub_inward", "received_at_hub", "received_hub", "hub_received"):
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
    if current_user.role == "hub_manager":
        if not current_user.hub_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to a hub")
        if hub_id is not None and hub_id != current_user.hub_id:
            raise HTTPException(status_code=403, detail="You can only view shipments for your assigned hub")
        hub_id = current_user.hub_id
    elif hub_id is not None:
        _resolve_hub_id(db, tenant_id, current_user, hub_id, [])
    if hub_id is not None:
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


def _resolve_candidate_shipments(
    req: GenerateManifestPdfRequest,
    db: Session,
    tenant_id: int,
    current_user: User,
) -> List[Shipment]:
    """Helper to query shipments corresponding to manifest request."""
    if req.shipment_ids:
        q = db.query(Shipment).filter(
            Shipment.tenant_id == tenant_id,
            Shipment.id.in_(req.shipment_ids),
        )
        shipments = _scope_to_actor(q, current_user).order_by(Shipment.created_at.asc()).all()
        if len(shipments) != len(set(req.shipment_ids)):
            raise HTTPException(status_code=404, detail="One or more shipments are outside your permitted scope")
        _resolve_hub_id(db, tenant_id, current_user, req.hub_id, shipments)
        return shipments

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
        sf = req.status_filter.strip().lower()
        if sf in ("hub_inward", "received_at_hub", "received_hub", "hub_received"):
            q = q.filter(Shipment.status.in_(["received_hub", "weight_verified"]))
        elif sf in ("in_transit", "dispatched"):
            q = q.filter(Shipment.status.in_(["dispatched", "in_transit"]))
        else:
            q = q.filter(Shipment.status == req.status_filter.strip())
    if req.from_date:
        start_dt = datetime.datetime.combine(req.from_date, datetime.time.min)
        q = q.filter(Shipment.created_at >= start_dt)
    if req.to_date:
        end_dt = datetime.datetime.combine(req.to_date, datetime.time.max)
        q = q.filter(Shipment.created_at <= end_dt)
    if req.hub_id:
        q = q.filter(Shipment.hub_id == req.hub_id)
    elif current_user.role == "hub_manager":
        if not current_user.hub_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to a hub")
        q = q.filter(Shipment.hub_id == current_user.hub_id)

    shipments = q.order_by(Shipment.created_at.asc()).limit(150).all()
    _resolve_hub_id(db, tenant_id, current_user, req.hub_id, shipments)
    return shipments


@router.get("/hubs")
def list_manifest_hubs(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """List hubs the caller may use for manifest creation and history."""
    q = db.query(Hub).filter(Hub.tenant_id == tenant_id)
    if current_user.role == "hub_manager":
        if not current_user.hub_id:
            return []
        q = q.filter(Hub.id == current_user.hub_id)
    elif current_user.role in ("pickup_executive", "driver"):
        q = q.join(Shipment, Shipment.hub_id == Hub.id).filter(
            Shipment.tenant_id == tenant_id,
            Shipment.assigned_rider_id == current_user.id,
        ).distinct()
    return [{"id": hub.id, "tenant_id": hub.tenant_id, "name": hub.name} for hub in q.order_by(Hub.name).all()]


@router.post("/filter")
def filter_manifest_candidate_shipments(
    req: GenerateManifestPdfRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Filter candidate shipments ready for carrier dispatch via POST body."""
    shipments = _resolve_candidate_shipments(req, db, tenant_id, current_user)
    results = []
    total_pcs = 0
    total_weight = 0.0
    total_amount = 0.0

    for s in shipments:
        awb_display = s.awb_number or s.carrier_awb or s.booking_number or f"SHP-{s.id}"
        consignee = s.receiver_name or "Consignee"
        city = s.receiver_city or ""
        postal = s.receiver_pincode or ""
        country = s.receiver_country or ""
        service = s.service_name or s.courier_name or req.carrier_code or "Linehaul"
        act_w = float(s.actual_weight or 1.0)
        chg_w = float(s.chargeable_weight or s.actual_weight or 1.0)
        amt = float(s.total_price or s.base_price or 0.0)

        pcs = 1
        if s.boxes_detail:
            try:
                b_list = json.loads(s.boxes_detail) if isinstance(s.boxes_detail, str) else s.boxes_detail
                if isinstance(b_list, list) and len(b_list) > 0:
                    pcs = len(b_list)
            except Exception:
                pcs = 1

        total_pcs += pcs
        total_weight += chg_w
        total_amount += amt

        results.append({
            "id": s.id,
            "awb": awb_display,
            "carrier_awb": s.carrier_awb,
            "booking_number": s.booking_number,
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


@router.post("/generate")
def generate_and_save_manifest(
    req: GenerateManifestPdfRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Generate ReportLab Dispatch Manifest PDF and persist Manifest in the database."""
    shipments_list = _resolve_candidate_shipments(req, db, tenant_id, current_user)
    if not shipments_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shipments found for the specified manifest criteria",
        )

    hub_id = _resolve_hub_id(db, tenant_id, current_user, req.hub_id, shipments_list)
    hub = db.query(Hub).filter(Hub.id == hub_id).first()
    manifest_no = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    manifest_date = req.date or datetime.date.today().strftime("%d-%m-%Y")

    manifest_meta = {
        "manifest_no": manifest_no,
        "date": manifest_date,
        "carrier_code": req.carrier_code or "ALL",
        "hub_id": hub_id,
        "hub_name": hub.name,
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

    saved_manifest = _persist_manifest_record(
        db=db,
        tenant_id=tenant_id,
        manifest_no=manifest_no,
        carrier_code=req.carrier_code or "ALL",
        shipments=shipments_list,
        current_user=current_user,
        hub_id=hub_id,
        remarks=req.remarks,
        pdf_bytes=pdf_bytes,
        status_val="generated",
    )

    return {
        "success": True,
        "manifest_id": saved_manifest.id,
        "manifest_no": saved_manifest.manifest_no,
        "carrier_code": saved_manifest.carrier_code,
        "hub_id": saved_manifest.hub_id,
        "hub_name": saved_manifest.hub.name if saved_manifest.hub else None,
        "total_shipments": saved_manifest.total_shipments,
        "total_weight": saved_manifest.total_weight,
        "total_amount": saved_manifest.total_amount,
        "status": saved_manifest.status,
        "pdf_url": saved_manifest.pdf_url,
        "created_at": saved_manifest.created_at.isoformat() if saved_manifest.created_at else None,
    }


@router.post("/pdf")
def generate_manifest_pdf_endpoint(
    req: GenerateManifestPdfRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Generate, persist, and stream the ReportLab Dispatch Manifest PDF."""
    shipments_list = _resolve_candidate_shipments(req, db, tenant_id, current_user)
    if not shipments_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shipments found for the specified manifest criteria",
        )

    hub_id = _resolve_hub_id(db, tenant_id, current_user, req.hub_id, shipments_list)
    hub = db.query(Hub).filter(Hub.id == hub_id).first()
    manifest_no = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    manifest_date = req.date or datetime.date.today().strftime("%d-%m-%Y")

    manifest_meta = {
        "manifest_no": manifest_no,
        "date": manifest_date,
        "carrier_code": req.carrier_code or "ALL",
        "hub_id": hub_id,
        "hub_name": hub.name,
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

    # Persist in background DB record so manifest is never lost
    try:
        _persist_manifest_record(
            db=db,
            tenant_id=tenant_id,
            manifest_no=manifest_no,
            carrier_code=req.carrier_code or "ALL",
            shipments=shipments_list,
            current_user=current_user,
            hub_id=hub_id,
            remarks=req.remarks,
            pdf_bytes=pdf_bytes,
            status_val="generated",
        )
    except Exception as exc:
        logger.warning(f"Could not persist manifest record during PDF stream: {exc}")

    filename = f"manifest_{hub_id}_{_sanitize_filename(manifest_no)}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-cache",
        },
    )


@router.get("/history")
def list_manifest_history(
    carrier_code: Optional[str] = Query(None, description="Filter by carrier"),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by manifest status"),
    from_date: Optional[datetime.date] = Query(None, description="Start date"),
    to_date: Optional[datetime.date] = Query(None, description="End date"),
    search: Optional[str] = Query(None, description="Search manifest number"),
    hub_id: Optional[int] = Query(None, description="Filter by hub"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve historical dispatch manifests stored in database."""
    q = db.query(Manifest).filter(Manifest.tenant_id == tenant_id)

    q = _scope_manifest_query(q, current_user)
    if current_user.role == "hub_manager":
        if hub_id is not None and hub_id != current_user.hub_id:
            raise HTTPException(status_code=403, detail="You can only view manifests for your assigned hub")
    elif hub_id is not None:
        _resolve_hub_id(db, tenant_id, current_user, hub_id, [])
    if hub_id is not None:
        q = q.filter(Manifest.hub_id == hub_id)

    if carrier_code and carrier_code.strip() and carrier_code.upper() != "ALL":
        q = q.filter(Manifest.carrier_code.ilike(f"%{carrier_code.strip()}%"))

    if status_filter and status_filter.strip() and status_filter.upper() != "ALL":
        q = q.filter(Manifest.status == status_filter.strip().lower())

    if from_date:
        start_dt = datetime.datetime.combine(from_date, datetime.time.min)
        q = q.filter(Manifest.created_at >= start_dt)
    if to_date:
        end_dt = datetime.datetime.combine(to_date, datetime.time.max)
        q = q.filter(Manifest.created_at <= end_dt)

    if search and search.strip():
        q = q.filter(Manifest.manifest_no.ilike(f"%{search.strip()}%"))

    total_count = q.count()
    offset = (page - 1) * limit
    manifests = q.order_by(desc(Manifest.created_at)).offset(offset).limit(limit).all()

    items = []
    for m in manifests:
        creator_name = m.created_by.full_name if m.created_by else None
        hub_name = m.hub.name if m.hub else None
        items.append({
            "id": m.id,
            "manifest_no": m.manifest_no,
            "carrier_code": m.carrier_code,
            "hub_id": m.hub_id,
            "hub_name": hub_name,
            "dispatch_date": m.dispatch_date.isoformat() if m.dispatch_date else None,
            "total_shipments": m.total_shipments,
            "total_pcs": m.total_pcs,
            "total_weight": m.total_weight,
            "total_amount": m.total_amount,
            "status": m.status,
            "pdf_url": m.pdf_url,
            "remarks": m.remarks,
            "created_by": creator_name,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        })

    return {
        "manifests": items,
        "total_count": total_count,
        "page": page,
        "limit": limit,
    }


@router.get("/{manifest_id}")
def get_manifest_details(
    manifest_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve full details of a specific stored manifest, including constituent items."""
    m = _get_accessible_manifest(db, manifest_id, tenant_id, current_user)

    items = []
    for it in m.items:
        items.append({
            "id": it.id,
            "shipment_id": it.shipment_id,
            "awb_number": it.awb_number,
            "carrier_awb": it.carrier_awb,
            "consignee_name": it.consignee_name,
            "destination_country": it.destination_country,
            "service": it.service,
            "chargeable_weight": it.chargeable_weight,
            "actual_weight": it.actual_weight,
            "amount": it.amount,
        })

    return {
        "id": m.id,
        "manifest_no": m.manifest_no,
        "carrier_code": m.carrier_code,
        "hub_id": m.hub_id,
        "hub_name": m.hub.name if m.hub else None,
        "dispatch_date": m.dispatch_date.isoformat() if m.dispatch_date else None,
        "total_shipments": m.total_shipments,
        "total_pcs": m.total_pcs,
        "total_weight": m.total_weight,
        "total_amount": m.total_amount,
        "status": m.status,
        "pdf_url": m.pdf_url,
        "remarks": m.remarks,
        "created_by": m.created_by.full_name if m.created_by else None,
        "created_at": m.created_at.isoformat() if m.created_at else None,
        "items": items,
    }


@router.get("/{manifest_id}/download")
def download_manifest_pdf(
    manifest_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Re-download or regenerate the stored PDF for a specific manifest."""
    m = _get_accessible_manifest(db, manifest_id, tenant_id, current_user)

    # If file exists on disk, read it directly
    if m.pdf_path and os.path.isfile(m.pdf_path):
        with open(m.pdf_path, "rb") as f:
            pdf_bytes = f.read()
    else:
        # Regenerate PDF from linked shipments
        shipment_ids = [it.shipment_id for it in m.items]
        shipments_list = db.query(Shipment).filter(Shipment.id.in_(shipment_ids)).all() if shipment_ids else []
        manifest_meta = {
            "manifest_no": m.manifest_no,
            "date": m.created_at.strftime("%d-%m-%Y") if m.created_at else datetime.date.today().strftime("%d-%m-%Y"),
            "carrier_code": m.carrier_code or "ALL",
            "hub_id": m.hub_id,
            "hub_name": m.hub.name if m.hub else None,
            "company_name": "UNIEX COURIER",
            "company_address": "POOMAGAL 1ST STREET AMBAL NAGAR EKKATTUTHANGAL, Chennai, Tamil Nadu, India",
        }
        pdf_bytes = generate_dispatch_manifest_pdf(manifest_meta=manifest_meta, shipments=shipments_list)

        # Save to disk for future fast access
        manifest_dir = os.path.join(settings.UPLOAD_DIR, "manifests")
        os.makedirs(manifest_dir, exist_ok=True)
        pdf_abs_path = os.path.join(manifest_dir, f"manifest_{m.hub_id or 'unassigned'}_{_sanitize_filename(m.manifest_no)}.pdf")
        with open(pdf_abs_path, "wb") as f:
            f.write(pdf_bytes)
        m.pdf_path = pdf_abs_path
        m.pdf_url = f"/api/uploads/manifests/manifest_{m.hub_id or 'unassigned'}_{_sanitize_filename(m.manifest_no)}.pdf"
        db.commit()

    filename = f"manifest_{m.hub_id or 'unassigned'}_{_sanitize_filename(m.manifest_no)}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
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
    """Mark selected manifest shipments as dispatched to carrier and update persistent manifest record."""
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
    if len(shipments) != len(set(req.shipment_ids)):
        raise HTTPException(status_code=404, detail="One or more shipments are outside your permitted scope")

    if not shipments:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No matching shipments found in tenant scope",
        )

    hub_id = _resolve_hub_id(db, tenant_id, current_user, req.hub_id, shipments)
    manifest_id_str = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    carrier_name = req.carrier_code or "Carrier Linehaul"
    dispatched_count = 0
    skipped_terminal = []

    now = datetime.datetime.utcnow()
    for s in shipments:
        if s.status in _TERMINAL_STATUSES:
            skipped_terminal.append(s.id)
            continue

        if s.payment_status != "paid" and s.payment_mode not in ("cash_on_pickup", "cod") and (s.balance_due and s.balance_due > 0):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot dispatch shipment {s.awb_number or s.booking_number} because payment is pending or there is a balance due."
            )

        # Ensure 3PL carrier AWB is fetched from vendor if not already assigned
        if not s.carrier_awb:
            try:
                from app.carriers.base import CarrierShipmentRequest
                from app.carriers.registry import carrier_registry
                from app.models.carrier import CarrierShipment
                import json

                c_code = carrier_registry.resolve_carrier_code(s.courier_name or carrier_name)
                req_carrier = CarrierShipmentRequest(
                    shipment_id=s.id,
                    booking_number=s.booking_number,
                    master_awb=s.awb_number or s.booking_number,
                    service_code=s.service_name,
                    sender_name=s.sender_name or "UniEx Sender",
                    sender_phone=s.sender_phone or "+919876543210",
                    sender_address=s.sender_address or "Origin Hub",
                    sender_city=s.sender_city or "Chennai",
                    sender_pincode=s.sender_pincode or "600001",
                    receiver_name=s.receiver_name or "Consignee",
                    receiver_phone=s.receiver_phone or "+1234567890",
                    receiver_address=s.receiver_address or "Destination Address",
                    receiver_city=s.receiver_city or "Destination City",
                    receiver_country=s.receiver_country or "United States",
                    receiver_pincode=s.receiver_pincode,
                    actual_weight=float(s.actual_weight or 1.0),
                    chargeable_weight=float(s.chargeable_weight or s.actual_weight or 1.0),
                    category=s.category or "parcel",
                    item_description=s.item_description or s.description or "General Goods",
                    declared_value=float(s.declared_value or 500.0),
                    currency=s.currency or "INR",
                    idempotency_key=f"DISPATCH-{s.id}-{manifest_id_str}",
                )
                carrier_resp = carrier_registry.create_shipment_with_fallback(
                    carrier_code=c_code,
                    request=req_carrier,
                    fallback_to_shiprocket=True,
                )
                if carrier_resp and carrier_resp.success and carrier_resp.carrier_awb:
                    s.carrier_awb = carrier_resp.carrier_awb
                    cs = CarrierShipment(
                        shipment_id=s.id,
                        carrier_code=carrier_resp.carrier_code,
                        carrier_service=carrier_resp.service_name,
                        carrier_shipment_id=carrier_resp.carrier_shipment_id,
                        carrier_tracking_number=carrier_resp.carrier_awb,
                        idempotency_key=f"DISPATCH-{s.id}-{manifest_id_str}",
                        status=carrier_resp.status,
                        label_format=carrier_resp.label_format or "pdf",
                        label_url=carrier_resp.label_url,
                        raw_response=json.dumps(carrier_resp.raw_response) if carrier_resp.raw_response else None,
                    )
                    db.add(cs)
                elif carrier_resp and not carrier_resp.success:
                    s.assignment_pending_reason = carrier_resp.error_message or "Carrier API rejected dispatch"
            except Exception as exc:
                logger.warning("Could not auto-fetch 3PL carrier AWB for shipment %s: %s", s.id, exc)
                s.assignment_pending_reason = f"Carrier dispatch error: {str(exc)}"

        # Move status forward to dispatched if not already past dispatched
        if s.status not in _TERMINAL_STATUSES and s.status not in ("in_transit", "customs_cleared", "out_for_delivery"):
            s.status = "dispatched"

        # Log dispatch tracking event with 3PL carrier tracking number if available
        desc = f"Dispatched & handed over to {carrier_name} under Manifest {manifest_id_str}."
        if s.carrier_awb:
            desc += f" 3PL Tracking: {s.carrier_awb}."
        if req.remarks:
            desc += f" {req.remarks}"

        event = TrackingEvent(
            shipment_id=s.id,
            status="dispatched",
            raw_status="DISPATCHED_TO_CARRIER",
            location="Origin Gateway / Hub",
            title=f"Dispatched via {carrier_name} (DISPATCHED_TO_CARRIER)",
            description=f"DISPATCHED_TO_CARRIER: {desc.strip()}",
            timestamp=now,
        )
        db.add(event)
        dispatched_count += 1

    # Persist or update the Manifest in database
    saved_manifest = _persist_manifest_record(
        db=db,
        tenant_id=tenant_id,
        manifest_no=manifest_id_str,
        carrier_code=carrier_name,
        shipments=shipments,
        current_user=current_user,
        hub_id=hub_id,
        remarks=req.remarks,
        status_val="dispatched",
        dispatch_date=now,
    )

    message = f"Successfully recorded dispatch handover for {dispatched_count} shipment(s)."
    if skipped_terminal:
        message += f" Skipped {len(skipped_terminal)} already-closed shipment(s)."

    return {
        "success": True,
        "manifest_id": saved_manifest.id,
        "manifest_no": manifest_id_str,
        "carrier_code": carrier_name,
        "hub_id": saved_manifest.hub_id,
        "hub_name": saved_manifest.hub.name if saved_manifest.hub else None,
        "dispatched_count": dispatched_count,
        "skipped_terminal_ids": skipped_terminal,
        "message": message,
    }
