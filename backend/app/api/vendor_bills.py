import datetime
import math
from fastapi import (
    APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
)
from sqlalchemy.orm import Session
from typing import Optional, List

from app.core.deps import get_db, get_tenant_id, require_role, get_current_user
from app.core.storage import get_storage
from app.models.user import User
from app.models.vendor_bill import VendorBill
from app.schemas.vendor_bill import (
    VendorBillCreate, VendorBillUpdate, VendorBillOut,
    VendorBillPaymentCreate, VendorBillPaymentOut,
    VendorBillSummaryOut, VendorBillListResponse
)
from app.services import vendor_bill_service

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


@router.post("/sync-from-carrier", response_model=VendorBillOut, status_code=status.HTTP_201_CREATED)
def sync_vendor_bill_from_carrier(
    carrier_code: str = Query(..., description="E.g. 'shiprocket'"),
    days: int = Query(7, description="Fetch bills/shipments for the last N days"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """
    Connect to a 3PL Carrier (like Shiprocket or Aftership), fetch the total 
    shipping charges for the requested time period, and generate a Vendor Bill.
    """
    adapter = carrier_registry.get_adapter(carrier_code)
    if not adapter:
        raise HTTPException(status_code=404, detail=f"Carrier adapter '{carrier_code}' not found.")
        
    caps = adapter.get_capabilities()
    if not getattr(caps, "billing_sync", False):
        raise HTTPException(status_code=400, detail=f"Carrier '{carrier_code}' does not support billing sync.")
        
    try:
        bill_data = adapter.get_billing_summary(days=days)
    except NotImplementedError:
        raise HTTPException(status_code=501, detail="Billing sync not implemented for this carrier.")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Carrier billing error: {str(e)}")
        
    # Create the Vendor Bill record
    bill = VendorBill(
        tenant_id=current_user.tenant_id,
        vendor_code=bill_data.get("vendor_code", carrier_code.upper()),
        vendor_name=bill_data.get("vendor_name", carrier_code.title()),
        bill_number=bill_data.get("bill_number"),
        bill_date=datetime.date.today(),
        due_date=datetime.date.today() + datetime.timedelta(days=7),
        period_start=datetime.date.today() - datetime.timedelta(days=days),
        period_end=datetime.date.today(),
        currency="INR",
        subtotal=bill_data.get("subtotal", 0.0),
        tax_amount=bill_data.get("tax_amount", 0.0),
        other_charges=0.0,
        total_amount=bill_data.get("total_amount", 0.0),
        paid_amount=0.0,
        balance_amount=bill_data.get("total_amount", 0.0),
        payment_status="unpaid",
        awb_count=bill_data.get("awb_count", 0),
        notes=f"Auto-synced from {carrier_code.title()} for the last {days} days.",
        created_by_user_id=current_user.id
    )
    
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill
