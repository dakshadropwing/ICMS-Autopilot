"""
Financial Cost Tracker for LLM & Document AI Invocations.
Converts token metrics into INR expenditure based on provider rate cards.
"""
import datetime
from typing import Dict, Optional

from app.core import redis_state


class CostTracker:
    """Tracks per-request, per-tenant, and cumulative daily AI expenditure in INR and tokens via Redis."""

    # Default rate card: Gemini 1.5 Flash rates in INR
    # ~ ₹0.00003 per input token (₹30 / 1M tokens)
    # ~ ₹0.00009 per output token (₹90 / 1M tokens)
    RATE_PER_INPUT_TOKEN_INR = 0.00003
    RATE_PER_OUTPUT_TOKEN_INR = 0.00009

    _daily_spend: Dict[str, float] = {}
    _tenant_daily_spend: Dict[str, float] = {}
    _tenant_daily_tokens: Dict[str, int] = {}

    @classmethod
    def _tenant_key(cls, tenant_id: Optional[int], day: str) -> str:
        tid = "global" if tenant_id is None else str(int(tenant_id))
        return f"{tid}:{day}"

    @classmethod
    def calculate_cost_inr(
        cls,
        prompt_tokens: int,
        completion_tokens: int,
        model: str = "gemini-1.5-flash",
    ) -> float:
        cost = (prompt_tokens * cls.RATE_PER_INPUT_TOKEN_INR) + (completion_tokens * cls.RATE_PER_OUTPUT_TOKEN_INR)
        return round(cost, 6)

    @classmethod
    def record_usage(
        cls,
        prompt_tokens: int,
        completion_tokens: int,
        agent_name: str = "default",
        date_str: Optional[str] = None,
        tenant_id: Optional[int] = None,
        model: str = "gemini-1.5-flash",
    ) -> float:
        day = date_str or datetime.date.today().isoformat()
        cost = cls.calculate_cost_inr(prompt_tokens, completion_tokens, model=model)
        tokens = int(prompt_tokens) + int(completion_tokens)
        new_global = redis_state.incr_float(f"ai:cost:global:{day}", cost)
        cls._daily_spend[day] = new_global if new_global else cls._daily_spend.get(day, 0.0) + cost
        if tenant_id is not None:
            tk = cls._tenant_key(tenant_id, day)
            t_spend = redis_state.incr_float(f"ai:cost:tenant:{int(tenant_id)}:{day}", cost)
            t_tokens = redis_state.incr_int(f"ai:tokens:tenant:{int(tenant_id)}:{day}", tokens)
            redis_state.hset_json(f"ai:tokens:by_day:{day}", str(int(tenant_id)), t_tokens)
            cls._tenant_daily_spend[tk] = t_spend if t_spend else cls._tenant_daily_spend.get(tk, 0.0) + cost
            cls._tenant_daily_tokens[tk] = t_tokens if t_tokens else cls._tenant_daily_tokens.get(tk, 0) + tokens
        return cost

    @classmethod
    def get_daily_spend_inr(
        cls,
        date_str: Optional[str] = None,
        tenant_id: Optional[int] = None,
    ) -> float:
        day = date_str or datetime.date.today().isoformat()
        if tenant_id is not None:
            remote = redis_state.get_float(f"ai:cost:tenant:{int(tenant_id)}:{day}")
            if remote is not None:
                return round(remote, 4)
            return round(cls._tenant_daily_spend.get(cls._tenant_key(tenant_id, day), 0.0), 4)
        remote = redis_state.get_float(f"ai:cost:global:{day}")
        if remote is not None:
            return round(remote, 4)
        return round(cls._daily_spend.get(day, 0.0), 4)

    @classmethod
    def get_daily_tokens(
        cls,
        date_str: Optional[str] = None,
        tenant_id: Optional[int] = None,
    ) -> int:
        day = date_str or datetime.date.today().isoformat()
        if tenant_id is not None:
            remote = redis_state.get_int(f"ai:tokens:tenant:{int(tenant_id)}:{day}")
            if remote is not None:
                return int(remote)
            return int(cls._tenant_daily_tokens.get(cls._tenant_key(tenant_id, day), 0))
        by_day = redis_state.hgetall_json(f"ai:tokens:by_day:{day}")
        if by_day:
            return sum(int(v or 0) for v in by_day.values())
        prefix = f":{day}"
        return sum(v for k, v in cls._tenant_daily_tokens.items() if k.endswith(prefix))

    @classmethod
    def reset_daily_spend(
        cls,
        date_str: Optional[str] = None,
        tenant_id: Optional[int] = None,
    ) -> None:
        if tenant_id is not None:
            if date_str:
                tk = cls._tenant_key(tenant_id, date_str)
                cls._tenant_daily_spend[tk] = 0.0
                cls._tenant_daily_tokens[tk] = 0
                redis_state.delete_key(f"ai:cost:tenant:{int(tenant_id)}:{date_str}")
                redis_state.delete_key(f"ai:tokens:tenant:{int(tenant_id)}:{date_str}")
                redis_state.hdel_field(f"ai:tokens:by_day:{date_str}", str(int(tenant_id)))
            else:
                prefix = f"{int(tenant_id)}:"
                for k in list(cls._tenant_daily_spend.keys()):
                    if k.startswith(prefix):
                        del cls._tenant_daily_spend[k]
                for k in list(cls._tenant_daily_tokens.keys()):
                    if k.startswith(prefix):
                        del cls._tenant_daily_tokens[k]
                redis_state.delete_prefix(f"ai:cost:tenant:{int(tenant_id)}:")
                redis_state.delete_prefix(f"ai:tokens:tenant:{int(tenant_id)}:")
            return
        if date_str:
            cls._daily_spend[date_str] = 0.0
            redis_state.delete_key(f"ai:cost:global:{date_str}")
            redis_state.delete_key(f"ai:tokens:by_day:{date_str}")
        else:
            cls._daily_spend.clear()
            cls._tenant_daily_spend.clear()
            cls._tenant_daily_tokens.clear()
            redis_state.delete_prefix("ai:cost:")
            redis_state.delete_prefix("ai:tokens:")
