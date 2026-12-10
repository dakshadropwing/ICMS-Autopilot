"""
Financial Cost Tracker for LLM & Document AI Invocations.
Converts token metrics into INR expenditure based on provider rate cards.
"""
import datetime
from typing import Dict, Optional


class CostTracker:
    """Tracks per-request and cumulative daily AI expenditure in INR."""

    # Default rate card: Gemini 1.5 Flash rates in INR
    # ~ ₹0.00003 per input token (₹30 / 1M tokens)
    # ~ ₹0.00009 per output token (₹90 / 1M tokens)
    RATE_PER_INPUT_TOKEN_INR = 0.00003
    RATE_PER_OUTPUT_TOKEN_INR = 0.00009

    _daily_spend: Dict[str, float] = {}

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
    ) -> float:
        day = date_str or datetime.date.today().isoformat()
        cost = cls.calculate_cost_inr(prompt_tokens, completion_tokens)
        cls._daily_spend[day] = cls._daily_spend.get(day, 0.0) + cost
        return cost

    @classmethod
    def get_daily_spend_inr(cls, date_str: Optional[str] = None) -> float:
        day = date_str or datetime.date.today().isoformat()
        return round(cls._daily_spend.get(day, 0.0), 4)

    @classmethod
    def reset_daily_spend(cls, date_str: Optional[str] = None) -> None:
        if date_str:
            cls._daily_spend[date_str] = 0.0
        else:
            cls._daily_spend.clear()
