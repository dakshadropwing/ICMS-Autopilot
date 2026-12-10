"""
Latency, token count, and performance metrics for AI invocations.
"""
from app.ai.monitoring.telemetry import AITelemetryManager
from app.ai.monitoring.token_counter import TokenCounter


class MetricsCollector:
    """Formats AITelemetryManager's real, already-recorded event stats as a
    Prometheus text-exposition scrape (app/api/ai.py's /monitoring/metrics).
    No metric here is invented — each line is a real aggregate over the
    actual events AITelemetryManager.record_event() has recorded this
    process's lifetime (an in-memory, per-process counter, not persisted)."""

    def generate_prometheus_output(self) -> str:
        stats = AITelemetryManager.get_aggregate_stats()
        lines = [
            "# HELP icms_ai_invocations_total Total AI tool/agent invocations recorded this process.",
            "# TYPE icms_ai_invocations_total counter",
            f"icms_ai_invocations_total {stats['total_invocations']}",
            "# HELP icms_ai_success_rate_percent Share of recorded invocations that succeeded.",
            "# TYPE icms_ai_success_rate_percent gauge",
            f"icms_ai_success_rate_percent {stats['success_rate']}",
            "# HELP icms_ai_latency_avg_ms Average recorded invocation latency in milliseconds.",
            "# TYPE icms_ai_latency_avg_ms gauge",
            f"icms_ai_latency_avg_ms {stats['avg_latency_ms']}",
            "# HELP icms_ai_tokens_total Total prompt+completion tokens recorded.",
            "# TYPE icms_ai_tokens_total counter",
            f"icms_ai_tokens_total {stats['total_tokens']}",
            "# HELP icms_ai_cost_inr_total Total estimated AI cost in INR recorded this process.",
            "# TYPE icms_ai_cost_inr_total counter",
            f"icms_ai_cost_inr_total {stats['total_cost_inr']}",
        ]
        return "\n".join(lines) + "\n"


metrics_collector = MetricsCollector()

__all__ = ["AITelemetryManager", "TokenCounter", "MetricsCollector", "metrics_collector"]
