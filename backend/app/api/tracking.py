from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.deps import get_db
from app.schemas.shipment import ShipmentOut
from app.services.shipment_service import get_shipment_by_booking_number

router = APIRouter(prefix="/tracking", tags=["tracking"])


@router.get("/{booking_number}", response_model=ShipmentOut)
def track_shipment(booking_number: str, db: Session = Depends(get_db)):
    return get_shipment_by_booking_number(db, booking_number)
