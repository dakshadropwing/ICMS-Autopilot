"""
Document endpoints — AWB label PDF, commercial invoice PDF, and shipment compliance document management.

GET   /api/shipments/{id}/awb             — stream AWB label PDF
GET   /api/shipments/{id}/invoice         — stream invoice PDF
GET   /api/shipments/{id}/documents       — list uploaded documents for a shipment
POST  /api/shipments/{id}/documents/upload— upload document for a shipment
PATCH /api/shipments/documents/{id}/review— admin review (approve/reject)
"""
import datetime
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user, require_role
from app.models.shipment import Shipment
from app.models.shipment_document import ShipmentDocument
from app.models.notification import Notification
from app.models.user import User
from app.services.document_service import generate_awb_pdf, generate_invoice_pdf

router = APIRouter(prefix="/shipments", tags=["documents"])


# --- Schemas ---

class ShipmentDocUpload(BaseModel):
    doc_type: str        # passport, aadhaar, commercial_invoice, packing_list, prescription, other
    title: Optional[str] = None
    file_url: str        # URL or base64 data string
    file_name: Optional[str] = None
    is_mandatory: bool = False


class ShipmentDocOut(BaseModel):
    id: int
    shipment_id: int
    user_id: int
    doc_type: str
    title: Optional[str] = None
    file_url: str
    file_name: Optional[str] = None
    status: str
    rejection_reason: Optional[str] = None
    is_mandatory: bool
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class ShipmentDocReview(BaseModel):
    status: str          # verified | rejected
    rejection_reason: Optional[str] = None


def _get_shipment(shipment_id: int, user: User, db: Session) -> Shipment:
    """Return shipment if it belongs to the user, or raise 404."""
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if user.role == "customer" and shipment.customer_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorised")
    return shipment


# --- PDF Downloads ---

@router.get("/{shipment_id}/awb")
def download_awb(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate and stream the AWB label PDF for a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db)
    pdf_bytes = generate_awb_pdf(shipment)
    filename = f"AWB_{shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{shipment_id}/invoice")
def download_invoice(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate and stream the commercial invoice PDF for a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db)
    pdf_bytes = generate_invoice_pdf(shipment)
    filename = f"Invoice_{shipment.booking_number}.pdf"
    return Response(
        content=pdf_bytes,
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
    req: ShipmentDocUpload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a compliance / export document (invoice, passport, packing list) for a shipment."""
    shipment = _get_shipment(shipment_id, current_user, db)
    doc_title = req.title or req.doc_type.replace("_", " ").title()

    doc = ShipmentDocument(
        shipment_id=shipment.id,
        user_id=current_user.id,
        doc_type=req.doc_type,
        title=doc_title,
        file_url=req.file_url,
        file_name=req.file_name,
        is_mandatory=req.is_mandatory,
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
    current_user: User = Depends(require_role("superadmin", "operations")),
):
    """Admin: approve or reject a shipment compliance document."""
    doc = db.query(ShipmentDocument).filter(ShipmentDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if body.status not in ("verified", "approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'verified', 'approved', or 'rejected'")

    doc.status = "verified" if body.status in ("verified", "approved") else "rejected"
    doc.rejection_reason = body.rejection_reason
    doc.updated_at = datetime.datetime.utcnow()

    # Notify customer of outcome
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
