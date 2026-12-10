"""Superadmin AI Kill-Switch & Pilot Guardrail Control API (F-8).

Intentionally NOT gated behind `require_tenant_feature("ai_agent")` so operators can
both inspect and toggle global or per-tenant AI availability even when AI is turned OFF.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.core.feature_flags import (
    is_global_ai_enabled,
    is_tenant_allowed_for_pilot,
    parse_pilot_tenant_ids,
    set_global_ai_enabled,
)
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User
from app.services import audit_service

router = APIRouter(prefix="/ai-control", tags=["AI Control & Kill Switch"])
_require_superadmin = require_role("superadmin")


class KillSwitchUpdateIn(BaseModel):
    global_enabled: Optional[bool] = None
    tenant_id: Optional[int] = None
    tenant_enabled: Optional[bool] = None
    reason: Optional[str] = "Operator kill-switch action"


@router.get("/kill-switch")
def get_kill_switch_status(
    tenant_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_superadmin),
):
    pilot_ids = parse_pilot_tenant_ids()
    tenant_flag = None
    if tenant_id is not None:
        feat = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == tenant_id,
            TenantFeature.feature_key == "ai_agent",
        ).first()
        tenant_flag = bool(feat.is_enabled) if feat is not None else False

    return {
        "global_enabled": is_global_ai_enabled(),
        "pilot_tenant_ids": sorted(pilot_ids) if pilot_ids is not None else None,
        "tenant_id": tenant_id,
        "tenant_ai_enabled": tenant_flag,
        "tenant_pilot_allowed": is_tenant_allowed_for_pilot(tenant_id) if tenant_id is not None else None,
    }


@router.post("/kill-switch")
def update_kill_switch(
    req: KillSwitchUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_superadmin),
):
    ip = request.client.host if request.client else None
    changes = {}

    if req.global_enabled is not None:
        state = set_global_ai_enabled(bool(req.global_enabled))
        changes["global_enabled"] = state

    if req.tenant_id is not None and req.tenant_enabled is not None:
        tenant = db.query(Tenant).filter(Tenant.id == req.tenant_id).first()
        if not tenant:
            raise HTTPException(status_code=404, detail=f"Tenant {req.tenant_id} not found")
        feat = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == req.tenant_id,
            TenantFeature.feature_key == "ai_agent",
        ).first()
        if feat is None:
            feat = TenantFeature(
                tenant_id=req.tenant_id,
                feature_key="ai_agent",
                is_enabled=bool(req.tenant_enabled),
            )
            db.add(feat)
        else:
            feat.is_enabled = bool(req.tenant_enabled)
        changes["tenant_id"] = req.tenant_id
        changes["tenant_enabled"] = bool(req.tenant_enabled)

    audit_service.record(
        db,
        action="ai.kill_switch_updated",
        actor=current_user,
        entity_type="ai_control",
        entity_id=str(req.tenant_id or "global"),
        new_value=changes,
        reason=req.reason or "Operator kill-switch action",
        tenant_id=req.tenant_id or current_user.tenant_id,
        ip_address=ip,
    )
    db.commit()

    return {
        "global_enabled": is_global_ai_enabled(),
        "changes": changes,
    }
