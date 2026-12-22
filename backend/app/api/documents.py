"""
Document endpoints — AWB label PDF, performa invoice PDF, and shipment compliance document management.

GET   /api/shipments/{id}/awb             — stream AWB label PDF
GET   /api/shipments/{id}/proforma-invoice— stream Performa Invoice PDF
GET   /api/shipments/{id}/documents       — list uploaded documents for a shipment
POST  /api/shipments/{id}/documents/upload— upload document for a shipment
PATCH /api/shipments/documents/{id}/review— admin review (approve/reject)
"""
import io
import os
import base64
import mimetypes
import datetime
import logging
from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, Query, status
)
from fastapi.responses import Response, FileResponse

logger = logging.getLogger(__name__)
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user, get_current_user_optional, require_role
from app.core.storage import get_storage
from app.models.shipment import Shipment
from app.models.shipment_document import ShipmentDocument
from app.models.kyc import KYCDocument
from app.services.kyc_links import KYC_STAFF_ROLES, log_kyc_access
from app.models.notification import Notification
from app.models.user import User
from app.services import audit_service
from app.services.document_service import (
    generate_awb_pdf,
    generate_proforma_invoice_pdf,
    generate_kyc_pdf,
    generate_awb_label_pdf,
    generate_merged_shipment_pdf,
    get_shipment_kyc_bytes,
    check_shipment_has_kyc,
)

router = APIRouter(prefix="/shipments", tags=["documents"])


# --- Schemas ---

class ShipmentDocOut(BaseModel):
    id: int
    shipment_id: int
    user_id: int
    doc_type: str
    title: Optional[str] = None
    file_url: str
    file_name: Optional[str] = None
    mime_type: Optional[str] = None
    size_bytes: Optional[int] = None
    status: str
    rejection_reason: Optional[str] = None
    is_mandatory: bool
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class ShipmentDocReview(BaseModel):
    status: str          # verified | rejected
    rejection_reason: Optional[str] = None


def _get_shipment(shipment_id: int, user: Optional[User], db: Session, booking_number: Optional[str] = None) -> Shipment:
    """Return shipment if authorized by user or matching booking number, or raise 404/403."""
    shipment = None
    if shipment_id and shipment_id > 0:
        shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment and booking_number:
        shipment = db.query(Shipment).filter(
            (Shipment.booking_number.ilike(booking_number.strip())) |
            (Shipment.awb_number.ilike(booking_number.strip()))
        ).first()

    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if isinstance(booking_number, str) and (
        (shipment.booking_number and booking_number.strip().upper() == shipment.booking_number.strip().upper()) or
        (shipment.awb_number and booking_number.strip().upper() == shipment.awb_number.strip().upper())
    ):
        return shipment

    if user:
        if user.role == "superadmin":
            return shipment
        if user.role == "customer":
            if shipment.customer_id == user.id:
                return shipment
            raise HTTPException(status_code=403, detail="Not authorised")
        # Staff roles: must belong to the same tenant as the shipment
        if user.tenant_id is not None and shipment.tenant_id == user.tenant_id:
            return shipment
        raise HTTPException(status_code=403, detail="Not authorised")

    raise HTTPException(status_code=401, detail="Authentication or a matching booking number is required")


def _may_read_shipment_kyc(user: Optional[User], shipment: Shipment) -> bool:
    """KYC is personal data: its owner, a superadmin, or admin/operations of the shipment's own tenant.

    A booking number alone (it is printed on labels and shared in tracking links, and is accepted by
    `_get_shipment` for guest tracking) never unlocks it.
    """
    if user is None:
        return False
    if user.role == "superadmin" or shipment.customer_id == user.id:
        return True
    return user.role in KYC_STAFF_ROLES and user.tenant_id is not None and user.tenant_id == shipment.tenant_id


# --- PDF Downloads ---

@router.get("/{shipment_id}/awb")
def download_awb(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Generate and stream the AWB label PDF for a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    
    if not (shipment.awb_number or shipment.carrier_awb):
        raise HTTPException(status_code=400, detail="AWB not yet generated for this shipment — AWB required")

    is_cash = (shipment.payment_mode or "").upper() in ("CASH", "MANUAL_CASH", "CASH_ON_PICKUP", "COD")
    is_staff = current_user and current_user.role in ("admin", "superadmin", "operations", "hub_manager", "finance", "driver")
    if not is_cash and shipment.payment_status != "paid" and not is_staff:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Payment required: Please complete online payment before downloading the AWB dispatch label."
        )

    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
    
    try:
        pdf_bytes = generate_awb_pdf(shipment, branding=branding)
    except Exception as exc:
        logger.error(f"Failed to generate AWB PDF for shipment {shipment_id}: {exc}", exc_info=True)
        raise HTTPException(status_code=400, detail=f"Failed to generate AWB: {str(exc)}")

    filename = f"AWB_{shipment.awb_number or shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/label")
@router.get("/{shipment_id}/sticker")
def download_label(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Generate and stream the 4x6 thermal shipping label PDF for a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    
    if not (shipment.awb_number or shipment.carrier_awb):
        raise HTTPException(status_code=400, detail="Shipping label not yet generated for this shipment — AWB required")

    is_cash = (shipment.payment_mode or "").upper() in ("CASH", "MANUAL_CASH", "CASH_ON_PICKUP", "COD")
    is_staff = current_user and current_user.role in ("admin", "superadmin", "operations", "hub_manager", "finance", "driver")
    if not is_cash and shipment.payment_status != "paid" and not is_staff:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Payment required: Please complete online payment before downloading the shipping label sticker."
        )

    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
    
    try:
        pdf_bytes = generate_awb_label_pdf(shipment, branding=branding)
    except Exception as exc:
        logger.error(f"Failed to generate shipping label PDF for shipment {shipment_id}: {exc}", exc_info=True)
        raise HTTPException(status_code=400, detail=f"Failed to generate shipping label: {str(exc)}")

    filename = f"Label_{shipment.awb_number or shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/proforma-invoice")
def download_proforma_invoice(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Generate and stream the official Performa Invoice PDF matching 91318522_org_invoice.pdf."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    
    from app.models.invoice import Invoice
    inv_rec = db.query(Invoice).filter(Invoice.shipment_id == shipment.id).first()
    if inv_rec and inv_rec.status == "draft":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invoice must be confirmed before download. Please review and confirm the Performa Invoice first.",
        )

    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
    
    pdf_bytes = generate_proforma_invoice_pdf(shipment, branding=branding, invoice_record=inv_rec)
    filename = f"Performa_Invoice_{(inv_rec.airwaybill_no if inv_rec else None) or shipment.awb_number or shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/kyc")
def download_kyc(
    shipment_id: int,
    request: Request,
    booking_number: Optional[str] = Query(default=None),
    doc_type: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Stream the KYC or identity proof document for a shipment/customer. Authenticated and authorised only."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    if not _may_read_shipment_kyc(current_user, shipment):
        log_kyc_access(db, request, actor=current_user, outcome="denied",
                       reason="unauthenticated" if current_user is None else "not_owner_or_same_tenant_staff",
                       via="shipment_kyc", owner_user_id=shipment.customer_id, owner_tenant_id=shipment.tenant_id)
        if current_user is None:
            raise HTTPException(status_code=401, detail="Authentication required", headers={"WWW-Authenticate": "Bearer"})
        raise HTTPException(status_code=403, detail="Not authorised")
    log_kyc_access(db, request, actor=current_user, outcome="allowed", reason="authorised", via="shipment_kyc",
                   owner_user_id=shipment.customer_id, owner_tenant_id=shipment.tenant_id)
    kyc_data = get_shipment_kyc_bytes(shipment, db)
    if not kyc_data:
        from app.models.tenant import TenantBranding
        branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
        content_bytes = generate_kyc_pdf(shipment=shipment, branding=branding)
        mime = "application/pdf"
        file_name = f"KYC_{shipment.awb_number or shipment.booking_number}.pdf"
    else:
        content_bytes, mime, file_name = kyc_data

    return Response(
        content=content_bytes,
        media_type=mime,
        headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
    )


@router.get("/{shipment_id}/documents/merged")
@router.get("/{shipment_id}/download-all")
@router.get("/{shipment_id}/all-documents")
def download_merged_documents(
    shipment_id: int,
    request: Request,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Combine and stream all available shipment documents (Label, Performa Invoice, AWB, KYC) as a single multi-page PDF."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()

    # The pack embeds the customer's KYC document. Guests (booking-number access) get everything else.
    include_kyc = _may_read_shipment_kyc(current_user, shipment)
    if check_shipment_has_kyc(shipment, db=db):
        log_kyc_access(db, request, actor=current_user, outcome="allowed" if include_kyc else "denied",
                       reason="authorised" if include_kyc else "kyc_omitted_from_pack", via="shipment_pack",
                       owner_user_id=shipment.customer_id, owner_tenant_id=shipment.tenant_id)
    try:
        pdf_bytes = generate_merged_shipment_pdf(shipment, db, branding=branding, include_kyc=include_kyc)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error(f"Failed to generate merged documents for shipment {shipment_id}: {exc}", exc_info=True)
        raise HTTPException(status_code=400, detail=f"Failed to generate merged documents: {str(exc)}")

    filename = f"Complete_Shipment_Pack_{shipment.awb_number or shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/documents/available")
def get_document_availability(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Return availability status flags for each document type associated with a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    has_awb = bool(shipment.awb_number or shipment.carrier_awb or shipment.booking_number)
    has_kyc = check_shipment_has_kyc(shipment, db=db)
    return {
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "awb_number": shipment.awb_number or shipment.booking_number,
        "has_awb": has_awb,
        "has_label": has_awb,
        "has_invoice": True,
        "has_proforma": True,
        "has_kyc": has_kyc,
    }


# --- Shipment Compliance Documents ---

@router.get("/{shipment_id}/documents", response_model=List[ShipmentDocOut])
def list_shipment_documents(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all export & compliance documents uploaded for a specific shipment."""
    _get_shipment(shipment_id, current_user, db)
    return db.query(ShipmentDocument).filter(ShipmentDocument.shipment_id == shipment_id).order_by(ShipmentDocument.created_at.asc()).all()


@router.post("/{shipment_id}/documents/upload", response_model=ShipmentDocOut, status_code=201)
def upload_shipment_document(
    shipment_id: int,
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    is_mandatory: bool = Form(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a compliance / export document for a shipment (multipart/form-data)."""
    shipment = _get_shipment(shipment_id, current_user, db)
    doc_title = title or doc_type.replace("_", " ").title()

    stored = get_storage().save(file, "shipments/{0}".format(shipment.id))

    doc = ShipmentDocument(
        shipment_id=shipment.id,
        user_id=current_user.id,
        doc_type=doc_type,
        title=doc_title,
        file_url=stored.url,
        file_name=stored.file_name,
        storage_path=stored.storage_path,
        mime_type=stored.content_type,
        size_bytes=stored.size_bytes,
        checksum=stored.checksum,
        is_mandatory=is_mandatory,
        status="pending",
    )
    db.add(doc)

    notif = Notification(
        user_id=current_user.id,
        title="Document Uploaded",
        message=f"{doc_title} uploaded for shipment {shipment.booking_number}. Pending compliance review.",
        type="compliance",
        reference_id=shipment.booking_number,
    )
    db.add(notif)

    db.commit()
    db.refresh(doc)
    return doc


@router.patch("/documents/{doc_id}/review", response_model=ShipmentDocOut)
def review_shipment_document(
    doc_id: int,
    body: ShipmentDocReview,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "operations", "admin")),
):
    """Admin: approve or reject a shipment compliance document."""
    doc = db.query(ShipmentDocument).filter(ShipmentDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if body.status not in ("verified", "approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'verified', 'approved', or 'rejected'")

    doc.status = "verified" if body.status in ("verified", "approved") else "rejected"
    doc.rejection_reason = body.rejection_reason
    doc.reviewed_by_id = current_user.id
    doc.reviewed_at = datetime.datetime.utcnow()
    doc.updated_at = doc.reviewed_at

    audit_service.record(
        db, action="shipment_document.review", actor=current_user,
        entity_type="shipment_document", entity_id=doc.id,
        new_value={"status": doc.status, "rejection_reason": doc.rejection_reason},
        reason=doc.rejection_reason,
    )

    notif = Notification(
        user_id=doc.user_id,
        title=f"Document {doc.status.title()}",
        message=f"Your document '{doc.title}' has been {doc.status}." + (f" Reason: {doc.rejection_reason}" if doc.rejection_reason else ""),
        type="compliance",
        reference_id=str(doc.shipment_id),
    )
    db.add(notif)
    db.commit()
    db.refresh(doc)
    return doc


# --- Operational Evidence Photos ---

@router.post("/{shipment_id}/photos/scale")
def upload_scale_photo(
    shipment_id: int,
    file: UploadFile = File(...),
    scale_weight: Optional[float] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "operations", "pickup_executive", "driver", "admin")),
):
    """Upload weight-scale evidence photo captured by rider or hub operator."""
    shipment = _get_shipment(shipment_id, current_user, db)
    stored = get_storage().save(file, f"shipments/{shipment.id}/photos")
    shipment.scale_photo_url = stored.url
    if scale_weight is not None and scale_weight > 0:
        shipment.verified_scale_weight = scale_weight
        booked_w = shipment.chargeable_weight or shipment.actual_weight or 1.0
        shipment.weight_mismatch_pct = round(abs(scale_weight - booked_w) / booked_w * 100.0, 2)
    db.commit()
    db.refresh(shipment)
    return {
        "success": True,
        "shipment_id": shipment.id,
        "scale_photo_url": stored.url,
        "verified_scale_weight": shipment.verified_scale_weight,
        "weight_mismatch_pct": shipment.weight_mismatch_pct,
    }


@router.post("/{shipment_id}/photos/package")
def upload_package_photo(
    shipment_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "operations", "pickup_executive", "driver", "admin")),
):
    """Upload box/package condition photo captured by rider or hub operator."""
    shipment = _get_shipment(shipment_id, current_user, db)
    stored = get_storage().save(file, f"shipments/{shipment.id}/photos")
    shipment.package_photo_url = stored.url
    db.commit()
    db.refresh(shipment)
    return {
        "success": True,
        "shipment_id": shipment.id,
        "package_photo_url": stored.url,
    }


@router.post("/{shipment_id}/photos/handover")
def upload_handover_photo(
    shipment_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "operations", "pickup_executive", "driver", "admin", "hub_manager", "hub_staff")),
):
    """Upload parcel handover / inward condition photo captured during hub receipt."""
    shipment = _get_shipment(shipment_id, current_user, db)
    stored = get_storage().save(file, f"shipments/{shipment.id}/photos")
    shipment.handover_photo_url = stored.url
    db.commit()
    db.refresh(shipment)
    return {
        "success": True,
        "shipment_id": shipment.id,
        "handover_photo_url": stored.url,
    }


# --- Document OCR Verification Endpoint ---

def _run_textract_ocr(file_bytes: bytes) -> Optional[dict]:
    """Run AWS Textract text detection and extract key identity/invoice fields."""
    if not (settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY and settings.AWS_REGION):
        return None
    try:
        import boto3
        import re

        client = boto3.client(
            "textract",
            region_name=settings.AWS_REGION,
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
        )
        resp = client.detect_document_text(Document={"Bytes": file_bytes})
        blocks = resp.get("Blocks", [])
        lines = [b.get("Text", "").strip() for b in blocks if b.get("BlockType") == "LINE"]
        full_text = " \n ".join(lines)

        # Detect Document Number (PAN, Passport, Aadhaar, GSTIN, Invoice)
        doc_number = None
        pan_match = re.search(r"\b([A-Z]{5}[0-9]{4}[A-Z])\b", full_text)
        if pan_match:
            doc_number = pan_match.group(1)
        else:
            aadhaar_match = re.search(r"\b(\d{4}\s?\d{4}\s?\d{4})\b", full_text)
            if aadhaar_match:
                doc_number = aadhaar_match.group(1)
            else:
                inv_match = re.search(r"(?:invoice|bill|inv|doc|licence|license)\s*(?:no|number|#)?\s*[:#-]\s*([A-Za-z0-9\-_/]+)", full_text, re.IGNORECASE)
                if inv_match:
                    doc_number = inv_match.group(1)

        # Detect Amount / Declared Value
        declared_value = None
        amt_match = re.search(r"(?:total|amount|value|subtotal|declared value|rs\.?|inr|\$)\s*[:\s-]*([0-9,]+(?:\.[0-9]{2})?)", full_text, re.IGNORECASE)
        if amt_match:
            try:
                declared_value = float(amt_match.group(1).replace(",", ""))
            except ValueError:
                pass

        # Detect Address (look for lines containing 6-digit pincode)
        address = None
        for line in lines:
            if re.search(r"\b[1-9][0-9]{5}\b", line):
                address = line
                break

        return {
            "document_number": doc_number,
            "declared_value": declared_value,
            "address": address,
            "raw_lines": lines[:15],
        }
    except Exception as exc:
        logger.warning("AWS Textract document OCR warning: %s", exc)
        return None


@router.post("/ocr/process")
def process_document_ocr(
    file: UploadFile = File(...),
    doc_type: str = Form("invoice"),
    current_user: User = Depends(get_current_user),
):
    """
    Process OCR on uploaded KYC / Invoice / Customs document using AWS Textract.
    """
    try:
        file_bytes = file.file.read()
        file.file.seek(0)
    except Exception:
        file_bytes = b""

    stored = get_storage().save(file, "ocr_temp")
    ocr_result = _run_textract_ocr(file_bytes) if file_bytes else None

    if ocr_result:
        return {
            "status": "SUCCESS",
            "is_live": True,
            "badge": "GREEN_VERIFIED",
            "file_url": stored.url,
            "file_name": stored.file_name,
            "mime_type": stored.content_type,
            "message": "AWS Textract OCR: Document processed and fields extracted.",
            "extracted_fields": {
                "document_type": doc_type,
                "document_number": ocr_result.get("document_number"),
                "name": current_user.full_name or "",
                "address": ocr_result.get("address"),
                "declared_value": ocr_result.get("declared_value"),
                "raw_lines": ocr_result.get("raw_lines", []),
            },
        }

    return {
        "status": "OCR_EXTERNAL_CREDENTIAL_REQUIRED" if not settings.AWS_ACCESS_KEY_ID else "OCR_PARSE_FAILED",
        "is_live": False,
        "badge": "YELLOW_CREDENTIAL_REQUIRED",
        "file_url": stored.url,
        "file_name": stored.file_name,
        "mime_type": stored.content_type,
        "message": "OCR Engine: Showing template fields for manual confirmation.",
        "extracted_fields": {
            "document_type": doc_type,
            "document_number": None,
            "name": current_user.full_name or "",
            "address": None,
            "declared_value": None,
        },
    }
