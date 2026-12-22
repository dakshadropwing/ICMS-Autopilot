"""Application & AI Prometheus metrics exporter (E-5).

Exports real, cross-worker Redis-backed operational counters and gauges:
  - HTTP request totals by status code / class (`http_requests_total`, `icms_http_5xx_errors_total`)
  - Celery Beat scheduler heartbeat timestamp, age, and up status (`icms_celery_scheduler_up`)
  - Daily LLM spend, budget, utilization %, tokens, and circuit breaker state (`icms_ai_*`)
  - Broker queue depths (`icms_celery_queue_depth`, `icms_celery_queue_depth_total`)
"""
from __future__ import annotations

import time
from typing import Iterable, Optional

from app.core import redis_state
from app.core.config import settings

_HTTP_COUNTS_HASH = "metrics:http:requests"
_BEAT_HEARTBEAT_KEY = "metrics:celery:beat_last_heartbeat_ts"
_WORKER_HEARTBEAT_KEY = "metrics:celery:worker_last_heartbeat_ts"
_DEFAULT_QUEUES = ("celery", "ai_default", "ai_high", "ai_dlq")
_SCHEDULER_STALE_SECONDS = 180.0


def record_http_request(status_code: int) -> None:
    """Increment Redis-backed request counter by status and detect 5xx spikes."""
    try:
        code = int(status_code)
    except (TypeError, ValueError):
        return
    cls_label = f"{max(1, code // 100)}xx"
    client = redis_state.get_state_client()
    try:
        client.incrby(f"{_HTTP_COUNTS_HASH}:{code}", 1)
        client.incrby(f"{_HTTP_COUNTS_HASH}:class:{cls_label}", 1)
    except Exception:
        pass


def record_beat_heartbeat(timestamp: Optional[float] = None) -> float:
    ts = float(timestamp if timestamp is not None else time.time())
    redis_state.set_json(_BEAT_HEARTBEAT_KEY, ts, ttl_seconds=86400)
    return ts


def record_worker_heartbeat(timestamp: Optional[float] = None) -> float:
    ts = float(timestamp if timestamp is not None else time.time())
    redis_state.set_json(_WORKER_HEARTBEAT_KEY, ts, ttl_seconds=86400)
    return ts


def get_beat_heartbeat_timestamp() -> Optional[float]:
    val = redis_state.get_json(_BEAT_HEARTBEAT_KEY)
    try:
        return float(val) if val is not None else None
    except (TypeError, ValueError):
        return None


def get_queue_depths(queues: Iterable[str] = _DEFAULT_QUEUES) -> dict[str, int]:
    depths: dict[str, int] = {}
    for q in queues:
        depths[q] = redis_state.get_list_length(q)
    return depths


def reset_metrics_state() -> None:
    redis_state.delete_prefix(f"{_HTTP_COUNTS_HASH}:")
    redis_state.delete_key(_BEAT_HEARTBEAT_KEY)
    redis_state.delete_key(_WORKER_HEARTBEAT_KEY)


def generate_prometheus_metrics() -> str:
    """Render complete Prometheus text exposition payload."""
    from app.ai.monitoring.cost_tracker import CostTracker
    from app.ai.monitoring.circuit_breaker import AICircuitBreaker
    from app.ai.monitoring.metrics import metrics_collector

    now = time.time()
    lines = []

    # 1. HTTP request counts (for Elevated5xxErrorRate & traffic rate alerts)
    lines.append("# HELP http_requests_total Total HTTP requests handled by status class and code.")
    lines.append("# TYPE http_requests_total counter")
    client = redis_state.get_state_client()
    count_2xx = 0
    count_4xx = 0
    count_5xx = 0
    try:
        count_2xx = int(float(client.get(f"{_HTTP_COUNTS_HASH}:class:2xx") or 0))
        count_4xx = int(float(client.get(f"{_HTTP_COUNTS_HASH}:class:4xx") or 0))
        count_5xx = int(float(client.get(f"{_HTTP_COUNTS_HASH}:class:5xx") or 0))
    except Exception:
        pass
    lines.append(f'http_requests_total{{status="200"}} {count_2xx}')
    lines.append(f'http_requests_total{{status="400"}} {count_4xx}')
    lines.append(f'http_requests_total{{status="500"}} {count_5xx}')

    lines.append("# HELP icms_http_5xx_errors_total Total HTTP 5xx server error responses.")
    lines.append("# TYPE icms_http_5xx_errors_total counter")
    lines.append(f"icms_http_5xx_errors_total {count_5xx}")

    # 2. Scheduler / Celery Beat liveness
    beat_ts = get_beat_heartbeat_timestamp()
    worker_ts = redis_state.get_json(_WORKER_HEARTBEAT_KEY)
    beat_age = (max(0.0, now - beat_ts) if beat_ts is not None else 999999.0)
    scheduler_up = 1 if (beat_ts is not None and beat_age <= _SCHEDULER_STALE_SECONDS) else 0

    lines.append("# HELP icms_celery_beat_last_heartbeat_timestamp Unix timestamp of last Celery Beat heartbeat.")
    lines.append("# TYPE icms_celery_beat_last_heartbeat_timestamp gauge")
    lines.append(f"icms_celery_beat_last_heartbeat_timestamp {beat_ts if beat_ts is not None else 0}")

    lines.append("# HELP icms_celery_scheduler_heartbeat_age_seconds Seconds since last Celery Beat heartbeat.")
    lines.append("# TYPE icms_celery_scheduler_heartbeat_age_seconds gauge")
    lines.append(f"icms_celery_scheduler_heartbeat_age_seconds {round(beat_age, 2)}")

    lines.append("# HELP icms_celery_scheduler_up 1 if Celery Beat reported within threshold, else 0.")
    lines.append("# TYPE icms_celery_scheduler_up gauge")
    lines.append(f"icms_celery_scheduler_up {scheduler_up}")

    worker_up = 1 if (worker_ts is not None and (now - float(worker_ts)) <= _SCHEDULER_STALE_SECONDS) else 0
    lines.append("# HELP icms_celery_worker_up 1 if Celery worker health ping reported within threshold, else 0.")
    lines.append("# TYPE icms_celery_worker_up gauge")
    lines.append(f"icms_celery_worker_up {worker_up}")

    # 3. Queue depth
    depths = get_queue_depths()
    total_depth = sum(depths.values())
    lines.append("# HELP icms_celery_queue_depth Number of queued messages in each broker queue.")
    lines.append("# TYPE icms_celery_queue_depth gauge")
    for q_name, q_depth in depths.items():
        lines.append(f'icms_celery_queue_depth{{queue="{q_name}"}} {q_depth}')
    lines.append("# HELP icms_celery_queue_depth_total Total queued messages across broker queues.")
    lines.append("# TYPE icms_celery_queue_depth_total gauge")
    lines.append(f"icms_celery_queue_depth_total {total_depth}")

    # 4. Daily LLM spend & budget utilization
    daily_spend = CostTracker.get_daily_spend_inr()
    daily_tokens = CostTracker.get_daily_tokens()
    budget_inr = float(getattr(settings, "AI_DAILY_BUDGET_INR", 5000.0))
    util_pct = round((daily_spend / budget_inr) * 100.0, 2) if budget_inr > 0 else 0.0
    cb_open = 1 if AICircuitBreaker.is_open() else 0

    lines.append("# HELP icms_ai_daily_spend_inr Cumulative daily LLM spend in INR.")
    lines.append("# TYPE icms_ai_daily_spend_inr gauge")
    lines.append(f"icms_ai_daily_spend_inr {daily_spend}")

    lines.append("# HELP icms_ai_daily_budget_inr Configured global daily LLM budget in INR.")
    lines.append("# TYPE icms_ai_daily_budget_inr gauge")
    lines.append(f"icms_ai_daily_budget_inr {budget_inr}")

    lines.append("# HELP icms_ai_budget_utilization_percent Percentage of daily global LLM budget consumed.")
    lines.append("# TYPE icms_ai_budget_utilization_percent gauge")
    lines.append(f"icms_ai_budget_utilization_percent {util_pct}")

    lines.append("# HELP icms_ai_daily_tokens Cumulative daily LLM tokens across tenants.")
    lines.append("# TYPE icms_ai_daily_tokens gauge")
    lines.append(f"icms_ai_daily_tokens {daily_tokens}")

    lines.append("# HELP icms_ai_circuit_breaker_open 1 if global AI budget circuit breaker is open, else 0.")
    lines.append("# TYPE icms_ai_circuit_breaker_open gauge")
    lines.append(f"icms_ai_circuit_breaker_open {cb_open}")

    # 5. Append Hub Management SRE operational counters
    from app.core.hub_observability import hub_prometheus_lines

    lines.extend(hub_prometheus_lines())

    # 6. Append per-process AI invocation metrics from MetricsCollector
    base_text = metrics_collector.generate_prometheus_output().strip()
    if base_text:
        lines.append(base_text)

    return "\n".join(lines) + "\n"
