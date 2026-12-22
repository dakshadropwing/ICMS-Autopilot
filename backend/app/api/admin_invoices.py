"""
Admin Performa Invoice API Router.

Provides endpoints for viewing, in-place partial editing, confirming, reopening,
and downloading official Performa Invoices for operations and admin personnel.
Downloads are strictly blocked while the invoice is in 'draft' status.
"""
import csv
import datetime
import io
import json
import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc

from app.core.deps import get_current_user, get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.models.invoice import Invoice
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantBranding
from app.models.user import User
from app.models.audit_log import AuditLog
from app.services.document_service import generate_proforma_invoice_pdf, num_to_words_inr
from app.services import proforma_invoice_service

logger = logging.getLogger("icms.admin.invoices")
router = APIRouter(
    prefix="/invoices",
    tags=["Admin Invoices"],
    dependencies=[Depends(require_tenant_feature("invoices"))],
)

ALLOWED_INVOICE_ROLES = ["admin", "superadmin", "operations", "finance", "hub_manager"]
ADMIN_ONLY_ROLES = ["admin", "superadmin"]

# Performa Invoice declared-goods-value cap — self-service invoices stay
# under the low-value/personal-use customs threshold; higher-value shipments
# need to go through the enterprise cargo desk instead.
MAX_PERFORMA_INVOICE_VALUE = 25000.0


# ── Schemas ──────────────────────────────────────────────────────────────────

class GoodsRow(BaseModel):
    id: Optional[str] = None
    box_no: Optional[int] = None
    description: str = ""
    hsn_code: Optional[str] = ""
    qty: float = 1.0
    quantity: Optional[float] = None
    unit: Optional[str] = "NOS"
    unit_value: float = 0.0
    total: Optional[float] = None
    total_value: Optional[float] = None
    igst_rate: Optional[float] = 0.0
    igst_amount: Optional[float] = 0.0


class InvoiceListItemOut(BaseModel):
    id: int
    invoice_id: Optional[int] = None
    shipment_id: int
    booking_number: str
    awb_number: Optional[str] = None
    invoice_number: str
    invoice_date: str
    status: str  # draft, confirmed
    sender_name: str
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    receiver_name: str
    receiver_country: str
    total_price: float  # Courier Bill Amount
    bill_amount: Optional[float] = None
    grand_total: float  # Customer Product Value
    customer_product_value: Optional[float] = None
    declared_value: Optional[float] = None
    confirmed_by: Optional[str] = None
    confirmed_at: Optional[str] = None
    last_edited_by: Optional[str] = None
    last_edited_at: Optional[str] = None


class InvoiceDetailOut(BaseModel):
    id: int
    shipment_id: Optional[int] = None
    invoice_number: str
    invoice_date: str
    status: str  # draft, confirmed
    confirmed_by_id: Optional[int] = None
    confirmed_by_name: Optional[str] = None
    confirmed_at: Optional[str] = None
    last_edited_by_id: Optional[int] = None
    last_edited_by_name: Optional[str] = None
    last_edited_at: Optional[str] = None

    # Shipper
    shipper_name: str
    shipper_address: str
    shipper_phone: Optional[str] = None
    shipper_aadhar: Optional[str] = None

    # Consignee
    consignee_name: str
    consignee_address: str
    consignee_phone: Optional[str] = None

    # Meta
    date_of_invoice: Optional[str] = None
    airwaybill_no: Optional[str] = None
    country_of_origin: str = "India"
    final_destination: str
    no_of_boxes: int = 1
    total_weight: float = 0.0

    # Goods table
    goods_rows: List[GoodsRow] = []
    items_json: Optional[List[Dict[str, Any]]] = None

    # Financials
    subtotal: Optional[float] = None
    tax_total: Optional[float] = None
    grand_total: float  # Customer Product Value
    customer_product_value: Optional[float] = None
    declared_value: Optional[float] = None
    bill_amount: Optional[float] = None
    courier_total_price: Optional[float] = None
    amount_in_words: str
    currency: str = "INR"

    # Declarations
    declaration_statement: str
    declaration_text: Optional[str] = None
    signature_label: Optional[str] = None

    # Aliases for frontend flexibility
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    destination_country: Optional[str] = None
    total_packages: Optional[int] = None
    actual_weight_kg: Optional[float] = None
    chargeable_weight_kg: Optional[float] = None
    terms_of_invoice: Optional[str] = None
    shipper_pan: Optional[str] = None
    shipper_gstin: Optional[str] = None
    shipper_aadhaar: Optional[str] = None
    shipper_iec: Optional[str] = None
    consignee_tax_id: Optional[str] = None


class InvoicePatchRequest(BaseModel):
    # Shipper
    shipper_name: Optional[str] = None
    shipper_company: Optional[str] = None
    shipper_address: Optional[str] = None
    shipper_city: Optional[str] = None
    shipper_state: Optional[str] = None
    shipper_pincode: Optional[str] = None
    shipper_country: Optional[str] = None
    shipper_phone: Optional[str] = None
    shipper_email: Optional[str] = None
    shipper_pan: Optional[str] = None
    shipper_gstin: Optional[str] = None
    shipper_aadhaar: Optional[str] = None
    shipper_aadhar: Optional[str] = None
    shipper_iec: Optional[str] = None

    # Consignee
    consignee_name: Optional[str] = None
    consignee_company: Optional[str] = None
    consignee_address: Optional[str] = None
    consignee_city: Optional[str] = None
    consignee_state: Optional[str] = None
    consignee_pincode: Optional[str] = None
    consignee_country: Optional[str] = None
    consignee_phone: Optional[str] = None
    consignee_email: Optional[str] = None
    consignee_tax_id: Optional[str] = None

    # Meta
    date_of_invoice: Optional[str] = None
    invoice_date: Optional[str] = None
    airwaybill_no: Optional[str] = None
    awb_number: Optional[str] = None
    country_of_origin: Optional[str] = None
    final_destination: Optional[str] = None
    destination_country: Optional[str] = None
    no_of_boxes: Optional[int] = None
    total_packages: Optional[int] = None
    total_weight: Optional[float] = None
    actual_weight_kg: Optional[float] = None
    chargeable_weight_kg: Optional[float] = None
    currency: Optional[str] = None
    subtotal: Optional[float] = None
    tax_total: Optional[float] = None
    grand_total: Optional[float] = None
    customer_product_value: Optional[float] = None

    # Goods Table - accepts list of dicts, list of GoodsRow, or JSON string
    goods_rows: Optional[Any] = None
    items_json: Optional[Any] = None

    # Declarations
    declaration_statement: Optional[str] = None
    declaration_text: Optional[str] = None
    signature_label: Optional[str] = None


# ── Helper: Initialize or retrieve Invoice ────────────────────────────────────

def _get_or_create_invoice(shipment: Shipment, db: Session, tenant_id: int) -> Invoice:
    """Find existing Invoice for shipment or initialize a draft record from shipment data."""
    inv = db.query(Invoice).filter(Invoice.shipment_id == shipment.id).first()
    if inv:
        return inv

    # 1. Derive default goods rows from shipment item_description
    raw_cat = (shipment.category or "").strip()
    raw_item = (shipment.item_description or shipment.description or "").strip()
    primary_desc = raw_item or raw_cat or "SAMPLE GOODS FOR PERSONAL USE"
    inv_amount = float(shipment.declared_value or shipment.total_price or (shipment.actual_weight * 750.0))
    if inv_amount <= 0:
        inv_amount = round(shipment.actual_weight * 750.0, 2)

    rows = []
    if shipment.item_description:
        try:
            parsed = json.loads(shipment.item_description) if isinstance(shipment.item_description, str) else shipment.item_description
            if isinstance(parsed, list) and len(parsed) > 0:
                for idx, item in enumerate(parsed):
                    desc = (item.get("description") or item.get("name") or raw_cat or "GOODS FOR PERSONAL USE").strip().upper()
                    hsn = str(item.get("hsn") or item.get("hsn_code") or "98049000")
                    qty = float(item.get("qty") or item.get("quantity") or 1)
                    val = float(item.get("unit_value") or item.get("value") or (inv_amount / len(parsed)))
                    rows.append({
                        "id": f"r{idx+1}",
                        "description": desc,
                        "hsn_code": hsn,
                        "qty": qty,
                        "unit_value": round(val, 2),
                        "total": round(qty * val, 2)
                    })
        except Exception:
            pass

    # 2. Derive Shipping Charge rows if no item description goods rows were parsed
    if not rows:
        base_price = getattr(shipment, "base_price", 0.0) or 0.0
        fuel_surcharge = getattr(shipment, "fuel_surcharge", 0.0) or 0.0
        remote_area_surcharge = getattr(shipment, "remote_area_surcharge", 0.0) or 0.0
        medicine_surcharge = getattr(shipment, "medicine_surcharge", 0.0) or 0.0
        electronics_surcharge = getattr(shipment, "electronics_surcharge", 0.0) or 0.0
    
        # 1. Base Freight Charge
        if base_price > 0:
            rows.append({
                "id": "r_base",
                "description": f"Freight Charge ({shipment.sender_city or 'Origin'} to {shipment.receiver_city or 'Destination'})",
                "hsn_code": "996812", 
                "qty": 1.0,
                "unit_value": base_price,
                "total": base_price,
                "igst_rate": 18.0,
                "igst_amount": round(base_price * 0.18, 2)
            })
        elif shipment.total_price:
            # Fallback if base_price is not set but total_price is
            rows.append({
                "id": "r_base",
                "description": f"Freight Charge ({shipment.sender_city or 'Origin'} to {shipment.receiver_city or 'Destination'})",
                "hsn_code": "996812", 
                "qty": 1.0,
                "unit_value": shipment.total_price,
                "total": shipment.total_price,
                "igst_rate": 0.0,
                "igst_amount": 0.0
            })
        
        # 2. Fuel Surcharge
        if fuel_surcharge > 0:
            rows.append({
                "id": "r_fuel",
                "description": "Fuel Surcharge",
                "hsn_code": "996812",
                "qty": 1.0,
                "unit_value": fuel_surcharge,
                "total": fuel_surcharge,
                "igst_rate": 18.0,
                "igst_amount": round(fuel_surcharge * 0.18, 2)
            })

        # 3. Remote Area
        if remote_area_surcharge > 0:
            rows.append({
                "id": "r_remote",
                "description": "Remote Area Surcharge",
                "hsn_code": "996812",
                "qty": 1.0,
                "unit_value": remote_area_surcharge,
                "total": remote_area_surcharge,
                "igst_rate": 18.0,
                "igst_amount": round(remote_area_surcharge * 0.18, 2)
            })

        # 4. Medicine Surcharge
        if medicine_surcharge > 0:
            rows.append({
                "id": "r_med",
                "description": "Medicine Handling Surcharge",
                "hsn_code": "996812",
                "qty": 1.0,
                "unit_value": medicine_surcharge,
                "total": medicine_surcharge,
                "igst_rate": 18.0,
                "igst_amount": round(medicine_surcharge * 0.18, 2)
            })

        # 5. Electronics Surcharge
        if electronics_surcharge > 0:
            rows.append({
                "id": "r_elec",
                "description": "Electronics Handling Surcharge",
                "hsn_code": "996812",
                "qty": 1.0,
                "unit_value": electronics_surcharge,
                "total": electronics_surcharge,
                "igst_rate": 18.0,
                "igst_amount": round(electronics_surcharge * 0.18, 2)
            })
        
    if not rows:
        rows.append({
            "id": "r_default",
            "description": f"Freight Charge ({shipment.sender_city or 'Origin'} to {shipment.receiver_city or 'Destination'})",
            "hsn_code": "996812", 
            "qty": 1.0,
            "unit_value": 0.0,
            "total": 0.0,
            "igst_rate": 0.0,
            "igst_amount": 0.0
        })

    calc_total = round(sum(r["total"] for r in rows), 2)
    words = f"INR {num_to_words_inr(calc_total)} ONLY"
    awb_str = shipment.awb_number or shipment.booking_number
    
    created_dt = shipment.created_at or datetime.datetime.utcnow()
    date_str = created_dt.strftime("%d-%m-%Y")

    # Shipper address
    s_addr_parts = [shipment.sender_address or "", shipment.sender_city or "", shipment.sender_state or ""]
    if shipment.sender_pincode:
        s_addr_parts.append(f"PIN: {shipment.sender_pincode}")
    s_addr_full = ", ".join(p for p in s_addr_parts if p.strip()) or "N/A"

    # Consignee address
    c_addr_parts = [shipment.receiver_address or "", shipment.receiver_city or "", shipment.receiver_state or ""]
    if shipment.receiver_pincode:
        c_addr_parts.append(f"PIN: {shipment.receiver_pincode}")
    c_addr_parts.append(shipment.receiver_country or "")
    c_addr_full = ", ".join(p for p in c_addr_parts if p.strip()) or "N/A"

    # Get KYC ID if available
    kyc_id_number = "ON FILE"
    if shipment.customer_id:
        from app.models.kyc import KYCDocument
        kyc = db.query(KYCDocument).filter(
            KYCDocument.user_id == shipment.customer_id,
            KYCDocument.status == "approved"
        ).first()
        if kyc:
            kyc_id_number = f"VERIFIED ({kyc.doc_type.upper()})"

    inv = Invoice(
        tenant_id=tenant_id,
        shipment_id=shipment.id,
        invoice_number=shipment.invoice_number or f"INV-{shipment.booking_number}",
        invoice_date=created_dt.date() if isinstance(created_dt, datetime.datetime) else datetime.date.today(),
        status="draft",
        shipper_name=shipment.sender_name or "SHIPPER",
        shipper_address=s_addr_full,
        shipper_phone=shipment.sender_phone,
        shipper_aadhar=kyc_id_number,
        consignee_name=shipment.receiver_name or "CONSIGNEE",
        consignee_address=c_addr_full,
        consignee_phone=shipment.receiver_phone,
        date_of_invoice=date_str,
        airwaybill_no=awb_str,
        country_of_origin="India",
        final_destination=(shipment.receiver_country or "INTERNATIONAL").upper(),
        no_of_boxes=getattr(shipment, "pieces", None) or 1,
        total_weight=float(shipment.chargeable_weight or shipment.actual_weight or 1.0),
        items_json=json.dumps(rows),
        grand_total=calc_total,
        amount_in_words=words,
        currency="INR",
        declaration_statement="I/We hereby declare that the information provided in this invoice is true and correct and that the contents of this shipment are as stated above.",
        signature_label=f"For, {(shipment.sender_name or 'Shipper').upper()}",
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return inv


def _to_detail_out(inv: Invoice) -> InvoiceDetailOut:
    try:
        rows_data = json.loads(inv.items_json or "[]")
    except Exception:
        rows_data = []

    goods_rows: List[GoodsRow] = []
    normalized_items_json: List[Dict[str, Any]] = []

    for idx, r in enumerate(rows_data):
        if not isinstance(r, dict):
            continue
        r_qty = float(r.get("quantity") or r.get("qty") or 1.0)
        r_unit = float(r.get("unit_value") or 0.0)
        r_total = float(r.get("total_value") or r.get("total") or round(r_qty * r_unit, 2))
        r_desc = str(r.get("description") or "").strip()
        r_hsn = str(r.get("hsn_code") or "").strip()
        r_unit_str = str(r.get("unit") or "NOS").strip()

        row_obj = {
            "id": str(r.get("id") or f"r{idx+1}"),
            "box_no": r.get("box_no") or idx + 1,
            "description": r_desc,
            "hsn_code": r_hsn,
            "qty": r_qty,
            "quantity": r_qty,
            "unit": r_unit_str,
            "unit_value": r_unit,
            "total": r_total,
            "total_value": r_total,
            "igst_rate": float(r.get("igst_rate") or 0.0),
            "igst_amount": float(r.get("igst_amount") or 0.0),
        }
        goods_rows.append(GoodsRow(**row_obj))
        normalized_items_json.append(row_obj)

    conf_name = inv.confirmed_by.full_name if inv.confirmed_by else None
    edit_name = inv.last_edited_by.full_name if inv.last_edited_by else None

    return InvoiceDetailOut(
        id=inv.id,
        shipment_id=inv.shipment_id,
        invoice_number=inv.invoice_number,
        invoice_date=inv.invoice_date.strftime("%Y-%m-%d") if inv.invoice_date else "",
        status=inv.status,
        confirmed_by_id=inv.confirmed_by_id,
        confirmed_by_name=conf_name,
        confirmed_at=inv.confirmed_at.isoformat() if inv.confirmed_at else None,
        last_edited_by_id=inv.last_edited_by_id,
        last_edited_by_name=edit_name,
        last_edited_at=inv.last_edited_at.isoformat() if inv.last_edited_at else None,
        shipper_name=inv.shipper_name,
        shipper_address=inv.shipper_address,
        shipper_phone=inv.shipper_phone,
        shipper_aadhar=inv.shipper_aadhar,
        consignee_name=inv.consignee_name,
        consignee_address=inv.consignee_address,
        consignee_phone=inv.consignee_phone,
        date_of_invoice=inv.date_of_invoice,
        airwaybill_no=inv.airwaybill_no,
        country_of_origin=inv.country_of_origin,
        final_destination=inv.final_destination,
        no_of_boxes=inv.no_of_boxes,
        total_weight=inv.total_weight,
        goods_rows=goods_rows,
        items_json=normalized_items_json,
        subtotal=inv.grand_total,
        tax_total=0.0,
        grand_total=inv.grand_total,
        customer_product_value=inv.grand_total,
        declared_value=inv.grand_total,
        bill_amount=float(getattr(inv.shipment, "total_price", 0.0) or 0.0) if getattr(inv, "shipment", None) else None,
        courier_total_price=float(getattr(inv.shipment, "total_price", 0.0) or 0.0) if getattr(inv, "shipment", None) else None,
        amount_in_words=inv.amount_in_words or "",
        currency=inv.currency,
        declaration_statement=inv.declaration_statement,
        declaration_text=inv.declaration_statement,
        signature_label=inv.signature_label,
        booking_number=getattr(inv.shipment, "booking_number", None) if getattr(inv, "shipment", None) else None,
        awb_number=inv.airwaybill_no,
        destination_country=inv.final_destination,
        total_packages=inv.no_of_boxes,
        actual_weight_kg=inv.total_weight,
        chargeable_weight_kg=inv.total_weight,
        shipper_aadhaar=inv.shipper_aadhar,
    )


# ── Commercial Proforma Management Schemas & Static Routes (MUST stay above /{identifier}) ──

class ProformaLineItemIn(BaseModel):
    description: str
    hsn_code: Optional[str] = "996812"
    quantity: float = Field(1.0, gt=0)
    unit: Optional[str] = "SHPT"
    unit_value: float = Field(..., ge=0)


class ProformaCreateIn(BaseModel):
    customer_id: Optional[int] = None
    lead_id: Optional[int] = None
    quotation_id: Optional[int] = None
    invoice_number: Optional[str] = None
    invoice_date: Optional[datetime.date] = None
    due_date: Optional[datetime.date] = None
    customer_name: Optional[str] = None
    customer_email: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_address: Optional[str] = None
    origin: Optional[str] = "India"
    destination: Optional[str] = "International"
    carrier_code: Optional[str] = None
    carrier_service: Optional[str] = None
    service_description: Optional[str] = None
    items: List[ProformaLineItemIn] = []
    subtotal: Optional[float] = None
    additional_charges: float = Field(0.0, ge=0)
    discount_amount: float = Field(0.0, ge=0)
    tax_rate: float = Field(18.0, ge=0)
    tax_amount: Optional[float] = None
    currency: str = "INR"
    payment_terms: Optional[str] = "Net 15 Days"
    commercial_conditions: Optional[str] = None
    bank_details: Optional[str] = None
    notes: Optional[str] = None


class PricingLookupIn(BaseModel):
    origin_country: str = "India"
    destination_country: str
    postal_code: Optional[str] = None
    actual_weight: float = Field(1.0, gt=0)
    length: float = 20.0
    width: float = 15.0
    height: float = 10.0
    category: str = "Commercial"


class WorkflowActionIn(BaseModel):
    action: str  # submit_review | submit_approval | approve | request_corrections | reject | mark_sent | revise | cancel
    reason: Optional[str] = None


@router.get("/management")
def get_proforma_management(
    search: Optional[str] = Query(None),
    workflow_status: str = Query("all"),
    payment_status: str = Query("all"),
    customer_id: Optional[int] = Query(None),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Complete Proforma Invoice dashboard counts, financial totals, and paginated table."""
    return proforma_invoice_service.list_proforma_dashboard_and_items(
        db,
        tenant_id=tenant_id,
        search=search,
        workflow_filter=workflow_status,
        payment_filter=payment_status,
        customer_id=customer_id,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.get("/management/export")
def export_proforma_management_csv(
    search: Optional[str] = Query(None),
    workflow_status: str = Query("all"),
    payment_status: str = Query("all"),
    customer_id: Optional[int] = Query(None),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Export filtered Proforma Invoices as CSV."""
    res = proforma_invoice_service.list_proforma_dashboard_and_items(
        db,
        tenant_id=tenant_id,
        search=search,
        workflow_filter=workflow_status,
        payment_filter=payment_status,
        customer_id=customer_id,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=1,
        page_size=5000,
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "Proforma Invoice #", "Customer Name", "Customer ID", "Quotation ID", "Lead ID",
        "Invoice Date", "Due Date", "Service Description", "Subtotal", "Tax",
        "Additional Charges", "Total Amount", "Paid Amount", "Outstanding", "Currency",
        "Workflow Status", "Approval Status", "Payment Status",
    ])
    for r in res["items"]:
        w.writerow([
            r.get("invoice_number"),
            r.get("customer_name"),
            r.get("customer_id") or "",
            r.get("quotation_id") or "",
            r.get("lead_id") or "",
            r.get("invoice_date") or "",
            r.get("due_date") or "",
            r.get("service_description") or "",
            r.get("subtotal", 0.0),
            r.get("tax_amount", 0.0),
            r.get("additional_charges", 0.0),
            r.get("grand_total", 0.0),
            r.get("paid_amount", 0.0),
            r.get("outstanding_amount", 0.0),
            r.get("currency", "INR"),
            r.get("workflow_status"),
            r.get("approval_status"),
            r.get("payment_status"),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="proforma_invoices.csv"'},
    )


@router.get("/references")
def get_invoice_creation_references(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Fetch existing tenant customers & quotations for proforma invoice creation."""
    return proforma_invoice_service.get_invoice_references(db, tenant_id=tenant_id)


@router.post("/pricing-lookup")
def lookup_pricing_for_invoice(
    req: PricingLookupIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
):
    """Query authoritative Pricing Console tariffs — never invents rates."""
    return proforma_invoice_service.lookup_authoritative_pricing(
        db,
        destination_country=req.destination_country,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        category=req.category,
        origin_country=req.origin_country,
        postal_code=req.postal_code,
    )


@router.post("", status_code=201)
def create_commercial_proforma_endpoint(
    req: ProformaCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a commercial Proforma Invoice from customer/quotation/Pricing Console data."""
    return proforma_invoice_service.create_commercial_proforma(
        db,
        tenant_id=tenant_id,
        actor=current_user,
        customer_id=req.customer_id,
        lead_id=req.lead_id,
        quotation_id=req.quotation_id,
        invoice_number=req.invoice_number,
        invoice_date=req.invoice_date,
        due_date=req.due_date,
        customer_name=req.customer_name,
        customer_email=req.customer_email,
        customer_phone=req.customer_phone,
        customer_address=req.customer_address,
        origin=req.origin,
        destination=req.destination,
        carrier_code=req.carrier_code,
        carrier_service=req.carrier_service,
        service_description=req.service_description,
        items=[it.model_dump() for it in req.items],
        subtotal=req.subtotal,
        additional_charges=req.additional_charges,
        discount_amount=req.discount_amount,
        tax_rate=req.tax_rate,
        tax_amount=req.tax_amount,
        currency=req.currency,
        payment_terms=req.payment_terms,
        commercial_conditions=req.commercial_conditions,
        bank_details=req.bank_details,
        notes=req.notes,
    )


@router.post("/{invoice_id}/validate")
def validate_proforma_endpoint(
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Run review validation checks on an invoice (math, duplicates, quotation consistency, mandatory fields)."""
    inv = proforma_invoice_service._get_tenant_invoice(db, tenant_id=tenant_id, invoice_id=invoice_id)
    return proforma_invoice_service.validate_invoice_record(db, tenant_id=tenant_id, inv=inv)


@router.post("/{invoice_id}/workflow")
def transition_proforma_workflow_endpoint(
    invoice_id: int,
    req: WorkflowActionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Advance/reject/revise/cancel a Proforma Invoice with RBAC, validation & AuditLog."""
    return proforma_invoice_service.transition_invoice_workflow(
        db,
        tenant_id=tenant_id,
        invoice_id=invoice_id,
        actor=current_user,
        action=req.action,
        reason=req.reason,
    )


@router.get("/{invoice_id}/history")
def get_proforma_history_endpoint(
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve version revision snapshots, linked payments, and AuditLog timeline."""
    return proforma_invoice_service.get_invoice_audit_and_revisions(db, tenant_id=tenant_id, invoice_id=invoice_id)


@router.patch("/{invoice_id}/commercial")
def update_commercial_proforma_endpoint(
    invoice_id: int,
    req: ProformaCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Edit a draft / corrections_requested commercial Proforma Invoice and recompute totals."""
    return proforma_invoice_service.update_commercial_proforma(
        db,
        tenant_id=tenant_id,
        invoice_id=invoice_id,
        actor=current_user,
        customer_name=req.customer_name,
        due_date=req.due_date,
        service_description=req.service_description,
        origin=req.origin,
        destination=req.destination,
        items=[it.model_dump() for it in req.items] if req.items else None,
        subtotal=req.subtotal,
        additional_charges=req.additional_charges,
        discount_amount=req.discount_amount,
        tax_rate=req.tax_rate,
        tax_amount=req.tax_amount,
        currency=req.currency,
        payment_terms=req.payment_terms,
        commercial_conditions=req.commercial_conditions,
        bank_details=req.bank_details,
        notes=req.notes,
    )


def _resolve_legacy_invoice(
    db: Session,
    *,
    tenant_id: int,
    identifier: str,
    create_from_shipment: bool = True,
) -> Optional[Invoice]:
    """Resolve an invoice prioritizing shipment_id on numeric IDs so commercial invoices never shadow shipments."""
    invoice: Optional[Invoice] = None
    if identifier.isdigit():
        num_id = int(identifier)
        invoice = db.query(Invoice).filter(Invoice.shipment_id == num_id, Invoice.tenant_id == tenant_id).first()
        if not invoice and create_from_shipment:
            shipment = db.query(Shipment).filter(Shipment.id == num_id, Shipment.tenant_id == tenant_id).first()
            if shipment:
                invoice = _get_or_create_invoice(shipment, db, tenant_id)
        if not invoice:
            invoice = db.query(Invoice).filter(Invoice.id == num_id, Invoice.tenant_id == tenant_id).first()
    if not invoice:
        invoice = db.query(Invoice).filter(Invoice.invoice_number == identifier, Invoice.tenant_id == tenant_id).first()
    if not invoice:
        shipment = db.query(Shipment).filter(
            or_(Shipment.booking_number == identifier, Shipment.awb_number == identifier, Shipment.invoice_number == identifier),
            Shipment.tenant_id == tenant_id,
        ).first()
        if shipment:
            invoice = (
                _get_or_create_invoice(shipment, db, tenant_id)
                if create_from_shipment
                else db.query(Invoice).filter(Invoice.shipment_id == shipment.id).first()
            )
    return invoice


@router.get("/commercial/{invoice_id}/pdf")
def download_commercial_invoice_pdf(
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Download PDF specifically for an Invoice.id (blocked 403 unless approved/confirmed/sent)."""
    invoice = proforma_invoice_service._get_tenant_invoice(db, tenant_id=tenant_id, invoice_id=invoice_id)
    if invoice.status != "confirmed" and getattr(invoice, "workflow_status", None) not in ("approved", "sent"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invoice must be approved or confirmed before PDF download.",
        )
    shipment = db.query(Shipment).filter(Shipment.id == invoice.shipment_id).first() if invoice.shipment_id else None
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    pdf_bytes = generate_proforma_invoice_pdf(shipment, branding=branding, invoice_record=invoice, tenant=tenant)
    filename = f"Proforma_Invoice_{invoice.invoice_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.get("", response_model=List[InvoiceListItemOut])
def list_invoices(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """List all shipments and their associated invoice status."""
    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)

    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Shipment.booking_number.ilike(term),
                Shipment.awb_number.ilike(term),
                Shipment.sender_name.ilike(term),
                Shipment.receiver_name.ilike(term),
                Shipment.invoice_number.ilike(term),
            )
        )

    if status_filter:
        # Filter shipments by their associated invoice status
        subq = db.query(Invoice.shipment_id).filter(
            Invoice.status == status_filter,
            Invoice.tenant_id == tenant_id
        ).subquery()
        if status_filter == "draft":
            # Draft includes shipments with no invoice record OR invoice status = 'draft'
            confirmed_subq = db.query(Invoice.shipment_id).filter(
                Invoice.status == "confirmed",
                Invoice.tenant_id == tenant_id
            ).subquery()
            q = q.filter(~Shipment.id.in_(confirmed_subq))
        else:
            q = q.filter(Shipment.id.in_(subq))

    total = q.count()
    shipments = q.order_by(Shipment.created_at.desc()).offset(skip).limit(limit).all()

    items: List[InvoiceListItemOut] = []
    for s in shipments:
        inv = db.query(Invoice).filter(Invoice.shipment_id == s.id, Invoice.tenant_id == tenant_id).first()
        status_val = inv.status if inv else "draft"
        inv_num = inv.invoice_number if inv else (s.invoice_number or f"INV-{s.booking_number}")
        inv_date_str = (inv.invoice_date.strftime("%Y-%m-%d") if inv and inv.invoice_date else (s.created_at.strftime("%Y-%m-%d") if s.created_at else ""))
        prod_val = float(inv.grand_total) if (inv and inv.grand_total is not None and inv.grand_total > 0) else float(s.customer_product_value or s.declared_value or (s.actual_weight * 1200.0) or 5000.0)
        bill_val = float(s.total_price or s.final_total or 0.0)

        conf_name = inv.confirmed_by.full_name if inv and inv.confirmed_by else None
        edit_name = inv.last_edited_by.full_name if inv and inv.last_edited_by else None

        items.append(
            InvoiceListItemOut(
                id=s.id,
                invoice_id=inv.id if inv else None,
                shipment_id=s.id,
                booking_number=s.booking_number,
                awb_number=s.awb_number,
                invoice_number=inv_num,
                invoice_date=inv_date_str,
                status=status_val,
                sender_name=inv.shipper_name if (inv and inv.shipper_name) else (s.sender_name or "Sender"),
                sender_phone=inv.shipper_phone if (inv and inv.shipper_phone) else s.sender_phone,
                sender_email=s.sender_email,
                receiver_name=inv.consignee_name if (inv and inv.consignee_name) else (s.receiver_name or "Receiver"),
                receiver_country=inv.final_destination if (inv and inv.final_destination) else (s.receiver_country or "INTERNATIONAL"),
                total_price=bill_val,
                bill_amount=bill_val,
                grand_total=prod_val,
                customer_product_value=prod_val,
                declared_value=prod_val,
                confirmed_by=conf_name,
                confirmed_at=inv.confirmed_at.isoformat() if inv and inv.confirmed_at else None,
                last_edited_by=edit_name,
                last_edited_at=inv.last_edited_at.isoformat() if inv and inv.last_edited_at else None,
            )
        )

    return items


@router.get("/{identifier}", response_model=InvoiceDetailOut)
def get_invoice(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve full Invoice details by shipment_id, invoice_id, booking_number, or invoice_number."""
    invoice = _resolve_legacy_invoice(db, tenant_id=tenant_id, identifier=identifier, create_from_shipment=True)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice or associated shipment not found.")
    return _to_detail_out(invoice)


@router.patch("/{identifier}", response_model=InvoiceDetailOut)
def patch_invoice(
    identifier: str,
    req: InvoicePatchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Partially update an invoice in draft status. Recomputes totals server-side."""
    invoice = _resolve_legacy_invoice(db, tenant_id=tenant_id, identifier=identifier, create_from_shipment=True)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    if invoice.status == "confirmed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot edit a confirmed invoice. Please reopen the invoice first before making changes.",
        )

    # Apply text fields
    if req.shipper_name is not None:
        invoice.shipper_name = req.shipper_name.strip()
    if req.shipper_address is not None:
        invoice.shipper_address = req.shipper_address.strip()
    if req.shipper_phone is not None:
        invoice.shipper_phone = req.shipper_phone.strip()
    if req.shipper_aadhar is not None:
        invoice.shipper_aadhar = req.shipper_aadhar.strip()
    elif req.shipper_aadhaar is not None:
        invoice.shipper_aadhar = req.shipper_aadhaar.strip()
    elif req.shipper_pan is not None:
        invoice.shipper_aadhar = req.shipper_pan.strip()

    if req.consignee_name is not None:
        invoice.consignee_name = req.consignee_name.strip()
    if req.consignee_address is not None:
        invoice.consignee_address = req.consignee_address.strip()
    if req.consignee_phone is not None:
        invoice.consignee_phone = req.consignee_phone.strip()

    if req.date_of_invoice is not None:
        invoice.date_of_invoice = req.date_of_invoice.strip()
    if req.airwaybill_no is not None:
        invoice.airwaybill_no = req.airwaybill_no.strip()
    elif req.awb_number is not None:
        invoice.airwaybill_no = req.awb_number.strip()

    if req.country_of_origin is not None:
        invoice.country_of_origin = req.country_of_origin.strip()
    if req.final_destination is not None:
        invoice.final_destination = req.final_destination.strip()
    elif req.destination_country is not None:
        invoice.final_destination = req.destination_country.strip()

    if req.no_of_boxes is not None:
        invoice.no_of_boxes = max(1, req.no_of_boxes)
    elif req.total_packages is not None:
        invoice.no_of_boxes = max(1, req.total_packages)

    if req.total_weight is not None:
        invoice.total_weight = max(0.0, req.total_weight)
    elif req.actual_weight_kg is not None:
        invoice.total_weight = max(0.0, req.actual_weight_kg)
    elif req.chargeable_weight_kg is not None:
        invoice.total_weight = max(0.0, req.chargeable_weight_kg)

    if req.declaration_statement is not None:
        invoice.declaration_statement = req.declaration_statement.strip()
    elif req.declaration_text is not None:
        invoice.declaration_statement = req.declaration_text.strip()

    if req.signature_label is not None:
        invoice.signature_label = req.signature_label.strip()

    # Apply and recompute goods rows
    goods_input = req.goods_rows if req.goods_rows is not None else req.items_json
    if goods_input is not None:
        if isinstance(goods_input, str):
            try:
                raw_rows = json.loads(goods_input)
            except Exception:
                raw_rows = []
        elif isinstance(goods_input, list):
            raw_rows = goods_input
        else:
            raw_rows = []

        formatted_rows = []
        for idx, row in enumerate(raw_rows):
            if isinstance(row, BaseModel):
                row_dict = row.dict()
            elif isinstance(row, dict):
                row_dict = row
            else:
                continue

            r_qty = float(row_dict.get("quantity") or row_dict.get("qty") or 1.0)
            r_unit = float(row_dict.get("unit_value") or 0.0)
            r_total = round(r_qty * r_unit, 2)
            r_desc = str(row_dict.get("description") or "").strip()
            r_hsn = str(row_dict.get("hsn_code") or "").strip()
            r_unit_name = str(row_dict.get("unit") or "NOS").strip()

            formatted_rows.append({
                "id": str(row_dict.get("id") or f"r{idx+1}"),
                "box_no": row_dict.get("box_no") or idx + 1,
                "description": r_desc.upper() if r_desc else "",
                "hsn_code": r_hsn,
                "qty": r_qty,
                "quantity": r_qty,
                "unit": r_unit_name,
                "unit_value": r_unit,
                "total": r_total,
                "total_value": r_total,
                "igst_rate": float(row_dict.get("igst_rate") or 0.0),
                "igst_amount": float(row_dict.get("igst_amount") or 0.0),
            })

        calc_total = round(sum(r["total"] for r in formatted_rows), 2)
        if calc_total > MAX_PERFORMA_INVOICE_VALUE:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Declared goods value (₹{calc_total:,.2f}) exceeds the ₹{MAX_PERFORMA_INVOICE_VALUE:,.0f} "
                    "self-service Performa Invoice limit. Reduce the item values or route this shipment "
                    "through the enterprise cargo desk."
                ),
            )

        invoice.items_json = json.dumps(formatted_rows)
        invoice.grand_total = calc_total
        invoice.amount_in_words = f"INR {num_to_words_inr(calc_total)} ONLY"

    # Sync relevant edited invoice fields back to the linked shipment
    shipment = invoice.shipment or db.query(Shipment).filter(Shipment.id == invoice.shipment_id).first()
    if shipment:
        if req.shipper_name:
            shipment.sender_name = req.shipper_name.strip()
        if req.shipper_phone:
            shipment.sender_phone = req.shipper_phone.strip()
        if req.shipper_address:
            shipment.sender_address = req.shipper_address.strip()
        if req.consignee_name:
            shipment.receiver_name = req.consignee_name.strip()
        if req.consignee_phone:
            shipment.receiver_phone = req.consignee_phone.strip()
        if req.consignee_address:
            shipment.receiver_address = req.consignee_address.strip()
        if req.total_weight and req.total_weight > 0:
            shipment.actual_weight = req.total_weight
            shipment.chargeable_weight = req.total_weight
        if req.no_of_boxes and req.no_of_boxes > 0:
            shipment.pieces = req.no_of_boxes
            shipment.package_count = req.no_of_boxes
        if goods_input is not None and formatted_rows:
            shipment.declared_value = invoice.grand_total
            shipment.customer_product_value = invoice.grand_total
            desc_summary = ", ".join(r["description"] for r in formatted_rows if r.get("description"))
            if desc_summary:
                shipment.item_description = desc_summary[:255]

    invoice.last_edited_by_id = current_user.id
    invoice.last_edited_at = datetime.datetime.utcnow()

    # Record audit log
    db.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role,
            action="invoice.edit",
            entity_type="Invoice",
            entity_id=str(invoice.id),
            new_value=json.dumps({"grand_total": invoice.grand_total, "no_of_boxes": invoice.no_of_boxes}),
        )
    )

    db.commit()
    db.refresh(invoice)
    return _to_detail_out(invoice)


@router.post("/{identifier}/confirm", response_model=InvoiceDetailOut)
def confirm_invoice(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Validate and confirm a Performa Invoice, locking it for downloads."""
    invoice = _resolve_legacy_invoice(db, tenant_id=tenant_id, identifier=identifier, create_from_shipment=True)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    if invoice.status == "confirmed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invoice is already confirmed.")

    # Validation Checks
    errors = []
    if not invoice.shipper_name or not invoice.shipper_name.strip():
        errors.append("Shipper name is mandatory.")
    if not invoice.shipper_address or not invoice.shipper_address.strip():
        errors.append("Shipper address is mandatory.")
    if not invoice.consignee_name or not invoice.consignee_name.strip():
        errors.append("Consignee name is mandatory.")
    if not invoice.consignee_address or not invoice.consignee_address.strip():
        errors.append("Consignee address is mandatory.")

    try:
        rows = json.loads(invoice.items_json or "[]")
    except Exception:
        rows = []

    if len(rows) == 0:
        errors.append("Goods table must have at least one item.")
    else:
        for idx, r in enumerate(rows):
            r_desc = str(r.get("description") or "").strip()
            r_qty = float(r.get("qty") or r.get("quantity") or 0)
            r_val = float(r.get("unit_value") or 0)
            if not r_desc:
                errors.append(f"Row {idx+1}: Item description is required.")
            if r_qty <= 0:
                errors.append(f"Row {idx+1}: Quantity must be greater than 0.")
            if r_val <= 0:
                errors.append(f"Row {idx+1}: Unit value must be greater than 0.")

    if invoice.grand_total <= 0:
        errors.append("Grand total must be greater than ₹0.")
    elif invoice.grand_total > MAX_PERFORMA_INVOICE_VALUE:
        errors.append(
            f"Grand total (₹{invoice.grand_total:,.2f}) exceeds the ₹{MAX_PERFORMA_INVOICE_VALUE:,.0f} "
            "self-service Performa Invoice limit."
        )


    if errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"errors": errors, "message": "Validation failed: Please complete all required invoice fields."},
        )

    # Confirm invoice
    invoice.status = "confirmed"
    invoice.confirmed_by_id = current_user.id
    invoice.confirmed_at = datetime.datetime.utcnow()

    # Sync declared value & invoice number to shipment
    shipment = invoice.shipment or db.query(Shipment).filter(Shipment.id == invoice.shipment_id).first()
    if shipment:
        shipment.declared_value = invoice.grand_total
        shipment.customer_product_value = invoice.grand_total
        shipment.invoice_number = invoice.invoice_number
        if invoice.shipper_name:
            shipment.sender_name = invoice.shipper_name
        if invoice.shipper_phone:
            shipment.sender_phone = invoice.shipper_phone
        if invoice.shipper_address:
            shipment.sender_address = invoice.shipper_address
        if invoice.consignee_name:
            shipment.receiver_name = invoice.consignee_name
        if invoice.consignee_phone:
            shipment.receiver_phone = invoice.consignee_phone
        if invoice.consignee_address:
            shipment.receiver_address = invoice.consignee_address
        if invoice.total_weight and invoice.total_weight > 0:
            shipment.actual_weight = invoice.total_weight
            shipment.chargeable_weight = invoice.total_weight
        if invoice.no_of_boxes and invoice.no_of_boxes > 0:
            shipment.pieces = invoice.no_of_boxes
            shipment.package_count = invoice.no_of_boxes

    # Record audit log
    db.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role,
            action="invoice.confirm",
            entity_type="Invoice",
            entity_id=str(invoice.id),
            new_value=json.dumps({"status": "confirmed", "grand_total": invoice.grand_total}),
        )
    )

    db.commit()
    db.refresh(invoice)
    return _to_detail_out(invoice)


@router.post("/{identifier}/reopen", response_model=InvoiceDetailOut)
def reopen_invoice(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ONLY_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Reopen a confirmed invoice back to draft status for adjustments (Admin role only)."""
    invoice = _resolve_legacy_invoice(db, tenant_id=tenant_id, identifier=identifier, create_from_shipment=False)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    invoice.status = "draft"
    invoice.confirmed_by_id = None
    invoice.confirmed_at = None
    invoice.last_edited_by_id = current_user.id
    invoice.last_edited_at = datetime.datetime.utcnow()

    # Record audit log
    db.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role,
            action="invoice.reopen",
            entity_type="Invoice",
            entity_id=str(invoice.id),
            new_value=json.dumps({"status": "draft"}),
        )
    )

    db.commit()
    db.refresh(invoice)
    return _to_detail_out(invoice)


@router.get("/{identifier}/pdf")
def download_invoice_pdf(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Generate and stream the Performa Invoice PDF. Blocked (403) if status != 'confirmed'."""
    invoice = _resolve_legacy_invoice(db, tenant_id=tenant_id, identifier=identifier, create_from_shipment=True)
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    if invoice.status != "confirmed" and getattr(invoice, "workflow_status", None) not in ("approved", "sent"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invoice must be confirmed before download. Please review and confirm the Performa Invoice first.",
        )

    shipment = db.query(Shipment).filter(Shipment.id == invoice.shipment_id).first() if invoice.shipment_id else None
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()

    pdf_bytes = generate_proforma_invoice_pdf(shipment, branding=branding, invoice_record=invoice, tenant=tenant)
    filename = f"Performa_Invoice_{invoice.airwaybill_no or invoice.invoice_number}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
