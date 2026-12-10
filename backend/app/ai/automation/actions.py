"""
Action Handlers for the Automation Engine.
Translates ActionDefinition specs into concrete tool invocations and channel dispatches.
"""
import uuid
import logging
import datetime
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session

from app.schemas.ai import ActionDefinition, ActionType, ActionResult
from app.ai.tools.communication_tools import (
    send_whatsapp_message,
    send_email_notification,
    trigger_voice_call,
)
from app.ai.tools.pickup_tools import reschedule_pickup

logger = logging.getLogger("icms.ai.automation.actions")


def _resolve_template_string(template_str: str, context: Dict[str, Any]) -> str:
    """Replaces {key} placeholders in text from context."""
    res = template_str
    for k, v in context.items():
        if isinstance(v, (str, int, float)):
            res = res.replace(f"{{{k}}}", str(v))
    return res


interpolate_placeholders = _resolve_template_string


def execute_action(
    action: ActionDefinition,
    context: Dict[str, Any],
    db: Optional[Session] = None,
) -> ActionResult:
    """
    Executes a single automation action synchronously or via underlying tool adapters.
    """
    params = action.parameters
    action_type = action.action_type

    try:
        if action_type == ActionType.SEND_WHATSAPP:
            phone = action.target_recipient or params.get("phone") or context.get("customer_phone") or context.get("sender_phone")
            message_tpl = params.get("message", "UniEx Update: Your shipment has a new milestone.")
            message = _resolve_template_string(message_tpl, context)
            is_promo = params.get("is_promotional", False)

            tool_res = send_whatsapp_message(
                recipient_phone=phone,
                message=message,
                template_name=action.template_id,
                template_params=params.get("template_params"),
                is_promotional=is_promo,
                db=db,
                tenant_id=context.get("tenant_id"),
            )
            return ActionResult(
                action_type=action_type,
                success=tool_res.success,
                message_id=tool_res.data.get("message_id"),
                output_data=tool_res.data,
                error=tool_res.error,
            )

        elif action_type == ActionType.SEND_EMAIL:
            email = action.target_recipient or params.get("email") or context.get("customer_email") or context.get("sender_email")
            subject_tpl = params.get("subject", "UniEx Shipment Notification")
            body_tpl = params.get("body", "<p>Your shipment update is ready.</p>")
            subject = _resolve_template_string(subject_tpl, context)
            body_html = _resolve_template_string(body_tpl, context)
            is_promo = params.get("is_promotional", False)

            tool_res = send_email_notification(
                recipient_email=email,
                subject=subject,
                body_html=body_html,
                template_name=action.template_id,
                template_context=context,
                is_promotional=is_promo,
                db=db,
            )
            return ActionResult(
                action_type=action_type,
                success=tool_res.success,
                message_id=tool_res.data.get("message_id"),
                output_data=tool_res.data,
                error=tool_res.error,
            )

        elif action_type == ActionType.TRIGGER_VOICE_CALL:
            phone = action.target_recipient or params.get("phone") or context.get("customer_phone") or context.get("receiver_phone")
            intent = params.get("intent", "ndr_recovery")

            tool_res = trigger_voice_call(
                recipient_phone=phone,
                script_context=context,
                intent=intent,
            )
            return ActionResult(
                action_type=action_type,
                success=tool_res.success,
                message_id=tool_res.data.get("call_id"),
                output_data=tool_res.data,
                error=tool_res.error,
            )

        elif action_type == ActionType.AUTO_RESCHEDULE_PICKUP:
            shipment_id = params.get("shipment_id") or context.get("shipment_id")
            new_date = params.get("new_date")
            new_slot = params.get("new_slot", "10:00 - 13:00")
            remarks = params.get("remarks", "Auto-rescheduled by AI Automation")

            if not new_date:
                tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
                new_date = tomorrow

            tool_res = reschedule_pickup(
                shipment_id=int(shipment_id),
                new_date=str(new_date),
                new_slot=str(new_slot),
                remarks=remarks,
                db=db,
            )
            return ActionResult(
                action_type=action_type,
                success=tool_res.success,
                output_data=tool_res.data,
                error=tool_res.error,
            )

        elif action_type == ActionType.CREATE_OPS_TASK:
            task_id = f"task_{uuid.uuid4().hex[:8]}"
            title = _resolve_template_string(params.get("title", "Ops Task"), context)
            description = _resolve_template_string(params.get("description", "Requires review"), context)
            priority = params.get("priority", "medium")

            logger.info(f"[Ops Task Created] [{priority.upper()}] {title} - {description}")
            return ActionResult(
                action_type=action_type,
                success=True,
                message_id=task_id,
                output_data={
                    "task_id": task_id,
                    "title": title,
                    "description": description,
                    "priority": priority,
                    "status": "open",
                },
            )

        elif action_type == ActionType.ESCALATE_INCIDENT:
            incident_id = f"inc_{uuid.uuid4().hex[:8]}"
            severity = params.get("severity", "high")
            reason = _resolve_template_string(params.get("reason", "Operational Incident"), context)

            logger.warning(f"[Incident Escalated] [{severity.upper()}] {reason}")
            return ActionResult(
                action_type=action_type,
                success=True,
                message_id=incident_id,
                output_data={
                    "incident_id": incident_id,
                    "severity": severity,
                    "reason": reason,
                    "status": "escalated",
                },
            )

        elif action_type == ActionType.FLAG_DISCREPANCY:
            flag_id = f"disc_{uuid.uuid4().hex[:8]}"
            return ActionResult(
                action_type=action_type,
                success=True,
                message_id=flag_id,
                output_data={"flag_id": flag_id, "details": params},
            )

        else:
            return ActionResult(
                action_type=action_type,
                success=True,
                output_data={"status": "handled", "params": params},
            )

    except Exception as e:
        logger.exception(f"Action execution error ({action_type}): {str(e)}")
        return ActionResult(
            action_type=action_type,
            success=False,
            error=str(e),
        )
