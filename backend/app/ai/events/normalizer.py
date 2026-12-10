"""
ERP Entity Mutation to AutomationEvent Normalizer.
Transforms SQLAlchemy entity state changes (Shipment, TrackingEvent, User, Payment)
into standard typed AutomationEvent instances.
"""

import uuid
import datetime
from typing import Dict, Any, Optional
from app.schemas.ai import AutomationEvent, AutomationEventType


class EventNormalizer:
    """
    Translates raw ERP domain mutations into structured, versioned AutomationEvents.
    """

    @staticmethod
    def from_shipment_mutation(
        shipment_dict: Dict[str, Any],
        old_status: Optional[str] = None,
        new_status: Optional[str] = None,
    ) -> AutomationEvent:
        """Constructs an AutomationEvent from shipment creation or status transition."""
        status = new_status or shipment_dict.get("status", "booked")
        booking_number = shipment_dict.get("booking_number") or f"BK-{uuid.uuid4().hex[:8].upper()}"

        if status.lower() in ["created", "booked"]:
            event_type = AutomationEventType.SHIPMENT_CREATED.value
        elif status.lower() == "delivered":
            event_type = AutomationEventType.SHIPMENT_DELIVERED.value
        elif status.lower() in ["failed", "cancelled", "exception"]:
            event_type = AutomationEventType.DELIVERY_FAILED.value
        else:
            event_type = AutomationEventType.TRACKING_EVENT_ADDED.value

        payload = dict(shipment_dict)
        payload["old_status"] = old_status
        payload["new_status"] = status

        return AutomationEvent(
            event_id=f"evt_{uuid.uuid4().hex[:12]}",
            event_type=event_type,
            entity_id=booking_number,
            timestamp=datetime.datetime.now(datetime.timezone.utc),
            payload=payload,
            state_version=f"v_{status}_{int(datetime.datetime.now(datetime.timezone.utc).timestamp())}",
        )

    @staticmethod
    def from_tracking_event(
        booking_number: str,
        status: str,
        location: Optional[str] = None,
        description: Optional[str] = None,
        carrier: Optional[str] = None,
        delay_hours: float = 0.0,
    ) -> AutomationEvent:
        """Constructs an AutomationEvent from a carrier tracking update."""
        if delay_hours >= 24.0:
            event_type = AutomationEventType.TRACKING_SLA_BREACHED.value
        else:
            event_type = AutomationEventType.TRACKING_EVENT_ADDED.value

        return AutomationEvent(
            event_id=f"evt_{uuid.uuid4().hex[:12]}",
            event_type=event_type,
            entity_id=booking_number,
            timestamp=datetime.datetime.now(datetime.timezone.utc),
            payload={
                "booking_number": booking_number,
                "status": status,
                "location": location or "In Transit Hub",
                "description": description or f"Shipment status updated to {status}",
                "carrier": carrier or "UniEx Express",
                "delay_hours": delay_hours,
            },
            state_version=f"track_{status}",
        )

    @staticmethod
    def from_pickup_failure(
        booking_number: str,
        reason: str,
        attempt: int = 1,
        sender_phone: Optional[str] = None,
        executive_name: Optional[str] = None,
    ) -> AutomationEvent:
        """Constructs an AutomationEvent when a doorstep pickup fails."""
        return AutomationEvent(
            event_id=f"evt_{uuid.uuid4().hex[:12]}",
            event_type=AutomationEventType.PICKUP_FAILED.value,
            entity_id=booking_number,
            timestamp=datetime.datetime.now(datetime.timezone.utc),
            payload={
                "booking_number": booking_number,
                "failure_reason": reason,
                "attempt_count": attempt,
                "sender_phone": sender_phone,
                "executive_name": executive_name,
            },
            state_version=f"att_{attempt}",
        )

    @staticmethod
    def from_payment_status(
        booking_number: str,
        amount: float,
        payment_status: str,
        customer_email: Optional[str] = None,
        customer_phone: Optional[str] = None,
        days_overdue: int = 0,
    ) -> AutomationEvent:
        """Constructs an AutomationEvent for payment completions or overdue dunning."""
        if payment_status.lower() == "completed":
            event_type = AutomationEventType.PAYMENT_COMPLETED.value
        elif days_overdue > 7:
            event_type = AutomationEventType.CRON_DAILY_ACCOUNTS.value
        else:
            event_type = AutomationEventType.PAYMENT_PENDING.value

        return AutomationEvent(
            event_id=f"evt_{uuid.uuid4().hex[:12]}",
            event_type=event_type,
            entity_id=booking_number,
            timestamp=datetime.datetime.now(datetime.timezone.utc),
            payload={
                "booking_number": booking_number,
                "amount": amount,
                "payment_status": payment_status,
                "customer_email": customer_email,
                "customer_phone": customer_phone,
                "days_overdue": days_overdue,
            },
            state_version=f"pay_{payment_status}_{days_overdue}",
        )
