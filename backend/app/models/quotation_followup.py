"""Real, per-followup outbound-message attempt record for the Sales &
Quotation Agent's scheduled drip follow-ups.

The existing `app.services.crm_service.trigger_quote_auto_followups` (kept
entirely untouched — see `app.services.quotation_followup_service`'s module
docstring) already creates a single `CRMFollowUp` (an internal staff task)
per quote and is already idempotent for that: it never creates a second one
while one is still "pending". This table adds the piece that was missing —
a real, provider-confirmed CUSTOMER-facing message — and its own,
independent idempotency: `followup_id` is unique, so the scheduled job, a
retry, or a run after a worker restart can never send that customer a
second real message for the same follow-up, even though it's free to
re-attempt a failed send on a later cycle if a new follow-up is ever created
for that quote.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base


class QuotationFollowupAttempt(Base):
    __tablename__ = "quotation_followup_attempts"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    quotation_id = Column(Integer, ForeignKey("crm_quotations.id"), nullable=False, index=True)
    followup_id = Column(Integer, ForeignKey("crm_followups.id"), nullable=False, unique=True, index=True)

    channel = Column(String, nullable=False)  # "email" | "whatsapp" | "none"
    identifier = Column(String, nullable=True)

    # queued-and-attempted synchronously, so only ever "sent" | "failed" |
    # "skipped_consent" — never "delivered"/"bounced" (no delivery-receipt
    # webhook exists for either provider; see communication_dispatch_service).
    status = Column(String, nullable=False)
    provider_message_id = Column(String, nullable=True)
    failure_reason = Column(Text, nullable=True)
    attempted_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
