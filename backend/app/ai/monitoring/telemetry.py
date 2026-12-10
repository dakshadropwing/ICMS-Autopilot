"""
AI Execution Telemetry & Latency Monitoring.
Tracks execution times, error rates, token usage, and costs across all AI tools and agents.
"""
import time
import datetime
from typing import List, Dict, Any, Optional
from collections import deque

from app.ai.monitoring.cost_tracker import CostTracker


class AITelemetryManager:
    """Records real-time observability telemetry for AI operations."""

    _events: deque = deque(maxlen=500)

    @classmethod
    def record_event(
        cls,
        agent_name: str,
        tool_name: str,
        latency_ms: float,
        success: bool,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        error_message: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        cost = CostTracker.record_usage(prompt_tokens, completion_tokens, agent_name=agent_name)

        event = {
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "agent_name": agent_name,
            "tool_name": tool_name,
            "latency_ms": round(latency_ms, 2),
            "success": success,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": prompt_tokens + completion_tokens,
            "cost_inr": cost,
            "error_message": error_message,
            "metadata": metadata or {},
        }
        cls._events.append(event)
        return event

    @classmethod
    def get_recent_events(cls, limit: int = 50) -> List[Dict[str, Any]]:
        return list(cls._events)[-limit:]

    @classmethod
    def get_aggregate_stats(cls) -> Dict[str, Any]:
        total = len(cls._events)
        if total == 0:
            return {
                "total_invocations": 0,
                "success_rate": 100.0,
                "avg_latency_ms": 0.0,
                "total_tokens": 0,
                "total_cost_inr": 0.0,
            }

        successes = sum(1 for e in cls._events if e["success"])
        total_lat = sum(e["latency_ms"] for e in cls._events)
        tokens = sum(e["total_tokens"] for e in cls._events)
        costs = sum(e["cost_inr"] for e in cls._events)

        return {
            "total_invocations": total,
            "success_rate": round((successes / total) * 100.0, 1),
            "avg_latency_ms": round(total_lat / total, 2),
            "total_tokens": tokens,
            "total_cost_inr": round(costs, 4),
        }

    @classmethod
    def clear(cls) -> None:
        cls._events.clear()
