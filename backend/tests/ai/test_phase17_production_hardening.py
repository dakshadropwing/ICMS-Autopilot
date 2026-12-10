"""
Production Hardening & Stress Testing Suite.
Tests high concurrency, channel fallback resiliency, circuit breaker trip/reset bursts, and memory boundaries.
"""
import asyncio
import pytest
from app.ai.automation.engine import AutomationEngine
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.workflows import register_all_standard_workflows
from app.ai.automation.triggers import create_tracking_event, normalize_event
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.monitoring.telemetry import AITelemetryManager
from app.ai.audit.audit_logger import AIAuditLogger
from app.schemas.ai import AutomationEventType


@pytest.mark.asyncio
async def test_high_concurrency_event_ingestion():
    """
    Spawns 100 concurrent unique tracking events and processes them simultaneously without race conditions.
    """
    store = InMemoryLockStore()
    engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=store))
    register_all_standard_workflows(engine)

    events = [
        create_tracking_event(
            shipment_id=i,
            booking_number=f"ICMS-STRESS-{i:04d}",
            status="in_transit",
            location="Hub",
        )
        for i in range(100)
    ]
    for e in events:
        e.payload["customer_phone"] = "+919876543210"

    tasks = [engine.process_event_async(e) for e in events]
    results = await asyncio.gather(*tasks)

    assert len(results) == 100
    for r in results:
        assert r["status"] == "success"
        assert r["executed_rules_count"] == 1


@pytest.mark.asyncio
async def test_duplicate_concurrency_suppression():
    """
    Spawns 50 identical concurrent events simultaneously; exactly 1 must execute, 49 must be suppressed.
    """
    store = InMemoryLockStore()
    engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=store))
    register_all_standard_workflows(engine)

    base_event = create_tracking_event(
        shipment_id=999,
        booking_number="ICMS-DUP-STORM",
        status="in_transit",
        location="Frankfurt",
    )
    base_event.payload["customer_phone"] = "+919876543210"

    tasks = [engine.process_event_async(base_event) for _ in range(50)]
    results = await asyncio.gather(*tasks)

    success_count = sum(1 for r in results if r["status"] == "success")
    suppressed_count = sum(1 for r in results if r["status"] == "skipped" and r.get("reason") == "duplicate_event")

    assert success_count == 1
    assert suppressed_count == 49


def test_circuit_breaker_stress_and_recovery():
    """
    Tests rapid burst spend tripping circuit breaker and clean recovery.
    """
    CostTracker.reset_daily_spend()
    AICircuitBreaker.reset_circuit()

    # Step 1: Simulate 100 rapid token additions exceeding 5000 budget
    for _ in range(100):
        CostTracker.record_usage(prompt_tokens=2_000_000, completion_tokens=500_000)

    assert AICircuitBreaker.check_budget_available() is False
    assert AICircuitBreaker.is_open() is True

    # Step 2: Reset circuit
    AICircuitBreaker.reset_circuit()
    CostTracker.reset_daily_spend()
    assert AICircuitBreaker.is_open() is False
    assert AICircuitBreaker.check_budget_available() is True


def test_memory_and_telemetry_bounded_deque():
    """
    Verifies that telemetry and audit log deques remain strictly bounded under high load.
    """
    AITelemetryManager.clear()
    AIAuditLogger.clear()

    # Log 1,500 telemetry events (maxlen is 500)
    for i in range(1500):
        AITelemetryManager.record_event(
            agent_name="HardeningTest",
            tool_name="test_tool",
            latency_ms=10.0,
            success=True,
            prompt_tokens=10,
            completion_tokens=10,
        )

    # Log 1,500 audit actions (maxlen is 1000)
    for i in range(1500):
        AIAuditLogger.log_action(
            actor_type="system",
            actor_id="load_test",
            action_name="test_action",
            entity_type="shipment",
            entity_id=str(i),
            payload={},
        )

    assert len(AITelemetryManager._events) <= 500
    assert len(AIAuditLogger._trail) <= 1000
