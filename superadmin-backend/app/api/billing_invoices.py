"""Platform tax invoices: seller profile, issuing, listing and PDF download."""
import datetime
import json
import re
from decimal import Decimal, InvalidOperation
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.rbac import require_permission
from app.models.billing import BillingSellerProfile, Invoice
from app.services import billing_invoice_service as svc
from app.services.invoice_pdf import render_invoice_pdf

router = APIRouter(prefix="/superadmin/billing", tags=["Billing Invoices"])

_GSTIN_LEN = 15


class SellerProfileIn(BaseModel):
    legal_name: Optional[str] = Field(default=None, max_length=200)
    gstin: Optional[str] = Field(default=None, max_length=_GSTIN_LEN)
    address: Optional[str] = Field(default=None, max_length=1000)
    state: Optional[str] = Field(default=None, max_length=100)
    pincode: Optional[str] = Field(default=None, max_length=12)
    email: Optional[str] = Field(default=None, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=40)
    invoice_prefix: str = Field(default="INV", min_length=1, max_length=12, pattern=r"^[A-Za-z0-9-]+$")
    default_gst_rate: Optional[Decimal] = Field(default=None, ge=0, le=100)

    @field_validator("gstin")
    @classmethod
    def _gstin_format(cls, value):
        if value is None or value.strip() == "":
            return None
        value = value.strip().upper()
        if not re.fullmatch(r"\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]", value):
            raise ValueError("GSTIN must be 15 characters in the standard format, e.g. 22AAAAA0000A1Z5.")
        return value


class LineItemIn(BaseModel):
    description: str = Field(min_length=1, max_length=300)
    quantity: Decimal = Field(default=Decimal("1"), gt=0, le=1000000)
    unit_price: Decimal = Field(ge=0, le=100000000)


class InvoiceCreateIn(BaseModel):
    tenant_id: int = Field(gt=0)
    subscription_id: Optional[int] = Field(default=None, gt=0)
    line_items: Optional[List[LineItemIn]] = Field(default=None, max_length=50)
    due_date: Optional[datetime.date] = None
    notes: Optional[str] = Field(default=None, max_length=500)


def _profile_dict(profile: Optional[BillingSellerProfile]) -> dict:
    if profile is None:
        return {
            "legal_name": None, "gstin": None, "address": None, "state": None, "pincode": None,
            "email": None, "phone": None, "invoice_prefix": "INV", "default_gst_rate": None,
            "missing_for_invoicing": svc.seller_missing_fields(None),
        }
    return {
        "legal_name": profile.legal_name, "gstin": profile.gstin, "address": profile.address,
        "state": profile.state, "pincode": profile.pincode, "email": profile.email, "phone": profile.phone,
        "invoice_prefix": profile.invoice_prefix,
        "default_gst_rate": str(profile.default_gst_rate) if profile.default_gst_rate is not None else None,
        "missing_for_invoicing": svc.seller_missing_fields(profile),
    }


def _raise(exc: svc.BillingError):
    detail = {"message": exc.message}
    if exc.missing:
        detail["missing"] = exc.missing
    raise HTTPException(status_code=exc.status_code, detail=detail)


@router.get("/seller-profile")
def get_seller_profile(
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    return _profile_dict(db.query(BillingSellerProfile).first())


@router.put("/seller-profile")
def update_seller_profile(
    body: SellerProfileIn,
    claims: dict = Depends(require_permission("billing.invoice")),
    db: Session = Depends(get_db),
):
    from app.models.audit_log import AuditLog

    profile = db.query(BillingSellerProfile).first()
    before = _profile_dict(profile)
    if profile is None:
        profile = BillingSellerProfile()
        db.add(profile)
    for field, value in body.model_dump().items():
        setattr(profile, field, value)
    db.add(AuditLog(
        tenant_id=None,
        actor_email=claims.get("email"),
        actor_role=claims.get("role", "superadmin"),
        action="billing_seller_profile_updated",
        entity_type="billing_seller_profile",
        entity_id=str(profile.id or "new"),
        old_value=json.dumps({k: v for k, v in before.items() if k != "missing_for_invoicing"}, default=str),
        new_value=json.dumps(body.model_dump(), default=str),
        created_at=datetime.datetime.utcnow(),
    ))
    db.commit()
    db.refresh(profile)
    return _profile_dict(profile)


@router.post("/invoices", status_code=201)
def issue_invoice(
    body: InvoiceCreateIn,
    claims: dict = Depends(require_permission("billing.invoice")),
    db: Session = Depends(get_db),
):
    items = [
        {"description": i.description, "quantity": str(i.quantity), "unit_price": str(i.unit_price)}
        for i in (body.line_items or [])
    ] or None
    try:
        invoice = svc.generate_invoice(
            db,
            tenant_id=body.tenant_id,
            subscription_id=body.subscription_id,
            line_items=items,
            due_date=body.due_date,
            notes=body.notes,
            actor_email=claims.get("email"),
            actor_role=claims.get("role", "superadmin"),
        )
    except svc.BillingError as exc:
        _raise(exc)
    return svc.invoice_to_dict(invoice)


@router.get("/invoices")
def list_invoices(
    tenant_id: Optional[int] = Query(default=None, gt=0),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    query = db.query(Invoice)
    if tenant_id is not None:
        query = query.filter(Invoice.tenant_id == tenant_id)
    total = query.count()
    rows = query.order_by(Invoice.id.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": r.id, "invoice_number": r.invoice_number, "tenant_id": r.tenant_id,
                "issue_date": r.issue_date.isoformat(), "total": str(r.total),
                "currency": r.currency, "payment_status": r.payment_status,
            }
            for r in rows
        ],
    }


@router.get("/invoices/{invoice_id}")
def get_invoice(
    invoice_id: int,
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    invoice = db.get(Invoice, invoice_id)
    if invoice is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return svc.invoice_to_dict(invoice)


@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(
    invoice_id: int,
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    invoice = db.get(Invoice, invoice_id)
    if invoice is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    pdf = render_invoice_pdf(invoice)
    filename = invoice.invoice_number.replace("/", "-") + ".pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"},
    )
