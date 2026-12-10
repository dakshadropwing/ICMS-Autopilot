"""Operational Exceptions — admin workspace REST schemas.

Mirrors the real, persisted `app.models.cash.Exception_` row shape exactly —
no fields invented here that the model doesn't have. Backs
`app/api/exceptions.py`; the AI agent's response schemas
(`QAException*` in `app/schemas/ai.py`) are separate and reuse
`app.services.exception_service` underneath, never a parallel model.
"""
import datetime
from typing import Optional

from pydantic import BaseModel, Field


class ExceptionOut(BaseModel):
    id: int
    exception_type: str
    severity: Optional[str] = None
    status: Optional[str] = None
    shipment_id: Optional[int] = None
    cash_transaction_id: Optional[int] = None
    title: str
    detail: Optional[str] = None
    resolved_by_id: Optional[int] = None
    resolved_at: Optional[datetime.datetime] = None
    resolution_note: Optional[str] = None
    assigned_to_id: Optional[int] = None
    assigned_at: Optional[datetime.datetime] = None
    escalated_to_id: Optional[int] = None
    escalated_at: Optional[datetime.datetime] = None
    escalation_reason: Optional[str] = None
    created_at: Optional[datetime.datetime] = None

    model_config = {"from_attributes": True}


class ExceptionAssignIn(BaseModel):
    assignee_reference: str = Field(..., min_length=1, description="Staff id, email, or full name.")


class ExceptionEscalateIn(BaseModel):
    escalate_to_reference: str = Field(..., min_length=1, description="Staff id, email, or full name.")
    reason: str = Field(..., min_length=1, description="Why this exception is being escalated.")


class ExceptionResolveIn(BaseModel):
    resolution_note: str = Field(..., min_length=1, description="What was done to resolve this exception.")


class ExceptionResolveOut(BaseModel):
    exception: ExceptionOut
    already_resolved: bool
    # None when the exception had no linked shipment to re-evaluate.
    release_gate_ready: Optional[bool] = None
