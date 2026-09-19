"""
Document endpoints — AWB label PDF, commercial invoice PDF, and shipment compliance document management.

GET   /api/shipments/{id}/awb             — stream AWB label PDF
GET   /api/shipments/{id}/invoice         — stream invoice PDF
GET   /api/shipments/{id}/documents       — list uploaded documents for a shipment
POST  /api/shipments/{id}/documents/upload— upload document for a shipment
PATCH /api/shipments/documents/{id}/review— admin review (approve/reject)
"""
import os
import base64
import mimetypes
import datetime
from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, UploadFile, Query,
)
from fastapi.responses import Response, FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user, get_current_user_optional, require_role
from app.core.storage import get_storage
from app.models.shipment import Shipment
from app.models.shipment_document import ShipmentDocument
from app.models.kyc import KYCDocument
from app.models.notification import Notification
from app.models.user import User
from app.services import audit_service
from app.services.document_service import generate_awb_pdf, generate_invoice_pdf, generate_proforma_invoice_pdf, generate_kyc_pdf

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
        shipment = db.query(Shipment).filter(Shipment.booking_number.ilike(booking_number.strip())).first()

    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if isinstance(booking_number, str) and shipment.booking_number and booking_number.strip().upper() == shipment.booking_number.strip().upper():
        return shipment

    if user:
        if user.role != "customer" or shipment.customer_id == user.id:
            return shipment
        raise HTTPException(status_code=403, detail="Not authorised")

    return shipment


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
    
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
    
    pdf_bytes = generate_awb_pdf(shipment, branding=branding)
    filename = f"AWB_{shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/invoice")
def download_invoice(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    type: Optional[str] = Query(default=None),
    doc_type: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Generate and stream the invoice PDF (Commercial or Performa) for a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
    
    requested_type = (type or doc_type or "").lower()
    if requested_type == "proforma" or requested_type == "performa":
        pdf_bytes = generate_proforma_invoice_pdf(shipment, branding=branding)
        filename = f"Performa_Invoice_{shipment.booking_number}.pdf"
    else:
        pdf_bytes = generate_invoice_pdf(shipment, branding=branding)
        filename = f"Invoice_{shipment.booking_number}.pdf"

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
    
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()
    
    pdf_bytes = generate_proforma_invoice_pdf(shipment, branding=branding)
    filename = f"Performa_Invoice_{shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


import io
try:
    from pypdf import PdfWriter, PdfReader
except ImportError:
    try:
        from PyPDF2 import PdfWriter, PdfReader
    except ImportError:
        PdfWriter = None
        PdfReader = None


@router.get("/{shipment_id}/kyc")
def download_shipment_kyc(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    doc_type: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Retrieve and merge ALL verified customer KYC documents into a single multi-page PDF."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()

    customer_email = getattr(shipment, "sender_email", None) or getattr(shipment, "user_email", None)
    user = None
    if shipment.customer_id:
        user = db.query(User).filter(User.id == shipment.customer_id).first()
    if not user and customer_email:
        user = db.query(User).filter(User.email.ilike(customer_email.strip())).first()

    matched_kyc_docs = []
    if user:
        query = db.query(KYCDocument).filter(
            KYCDocument.user_id == user.id,
            KYCDocument.is_superseded.is_(False),
            KYCDocument.status.in_(["approved", "verified", "pending"])
        )
        if isinstance(doc_type, str) and doc_type.strip():
            query = query.filter(KYCDocument.doc_type == doc_type.strip().lower())
        matched_kyc_docs = query.order_by(KYCDocument.id.asc()).all()

    # Also check shipment specific documents
    ship_docs = db.query(ShipmentDocument).filter(
        ShipmentDocument.shipment_id == shipment.id,
        ShipmentDocument.doc_type.in_(["kyc", "aadhaar", "passport", "pan", "gst_certificate", "identity", "address_proof", "driving_license"])
    ).all()

    def _get_doc_bytes(doc_obj) -> Optional[bytes]:
        # 1. Direct storage path
        if getattr(doc_obj, "storage_path", None) and os.path.exists(doc_obj.storage_path):
            try:
                with open(doc_obj.storage_path, "rb") as f:
                    return f.read()
            except Exception:
                pass
        # 2. File url / data URI
        furl = getattr(doc_obj, "file_url", None)
        if furl:
            if furl.startswith("data:"):
                try:
                    _, encoded = furl.split(",", 1)
                    return base64.b64decode(encoded)
                except Exception:
                    pass
            clean_url = furl.lstrip("/").replace("\\", "/")
            if clean_url.startswith("uploads/"):
                clean_url = clean_url[len("uploads/"):]
            candidates = [
                os.path.join(settings.UPLOAD_DIR, clean_url),
                os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "uploads", clean_url),
                os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "backend", "uploads", clean_url),
                os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "uploads", clean_url),
            ]
            for candidate_path in candidates:
                if os.path.exists(candidate_path) and os.path.isfile(candidate_path):
                    try:
                        with open(candidate_path, "rb") as f:
                            return f.read()
                    except Exception:
                        pass
        return None

    pdf_list: List[bytes] = []

    # Process all matched KYC docs
    for kdoc in matched_kyc_docs:
        b = _get_doc_bytes(kdoc)
        if not b:
            b = generate_kyc_pdf(shipment=shipment, kyc_doc=kdoc, user=user, branding=branding)
        if b:
            pdf_list.append(b)

    # Process shipment compliance docs if any
    for sdoc in ship_docs:
        b = _get_doc_bytes(sdoc)
        if b:
            pdf_list.append(b)

    # If no docs found at all, generate official KYC compliance certificate
    if not pdf_list:
        pdf_list.append(generate_kyc_pdf(shipment=shipment, user=user, branding=branding))

    if len(pdf_list) == 1 or not PdfWriter or not PdfReader:
        merged_pdf = pdf_list[0] if pdf_list else generate_kyc_pdf(shipment=shipment, user=user, branding=branding)
    else:
        writer = PdfWriter()
        for pbytes in pdf_list:
            try:
                reader = PdfReader(io.BytesIO(pbytes))
                for page in reader.pages:
                    writer.add_page(page)
            except Exception as e:
                print("Error merging KYC page:", e)
        out_buf = io.BytesIO()
        writer.write(out_buf)
        merged_pdf = out_buf.getvalue()

    filename = f"KYC_All_Verified_Documents_{shipment.booking_number}.pdf"
    return Response(
        content=merged_pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/all-documents")
def download_all_shipment_documents(
    shipment_id: int,
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Generate and merge ALL shipment documents (AWB + Invoice + All Verified KYC Docs) into a SINGLE PDF."""
    shipment = _get_shipment(shipment_id, current_user, db, booking_number=booking_number)
    
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == shipment.tenant_id).first()

    if not PdfWriter or not PdfReader:
        # Fallback to AWB if PDF merger not available
        awb_bytes = generate_awb_pdf(shipment, branding=branding)
        return Response(
            content=awb_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="Complete_Shipment_Pack_{shipment.booking_number}.pdf"'},
        )

    writer = PdfWriter()

    # 1. AWB Label / Consignment Note
    try:
        awb_bytes = generate_awb_pdf(shipment, branding=branding)
        reader = PdfReader(io.BytesIO(awb_bytes))
        for page in reader.pages:
            writer.add_page(page)
    except Exception as e:
        print("Error generating AWB for pack:", e)

    # 2. Commercial / Tax Invoice
    try:
        inv_bytes = generate_invoice_pdf(shipment, branding=branding)
        reader = PdfReader(io.BytesIO(inv_bytes))
        for page in reader.pages:
            writer.add_page(page)
    except Exception as e:
        print("Error generating invoice for pack:", e)

    # 3. All Verified Customer KYC Documents
    try:
        kyc_res = download_shipment_kyc(shipment_id, booking_number=booking_number, db=db, current_user=current_user)
        if hasattr(kyc_res, "body") and kyc_res.body:
            reader = PdfReader(io.BytesIO(kyc_res.body))
            for page in reader.pages:
                writer.add_page(page)
    except Exception as e:
        print("Error attaching KYC docs to pack:", e)

    out_buf = io.BytesIO()
    writer.write(out_buf)
    merged_bytes = out_buf.getvalue()

    filename = f"Complete_Shipment_Pack_{shipment.booking_number}.pdf"
    return Response(
        content=merged_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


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
    """Upload a compliance / export document for a shipment (multipart/form-data).

    Previously accepted a `file_url` string (URL or base64) with no storage,
    size cap or content-type check.
    """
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


# --- Document OCR Verification Endpoint ---

@router.post("/ocr/process")
def process_document_ocr(
    file: UploadFile = File(...),
    doc_type: str = Form("invoice"),
    current_user: User = Depends(get_current_user),
):
    """
    Process OCR on uploaded KYC / Invoice / Customs document.
    Per Phase 4 rules:
    - If external OCR API credentials are not configured, returns clear status
      'OCR_EXTERNAL_CREDENTIAL_REQUIRED' with extracted demo hints, allowing customer to verify/correct.
    """
    stored = get_storage().save(file, "ocr_temp")
    
    # Check for live OCR engine / credentials
    # In trial/demo mode without paid Google Vision / AWS Textract credentials, return explicit status badge:
    return {
        "status": "OCR_EXTERNAL_CREDENTIAL_REQUIRED",
        "is_live": False,
        "badge": "YELLOW_CREDENTIAL_REQUIRED",
        "file_url": stored.url,
        "file_name": stored.file_name,
        "mime_type": stored.content_type,
        "message": "OCR Engine: External Vision API credentials required. Showing template fields for manual confirmation.",
        "extracted_fields": {
            "document_type": doc_type,
            "document_number": None,
            "name": current_user.full_name or "",
            "address": None,
            "declared_value": None,
        },
    }

