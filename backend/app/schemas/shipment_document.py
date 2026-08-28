import datetime
from typing import Optional
from pydantic import BaseModel


class ShipmentDocumentCreate(BaseModel):
    doc_type: str       # passport, aadhaar, commercial_invoice, packing_list, prescription, etc.
    title: Optional[str] = None
    file_url: str
    file_name: Optional[str] = None
    is_mandatory: bool = False


class ShipmentDocumentReview(BaseModel):
    status: str         # verified, rejected, pending
    rejection_reason: Optional[str] = None


class ShipmentDocumentOut(BaseModel):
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
    updated_at: datetime.datetime

    model_config = {"from_attributes": True}
