"""
Specialized AI Pickup Agent.
Classifies failed pickups, recommends optimal reschedule slots, escalates chronic failures,
and generates customer communication drafts.
"""
import re
import datetime
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field

from app.schemas.ai import AISeverityLevel
from app.ai.tools.pickup_tools import VALID_PICKUP_SLOTS


class PickupAgentInput(BaseModel):
    tenant_id: Optional[int] = None
    shipment_id: int
    booking_number: str
    customer_id: int
    customer_name: str
    customer_phone: str
    pickup_address: str
    pickup_pincode: str
    current_status: str = "pickup_failed"
    assigned_executive: Optional[str] = None
    failure_history: List[Dict[str, Any]] = Field(default_factory=list)
    latest_remarks: Optional[str] = None
    latest_proof_photo_url: Optional[str] = None


class PickupAgentOutput(BaseModel):
    action_required: Literal["auto_reschedule", "escalate_to_ops", "request_customer_info", "cancel_pickup"]
    failure_classification: Literal[
        "customer_unreachable",
        "premises_closed",
        "package_unready",
        "wrong_address",
        "capacity_exceeded",
        "executive_delay",
        "unknown",
    ]
    recommended_slot: Optional[str] = None
    recommended_date: Optional[str] = None
    customer_message_draft: str
    internal_ops_note: str
    escalation_priority: Literal["low", "medium", "high", "critical"]
    audit_tags: List[str] = Field(default_factory=list)


class PickupAgent:
    """Intelligent reasoning engine for pickup exception management."""

    @staticmethod
    def classify_failure_reason(remarks: Optional[str]) -> str:
        """
        Classifies raw driver remarks / operational notes into standardized taxonomy.
        """
        if not remarks:
            return "unknown"

        text = remarks.lower()

        if any(w in text for w in ["executive", "driver", "traffic", "puncture", "breakdown", "vehicle issue"]):
            return "executive_delay"
        elif any(w in text for w in ["phone", "not answering", "unreachable", "switched off", "busy", "no response", "call"]):
            return "customer_unreachable"
        elif any(w in text for w in ["door locked", "premises closed", "office closed", "locked", "nobody", "gate closed"]):
            return "premises_closed"
        elif any(w in text for w in ["not ready", "packing", "unready", "waiting for item", "document missing"]):
            return "package_unready"
        elif any(w in text for w in ["wrong address", "incorrect address", "untraceable", "cant find", "cannot find", "wrong pincode"]):
            return "wrong_address"
        elif any(w in text for w in ["heavy", "vehicle full", "bike capacity", "too big", "truck required", "oversize"]):
            return "capacity_exceeded"
        else:
            return "unknown"

    @classmethod
    def analyze_pickup_failure(cls, input_data: PickupAgentInput) -> PickupAgentOutput:
        """
        Evaluates pickup failure context and determines next actions.
        """
        classification = cls.classify_failure_reason(input_data.latest_remarks)
        total_failures = len(input_data.failure_history) + 1  # current failure is the +1

        tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
        recommended_slot = "10:00 - 13:00"  # Default morning slot

        # Determine next action and escalation priority based on business rules
        if total_failures >= 3:
            action_required = "escalate_to_ops"
            priority = "critical"
            internal_note = (
                f"CRITICAL: Chronic pickup failure on {input_data.booking_number} ({total_failures} attempts). "
                f"Latest classification: {classification}. Require manual ops manager intervention."
            )
            customer_msg = (
                f"Hi {input_data.customer_name}, we apologize for the repeated issues picking up your package {input_data.booking_number}. "
                f"Our senior logistics manager is reviewing your booking and will call you shortly."
            )

        elif total_failures == 2:
            action_required = "escalate_to_ops"
            priority = "high"
            internal_note = (
                f"HIGH: Second failed pickup attempt for {input_data.booking_number} ({classification}). "
                f"Executive: {input_data.assigned_executive or 'Unassigned'}."
            )
            customer_msg = (
                f"Hi {input_data.customer_name}, our courier was unable to complete your pickup for {input_data.booking_number} "
                f"({classification.replace('_', ' ')}). Please reply to confirm an alternate time or address."
            )

        elif classification == "wrong_address":
            action_required = "request_customer_info"
            priority = "medium"
            internal_note = f"Pickup failed: Address untraceable for PIN {input_data.pickup_pincode}. Customer requested to update address."
            customer_msg = (
                f"Hi {input_data.customer_name}, our executive could not locate your address ({input_data.pickup_address}). "
                f"Please update your landmark/address here: https://uniex.in/verify-address/{input_data.booking_number}"
            )

        elif classification == "capacity_exceeded":
            action_required = "escalate_to_ops"
            priority = "high"
            internal_note = "Package exceeded standard two-wheeler courier capacity. Dispatch van/truck for reattempt."
            customer_msg = (
                f"Hi {input_data.customer_name}, we are arranging a dedicated transport vehicle for your package {input_data.booking_number}. "
                f"Pickup rescheduled for tomorrow {tomorrow}."
            )

        else:
            action_required = "auto_reschedule"
            priority = "low"
            internal_note = f"Standard pickup failure ({classification}). Auto-rescheduling for next business day {tomorrow}."
            customer_msg = (
                f"Hi {input_data.customer_name}, we missed you for pickup {input_data.booking_number}. "
                f"We have rescheduled your pickup for tomorrow {tomorrow} between {recommended_slot}. "
                f"Reply with 1 for Morning or 2 for Afternoon if you wish to change."
            )

        audit_tags = [
            f"classification:{classification}",
            f"attempts:{total_failures}",
            f"priority:{priority}",
            f"action:{action_required}",
        ]

        return PickupAgentOutput(
            action_required=action_required,
            failure_classification=classification,
            recommended_slot=recommended_slot,
            recommended_date=tomorrow,
            customer_message_draft=customer_msg,
            internal_ops_note=internal_note,
            escalation_priority=priority,
            audit_tags=audit_tags,
        )
