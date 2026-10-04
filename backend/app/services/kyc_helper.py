from sqlalchemy.orm import Session
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment

def is_shipment_kyc_completed(db: Session, shipment: Shipment) -> bool:
    """Check if the customer who booked the shipment has an approved KYC document."""
    if not shipment.customer_id:
        return False
    approved = db.query(KYCDocument).filter(
        KYCDocument.user_id == shipment.customer_id,
        KYCDocument.status == "approved",
        KYCDocument.is_superseded.is_(False),
    ).first()
    return approved is not None
