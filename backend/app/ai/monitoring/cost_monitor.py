"""
Cost monitoring and circuit breaker controls for AI workloads.
"""
from app.core.config import settings
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.monitoring.circuit_breaker import AICircuitBreaker


class CostMonitor:
    """Thin status facade over the real CostTracker/AICircuitBreaker
    singletons (app/api/ai.py's /monitoring/cost and admin reset action) —
    reports real recorded daily spend, never a fabricated figure."""

    def get_status(self) -> dict:
        budget_limit = getattr(settings, "AI_DAILY_BUDGET_INR", 5000.0)
        spend = CostTracker.get_daily_spend_inr()
        return {
            "daily_spend_inr": spend,
            "daily_budget_inr": budget_limit,
            "budget_utilization_pct": round((spend / budget_limit) * 100.0, 1) if budget_limit else 0.0,
            "circuit_breaker_open": AICircuitBreaker.is_open(),
        }

    def reset_daily_spend(self) -> None:
        CostTracker.reset_daily_spend()
        AICircuitBreaker.reset_circuit()


cost_monitor = CostMonitor()

__all__ = ["CostTracker", "AICircuitBreaker", "CostMonitor", "cost_monitor"]
