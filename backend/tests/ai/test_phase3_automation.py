import pytest
import asyncio
from app.schemas.ai import (
    AutomationEvent,
    AutomationEventType,
    ConditionRule,
    ConditionOperator,
    ActionDefinition,
    ActionType,
)
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.retry import compute_backoff_delay, execute_with_retry, RetryPolicy
from app.ai.automation.conditions import evaluate_condition_tree
from app.ai.automation.actions import execute_action
from app.ai.automation.executor import ActionExecutor
from app.ai.automation.engine import AutomationEngine, AutomationRule
from app.ai.automation.triggers import (
    create_shipment_created_event,
    create_pickup_failed_event,
    create_ndr_event,
)


# ---------------------------------------------------------------------------
# Idempotency & Concurrency Storm Tests
# ---------------------------------------------------------------------------

def test_idempotency_duplicate_suppression():
    store = InMemoryLockStore()
    mgr = IdempotencyManager(custom_store=store)

    # 1. First event acquisition
    acq1, key1 = mgr.acquire_event_lock("shipment.created", "ICMS-001", "v1")
    assert acq1 is True

    # 2. Duplicate event acquisition attempt
    acq2, key2 = mgr.acquire_event_lock("shipment.created", "ICMS-001", "v1")
    assert acq2 is False
    assert key1 == key2

    # 3. New state version should acquire
    acq3, _ = mgr.acquire_event_lock("shipment.created", "ICMS-001", "v2")
    assert acq3 is True


def test_idempotency_concurrency_storm():
    """Concurrency storm injecting 500 identical events simultaneously."""
    store = InMemoryLockStore()
    mgr = IdempotencyManager(custom_store=store)

    event_type = "shipment.created"
    entity_id = "ICMS-STORM-999"

    results = []
    for _ in range(500):
        acquired, _ = mgr.acquire_event_lock(event_type, entity_id, "v1")
        results.append(acquired)

    # Exactly 1 event must succeed, 499 must be suppressed
    assert results.count(True) == 1
    assert results.count(False) == 499


# ---------------------------------------------------------------------------
# Retry Engine Tests
# ---------------------------------------------------------------------------

def test_retry_backoff_calculation():
    d1 = compute_backoff_delay(1, base_delay=1.0, backoff_factor=2.0, jitter=False)
    d2 = compute_backoff_delay(2, base_delay=1.0, backoff_factor=2.0, jitter=False)
    d3 = compute_backoff_delay(3, base_delay=1.0, backoff_factor=2.0, jitter=False)

    assert d1 == 1.0
    assert d2 == 2.0
    assert d3 == 4.0

    # With jitter bounds
    d_jit = compute_backoff_delay(2, base_delay=1.0, backoff_factor=2.0, jitter=True)
    assert 2.0 <= d_jit <= 3.0


@pytest.mark.asyncio
async def test_retry_execution_success_after_failure():
    attempts = 0

    async def flaky_function():
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            raise ConnectionError("Temporary timeout")
        return "SUCCESS"

    res = await execute_with_retry(
        flaky_function,
        policy=RetryPolicy(max_attempts=4, base_delay_seconds=0.01),
        retryable_exceptions=(ConnectionError,),
    )
    assert res == "SUCCESS"
    assert attempts == 3


@pytest.mark.asyncio
async def test_retry_execution_fatal_failure():
    async def always_fails():
        raise ValueError("Fatal error")

    with pytest.raises(ValueError):
        await execute_with_retry(
            always_fails,
            policy=RetryPolicy(max_attempts=2, base_delay_seconds=0.01),
        )


# ---------------------------------------------------------------------------
# Condition Evaluator Tests
# ---------------------------------------------------------------------------

def test_condition_evaluator_operators():
    context = {
        "status": "booked",
        "weight": 25.5,
        "customer": {"email": "rajesh@example.com", "tier": "gold"},
        "destination": "United States",
    }

    # Equality
    c_eq = ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="booked")
    assert evaluate_condition_tree(c_eq, context) is True

    # Numeric Greater Than
    c_gt = ConditionRule(field="weight", operator=ConditionOperator.GREATER_THAN, value=20.0)
    assert evaluate_condition_tree(c_gt, context) is True

    # Dot notation
    c_dot = ConditionRule(field="customer.tier", operator=ConditionOperator.EQUALS, value="gold")
    assert evaluate_condition_tree(c_dot, context) is True

    # Nested AND Tree
    c_and = ConditionRule(
        operator=ConditionOperator.AND,
        rules=[
            ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="booked"),
            ConditionRule(field="weight", operator=ConditionOperator.GREATER_THAN, value=10.0),
        ],
    )
    assert evaluate_condition_tree(c_and, context) is True

    # Nested OR Tree
    c_or = ConditionRule(
        operator=ConditionOperator.OR,
        rules=[
            ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="cancelled"),
            ConditionRule(field="destination", operator=ConditionOperator.CONTAINS, value="United"),
        ],
    )
    assert evaluate_condition_tree(c_or, context) is True


# ---------------------------------------------------------------------------
# Action Execution & Engine Tests
# ---------------------------------------------------------------------------

def test_action_execution_types():
    ctx = {
        "booking_number": "ICMS-20260829-9999",
        "customer_phone": "+919876543210",
        "customer_email": "rajesh@example.com",
    }

    # 1. WhatsApp Action
    act_wa = ActionDefinition(
        action_type=ActionType.SEND_WHATSAPP,
        parameters={"message": "Booking {booking_number} confirmed."},
    )
    res_wa = execute_action(act_wa, ctx)
    assert res_wa.success is True
    assert "ICMS-20260829-9999" in res_wa.output_data["body"]

    # 2. Ops Task Action
    act_task = ActionDefinition(
        action_type=ActionType.CREATE_OPS_TASK,
        parameters={"title": "Review {booking_number}", "priority": "high"},
    )
    res_task = execute_action(act_task, ctx)
    assert res_task.success is True
    assert res_task.output_data["priority"] == "high"

    # 3. Escalate Incident Action
    act_inc = ActionDefinition(
        action_type=ActionType.ESCALATE_INCIDENT,
        parameters={"reason": "Payment disparity on {booking_number}", "severity": "critical"},
    )
    res_inc = execute_action(act_inc, ctx)
    assert res_inc.success is True
    assert res_inc.output_data["severity"] == "critical"


@pytest.mark.asyncio
async def test_automation_engine_flow():
    custom_store = InMemoryLockStore()
    engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=custom_store))

    # Register rule: on shipment_created -> send WhatsApp
    rule = AutomationRule(
        rule_id="RULE-001",
        name="Booking WhatsApp Notification",
        trigger_event_type=AutomationEventType.SHIPMENT_CREATED.value,
        condition=ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="booked"),
        actions=[
            ActionDefinition(
                action_type=ActionType.SEND_WHATSAPP,
                parameters={"phone": "+919876543210", "message": "Shipment {booking_number} is booked."},
            ),
        ],
    )
    engine.register_rule(rule)

    # 1. Create and dispatch event
    event = create_shipment_created_event({
        "booking_number": "ICMS-20260829-7777",
        "status": "booked",
        "customer_phone": "+919876543210",
    })

    res = await engine.process_event_async(event)
    assert res["status"] == "success"
    assert res["executed_rules_count"] == 1
    assert len(res["reports"]) == 1

    # 2. Duplicate dispatch attempt should be skipped
    dup_res = await engine.process_event_async(event)
    assert dup_res["status"] == "skipped"
    assert dup_res["reason"] == "duplicate_event"
