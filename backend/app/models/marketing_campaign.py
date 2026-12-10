"""Marketing campaigns — persisted drafts, authorized approval, and real
per-recipient delivery-attempt records.

Built entirely on existing, real data: the audience is drawn from persisted
`User` (role=customer) / `CRMLead` rows via
`app.services.marketing_segment_service`, copy is reviewed by a human before
`MarketingCampaign.status` ever leaves "draft", and every actual send goes
through `app.services.marketing_campaign_service.send_campaign_batch`, which
re-verifies `app.services.marketing_consent_service.check_consent`
immediately before each individual send — never trusting the audience
snapshot taken at approval time.

`MarketingCampaignRecipient.status` is deliberately narrow: this codebase has
no delivery-receipt webhook for either real provider used here (Twilio
WhatsApp, SMTP email), so "delivered" and "bounced" are never set — only
what the synchronous provider call itself actually confirms ("sent") or
fails to ("failed"), plus "skipped_consent" when consent could not be
re-verified at send time. Reporting "delivered" without a real signal would
violate the "do not simulate successful delivery" requirement this track has
followed since the Vendor and Accounts agents' own honesty findings.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.base_class import Base


class MarketingCampaign(Base):
    __tablename__ = "marketing_campaigns"
    __table_args__ = (
        UniqueConstraint("tenant_id", "name", "channel", name="uq_marketing_campaign_tenant_name_channel"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)

    name = Column(String, nullable=False)
    channel = Column(String, nullable=False)  # "email" | "whatsapp"
    # JSON-encoded audience criteria (audience_type, rfm_segments,
    # pipeline_stages, min_lead_score) — stored so a later audit can see
    # exactly what segment was targeted, not just the resulting recipients.
    segment_filter = Column(Text, nullable=False)
    subject = Column(String, nullable=True)  # email only
    body_template = Column(Text, nullable=False)
    discount_code = Column(String, nullable=True)

    # draft -> approved -> sending -> completed ; draft/approved -> cancelled
    status = Column(String, nullable=False, default="draft", index=True)

    scheduled_at = Column(DateTime, nullable=True)

    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    sent_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)

    total_recipients = Column(Integer, nullable=False, default=0)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    created_by = relationship("User", foreign_keys=[created_by_id])
    approved_by = relationship("User", foreign_keys=[approved_by_id])
    recipients = relationship(
        "MarketingCampaignRecipient", back_populates="campaign", cascade="all, delete-orphan",
    )


class MarketingCampaignRecipient(Base):
    __tablename__ = "marketing_campaign_recipients"
    __table_args__ = (
        UniqueConstraint(
            "campaign_id", "identifier", name="uq_marketing_campaign_recipient_campaign_identifier",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(Integer, ForeignKey("marketing_campaigns.id"), nullable=False, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True)
    identifier = Column(String, nullable=False)  # normalized email or E.164 phone actually targeted
    display_name = Column(String, nullable=True)

    # queued -> sent | failed | skipped_consent ; delivered/bounced are
    # supported values never set today — see module docstring.
    status = Column(String, nullable=False, default="queued", index=True)
    provider_message_id = Column(String, nullable=True)
    failure_reason = Column(Text, nullable=True)
    attempted_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    campaign = relationship("MarketingCampaign", back_populates="recipients")
    user = relationship("User", foreign_keys=[user_id])
    lead = relationship("CRMLead", foreign_keys=[lead_id])
