"""Operational Exceptions — admin workspace REST API.

Plain CRUD-ish endpoints over the real, persisted `Exception_` lifecycle
(`app/models/cash.py::Exception_`), backing the admin "Exceptions" workspace.
Every mutation goes through `app.services.exception_service` — the SAME
implementation the QA/Exception Agent's tools call
(`app/ai/tools/exception_tools.py`) — never a parallel one, so the admin UI
and the conversational agent can never disagree about what happened.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_tenant_id, require_role
from app.models.user import User
from app.schemas.exceptions import (
    ExceptionAssignIn,
    ExceptionEscalateIn,
    ExceptionOut,
    ExceptionResolveIn,
    ExceptionResolveOut,
)
from app.services import exception_service
from app.services.exception_service import EXCEPTION_STAFF_ROLES, ExceptionServiceError

router = APIRouter(prefix="/exceptions", tags=["exceptions"])

_ERROR_STATUS = {
    "not_found": 404,
    "stale_state": 409,
    "invalid_input": 400,
    "invalid_assignee": 400,
    "invalid_escalation_target": 400,
    "approval_required": 403,
    "forbidden": 403,
}


def _raise(e: ExceptionServiceError):
    raise HTTPException(status_code=_ERROR_STATUS.get(e.code, 400), detail=e.message)


@router.get("", response_model=List[ExceptionOut])
def list_exceptions_endpoint(
    status: Optional[str] = Query(None, description="open | resolved"),
    severity: Optional[str] = Query(None, description="low | medium | high | critical"),
    exception_type: Optional[str] = Query(None),
    assigned_to_id: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*EXCEPTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return exception_service.list_exceptions(
        db, tenant_id=tenant_id, status=status, severity=severity,
        exception_type=exception_type, assigned_to_id=assigned_to_id,
        limit=limit, offset=offset,
    )


@router.get("/{exception_id}", response_model=ExceptionOut)
def get_exception_endpoint(
    exception_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*EXCEPTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    exc = exception_service.get_exception(db, tenant_id=tenant_id, exception_id=exception_id)
    if exc is None:
        raise HTTPException(status_code=404, detail="Exception not found.")
    return exc


@router.post("/{exception_id}/assign", response_model=ExceptionOut)
def assign_exception_endpoint(
    exception_id: int,
    body: ExceptionAssignIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*EXCEPTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return exception_service.assign_exception(
            db, tenant_id=tenant_id, exception_id=exception_id,
            assignee_reference=body.assignee_reference, actor=current_user,
        )
    except ExceptionServiceError as e:
        _raise(e)


@router.post("/{exception_id}/escalate", response_model=ExceptionOut)
def escalate_exception_endpoint(
    exception_id: int,
    body: ExceptionEscalateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*EXCEPTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return exception_service.escalate_exception(
            db, tenant_id=tenant_id, exception_id=exception_id,
            escalate_to_reference=body.escalate_to_reference, reason=body.reason, actor=current_user,
        )
    except ExceptionServiceError as e:
        _raise(e)


@router.post("/{exception_id}/resolve", response_model=ExceptionResolveOut)
def resolve_exception_endpoint(
    exception_id: int,
    body: ExceptionResolveIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*EXCEPTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        result = exception_service.resolve_exception(
            db, tenant_id=tenant_id, exception_id=exception_id,
            resolution_note=body.resolution_note, actor=current_user,
        )
    except ExceptionServiceError as e:
        _raise(e)
        return  # unreachable, keeps type-checkers happy
    gate = result["release_gate"]
    return ExceptionResolveOut(
        exception=result["exception"],
        already_resolved=result["already_resolved"],
        release_gate_ready=gate.is_ready_for_release if gate is not None else None,
    )
