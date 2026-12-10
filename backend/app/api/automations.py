"""
UniEx ICMS - Automations API Router
Trigger automation workflows manually, run periodic sweeps, and test event-driven actions.
"""

from __future__ import annotations

from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.ai.automation.executor import execute_automation
from app.ai.automation.scheduler import automation_scheduler
from app.ai.automation.triggers import AutomationEventType, AutomationTrigger
from app.core.deps import get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.database import SessionLocal
from app.models.shipment import Shipment
from app.models.user import User

_require_ops = require_role("superadmin", "admin", "operations")

router = APIRouter(
    prefix="/automations",
    tags=["AI Automation Engine"],
    dependencies=[Depends(require_tenant_feature("automation_workflows"))],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class AutomationTriggerRequest(BaseModel):
    event_type: str = Field(..., description="Automation event type (e.g. 'quote_created', 'booking_created', 'ndr_delivery_failed')")
    payload: Dict[str, Any] = Field(..., description="Payload attributes required by the automation workflow")
    source: str = Field(default="api_trigger", description="Origin source of the trigger")


@router.post("/trigger", summary="Trigger an automation event")
def trigger_automation_endpoint(
    req: AutomationTriggerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_ops),
    tenant_id: int = Depends(get_tenant_id),
):
    """Dispatch an event directly into the Automation Engine (staff only)."""
    # A workflow can message customers about the referenced booking, so a booking
    # that exists must belong to the caller's tenant. An unknown one is handled
    # gracefully by the engine.
    booking_number = req.payload.get("booking_number")
    if booking_number:
        owner_tenant = db.query(Shipment.tenant_id).filter(Shipment.booking_number == str(booking_number)).scalar()
        if owner_tenant is not None and owner_tenant != tenant_id and current_user.role != "superadmin":
            raise HTTPException(status_code=403, detail="Booking belongs to another tenant.")
    try:
        event_enum = AutomationEventType(req.event_type)
    except ValueError:
        try:
            event_enum = AutomationEventType[req.event_type.upper()]
        except KeyError:
            event_enum = req.event_type

    trigger = AutomationTrigger(
        event_type=event_enum,
        payload=req.payload,
        source=req.source,
    )
    result = execute_automation(trigger, db=db)
    return result


@router.post("/sweep/payments", summary="Trigger unpaid payment reminder sweep")
def run_payment_sweep_endpoint(
    hours_unpaid: int = 2,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_ops),
    tenant_id: int = Depends(get_tenant_id),
):
    """Notify customers with unpaid bookings - only the caller's own tenant."""
    return automation_scheduler.run_payment_reminder_sweep(hours_unpaid=hours_unpaid, db=db, tenant_id=tenant_id)


@router.post("/sweep/compliance", summary="Trigger export document compliance sweep")
def run_compliance_sweep_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_ops),
    tenant_id: int = Depends(get_tenant_id),
):
    """Verify KYC for upcoming international shipments - only the caller's own tenant."""
    return automation_scheduler.run_document_compliance_sweep(db=db, tenant_id=tenant_id)
