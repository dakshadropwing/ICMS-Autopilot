"""Proof of Delivery and Non-Delivery Report.

project-details.pdf 5.8 (POD):
    "Delivery completion must capture: Delivery Date, Delivery Time, Receiver
     Name, Receiver Mobile, OTP, Signature, Photo, GPS where permitted,
     Delivery Staff/Vendor, Remarks."

project-details.pdf 5.7 (NDR):
    "NDR fields: NDR ID, Shipment ID, AWB, Vendor, Attempt Number, Reason,
     Location, Date, Time, Remarks."

The reason and action lists below are taken verbatim from the specification.
Note that the `uniex_impl_v1` plan draft lists a DIFFERENT eight reasons - it
drops "Customs Issue" and adds "Customer Requested Reschedule". The
specification's list is authoritative and is what is implemented here.
"""
import datetime
import enum

from sqlalchemy import (
    Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class NdrReason(str, enum.Enum):
    """The eight reasons named in spec 5.7."""
    CUSTOMER_UNAVAILABLE = "customer_unavailable"
    WRONG_ADDRESS = "wrong_address"
    PHONE_UNREACHABLE = "phone_unreachable"
    CUSTOMER_REFUSED = "customer_refused"
    PAYMENT_ISSUE = "payment_issue"
    CUSTOMS_ISSUE = "customs_issue"
    RESTRICTED_ITEM = "restricted_item"
    OTHER = "other"


class NdrAction(str, enum.Enum):
    """The six actions named in spec 5.7."""
    RETRY_DELIVERY = "retry_delivery"
    CONTACT_CUSTOMER = "contact_customer"
    RESCHEDULE = "reschedule"
    HOLD = "hold"
    RETURN_TO_ORIGIN = "return_to_origin"
    ESCALATE = "escalate"


class ProofOfDelivery(Base):
    __tablename__ = "proof_of_deliveries"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"),
                         unique=True, nullable=False, index=True)
    awb_number = Column(String, nullable=True, index=True)

    receiver_name = Column(String, nullable=False)
    receiver_phone = Column(String, nullable=True)
    receiver_relationship = Column(String, nullable=True)   # Self, Family, ...

    otp_code_hash = Column(String, nullable=True)
    is_otp_verified = Column(Boolean, default=False, nullable=False)

    signature_url = Column(String, nullable=True)
    photo_url = Column(String, nullable=True)

    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    # CAPTURED_GPS when coordinates were available, FALLBACK_MANUAL when the
    # device denied location. Spec 4 of the deliverables checklist flags the
    # fallback workflow as an open question; delivery is never blocked on it.
    gps_status = Column(String, default="FALLBACK_MANUAL")

    delivered_at = Column(DateTime, nullable=False,
                          default=datetime.datetime.utcnow)
    delivered_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    vendor_name = Column(String, nullable=True)
    remarks = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="pod")
    delivered_by = relationship("User", foreign_keys=[delivered_by_id])


class NonDeliveryReport(Base):
    __tablename__ = "ndr_reports"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"),
                         nullable=False, index=True)
    awb_number = Column(String, nullable=True, index=True)

    attempt_number = Column(Integer, default=1, nullable=False)
    reason = Column(String, nullable=False)
    action_taken = Column(String, nullable=False)

    location = Column(String, nullable=True)
    rider_remarks = Column(Text, nullable=True)
    vendor_name = Column(String, nullable=True)
    rescheduled_date = Column(Date, nullable=True)

    logged_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    logged_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    shipment = relationship("Shipment", back_populates="ndr_reports")
    logged_by = relationship("User", foreign_keys=[logged_by_id])
