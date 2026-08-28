"""Shipment release control.

project-details.pdf 7.1:

    Shipment release must validate:
      Payment  Weight  Destination  Carrier  Documents  No Exception
      HOLD (If Any Fail) / RELEASE

    "Shipment cannot proceed until the failed condition is resolved or an
     authorized override is approved. Overrides must require: Reason,
     Authorized User, Date, Time, Audit Log."

The six conditions are stored rather than computed on the fly so that a
release decision is a matter of record, and so an override is attributable.
"""
import datetime

from sqlalchemy import (
    Boolean, Column, DateTime, ForeignKey, Integer, String, Text,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class ReleaseGate(Base):
    __tablename__ = "release_gates"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"),
                         unique=True, nullable=False, index=True)

    is_payment_verified = Column(Boolean, default=False, nullable=False)
    is_weight_verified = Column(Boolean, default=False, nullable=False)
    is_destination_valid = Column(Boolean, default=False, nullable=False)
    is_carrier_assigned = Column(Boolean, default=False, nullable=False)
    is_documents_verified = Column(Boolean, default=False, nullable=False)
    is_no_exception_hold = Column(Boolean, default=True, nullable=False)

    # Why each failing condition failed, for the operations console.
    failure_notes = Column(Text, nullable=True)

    # --- Authorised override (spec 7.1) ---------------------------------
    is_overridden = Column(Boolean, default=False, nullable=False)
    override_reason = Column(Text, nullable=True)
    overridden_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    overridden_at = Column(DateTime, nullable=True)

    released_at = Column(DateTime, nullable=True)
    evaluated_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow,
                        onupdate=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="release_gate")
    overridden_by = relationship("User", foreign_keys=[overridden_by_id])

    @property
    def conditions_met(self) -> bool:
        return all((
            self.is_payment_verified,
            self.is_weight_verified,
            self.is_destination_valid,
            self.is_carrier_assigned,
            self.is_documents_verified,
            self.is_no_exception_hold,
        ))

    @property
    def is_ready_for_release(self) -> bool:
        """All six pass, or an authorised override is on record."""
        return self.conditions_met or bool(self.is_overridden)
