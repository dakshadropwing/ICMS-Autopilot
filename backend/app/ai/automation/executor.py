"""
Asynchronous Action Graph Executor for Automation Engine.
Dispatches sequential or parallel actions, applies retry policies, and records telemetry.
"""
import time
import asyncio
import logging
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from app.schemas.ai import ActionDefinition, ActionResult
from app.ai.automation.actions import execute_action
from app.ai.automation.retry import execute_with_retry, RetryPolicy
from app.ai.automation.triggers import AutomationTrigger, normalize_event

logger = logging.getLogger("icms.ai.automation.executor")

_workflows_registered = False


def _ensure_standard_workflows_registered(automation_engine) -> None:
    """Lazily registers the 16 standard workflows (workflows.py) onto the
    shared `automation_engine` singleton the first time anything actually
    dispatches an event through it. Imported here, not at module level —
    engine.py imports ActionExecutor from this module, so an eager
    `from app.ai.automation.engine import automation_engine` here would be
    circular."""
    global _workflows_registered
    if _workflows_registered:
        return
    from app.ai.automation.workflows import get_standard_workflows
    for rule in get_standard_workflows():
        automation_engine.register_rule(rule)
    _workflows_registered = True


def execute_automation(trigger: AutomationTrigger, db=None) -> Dict[str, Any]:
    """Entry point for POST /api/automations/trigger (app/api/automations.py).

    Normalizes the manually-fired trigger into a real AutomationEvent and
    runs it through the same AutomationEngine/standard-workflow set that
    `/api/ai/events` and the ERP event normalizers (app/ai/events/) use —
    a manual trigger is not a separate code path, just a different entry
    point into the one real engine.
    """
    from app.ai.automation.engine import automation_engine

    _ensure_standard_workflows_registered(automation_engine)
    event_type = trigger.event_type
    event_type_value = event_type.value if hasattr(event_type, "value") else str(event_type)
    entity_id = str(
        trigger.payload.get("booking_number")
        or trigger.payload.get("entity_id")
        or trigger.payload.get("id")
        or trigger.source
    )
    event = normalize_event(
        event_type=event_type_value,
        entity_id=entity_id,
        payload=trigger.payload,
    )
    return automation_engine.process_event_sync(event, db=db)


class ActionExecutor:
    """Executes a list of actions with retry, delay handling, and error capture."""

    @staticmethod
    async def execute_plan_async(
        actions: List[ActionDefinition],
        context: Dict[str, Any],
        db: Optional[Session] = None,
        max_retries: int = 3,
    ) -> List[ActionResult]:
        """
        Executes a sequence of actions asynchronously.
        """
        results: List[ActionResult] = []
        policy = RetryPolicy(max_attempts=max_retries, base_delay_seconds=0.5)

        for act in actions:
            if act.delay_seconds > 0:
                # In production worker queue this is delayed; in test/sync it can be short
                logger.info(f"Action {act.action_type} has configured delay of {act.delay_seconds}s")

            start_t = time.time()
            try:
                # Execute action with retry if recoverable failure
                res = await execute_with_retry(
                    execute_action,
                    act,
                    context,
                    db,
                    policy=policy,
                )
                results.append(res)
            except Exception as e:
                logger.error(f"Action {act.action_type} failed after retries: {str(e)}")
                results.append(
                    ActionResult(
                        action_type=act.action_type,
                        success=False,
                        error=str(e),
                    )
                )

        return results

    @staticmethod
    def execute_plan_sync(
        actions: List[ActionDefinition],
        context: Dict[str, Any],
        db: Optional[Session] = None,
    ) -> List[ActionResult]:
        """Synchronous convenience wrapper."""
        results = []
        for act in actions:
            res = execute_action(act, context, db=db)
            results.append(res)
        return results
