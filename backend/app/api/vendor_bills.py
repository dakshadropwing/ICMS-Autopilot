import csv
import datetime
import io
import json
import math
from fastapi import (
    APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
)
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_
from typing import Optional, List, Dict, Any

from app.core.deps import get_db, get_tenant_id, require_role, get_current_user
from app.core.storage import get_storage
from app.models.audit_log import AuditLog
from app.models.carrier_onboarding import CarrierAutomationAlert
from app.models.user import User
from app.models.vendor_bill import VendorBill
from app.models.shipment import Shipment
from app.models.manifest import Manifest, ManifestItem
from app.carriers.registry import carrier_registry
from app.schemas.vendor_bill import (
    VendorBillCreate, VendorBillUpdate, VendorBillOut,
    VendorBillPaymentCreate, VendorBillPaymentOut,
    VendorBillSummaryOut, VendorBillListResponse,
    ReconciliationItem, VendorBillReconciliationRequest, VendorBillReconciliationResponse,
)
from app.services import vendor_bill_service, carrier_onboarding_service

router = APIRouter(prefix="/vendor-bills", tags=["vendor-bills"])

ALLOWED_ROLES = ("superadmin", "admin", "finance", "operations")


@router.get("/summary", response_model=VendorBillSummaryOut)
def get_vendor_bill_summary(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Retrieve high-level summary KPIs and per-vendor billing stats."""
    return vendor_bill_service.get_vendor_bill_summary(db, tenant_id=tenant_id)


@router.get("", response_model=VendorBillListResponse)
def list_vendor_bills(
    vendor_code: Optional[str] = Query(default=None),
    payment_status: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    date_from: Optional[datetime.date] = Query(default=None),
    date_to: Optional[datetime.date] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """List vendor bills with multi-dimensional filtering, searching and pagination."""
    items, total = vendor_bill_service.list_vendor_bills(
        db=db,
        tenant_id=tenant_id,
        hub_id=hub_id if current_user.role != 'hub_manager' else current_user.hub_id,
        vendor_code=vendor_code,
        payment_status=payment_status,
        search=search,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )
    pages = math.ceil(total / page_size) if page_size > 0 else 1
    return VendorBillListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


# ── Carrier Addition, Onboarding, Document Parsing, Workflow & Automation Schemas/Routes ──

class CarrierCreateIn(BaseModel):
    code: str
    name: str
    carrier_type: str = "international_express"
    contact_person: str
    phone: str
    email: str
    registered_address: str
    operating_regions: List[str] | str = []
    services_provided: List[str] | str = []
    transport_modes: List[str] | str = []
    tax_id: Optional[str] = None
    registration_number: Optional[str] = None
    bank_account_name: Optional[str] = None
    bank_account_number: Optional[str] = None
    bank_ifsc_swift: Optional[str] = None
    bank_name: Optional[str] = None
    contract_ref: Optional[str] = None
    contract_start_date: Optional[datetime.date] = None
    contract_end_date: Optional[datetime.date] = None
    default_payment_terms: str = "Net 15 Days"
    notes: Optional[str] = None


class CarrierUpdateIn(BaseModel):
    code: Optional[str] = None
    name: Optional[str] = None
    carrier_type: Optional[str] = None
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    registered_address: Optional[str] = None
    operating_regions: Optional[List[str] | str] = None
    services_provided: Optional[List[str] | str] = None
    transport_modes: Optional[List[str] | str] = None
    tax_id: Optional[str] = None
    registration_number: Optional[str] = None
    bank_account_name: Optional[str] = None
    bank_account_number: Optional[str] = None
    bank_ifsc_swift: Optional[str] = None
    bank_name: Optional[str] = None
    contract_ref: Optional[str] = None
    contract_start_date: Optional[datetime.date] = None
    contract_end_date: Optional[datetime.date] = None
    default_payment_terms: Optional[str] = None
    notes: Optional[str] = None


class CarrierDocIn(BaseModel):
    doc_type: str
    file_name: str
    file_url: str
    expiry_date: Optional[str] = None


class CarrierOnboardingIn(BaseModel):
    step: str  # info_validated | duplicate_checked | docs_collected | docs_reviewed | approved | active | rejected
    reason: Optional[str] = None


class VendorBillWorkflowIn(BaseModel):
    action: str  # submit_review | submit_approval | approve | schedule_payment | reject
    reason: Optional[str] = None
    scheduled_payment_date: Optional[datetime.date] = None


@router.get("/carriers")
def list_carriers_endpoint(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    onboarding_status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """List tenant carriers with onboarding state & role-based masking on bank/tax fields."""
    return carrier_onboarding_service.list_carriers(
        db,
        tenant_id=tenant_id,
        search=search,
        status_filter=status_filter,
        onboarding_filter=onboarding_status,
        include_sensitive=current_user.role in carrier_onboarding_service.SENSITIVE_BANK_ROLES,
    )


@router.post("/carriers", status_code=status.HTTP_201_CREATED)
def create_carrier_endpoint(
    req: CarrierCreateIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Register a new carrier inside Vendor Bills with duplicate & banking-permission guards."""
    return carrier_onboarding_service.create_carrier(
        db,
        tenant_id=tenant_id,
        actor=current_user,
        **req.model_dump(),
    )


@router.get("/carriers/{carrier_id}")
def get_carrier_profile_endpoint(
    carrier_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Full carrier profile: metadata, capabilities, rate-sheet ref, bills, payments & audit trail."""
    return carrier_onboarding_service.get_carrier_profile(
        db,
        tenant_id=tenant_id,
        carrier_id=carrier_id,
        include_sensitive=current_user.role in carrier_onboarding_service.SENSITIVE_BANK_ROLES,
    )


@router.patch("/carriers/{carrier_id}")
def update_carrier_endpoint(
    carrier_id: int,
    req: CarrierUpdateIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    return carrier_onboarding_service.update_carrier(
        db,
        tenant_id=tenant_id,
        carrier_id=carrier_id,
        actor=current_user,
        updates=req.model_dump(exclude_unset=True),
    )


@router.post("/carriers/{carrier_id}/documents")
def add_carrier_document_endpoint(
    carrier_id: int,
    req: CarrierDocIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    return carrier_onboarding_service.add_carrier_document(
        db,
        tenant_id=tenant_id,
        carrier_id=carrier_id,
        actor=current_user,
        doc_type=req.doc_type,
        file_name=req.file_name,
        file_url=req.file_url,
        expiry_date=req.expiry_date,
    )


@router.post("/carriers/{carrier_id}/onboarding")
def advance_carrier_onboarding_endpoint(
    carrier_id: int,
    req: CarrierOnboardingIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Advance automated carrier onboarding checklist with validation, review & approval gates."""
    return carrier_onboarding_service.advance_carrier_onboarding(
        db,
        tenant_id=tenant_id,
        carrier_id=carrier_id,
        actor=current_user,
        step=req.step,
        reason=req.reason,
    )


@router.get("/automation/alerts")
def get_automation_alerts_endpoint(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    rows = (
        db.query(CarrierAutomationAlert)
        .filter(CarrierAutomationAlert.tenant_id == tenant_id, CarrierAutomationAlert.is_resolved.is_(False))
        .order_by(desc(CarrierAutomationAlert.created_at))
        .limit(100)
        .all()
    )
    return [
        {
            "id": a.id,
            "alert_type": a.alert_type,
            "severity": a.severity,
            "entity_type": a.entity_type,
            "entity_id": a.entity_id,
            "title": a.title,
            "message": a.message,
            "notified_at": a.notified_at.isoformat() if a.notified_at else None,
        }
        for a in rows
    ]


@router.post("/automation/run")
def run_automation_scan_endpoint(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Scan upcoming payments, due dates, missing docs, pending approvals, duplicates & carrier expiries."""
    return carrier_onboarding_service.run_vendor_carrier_automation(db, tenant_id=tenant_id, actor=current_user)


@router.post("/parse-document")
async def parse_bill_document_endpoint(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Extract vendor bill fields from uploaded PDF/CSV/text for staff review before saving."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file selected")
    content_bytes = await file.read()
    storage = get_storage()
    file.file.seek(0)
    stored = storage.save(file, "vendor_bills")
    parsed = vendor_bill_service.parse_uploaded_bill_document(content_bytes, file.filename)
    parsed["file_url"] = stored.url
    parsed["file_name"] = getattr(stored, "filename", None) or file.filename
    return parsed


@router.get("/export/csv")
def export_vendor_bills_csv(
    vendor_code: Optional[str] = Query(default=None),
    payment_status: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    items, _ = vendor_bill_service.list_vendor_bills(
        db=db,
        tenant_id=tenant_id,
        vendor_code=vendor_code,
        payment_status=payment_status,
        search=search,
        page=1,
        page_size=5000,
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "Bill ID", "Vendor Code", "Vendor Name", "Carrier", "Invoice Number",
        "Service / Manifest Ref", "Bill Date", "Due Date", "Total", "Tax",
        "Currency", "Paid", "Balance", "Payment Status", "Workflow Status", "Approval Status",
    ])
    for b in items:
        w.writerow([
            b.id, b.vendor_code, b.vendor_name, b.carrier_name or b.vendor_name,
            b.bill_number, b.service_reference or b.manifest_no or "",
            b.bill_date, b.due_date or "", b.total_amount, b.tax_amount, b.currency,
            b.paid_amount, b.balance_amount, b.payment_status, b.workflow_status, b.approval_status,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="vendor_bills.csv"'},
    )


@router.post("/{bill_id}/verify")
def verify_vendor_bill_endpoint(
    bill_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    bill = db.query(VendorBill).filter(VendorBill.id == bill_id, VendorBill.tenant_id == tenant_id).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Vendor bill not found")
    return vendor_bill_service.verify_vendor_bill(db, bill=bill, tenant_id=tenant_id, actor=current_user)


@router.post("/{bill_id}/workflow", response_model=VendorBillOut)
def transition_bill_workflow_endpoint(
    bill_id: int,
    req: VendorBillWorkflowIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    return vendor_bill_service.transition_bill_workflow(
        db,
        bill_id=bill_id,
        tenant_id=tenant_id,
        actor=current_user,
        action=req.action,
        reason=req.reason,
        scheduled_payment_date=req.scheduled_payment_date,
    )


@router.get("/{bill_id}/audit-history")
def get_bill_audit_history_endpoint(
    bill_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    bill = db.query(VendorBill).filter(VendorBill.id == bill_id, VendorBill.tenant_id == tenant_id).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Vendor bill not found")
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == tenant_id, AuditLog.entity_type == "VendorBill", AuditLog.entity_id == str(bill_id))
        .order_by(desc(AuditLog.created_at))
        .all()
    )
    return {
        "items": [
            {
                "timestamp": a.created_at.isoformat() if a.created_at else None,
                "action": a.action,
                "actor": a.actor_email or "System",
                "details": a.new_value or a.reason,
            }
            for a in logs
        ]
    }


@router.get("/{bill_id}", response_model=VendorBillOut)
def get_vendor_bill(
    bill_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Get single vendor bill details with its full payment history."""
    bill = db.query(VendorBill).filter(
        VendorBill.id == bill_id,
        VendorBill.tenant_id == tenant_id
    ).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Vendor bill not found")
    return bill


@router.post("", response_model=VendorBillOut, status_code=status.HTTP_201_CREATED)
def create_vendor_bill(
    payload: VendorBillCreate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Record a new third-party vendor bill / dealer invoice."""
    return vendor_bill_service.create_vendor_bill(
        db=db,
        payload=payload,
        tenant_id=tenant_id,
        hub_id=hub_id if current_user.role != 'hub_manager' else current_user.hub_id,
        user_id=current_user.id,
    )


@router.patch("/{bill_id}", response_model=VendorBillOut)
def update_vendor_bill(
    bill_id: int,
    payload: VendorBillUpdate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Update details of a vendor bill."""
    try:
        return vendor_bill_service.update_vendor_bill(
            db=db,
            bill_id=bill_id,
            payload=payload,
            tenant_id=tenant_id,
        hub_id=hub_id if current_user.role != 'hub_manager' else current_user.hub_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/{bill_id}/payments", response_model=VendorBillOut)
def record_bill_payment(
    bill_id: int,
    payload: VendorBillPaymentCreate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Record a payment installment made to a third-party vendor."""
    try:
        bill, _ = vendor_bill_service.record_bill_payment(
            db=db,
            bill_id=bill_id,
            payload=payload,
            tenant_id=tenant_id,
        hub_id=hub_id if current_user.role != 'hub_manager' else current_user.hub_id,
            user_id=current_user.id,
        )
        return bill
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vendor_bill(
    bill_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    hub_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role("superadmin", "admin")),
):
    """Delete a vendor bill record."""
    bill = db.query(VendorBill).filter(
        VendorBill.id == bill_id,
        VendorBill.tenant_id == tenant_id
    ).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Vendor bill not found")
    db.delete(bill)
    db.commit()
    return None


@router.post("/upload")
def upload_vendor_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Upload a vendor bill invoice PDF or payment transfer receipt."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file selected")

    storage = get_storage()
    folder = "vendor_bills"
    stored = storage.save(file, folder)
    return {
        "file_url": stored.url,
        "file_name": stored.filename,
        "size_bytes": stored.size_bytes,
        "mime_type": stored.mime_type,
    }


class GenerateBillFromManifestRequest(BaseModel):
    manifest_id: Optional[int] = None
    manifest_no: Optional[str] = None


@router.post("/generate-from-manifest", response_model=VendorBillOut, status_code=status.HTTP_201_CREATED)
def generate_vendor_bill_from_manifest(
    req: GenerateBillFromManifestRequest,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """Generate or retrieve a Vendor Bill directly from an official linehaul Dispatch Manifest."""
    q = db.query(Manifest).filter(Manifest.tenant_id == tenant_id)
    if req.manifest_id:
        manifest = q.filter(Manifest.id == req.manifest_id).first()
    elif req.manifest_no:
        manifest = q.filter(Manifest.manifest_no == req.manifest_no.strip()).first()
    else:
        raise HTTPException(status_code=400, detail="Must provide manifest_id or manifest_no")

    if not manifest:
        raise HTTPException(status_code=404, detail="Manifest not found")

    # If bill already generated for this manifest, return it
    existing = db.query(VendorBill).filter(
        VendorBill.tenant_id == tenant_id,
        VendorBill.manifest_no == manifest.manifest_no,
    ).first()
    if existing:
        return existing

    # Extract itemized AWBs
    awb_items = []
    subtotal = 0.0
    for it in manifest.items:
        cost = float(it.amount * 0.75 if it.amount else 1500.0)
        subtotal += cost
        awb_items.append({
            "shipment_id": it.shipment_id,
            "awb_number": it.awb_number,
            "carrier_awb": it.carrier_awb,
            "consignee_name": it.consignee_name,
            "destination": it.destination_country,
            "weight": it.chargeable_weight,
            "amount": round(cost, 2),
            "service": it.service or manifest.carrier_code,
        })

    subtotal = round(subtotal, 2)
    tax = round(subtotal * 0.18, 2)
    total = round(subtotal + tax, 2)

    v_code = manifest.carrier_code.upper().replace(" ", "_")[:50]
    clean_no = manifest.manifest_no.replace("/", "-")
    bill_no = f"VB-{clean_no}"

    today = datetime.date.today()
    bill = VendorBill(
        tenant_id=tenant_id,
        hub_id=manifest.hub_id,
        vendor_code=v_code,
        vendor_name=manifest.carrier_code,
        manifest_no=manifest.manifest_no,
        bill_number=bill_no,
        bill_date=manifest.dispatch_date.date() if manifest.dispatch_date else today,
        due_date=today + datetime.timedelta(days=15),
        period_start=manifest.created_at.date() if manifest.created_at else today,
        period_end=manifest.dispatch_date.date() if manifest.dispatch_date else today,
        currency="INR",
        subtotal=subtotal,
        tax_amount=tax,
        other_charges=0.0,
        total_amount=total,
        paid_amount=0.0,
        balance_amount=total,
        payment_status="unpaid",
        awb_count=len(awb_items),
        awb_list=json.dumps(awb_items) if awb_items else None,
        notes=f"Generated from Manifest {manifest.manifest_no} ({manifest.carrier_code}) with {len(awb_items)} consignment(s).",
        created_by_user_id=current_user.id,
    )

    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill


@router.get("/{bill_id}/awbs", response_model=List[Dict[str, Any]])
def get_vendor_bill_awbs(
    bill_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
):
    """Retrieve detailed constituent Master AWBs and 3PL Carrier AWBs for a vendor bill."""
    bill = db.query(VendorBill).filter(
        VendorBill.id == bill_id,
        VendorBill.tenant_id == tenant_id,
    ).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Vendor bill not found")

    if not bill.awb_list:
        return []

    try:
        parsed = json.loads(bill.awb_list)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


@router.post("/sync-from-carrier", response_model=VendorBillOut, status_code=status.HTTP_201_CREATED)
def sync_vendor_bill_from_carrier(
    carrier_code: str = Query(..., description="E.g. 'atlantic', 'dhl', 'fedex', 'ups', 'shiprocket'"),
    days: int = Query(7, description="Fetch bills/shipments for the last N days"),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """
    Connect to a 3PL Carrier (Atlantic Courier, DHL, FedEx, UPS, Shiprocket, etc.),
    aggregate dispatched consignments and carrier AWBs, and generate a persistent Vendor Bill.
    """
    c_code = carrier_code.lower().strip()
    adapter = carrier_registry.get_for_tenant(db, tenant_id, c_code)
    if not adapter:
        raise HTTPException(status_code=404, detail=f"Carrier adapter '{carrier_code}' not found.")

    caps = adapter.get_capabilities()
    bill_data = {}
    if getattr(caps, "billing_sync", False):
        try:
            bill_data = adapter.get_billing_summary(days=days)
        except Exception as exc:
            pass

    # Gather matching shipments in this tenant within the time window
    start_dt = datetime.datetime.utcnow() - datetime.timedelta(days=days)
    q = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.created_at >= start_dt,
    )
    c_term = f"%{c_code}%"
    shipments = q.filter(
        or_(
            Shipment.courier_name.ilike(c_term),
            Shipment.service_name.ilike(c_term),
            Shipment.carrier_awb.isnot(None),
        )
    ).all()

    awbs = []
    subtotal = 0.0

    if shipments:
        for s in shipments:
            cost = float(s.base_price or (s.total_price * 0.7 if s.total_price else 1400.0))
            subtotal += cost
            awbs.append({
                "shipment_id": s.id,
                "awb_number": s.awb_number or s.booking_number,
                "carrier_awb": s.carrier_awb,
                "consignee_name": s.receiver_name,
                "destination": s.receiver_country,
                "weight": float(s.chargeable_weight or s.actual_weight or 1.0),
                "amount": round(cost, 2),
                "service": s.service_name or s.courier_name or adapter.display_name,
                "status": s.status,
            })
    elif bill_data.get("awbs"):
        awbs = bill_data.get("awbs", [])
        subtotal = float(bill_data.get("subtotal") or 0.0)
    else:
        # Default baseline if carrier API had no sample
        subtotal = float(bill_data.get("subtotal") or 4500.0)

    subtotal = round(subtotal, 2)
    tax = round(subtotal * 0.18, 2)
    total = round(subtotal + tax, 2)

    today = datetime.date.today()
    bill_no = bill_data.get("bill_number") or f"{c_code.upper()}-INV-{datetime.datetime.utcnow().strftime('%y%m%d%H%M')}"

    bill = VendorBill(
        tenant_id=tenant_id,
        vendor_code=bill_data.get("vendor_code", c_code.upper()),
        vendor_name=bill_data.get("vendor_name", adapter.display_name),
        bill_number=bill_no,
        bill_date=today,
        due_date=today + datetime.timedelta(days=15),
        period_start=today - datetime.timedelta(days=days),
        period_end=today,
        currency="INR",
        subtotal=subtotal,
        tax_amount=tax,
        other_charges=0.0,
        total_amount=total,
        paid_amount=0.0,
        balance_amount=total,
        payment_status="unpaid",
        awb_count=len(awbs),
        awb_list=json.dumps(awbs) if awbs else None,
        notes=f"Auto-synced from {adapter.display_name} for the last {days} days ({len(awbs)} AWBs recorded).",
        created_by_user_id=current_user.id,
    )

    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill


@router.post("/{bill_id}/reconcile", response_model=VendorBillReconciliationResponse)
def reconcile_vendor_bill_endpoint(
    bill_id: int,
    payload: VendorBillReconciliationRequest,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """
    Audit and reconcile vendor billed weights against warehouse scale weights.
    Flags weight discrepancy alerts when (billed_weight - measured_weight) > tolerance_kg,
    calculates excess freight costs for finance review, and flags the bill as 'disputed' if discrepancies exist.
    """
    try:
        res = vendor_bill_service.reconcile_vendor_bill(
            db=db,
            bill_id=bill_id,
            payload=payload,
            tenant_id=tenant_id,
        )
        return res
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to reconcile vendor bill: {str(exc)}")


@router.post("/{bill_id}/reconcile-csv", response_model=VendorBillReconciliationResponse)
async def reconcile_vendor_bill_from_csv(
    bill_id: int,
    file: UploadFile = File(...),
    tolerance_kg: float = Form(0.1),
    auto_flag_dispute: bool = Form(True),
    rate_per_kg_default: float = Form(400.0),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """
    Upload a carrier-provided billing CSV and directly run weight/cost reconciliation
    against warehouse-measured shipments for this vendor bill.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file uploaded")

    content_bytes = await file.read()
    try:
        csv_text = content_bytes.decode("utf-8")
    except UnicodeDecodeError:
        csv_text = content_bytes.decode("latin-1")

    carrier_rows = vendor_bill_service.parse_carrier_invoice_csv(csv_text)
    if not carrier_rows:
        raise HTTPException(status_code=400, detail="Could not parse any shipment AWB rows from the uploaded CSV.")

    req = VendorBillReconciliationRequest(
        tolerance_kg=tolerance_kg,
        auto_flag_dispute=auto_flag_dispute,
        rate_per_kg_default=rate_per_kg_default,
        carrier_data=carrier_rows,
    )

    try:
        return vendor_bill_service.reconcile_vendor_bill(
            db=db,
            bill_id=bill_id,
            payload=req,
            tenant_id=tenant_id,
        )
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))


@router.post("/upload-carrier-csv", response_model=VendorBillOut, status_code=status.HTTP_201_CREATED)
async def upload_and_create_vendor_bill_from_csv(
    file: UploadFile = File(...),
    vendor_code: str = Form(...),
    vendor_name: Optional[str] = Form(None),
    bill_number: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """
    Upload a 3PL carrier billing CSV (DHL, FedEx, Atlantic, Shiprocket, etc.)
    and create a persistent Vendor Bill with all constituent AWBs.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="No CSV file provided")

    content_bytes = await file.read()
    try:
        csv_text = content_bytes.decode("utf-8")
    except UnicodeDecodeError:
        csv_text = content_bytes.decode("latin-1")

    carrier_rows = vendor_bill_service.parse_carrier_invoice_csv(csv_text)
    if not carrier_rows:
        raise HTTPException(status_code=400, detail="Could not parse any shipment AWB rows from CSV")

    v_code = vendor_code.upper().strip()
    v_name = vendor_name or v_code
    today = datetime.date.today()
    bill_no = bill_number or f"{v_code}-CSV-{datetime.datetime.utcnow().strftime('%y%m%d%H%M')}"

    subtotal = round(sum(float(r.get("amount") or 0.0) for r in carrier_rows), 2)
    tax = round(subtotal * 0.18, 2)
    total = round(subtotal + tax, 2)

    bill = VendorBill(
        tenant_id=tenant_id,
        vendor_code=v_code,
        vendor_name=v_name,
        bill_number=bill_no,
        bill_date=today,
        due_date=today + datetime.timedelta(days=15),
        currency="INR",
        subtotal=subtotal,
        tax_amount=tax,
        other_charges=0.0,
        total_amount=total,
        paid_amount=0.0,
        balance_amount=total,
        payment_status="unpaid",
        awb_count=len(carrier_rows),
        awb_list=json.dumps(carrier_rows),
        notes=f"Imported from carrier invoice CSV '{file.filename}' with {len(carrier_rows)} consignments.",
        created_by_user_id=current_user.id,
    )

    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill

