"""Persistent, tenant-scoped marketing consent and opt-out.

Replaces the in-memory `OPTED_OUT_IDENTIFIERS` set and
`LAST_PROMOTIONAL_DISPATCH` dict in `app.ai.tools.communication_tools` — both
were process-local module globals, lost on every restart and never shared
across worker processes, which is exactly the gap the Marketing Agent task
calls out. See `app.services.marketing_consent_service` for the real,
fail-closed read/write API — this model is never queried or written to
directly outside that service.

Deliberately separate from `app.models.legal_consent.UserPolicyConsent`
(Privacy Policy / Terms of Service acceptance): accepting the privacy policy
is not marketing consent, and neither table is ever consulted for, or
written by, the other's flow.

One row per (tenant_id, channel, identifier) representing the CURRENT
consent state; it is updated in place on every opt-in/opt-out rather than
appended, and every state change is separately recorded via the existing
`app.services.audit_service` (action `marketing_consent.opted_in` /
`marketing_consent.opted_out`) — this table is not a second audit log.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.base_class import Base


class MarketingConsent(Base):
    __tablename__ = "marketing_consents"
    __table_args__ = (
        UniqueConstraint("tenant_id", "channel", "identifier", name="uq_marketing_consent_tenant_channel_identifier"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)

    channel = Column(String, nullable=False, index=True)  # "email" | "whatsapp"
    identifier = Column(String, nullable=False, index=True)  # normalized email or E.164 phone

    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)

    status = Column(String, nullable=False, index=True)  # "opted_in" | "opted_out"
    source = Column(String, nullable=False)  # e.g. signup_checkbox, customer_portal, staff_manual_entry, booking_flow

    consented_at = Column(DateTime, nullable=True)
    withdrawn_at = Column(DateTime, nullable=True)
    withdrawal_reason = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])
    lead = relationship("CRMLead", foreign_keys=[lead_id])
