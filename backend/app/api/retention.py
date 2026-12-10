"""Customer Retention — admin workspace REST API: real, persisted inactivity
assessments, authorized threshold settings, and the campaign handoff.

Listing/settings-read is staff (`RETENTION_STAFF_ROLES`, matching Marketing's
own drafting tier); changing the detection threshold is narrower
(`RETENTION_SETTINGS_ROLES` — admin/superadmin only); the campaign handoff
requires `MARKETING_STAFF_ROLES` (it calls `marketing_campaign_service.create_draft`
directly, so it is gated exactly like creating any other campaign draft).
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_tenant_id, require_role
from app.models.user import User
from app.schemas.marketing import CampaignOut
from app.schemas.retention import (
    RetentionAssessmentOut,
    RetentionScanResultOut,
    RetentionSettingsIn,
    RetentionSettingsOut,
)
from app.services import retention_service
from app.services.retention_service import (
    DEFAULT_INACTIVITY_THRESHOLD_DAYS,
    RETENTION_SETTINGS_ROLES,
    RETENTION_STAFF_ROLES,
    RetentionServiceError,
)
from app.services.marketing_campaign_service import MARKETING_STAFF_ROLES

router = APIRouter(prefix="/retention", tags=["retention"])

_ERROR_STATUS = {
    "not_found": 404,
    "forbidden": 403,
    "invalid_input": 400,
    "no_consent": 409,
    "duplicate_campaign": 409,
}


def _raise(e: RetentionServiceError):
    raise HTTPException(status_code=_ERROR_STATUS.get(e.code, 400), detail=e.message)


@router.get("/assessments", response_model=List[RetentionAssessmentOut])
def list_assessments_endpoint(
    risk_level: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    notable_only: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*RETENTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return retention_service.list_assessments(
        db, tenant_id=tenant_id, risk_level=risk_level, action=action,
        notable_only=notable_only, limit=limit, offset=offset,
    )


@router.get("/assessments/{assessment_id}", response_model=RetentionAssessmentOut)
def get_assessment_endpoint(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*RETENTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    assessment = retention_service.get_assessment(db, tenant_id=tenant_id, assessment_id=assessment_id)
    if assessment is None:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    return assessment


@router.post("/assessments/{assessment_id}/handoff", response_model=CampaignOut)
def handoff_assessment_endpoint(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return retention_service.handoff_to_campaign_draft(
            db, tenant_id=tenant_id, assessment_id=assessment_id, actor=current_user,
        )
    except RetentionServiceError as e:
        _raise(e)


@router.get("/settings", response_model=RetentionSettingsOut)
def get_settings_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*RETENTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    threshold = retention_service.get_inactivity_threshold_days(db, tenant_id)
    return RetentionSettingsOut(
        tenant_id=tenant_id, inactivity_threshold_days=threshold,
        is_override=threshold != DEFAULT_INACTIVITY_THRESHOLD_DAYS,
    )


@router.patch("/settings", response_model=RetentionSettingsOut)
def update_settings_endpoint(
    body: RetentionSettingsIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*RETENTION_SETTINGS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        retention_service.set_inactivity_threshold_days(
            db, tenant_id=tenant_id, days=body.inactivity_threshold_days, actor=current_user,
        )
    except RetentionServiceError as e:
        _raise(e)
    threshold = retention_service.get_inactivity_threshold_days(db, tenant_id)
    return RetentionSettingsOut(
        tenant_id=tenant_id, inactivity_threshold_days=threshold,
        is_override=threshold != DEFAULT_INACTIVITY_THRESHOLD_DAYS,
    )


@router.post("/scan", response_model=RetentionScanResultOut)
def run_scan_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*RETENTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Runs one scan immediately ("run now"). The real production scheduler
    (see app.core.scheduler) also runs this automatically every 24 hours for
    every tenant — this endpoint is for an on-demand refresh, not a second
    scheduling mechanism."""
    return retention_service.run_daily_retention_scan(db, tenant_id=tenant_id)
