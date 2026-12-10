"""
Dispatch Manifest API Router.

Supports querying candidate shipments by carrier & timeline, generating pixel-perfect
ReportLab dispatch manifest PDFs, persistent storage in database and disk, re-downloading
historical manifests, and recording carrier dispatch handovers.
"""
import datetime
import json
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
from app.services import vendor_assignment_service
from app.services.document_service import generate_dispatch_manifest_pdf

logger = logging.getLogger("icms.manifest.api")
router = APIRouter(prefix="/manifest", tags=["Dispatch Manifest"])

ALLOWED_MANIFEST_ROLES = ["admin", "superadmin", "operations", "pickup_executive", "driver", "finance", "hub_manager"]

_TERMINAL_STATUSES = {"delivered", "return_to_origin", "cancelled"}


def _scope_to_actor(q, current_user: User):
    """Restrict the shipment query to what this role is actually allowed to touch."""
    if current_user.role == "hub_manager":
        # A hub manager without an assigned hub must see nothing (never "unassigned" shipments).
        if not current_user.hub_id:
            return q.filter(Shipment.id == -1)
        return q.filter(Shipment.hub_id == current_user.hub_id)
    if current_user.role in ("pickup_executive", "driver"):
        return q.filter(Shipment.assigned_rider_id == current_user.id)
    return q


_RIDER_ROLES = ("pickup_executive", "driver")
_CLOSED_MANIFEST_STATUSES = ("dispatched", "completed", "cancelled")


def _resolve_hub(
    db: Session,
    tenant_id: int,
    current_user: User,
    requested_hub_id: Optional[int],
    *,
    required: bool = True,
    require_active: bool = False,
) -> Optional[Hub]:
    """Validate the manifest hub for this actor and tenant.

    A hub manager's assigned hub is authoritative: a request naming another hub is
    refused rather than overridden. Every other role must name a hub of its own tenant.
    """
    hub_id = requested_hub_id
    if current_user.role == "hub_manager":
        if not current_user.hub_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to a hub")
        if hub_id is not None and hub_id != current_user.hub_id:
            raise HTTPException(status_code=403, detail="You can only work with your assigned hub")
        hub_id = current_user.hub_id

    if hub_id is None:
        if current_user.hub_id:
            hub_id = current_user.hub_id
        else:
            default_hub = (
                db.query(Hub)
                .filter(Hub.tenant_id == tenant_id, Hub.is_active.is_(True))
                .order_by(Hub.id.asc())
                .first()
            )
            if default_hub:
                hub_id = default_hub.id

    if hub_id is None:
        if required:
            raise HTTPException(status_code=400, detail="hub_id is required: select the hub for this manifest")
        return None

    hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).first()
    if not hub:
        raise HTTPException(status_code=404, detail="Hub not found")
    if require_active and not hub.is_active:
        raise HTTPException(status_code=400, detail="Selected hub is inactive")
    return hub


def _load_validated_shipments(
    db: Session,
    tenant_id: int,
    current_user: User,
    hub: Hub,
    shipment_ids: List[int],
) -> List[Shipment]:
    """Load exactly the requested shipments, or reject the whole request.

    Unknown / out-of-scope IDs are a 404 and shipments owned by a different hub are a 400;
    nothing is silently dropped, so a manifest always matches what the caller asked for.
    """
    ids = list(dict.fromkeys(shipment_ids))
    in_tenant = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.id.in_(ids)).all()
    scoped = _scope_to_actor(
        db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.id.in_(ids)), current_user
    ).all()
    found = {s.id for s in scoped}
    missing = [i for i in ids if i not in found]
    if missing:
        raise HTTPException(
            status_code=404,
            detail=f"Shipment(s) not found in your scope: {', '.join(str(i) for i in missing)}",
        )
    wrong_hub = [s.id for s in in_tenant if s.hub_id != hub.id]
    if wrong_hub:
        raise HTTPException(
            status_code=400,
            detail=f"Shipment(s) do not belong to hub '{hub.name}' (ID {hub.id}): "
                   + ", ".join(str(i) for i in wrong_hub),
        )
    return sorted(scoped, key=lambda s: (s.created_at or datetime.datetime.min, s.id))


def _get_manifest_for_actor(
    db: Session,
    manifest_id: int,
    tenant_id: int,
    current_user: User,
    hub_id: Optional[int] = None,
) -> Manifest:
    """Fetch one manifest the actor may see (tenant, hub and rider scoped), else 404."""
    q = db.query(Manifest).filter(Manifest.id == manifest_id, Manifest.tenant_id == tenant_id)
    if current_user.role == "hub_manager":
        q = q.filter(Manifest.hub_id == (current_user.hub_id or -1))
    elif current_user.role in _RIDER_ROLES:
        q = q.filter(Manifest.created_by_id == current_user.id)
    if hub_id is not None:
        q = q.filter(Manifest.hub_id == hub_id)
    m = q.first()
    if not m:
        raise HTTPException(status_code=404, detail="Manifest not found")
    return m


def _manifest_meta(m_no: str, date: str, carrier: str, hub: Optional[Hub], company_name=None, company_address=None) -> dict:
    return {
        "manifest_no": m_no,
        "date": date,
        "carrier_code": carrier or "ALL",
        "company_name": company_name or "UNIEX COURIER",
        "company_address": company_address or "POOMAGAL 1ST STREET AMBAL NAGAR EKKATTUTHANGAL, Chennai, Tamil Nadu, India",
        "hub_id": hub.id if hub else None,
        "hub_name": hub.name if hub else None,
        "hub_code": hub.code if hub else None,
    }


def _sanitize_filename(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_\-\.]", "_", name)


def _persist_manifest_record(
    db: Session,
    tenant_id: int,
    manifest_no: str,
    carrier_code: str,
    shipments: List[Shipment],
    current_user: User,
    hub: Hub,
    remarks: Optional[str] = None,
    pdf_bytes: Optional[bytes] = None,
    status_val: str = "generated",
    dispatch_date: Optional[datetime.datetime] = None,
) -> Manifest:
    """Helper to persist or update Manifest and ManifestItem records and save PDF to disk."""
    safe_no = _sanitize_filename(manifest_no)
    # Tenant and hub are part of the file name so equal manifest numbers never share a file.
    filename = f"manifest_t{tenant_id}_h{hub.id}_{safe_no}.pdf"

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
        Manifest.hub_id == hub.id,
        Manifest.manifest_no == manifest_no,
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
            hub_id=hub.id,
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
        if dispatch_date:
            manifest.dispatch_date = dispatch_date
        manifest.total_shipments = len(shipments)
        manifest.total_pcs = total_pcs
        manifest.total_weight = round(total_weight, 3)
        manifest.total_amount = round(total_amount, 2)
        manifest.status = status_val
        # A document that was not regenerated no longer matches the synced items: drop it
        # so the download endpoint rebuilds it from the stored items.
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


def _reject_closed_manifest(db: Session, tenant_id: int, hub: Hub, manifest_no: str) -> None:
    existing = db.query(Manifest).filter(
        Manifest.tenant_id == tenant_id,
        Manifest.hub_id == hub.id,
        Manifest.manifest_no == manifest_no,
    ).first()
    if existing and existing.status in _CLOSED_MANIFEST_STATUSES:
        raise HTTPException(
            status_code=409,
            detail=f"Manifest {manifest_no} for hub '{hub.name}' is already {existing.status} and cannot be regenerated",
        )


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
    hub = _resolve_hub(db, tenant_id, current_user, hub_id)
    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.hub_id == hub.id)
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
        "hub_id": hub.id,
        "hub_name": hub.name,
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
    hub: Hub,
) -> List[Shipment]:
    """Helper to query shipments corresponding to manifest request (always within `hub`)."""
    if req.shipment_ids:
        return _load_validated_shipments(db, tenant_id, current_user, hub, req.shipment_ids)

    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.hub_id == hub.id)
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

    return q.order_by(Shipment.created_at.asc()).limit(150).all()


@router.post("/filter")
def filter_manifest_candidate_shipments(
    req: GenerateManifestPdfRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Filter candidate shipments ready for carrier dispatch via POST body."""
    hub = _resolve_hub(db, tenant_id, current_user, req.hub_id)
    shipments = _resolve_candidate_shipments(req, db, tenant_id, current_user, hub)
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
        "hub_id": hub.id,
        "hub_name": hub.name,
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
    hub = _resolve_hub(db, tenant_id, current_user, req.hub_id, require_active=True)
    shipments_list = _resolve_candidate_shipments(req, db, tenant_id, current_user, hub)
    if not shipments_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shipments found for the specified manifest criteria",
        )

    manifest_no = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    _reject_closed_manifest(db, tenant_id, hub, manifest_no)
    manifest_date = req.date or datetime.date.today().strftime("%d-%m-%Y")

    manifest_meta = _manifest_meta(
        manifest_no, manifest_date, req.carrier_code or "ALL", hub, req.company_name, req.company_address
    )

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
        hub=hub,
        remarks=req.remarks,
        pdf_bytes=pdf_bytes,
        status_val="generated",
    )

    return {
        "success": True,
        "manifest_id": saved_manifest.id,
        "manifest_no": saved_manifest.manifest_no,
        "carrier_code": saved_manifest.carrier_code,
        "hub_id": hub.id,
        "hub_name": hub.name,
        "hub_code": hub.code,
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
    hub = _resolve_hub(db, tenant_id, current_user, req.hub_id, require_active=True)
    shipments_list = _resolve_candidate_shipments(req, db, tenant_id, current_user, hub)
    if not shipments_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shipments found for the specified manifest criteria",
        )

    manifest_no = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    _reject_closed_manifest(db, tenant_id, hub, manifest_no)
    manifest_date = req.date or datetime.date.today().strftime("%d-%m-%Y")

    manifest_meta = _manifest_meta(
        manifest_no, manifest_date, req.carrier_code or "ALL", hub, req.company_name, req.company_address
    )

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
            hub=hub,
            remarks=req.remarks,
            pdf_bytes=pdf_bytes,
            status_val="generated",
        )
    except Exception as exc:
        db.rollback()
        logger.warning(f"Could not persist manifest record during PDF stream: {exc}")

    filename = f"manifest_{_sanitize_filename(manifest_no)}.pdf"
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
    hub = _resolve_hub(db, tenant_id, current_user, hub_id, required=False)
    q = db.query(Manifest).filter(Manifest.tenant_id == tenant_id)

    if hub:
        q = q.filter(Manifest.hub_id == hub.id)
    if current_user.role in _RIDER_ROLES:
        q = q.filter(Manifest.created_by_id == current_user.id)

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
        items.append({
            "id": m.id,
            "manifest_no": m.manifest_no,
            "carrier_code": m.carrier_code,
            "hub_id": m.hub_id,
            "hub_name": m.hub.name if m.hub else None,
            "hub_code": m.hub.code if m.hub else None,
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
    hub_id: Optional[int] = Query(None, description="Selected hub; must own the manifest"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve full details of a specific stored manifest, including constituent items."""
    hub = _resolve_hub(db, tenant_id, current_user, hub_id, required=False)
    m = _get_manifest_for_actor(db, manifest_id, tenant_id, current_user, hub.id if hub else None)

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
        "hub_code": m.hub.code if m.hub else None,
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
    hub_id: Optional[int] = Query(None, description="Selected hub; must own the manifest"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_MANIFEST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Re-download or regenerate the stored PDF for a specific manifest."""
    hub = _resolve_hub(db, tenant_id, current_user, hub_id, required=False)
    m = _get_manifest_for_actor(db, manifest_id, tenant_id, current_user, hub.id if hub else None)

    # If file exists on disk, read it directly
    if m.pdf_path and os.path.isfile(m.pdf_path):
        with open(m.pdf_path, "rb") as f:
            pdf_bytes = f.read()
    else:
        # Regenerate PDF from the stored items' shipments (same tenant and hub only)
        shipment_ids = [it.shipment_id for it in m.items]
        shipments_list = (
            db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.id.in_(shipment_ids),
            ).order_by(Shipment.created_at.asc(), Shipment.id.asc()).all()
            if shipment_ids else []
        )
        manifest_meta = _manifest_meta(
            m.manifest_no,
            m.created_at.strftime("%d-%m-%Y") if m.created_at else datetime.date.today().strftime("%d-%m-%Y"),
            m.carrier_code or "ALL",
            m.hub,
        )
        pdf_bytes = generate_dispatch_manifest_pdf(manifest_meta=manifest_meta, shipments=shipments_list)

        # Save to disk for future fast access
        manifest_dir = os.path.join(settings.UPLOAD_DIR, "manifests")
        os.makedirs(manifest_dir, exist_ok=True)
        stored_name = f"manifest_t{tenant_id}_h{m.hub_id}_{_sanitize_filename(m.manifest_no)}.pdf"
        pdf_abs_path = os.path.join(manifest_dir, stored_name)
        with open(pdf_abs_path, "wb") as f:
            f.write(pdf_bytes)
        m.pdf_path = pdf_abs_path
        m.pdf_url = f"/api/uploads/manifests/{stored_name}"
        db.commit()

    filename = f"manifest_{_sanitize_filename(m.manifest_no)}.pdf"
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

    hub = _resolve_hub(db, tenant_id, current_user, req.hub_id, require_active=True)
    shipments = _load_validated_shipments(db, tenant_id, current_user, hub, req.shipment_ids)

    manifest_id_str = req.manifest_no or f"UNX-MAN-{datetime.date.today().strftime('%y%m%d')}/1"
    _reject_closed_manifest(db, tenant_id, hub, manifest_id_str)
    carrier_name = req.carrier_code or "Carrier Linehaul"
    dispatched_count = 0
    skipped_terminal = []
    dispatched_shipments: List[Shipment] = []

    # Validate the whole set before touching any shipment, so a payment/release-gate
    # failure cannot leave a partially dispatched manifest behind.
    from app.services.release_service import evaluate_release_gate
    for s in shipments:
        if s.status in _TERMINAL_STATUSES:
            continue
        if s.payment_status != "paid" and s.payment_mode not in ("cash_on_pickup", "cod") and (s.balance_due and s.balance_due > 0):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot dispatch shipment {s.awb_number or s.booking_number} because payment is pending or there is a balance due."
            )
        gate = evaluate_release_gate(db, s, commit=False)
        if not gate.is_ready_for_release and not gate.is_overridden:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot dispatch shipment {s.awb_number or s.booking_number}: release gate blocked ({gate.failure_notes}).",
            )

    now = datetime.datetime.utcnow()
    for s in shipments:
        if s.status in _TERMINAL_STATUSES:
            skipped_terminal.append(s.id)
            continue

        # Fetch the 3PL carrier AWB only from the vendor an admin assigned. Dispatch never picks a
        # vendor (no default, no fallback): the manifest's carrier label is just the handover note.
        assigned_code = vendor_assignment_service.assigned_vendor_code(s)
        if not s.carrier_awb and assigned_code is None:
            s.assignment_pending_reason = "No vendor assigned: assign a vendor before the carrier AWB can be booked"
        if not s.carrier_awb and assigned_code is not None:
            try:
                from app.carriers.base import CarrierShipmentRequest
                from app.carriers.registry import carrier_registry
                from app.models.carrier import CarrierShipment

                c_code = assigned_code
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
                    fallback_to_shiprocket=False,
                    db=db,
                    tenant_id=s.tenant_id,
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
                    from app.services.exception_service import create_carrier_exception_ticket
                    create_carrier_exception_ticket(
                        db, shipment=s, carrier_code=c_code,
                        reason=carrier_resp.error_message or "Carrier API rejected dispatch",
                        actor=current_user,
                    )
            except Exception as exc:
                logger.warning("Could not auto-fetch 3PL carrier AWB for shipment %s: %s", s.id, exc)
                from app.services.exception_service import create_carrier_exception_ticket
                create_carrier_exception_ticket(
                    db, shipment=s, carrier_code=assigned_code,
                    reason=f"Carrier dispatch error: {str(exc)}",
                    actor=current_user,
                )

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
            location=f"{hub.name} (Hub ID {hub.id})",
            title=f"Dispatched via {carrier_name} (DISPATCHED_TO_CARRIER)",
            description=f"DISPATCHED_TO_CARRIER: {desc.strip()}",
            timestamp=now,
        )
        db.add(event)
        dispatched_shipments.append(s)
        dispatched_count += 1

    saved_manifest = None
    if dispatched_shipments:
        # Manifest, items, document and shipment/tracking changes all describe the same
        # set: shipments skipped as already closed are not listed as dispatched.
        pdf_bytes = None
        try:
            pdf_bytes = generate_dispatch_manifest_pdf(
                manifest_meta=_manifest_meta(
                    manifest_id_str, now.strftime("%d-%m-%Y"), carrier_name, hub
                ),
                shipments=dispatched_shipments,
            )
        except Exception as exc:
            logger.warning("Could not render dispatch manifest PDF for %s: %s", manifest_id_str, exc)
        saved_manifest = _persist_manifest_record(
            db=db,
            tenant_id=tenant_id,
            manifest_no=manifest_id_str,
            carrier_code=carrier_name,
            shipments=dispatched_shipments,
            current_user=current_user,
            hub=hub,
            remarks=req.remarks,
            pdf_bytes=pdf_bytes,
            status_val="dispatched",
            dispatch_date=now,
        )
    else:
        db.commit()

    message = f"Successfully recorded dispatch handover for {dispatched_count} shipment(s)."
    if skipped_terminal:
        message += f" Skipped {len(skipped_terminal)} already-closed shipment(s)."

    return {
        "success": True,
        "manifest_id": saved_manifest.id if saved_manifest else None,
        "manifest_no": manifest_id_str,
        "hub_id": hub.id,
        "hub_name": hub.name,
        "hub_code": hub.code,
        "carrier_code": carrier_name,
        "dispatched_count": dispatched_count,
        "skipped_terminal_ids": skipped_terminal,
        "message": message,
    }
