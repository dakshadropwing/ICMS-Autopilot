"""
Autonomous AI Daily Budget Circuit Breaker.
Enforces hard daily spending limits (AI_DAILY_BUDGET_INR) to prevent runaway LLM API billing.
"""
import logging
from typing import Optional
from app.core.config import settings
from app.core import redis_state
from app.ai.monitoring.cost_tracker import CostTracker

logger = logging.getLogger("icms.ai.monitoring.circuit_breaker")


class AICircuitBreaker:
    """Safeguards per-tenant and global budgets by blocking LLM calls when quota is exhausted."""

    _GLOBAL_OPEN_KEY = "ai:cb:global_open"
    _TENANT_OPEN_HASH = "ai:cb:open_tenants"
    _TENANT_BUDGET_HASH = "ai:cb:budget_overrides"
    _TENANT_TOKEN_HASH = "ai:cb:token_overrides"

    _is_open: bool = False
    _open_tenants: dict = {}
    _tenant_budget_overrides: dict = {}
    _tenant_token_overrides: dict = {}

    @classmethod
    def set_tenant_limits(
        cls,
        tenant_id: int,
        *,
        daily_budget_inr: Optional[float] = None,
        daily_token_limit: Optional[int] = None,
    ) -> None:
        tid = int(tenant_id)
        if daily_budget_inr is not None:
            cls._tenant_budget_overrides[tid] = float(daily_budget_inr)
            redis_state.hset_json(cls._TENANT_BUDGET_HASH, str(tid), float(daily_budget_inr))
        if daily_token_limit is not None:
            cls._tenant_token_overrides[tid] = int(daily_token_limit)
            redis_state.hset_json(cls._TENANT_TOKEN_HASH, str(tid), int(daily_token_limit))

    @classmethod
    def get_tenant_budget_limit(cls, tenant_id: Optional[int]) -> float:
        if tenant_id is not None:
            tid = int(tenant_id)
            remote = redis_state.hget_json(cls._TENANT_BUDGET_HASH, str(tid))
            if remote is not None:
                return float(remote)
            if tid in cls._tenant_budget_overrides:
                return cls._tenant_budget_overrides[tid]
            return float(getattr(settings, "AI_TENANT_DAILY_BUDGET_INR", 1000.0))
        return float(getattr(settings, "AI_DAILY_BUDGET_INR", 5000.0))

    @classmethod
    def get_tenant_token_limit(cls, tenant_id: Optional[int]) -> int:
        if tenant_id is not None:
            tid = int(tenant_id)
            remote = redis_state.hget_json(cls._TENANT_TOKEN_HASH, str(tid))
            if remote is not None:
                return int(remote)
            if tid in cls._tenant_token_overrides:
                return cls._tenant_token_overrides[tid]
        return int(getattr(settings, "AI_TENANT_DAILY_TOKEN_LIMIT", 1_000_000))

    @classmethod
    def check_budget_available(
        cls,
        custom_budget_limit: Optional[float] = None,
        tenant_id: Optional[int] = None,
    ) -> bool:
        """Return True if global and (when specified) tenant AI budgets are available."""
        if cls.is_open(tenant_id=None):
            return False

        if tenant_id is not None:
            tid = int(tenant_id)
            if cls.is_open(tenant_id=tid):
                return False
            t_budget = custom_budget_limit if custom_budget_limit is not None else cls.get_tenant_budget_limit(tid)
            t_spend = CostTracker.get_daily_spend_inr(tenant_id=tid)
            t_tokens = CostTracker.get_daily_tokens(tenant_id=tid)
            t_token_limit = cls.get_tenant_token_limit(tid)
            if t_budget > 0 and t_spend >= t_budget:
                cls.trip_circuit(
                    f"Tenant {tid} daily AI spend ₹{t_spend:.2f} reached limit ₹{t_budget:.2f}.",
                    tenant_id=tid,
                )
                return False
            if t_token_limit > 0 and t_tokens >= t_token_limit:
                cls.trip_circuit(
                    f"Tenant {tid} daily AI tokens {t_tokens} reached limit {t_token_limit}.",
                    tenant_id=tid,
                )
                return False

        global_limit = custom_budget_limit if (tenant_id is None and custom_budget_limit is not None) else float(getattr(settings, "AI_DAILY_BUDGET_INR", 5000.0))
        current_spend = CostTracker.get_daily_spend_inr()
        if global_limit > 0 and current_spend >= global_limit:
            cls.trip_circuit(f"Daily AI spend ₹{current_spend:.2f} exceeded budget limit ₹{global_limit:.2f}.")
            return False

        return True

    @classmethod
    def trip_circuit(cls, reason: str = "Budget exceeded", tenant_id: Optional[int] = None) -> None:
        if tenant_id is not None:
            tid = int(tenant_id)
            cls._open_tenants[tid] = reason
            redis_state.hset_json(cls._TENANT_OPEN_HASH, str(tid), reason)
            logger.critical("TENANT AI CIRCUIT BREAKER TRIPPED tenant_id=%s: %s", tid, reason)
            return
        cls._is_open = True
        redis_state.set_json(cls._GLOBAL_OPEN_KEY, reason)
        logger.critical(f"AI CIRCUIT BREAKER TRIPPED: {reason}. Switching to deterministic rule fallbacks.")

    @classmethod
    def reset_circuit(cls, tenant_id: Optional[int] = None) -> None:
        if tenant_id is not None:
            tid = int(tenant_id)
            cls._open_tenants.pop(tid, None)
            redis_state.hdel_field(cls._TENANT_OPEN_HASH, str(tid))
            logger.info("AI CIRCUIT BREAKER RESET for tenant_id=%s.", tenant_id)
            return
        cls._is_open = False
        cls._open_tenants.clear()
        redis_state.delete_key(cls._GLOBAL_OPEN_KEY)
        redis_state.delete_key(cls._TENANT_OPEN_HASH)
        logger.info("AI CIRCUIT BREAKER RESET: Budget cleared and AI calls resumed.")

    @classmethod
    def is_open(cls, tenant_id: Optional[int] = None) -> bool:
        if cls._is_open or bool(redis_state.get_json(cls._GLOBAL_OPEN_KEY)):
            return True
        if tenant_id is not None:
            tid = int(tenant_id)
            if tid in cls._open_tenants or redis_state.hget_json(cls._TENANT_OPEN_HASH, str(tid)) is not None:
                return True
        return False
