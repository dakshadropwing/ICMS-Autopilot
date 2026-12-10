"""
Autonomous AI Daily Budget Circuit Breaker.
Enforces hard daily spending limits (AI_DAILY_BUDGET_INR) to prevent runaway LLM API billing.
"""
import logging
from typing import Optional
from app.core.config import settings
from app.ai.monitoring.cost_tracker import CostTracker

logger = logging.getLogger("icms.ai.monitoring.circuit_breaker")


class AICircuitBreaker:
    """Safeguards enterprise budget by disabling non-critical LLM calls when budget is exhausted."""

    _is_open: bool = False

    @classmethod
    def check_budget_available(cls, custom_budget_limit: Optional[float] = None) -> bool:
        """
        Returns True if budget is available and circuit is CLOSED.
        Returns False if budget exceeded and circuit is OPEN.
        """
        if cls._is_open:
            return False

        budget_limit = custom_budget_limit if custom_budget_limit is not None else getattr(settings, "AI_DAILY_BUDGET_INR", 5000.0)
        current_spend = CostTracker.get_daily_spend_inr()

        if current_spend >= budget_limit:
            cls.trip_circuit(f"Daily AI spend ₹{current_spend:.2f} exceeded budget limit ₹{budget_limit:.2f}.")
            return False

        return True

    @classmethod
    def trip_circuit(cls, reason: str = "Budget exceeded") -> None:
        cls._is_open = True
        logger.critical(f"AI CIRCUIT BREAKER TRIPPED: {reason}. Switching to deterministic rule fallbacks.")

    @classmethod
    def reset_circuit(cls) -> None:
        cls._is_open = False
        logger.info("AI CIRCUIT BREAKER RESET: Budget cleared and AI calls resumed.")

    @classmethod
    def is_open(cls) -> bool:
        return cls._is_open
