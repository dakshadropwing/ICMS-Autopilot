import pytest
from app.ai.monitoring.token_counter import TokenCounter
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.telemetry import AITelemetryManager


def test_token_counter():
    """Verify text-to-token approximation."""
    p_text = "This is a sample prompt for testing token calculations."
    c_text = "Generated completion output."
    p, c, total = TokenCounter.calculate_call_tokens(p_text, c_text)

    assert p > 0
    assert c > 0
    assert total == p + c


def test_cost_tracker_and_circuit_breaker():
    """Test cost accrual and circuit breaker tripping on budget breach."""
    CostTracker.reset_daily_spend()
    AICircuitBreaker.reset_circuit()

    cost = CostTracker.calculate_cost_inr(prompt_tokens=1000, completion_tokens=500)
    assert cost > 0.0

    # Under budget (₹10 budget limit)
    assert AICircuitBreaker.check_budget_available(custom_budget_limit=10.0) is True
    assert AICircuitBreaker.is_open() is False

    # Simulate heavy spend breaching budget
    CostTracker._daily_spend[CostTracker.get_daily_spend_inr.__globals__["datetime"].date.today().isoformat()] = 15.0
    assert AICircuitBreaker.check_budget_available(custom_budget_limit=10.0) is False
    assert AICircuitBreaker.is_open() is True

    # Reset
    AICircuitBreaker.reset_circuit()
    CostTracker.reset_daily_spend()
    assert AICircuitBreaker.is_open() is False


def test_telemetry_manager():
    """Test telemetry event buffering and aggregation."""
    AITelemetryManager.clear()
    CostTracker.reset_daily_spend()

    AITelemetryManager.record_event(
        agent_name="PickupAgent",
        tool_name="reschedule_pickup",
        latency_ms=120.5,
        success=True,
        prompt_tokens=200,
        completion_tokens=50,
    )
    AITelemetryManager.record_event(
        agent_name="MarketingAgent",
        tool_name="send_whatsapp_message",
        latency_ms=85.0,
        success=True,
        prompt_tokens=150,
        completion_tokens=40,
    )

    stats = AITelemetryManager.get_aggregate_stats()
    assert stats["total_invocations"] == 2
    assert stats["success_rate"] == 100.0
    assert stats["avg_latency_ms"] > 0.0
    assert stats["total_tokens"] == 440
    assert stats["total_cost_inr"] > 0.0

    events = AITelemetryManager.get_recent_events(limit=5)
    assert len(events) == 2
