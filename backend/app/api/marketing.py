"""Marketing — admin workspace REST API: persisted consent/opt-out, campaign
drafts, approval, audience previews, sending, and delivery outcomes.

Consent opt-in/opt-out is reachable by ANY authenticated user (not just
staff) for THEIR OWN identifier — self-service, since a customer withdrawing
their own marketing consent must not require staff involvement. Staff in
`MARKETING_STAFF_ROLES` may additionally act on an explicit identifier
(recording consent captured elsewhere, e.g. a signup checkbox or a phone
call), always tenant-scoped to their own tenant.

Campaign drafting/listing is staff-only (`MARKETING_STAFF_ROLES`); approving,
cancelling, and sending are gated to the narrower `MARKETING_APPROVE_ROLES` —
see `app.services.marketing_campaign_service` for why.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, require_role
from app.core.tenant import get_current_tenant_id
from app.models.user import User
from app.schemas.marketing import (
    CampaignCreateIn,
    CampaignOut,
    CampaignPreviewOut,
    CampaignRecipientOut,
    CampaignSendResultOut,
    ConsentOptInIn,
    ConsentOptOutIn,
    MarketingConsentOut,
)
from app.services import marketing_campaign_service, marketing_consent_service
from app.services.marketing_campaign_service import (
    MARKETING_APPROVE_ROLES,
    MARKETING_STAFF_ROLES,
    MarketingCampaignError,
)

router = APIRouter(prefix="/marketing", tags=["marketing"])

_ERROR_STATUS = {
    "not_found": 404,
    "stale_state": 409,
    "invalid_input": 400,
    "duplicate_campaign": 409,
    "forbidden": 403,
}


def _raise(e: MarketingCampaignError):
    raise HTTPException(status_code=_ERROR_STATUS.get(e.code, 400), detail=e.message)


# --- Consent -----------------------------------------------------------

@router.post("/consents/opt-in", response_model=MarketingConsentOut)
def opt_in(
    body: ConsentOptInIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    is_staff = current_user.role in MARKETING_STAFF_ROLES
    if is_staff:
        if not body.identifier:
            raise HTTPException(status_code=400, detail="Staff must supply an identifier.")
        identifier = body.identifier
        source = "staff_manual_entry"
        user_id = None
    else:
        identifier = current_user.email if body.channel == "email" else current_user.phone
        if not identifier:
            raise HTTPException(status_code=400, detail=f"No {body.channel} on file for your account.")
        source = "customer_self_service"
        user_id = current_user.id

    try:
        return marketing_consent_service.record_opt_in(
            db, tenant_id=tenant_id, channel=body.channel, identifier=identifier,
            source=source, user_id=user_id, lead_id=body.lead_id, actor=current_user, reason=body.reason,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/consents/opt-out", response_model=MarketingConsentOut)
def opt_out(
    body: ConsentOptOutIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_current_tenant_id),
):
    is_staff = current_user.role in MARKETING_STAFF_ROLES
    if is_staff:
        if not body.identifier:
            raise HTTPException(status_code=400, detail="Staff must supply an identifier.")
        identifier = body.identifier
        source = "staff_manual_entry"
        user_id = None
    else:
        identifier = current_user.email if body.channel == "email" else current_user.phone
        if not identifier:
            raise HTTPException(status_code=400, detail=f"No {body.channel} on file for your account.")
        source = "customer_self_service"
        user_id = current_user.id

    try:
        return marketing_consent_service.record_opt_out(
            db, tenant_id=tenant_id, channel=body.channel, identifier=identifier,
            source=source, user_id=user_id, lead_id=body.lead_id, actor=current_user, reason=body.reason,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/consents", response_model=List[MarketingConsentOut])
def list_consents_endpoint(
    channel: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    return marketing_consent_service.list_consents(
        db, tenant_id=tenant_id, channel=channel, status=status, limit=limit, offset=offset,
    )


# --- Campaigns -----------------------------------------------------------

@router.post("/campaigns", response_model=CampaignOut)
def create_campaign(
    body: CampaignCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    try:
        return marketing_campaign_service.create_draft(
            db, tenant_id=tenant_id, actor=current_user, name=body.name, channel=body.channel,
            body_template=body.body_template, audience_type=body.audience_type,
            rfm_segments=body.rfm_segments, pipeline_stages=body.pipeline_stages,
            min_lead_score=body.min_lead_score, subject=body.subject,
            discount_code=body.discount_code, scheduled_at=body.scheduled_at,
        )
    except MarketingCampaignError as e:
        _raise(e)


@router.get("/campaigns", response_model=List[CampaignOut])
def list_campaigns_endpoint(
    status: Optional[str] = Query(None),
    channel: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    return marketing_campaign_service.list_campaigns(
        db, tenant_id=tenant_id, status=status, channel=channel, limit=limit, offset=offset,
    )


@router.get("/campaigns/{campaign_id}", response_model=CampaignOut)
def get_campaign_endpoint(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    campaign = marketing_campaign_service.get_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id)
    if campaign is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    return campaign


@router.get("/campaigns/{campaign_id}/preview", response_model=CampaignPreviewOut)
def preview_campaign_endpoint(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    try:
        return marketing_campaign_service.preview_audience(db, tenant_id=tenant_id, campaign_id=campaign_id)
    except MarketingCampaignError as e:
        _raise(e)


@router.post("/campaigns/{campaign_id}/approve", response_model=CampaignOut)
def approve_campaign_endpoint(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    try:
        return marketing_campaign_service.approve_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id, actor=current_user)
    except MarketingCampaignError as e:
        _raise(e)


@router.post("/campaigns/{campaign_id}/cancel", response_model=CampaignOut)
def cancel_campaign_endpoint(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    try:
        return marketing_campaign_service.cancel_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id, actor=current_user)
    except MarketingCampaignError as e:
        _raise(e)


@router.post("/campaigns/{campaign_id}/send", response_model=CampaignSendResultOut)
def send_campaign_endpoint(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    """Processes one bounded batch immediately ("send now"). A larger
    campaign needs this called repeatedly, or is picked up automatically by
    the real scheduler (see app.core.scheduler) on its next tick."""
    try:
        return marketing_campaign_service.send_campaign_batch(db, tenant_id=tenant_id, campaign_id=campaign_id)
    except MarketingCampaignError as e:
        _raise(e)


@router.get("/campaigns/{campaign_id}/recipients", response_model=List[CampaignRecipientOut])
def list_recipients_endpoint(
    campaign_id: int,
    status: Optional[str] = Query(None),
    limit: int = Query(200, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_current_tenant_id),
):
    return marketing_campaign_service.list_recipients(
        db, tenant_id=tenant_id, campaign_id=campaign_id, status=status, limit=limit, offset=offset,
    )
