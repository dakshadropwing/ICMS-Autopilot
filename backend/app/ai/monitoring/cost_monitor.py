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

    def get_status(self, tenant_id=None) -> dict:
        budget_limit = (
            AICircuitBreaker.get_tenant_budget_limit(tenant_id)
            if tenant_id is not None
            else getattr(settings, "AI_DAILY_BUDGET_INR", 5000.0)
        )
        spend = CostTracker.get_daily_spend_inr(tenant_id=tenant_id)
        tokens = CostTracker.get_daily_tokens(tenant_id=tenant_id)
        token_limit = AICircuitBreaker.get_tenant_token_limit(tenant_id)
        return {
            "tenant_id": tenant_id,
            "daily_spend_inr": spend,
            "daily_budget_inr": budget_limit,
            "daily_tokens": tokens,
            "daily_token_limit": token_limit,
            "budget_utilization_pct": round((spend / budget_limit) * 100.0, 1) if budget_limit else 0.0,
            "circuit_breaker_open": AICircuitBreaker.is_open(tenant_id=tenant_id),
        }

    def reset_daily_spend(self, tenant_id=None) -> None:
        CostTracker.reset_daily_spend(tenant_id=tenant_id)
        AICircuitBreaker.reset_circuit(tenant_id=tenant_id)


cost_monitor = CostMonitor()

__all__ = ["CostTracker", "AICircuitBreaker", "CostMonitor", "cost_monitor"]
