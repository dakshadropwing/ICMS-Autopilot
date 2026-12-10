"""
Automation subsystem package.
"""
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.retry import RetryPolicy, compute_backoff_delay, execute_with_retry
from app.ai.automation.conditions import evaluate_condition_tree, resolve_field_path
from app.ai.automation.actions import execute_action, interpolate_placeholders
from app.ai.automation.executor import ActionExecutor
from app.ai.automation.scheduler import AutomationScheduler
from app.ai.automation.triggers import (
    AutomationTrigger,
    create_shipment_created_event,
    create_pickup_failed_event,
    create_tracking_event,
    create_ndr_event,
    create_cron_event,
    normalize_event,
)
from app.ai.automation.engine import AutomationRule, AutomationEngine, automation_engine
from app.ai.automation.workflows import get_standard_workflows, register_all_standard_workflows
from app.ai.automation.executor import execute_automation
from app.ai.automation.scheduler import AutomationScheduler, automation_scheduler
from app.schemas.ai import (
    AutomationEventType,
    AutomationEvent,
    ConditionRule,
    ConditionOperator,
    ActionDefinition,
    ActionType,
    ActionResult,
)

__all__ = [
    "AutomationEventType",
    "AutomationEvent",
    "AutomationTrigger",
    "ConditionRule",
    "ConditionOperator",
    "ActionDefinition",
    "ActionType",
    "ActionResult",
    "execute_automation",
    "automation_scheduler",
    "IdempotencyManager",
    "InMemoryLockStore",
    "RetryPolicy",
    "compute_backoff_delay",
    "execute_with_retry",
    "evaluate_condition_tree",
    "resolve_field_path",
    "execute_action",
    "interpolate_placeholders",
    "ActionExecutor",
    "AutomationScheduler",
    "create_shipment_created_event",
    "create_pickup_failed_event",
    "create_tracking_event",
    "create_ndr_event",
    "create_cron_event",
    "normalize_event",
    "AutomationRule",
    "AutomationEngine",
    "automation_engine",
    "get_standard_workflows",
    "register_all_standard_workflows",
]
