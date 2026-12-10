"""
Automation Event Triggers and Payload Normalizers.
Normalizes ERP domain events, tracking webhooks, and cron triggers into standard AutomationEvent models.
"""
import uuid
import datetime
from typing import Dict, Any, Optional

from pydantic import BaseModel, Field

from app.schemas.ai import AutomationEvent, AutomationEventType


class AutomationTrigger(BaseModel):
    """A manually/externally fired trigger (app/api/automations.py::/trigger),
    before it's normalized into a full AutomationEvent by execute_automation()
    in executor.py. `event_type` is loosely typed (str) rather than
    AutomationEventType because the endpoint accepts free-text event names
    not yet in that enum and falls back to passing them through as-is."""
    event_type: Any
    payload: Dict[str, Any] = Field(default_factory=dict)
    source: str = "api_trigger"


def normalize_event(
    event_type: str,
    entity_id: str,
    payload: Optional[Dict[str, Any]] = None,
    state_version: str = "v1",
) -> AutomationEvent:
    """Normalizes raw event parameters into a validated AutomationEvent."""
    return AutomationEvent(
        event_id=f"evt_{uuid.uuid4().hex[:12]}",
        event_type=event_type,
        entity_id=str(entity_id),
        timestamp=datetime.datetime.now(datetime.timezone.utc),
        payload=payload or {},
        state_version=state_version,
    )


def create_shipment_created_event(shipment_dict: Dict[str, Any]) -> AutomationEvent:
    """Triggered on POST /shipments when status == 'booked'."""
    booking_num = shipment_dict.get("booking_number", f"ICMS-{uuid.uuid4().hex[:8]}")
    return normalize_event(
        event_type=AutomationEventType.SHIPMENT_CREATED.value,
        entity_id=booking_num,
        payload=shipment_dict,
    )


def create_pickup_failed_event(
    shipment_id: int,
    booking_number: str,
    reason: str,
    attempt: int = 1,
    extra_payload: Optional[Dict[str, Any]] = None,
) -> AutomationEvent:
    """Triggered when pickup executive marks pickup as failed."""
    payload = {
        "shipment_id": shipment_id,
        "booking_number": booking_number,
        "failure_reason": reason,
        "attempt_count": attempt,
    }
    if extra_payload:
        payload.update(extra_payload)

    return normalize_event(
        event_type=AutomationEventType.PICKUP_FAILED.value,
        entity_id=booking_number,
        payload=payload,
        state_version=f"att_{attempt}",
    )


def create_tracking_event(
    shipment_id: int,
    booking_number: str,
    status: str,
    location: Optional[str] = None,
    description: Optional[str] = None,
) -> AutomationEvent:
    """Triggered when tracking event is logged or updated."""
    return normalize_event(
        event_type=AutomationEventType.TRACKING_EVENT_ADDED.value,
        entity_id=booking_number,
        payload={
            "shipment_id": shipment_id,
            "booking_number": booking_number,
            "status": status,
            "location": location,
            "description": description,
        },
        state_version=status,
    )


def create_ndr_event(
    shipment_id: int,
    booking_number: str,
    awb_number: Optional[str] = None,
    reason: Optional[str] = None,
    customer_phone: Optional[str] = None,
) -> AutomationEvent:
    """Triggered when carrier reports delivery failure / NDR."""
    return normalize_event(
        event_type=AutomationEventType.DELIVERY_FAILED.value,
        entity_id=booking_number,
        payload={
            "shipment_id": shipment_id,
            "booking_number": booking_number,
            "awb_number": awb_number,
            "ndr_reason": reason or "Customer not available at premises",
            "customer_phone": customer_phone,
        },
    )


def create_cron_event(cron_name: str) -> AutomationEvent:
    """Triggered on time-based schedules (e.g. daily CEO brief, daily retention)."""
    today_str = datetime.date.today().isoformat()
    return normalize_event(
        event_type=cron_name,
        entity_id=today_str,
        payload={"schedule_date": today_str},
        state_version=today_str,
    )
