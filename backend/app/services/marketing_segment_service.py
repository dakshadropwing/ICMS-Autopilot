"""Real, tenant-scoped audience segmentation for marketing campaigns.

Built from persisted `User` (role="customer") and `CRMLead` records only —
reuses the EXISTING `app.ai.tools.customer_tools.calculate_rfm_metrics` RFM
utility for customers rather than building a second scoring implementation,
per the Marketing Agent task's explicit instruction.

Never invents an audience from an AI model's own judgement: a human always
supplies `segment_filter` (the criteria below), and `build_audience` only
ever returns candidates that are real, persisted records matching that human-
specified filter. Consent is deliberately NOT checked here — eligibility is
re-verified immediately before each send by
`app.services.marketing_campaign_service`, never assumed at audience-build
time.
"""
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.crm import CRMLead
from app.models.user import User
from app.services.marketing_consent_service import normalize_identifier

# Imported lazily inside build_audience (not at module level): importing
# app.ai.tools.customer_tools triggers app/ai/tools/__init__.py, which
# registers app.ai.tools.marketing_tools, which imports
# app.services.marketing_campaign_service — and that module imports THIS
# one at module level, so an eager import here would be a circular import.

AUDIENCE_TYPES = ("customers", "leads")


def _identifier_for(channel: str, email: Optional[str], phone: Optional[str]) -> Optional[str]:
    """Always normalized — two real customers whose raw phone/email differ
    only in formatting (e.g. "9876543210" vs "+919876543210") must collapse
    to the SAME identifier, both for honest dedup within a campaign and so
    this matches exactly what `marketing_consent_service.check_consent`
    looks up at send time."""
    raw = email if channel == "email" else phone
    return normalize_identifier(channel, raw)


def build_audience(
    db: Session,
    *,
    tenant_id: int,
    channel: str,
    audience_type: str = "customers",
    rfm_segments: Optional[List[str]] = None,
    pipeline_stages: Optional[List[str]] = None,
    min_lead_score: Optional[int] = None,
    customer_ids: Optional[List[int]] = None,
    limit: int = 2000,
) -> List[Dict[str, Any]]:
    """`customer_ids`, when given, restricts a "customers" audience to
    exactly those real, tenant-scoped ids — used by the Retention
    workspace's "create a campaign for this flagged customer" handoff, so a
    single at-risk customer can be targeted without inventing a parallel
    send path outside this same campaign pipeline."""
    if audience_type not in AUDIENCE_TYPES:
        raise ValueError(f"Unknown audience_type '{audience_type}'. Must be one of {AUDIENCE_TYPES}.")

    results: List[Dict[str, Any]] = []

    if audience_type == "customers":
        from app.ai.tools.customer_tools import calculate_rfm_metrics
        q = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer", User.is_active.is_(True))
        if customer_ids:
            q = q.filter(User.id.in_(customer_ids))
        customers = q.limit(limit).all()
        for c in customers:
            identifier = _identifier_for(channel, c.email, c.phone)
            if not identifier:
                continue
            rfm = calculate_rfm_metrics(c.id, db=db)
            segment = (rfm.data or {}).get("segment") if rfm.success else None
            if rfm_segments and segment not in rfm_segments:
                continue
            results.append({
                "user_id": c.id, "lead_id": None, "identifier": identifier,
                "display_name": c.full_name or c.email, "segment": segment,
            })
    else:
        leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id).limit(limit).all()
        for l in leads:
            identifier = _identifier_for(channel, l.email, l.phone)
            if not identifier:
                continue
            if pipeline_stages and l.pipeline_stage not in pipeline_stages:
                continue
            if min_lead_score is not None and (l.lead_score or 0) < min_lead_score:
                continue
            results.append({
                "user_id": None, "lead_id": l.id, "identifier": identifier,
                "display_name": l.full_name, "segment": l.score_category,
            })

    return results
