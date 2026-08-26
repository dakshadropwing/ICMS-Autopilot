"""
Document download endpoints — AWB label and commercial invoice PDFs.

GET /api/shipments/{id}/awb      — stream AWB label PDF
GET /api/shipments/{id}/invoice  — stream invoice PDF
"""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.shipment import Shipment
from app.models.user import User
from app.services.document_service import generate_awb_pdf, generate_invoice_pdf

router = APIRouter(prefix="/shipments", tags=["documents"])


def _get_shipment(shipment_id: int, user: User, db: Session) -> Shipment:
    """Return shipment if it belongs to the user, or raise 404."""
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    # Customers can only download their own; staff can download any
    if user.role == "customer" and shipment.customer_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorised")
    return shipment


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
