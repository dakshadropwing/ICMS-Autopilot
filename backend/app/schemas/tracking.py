"""Public tracking DTOs.

The public tracking endpoints previously returned the full `ShipmentOut` — all
45 fields, including sender and receiver name, phone, email, street address and
GPS coordinates, the declared customs value, every price, and the payment and
Razorpay order identifiers. Those endpoints are unauthenticated and booking
numbers are `ICMS-YYYYMMDD-` plus four digits, so the entire customer database
was enumerable at 10,000 guesses per day.

These schemas expose only what somebody tracking a parcel legitimately needs.
"""
from datetime import date, datetime, timezone
from typing import List, Optional

from pydantic import BaseModel, field_serializer


class PublicTrackingEvent(BaseModel):
    status: str
    title: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    timestamp: Optional[datetime] = None

    @field_serializer("timestamp", check_fields=False)
    def serialize_timestamp(self, dt_val: Optional[datetime], _info):
        if dt_val is None:
            return None
        if dt_val.tzinfo is None:
            dt_val = dt_val.replace(tzinfo=timezone.utc)
        return dt_val.isoformat()

    model_config = {"from_attributes": True}


class PublicReleaseGate(BaseModel):
    """Booleans only.

    `failure_notes` is deliberately excluded: it is operations-facing detail
    (document counts, hold reasons) and does not belong on an unauthenticated
    endpoint.
    """
    is_payment_verified: bool
    is_weight_verified: bool
    is_destination_valid: bool
    is_carrier_assigned: bool
    is_documents_verified: bool
    is_no_exception_hold: bool
    is_ready_for_release: bool


class PublicNdr(BaseModel):
    """Latest failed-delivery summary.

    Rider remarks and the precise location are omitted -- they are free text
    that routinely contains the recipient's name or address.
    """
    reason: str
    action_taken: str
    attempt_number: int
    rescheduled_date: Optional[date] = None
    logged_at: Optional[datetime] = None


class PublicTrackingOut(BaseModel):
    id: Optional[int] = None
    booking_number: str
    status: str
    customer_id: Optional[int] = None
    is_owner: Optional[bool] = None

    # Coarse route only — city and country, never street address or GPS.
    origin_city: Optional[str] = None
    origin_country: str = "India"
    destination_city: Optional[str] = None
    destination_country: Optional[str] = None
    receiver_country: Optional[str] = None

    # Recipient name is masked (e.g. "Jo** D**") so the tracker can confirm
    # they have the right parcel without the record disclosing the full name.
    receiver_name_masked: Optional[str] = None

    chargeable_weight: Optional[float] = None
    actual_weight: Optional[float] = None
    courier_name: Optional[str] = None
    estimated_days: Optional[str] = None
    awb_number: Optional[str] = None

    # Six-point release status (spec 7.1).
    release_gate: Optional[PublicReleaseGate] = None

    # Latest non-delivery attempt, if any (spec 5.7).
    ndr: Optional[PublicNdr] = None

    # Delivery confirmation. Only the fact and time of delivery, plus whether
    # a signature/photo exists -- never the receiver's name, phone or GPS fix.
    is_delivered: bool = False
    delivered_at: Optional[datetime] = None
    has_signature: bool = False
    has_photo: bool = False

    events: List[PublicTrackingEvent] = []
    tracking_events: List[PublicTrackingEvent] = []
