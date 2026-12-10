"""Verification tests for Priority 3 Step 2 (E-5 Metrics & Alerts, A-6 GitHub Audit Log Review)."""
import os
import sys
import time

import yaml

from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.cost_tracker import CostTracker
from app.core import metrics, redis_state
from app.core.celery_app import celery_app
from app.core.config import settings
from app.core.redis_state import InMemoryRedisFallback
from app.tasks import task_beat_heartbeat, task_health_ping


REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_e5_metrics_endpoint_exports_all_four_signals(client):
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    try:
        metrics.reset_metrics_state()
        CostTracker.reset_daily_spend()
        AICircuitBreaker.reset_circuit()

        # 1. HTTP requests & 5xx errors tracked
        client.get("/api/health")
        metrics.record_http_request(500)
        metrics.record_http_request(500)

        # 2. Scheduler stopped (missing heartbeat) -> icms_celery_scheduler_up == 0
        resp_stopped = client.get("/api/metrics")
        assert resp_stopped.status_code == 200
        assert "text/plain" in resp_stopped.headers.get("content-type", "")
        text1 = resp_stopped.text
        assert 'http_requests_total{status="500"} 2' in text1
        assert "icms_http_5xx_errors_total 2" in text1
        assert "icms_celery_scheduler_up 0" in text1

        # 3. Beat heartbeat & worker ping turn scheduler/worker UP == 1
        task_beat_heartbeat()
        task_health_ping()

        # 4. LLM spend & queue depth reflected from Redis
        old_budget = settings.AI_DAILY_BUDGET_INR
        try:
            settings.AI_DAILY_BUDGET_INR = 10.0
            CostTracker.record_usage(prompt_tokens=200_000, completion_tokens=50_000, tenant_id=1)  # ₹10.50 -> >100%
            AICircuitBreaker.check_budget_available(custom_budget_limit=10.0)
            shared_redis.rpush("celery", "job1", "job2", "job3")
            shared_redis.rpush("ai_dlq", "failed1")

            resp_active = client.get("/api/metrics")
            assert resp_active.status_code == 200
            text2 = resp_active.text
            assert "icms_celery_scheduler_up 1" in text2
            assert "icms_celery_worker_up 1" in text2
            assert 'icms_celery_queue_depth{queue="celery"} 3' in text2
            assert 'icms_celery_queue_depth{queue="ai_dlq"} 1' in text2
            assert "icms_celery_queue_depth_total 4" in text2
            assert "icms_ai_daily_spend_inr " in text2
            assert "icms_ai_budget_utilization_percent 105" in text2
            assert "icms_ai_circuit_breaker_open 1" in text2
        finally:
            settings.AI_DAILY_BUDGET_INR = old_budget
            CostTracker.reset_daily_spend()
            AICircuitBreaker.reset_circuit()
            metrics.reset_metrics_state()
    finally:
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()


def test_e5_celery_beat_and_prometheus_alert_rules():
    celery_app.loader.import_default_modules()
    assert "health.beat_heartbeat" in celery_app.tasks
    assert "scheduler-heartbeat" in (celery_app.conf.beat_schedule or {})

    with open(os.path.join(REPO_ROOT, "monitoring", "prometheus.yml"), encoding="utf-8") as fh:
        prom_cfg = yaml.safe_load(fh)
    jobs = {j["job_name"]: j for j in prom_cfg["scrape_configs"]}
    assert jobs["uniex_backend"]["metrics_path"] == "/api/metrics"

    with open(os.path.join(REPO_ROOT, "monitoring", "alert_rules.yml"), encoding="utf-8") as fh:
        rules_doc = yaml.safe_load(fh)
    rules = {r["alert"]: r for g in rules_doc["groups"] for r in g["rules"]}
    assert "Elevated5xxErrorRate" in rules
    assert "CelerySchedulerStopped" in rules
    assert "LLMSpendWarning80Pct" in rules
    assert "LLMSpendLimitReached" in rules
    assert "CeleryQueueDepthHigh" in rules
    assert "CeleryQueueDepthCritical" in rules
    assert "icms_celery_scheduler_up" in rules["CelerySchedulerStopped"]["expr"]
    assert "icms_ai_budget_utilization_percent" in rules["LLMSpendWarning80Pct"]["expr"]
    assert "icms_celery_queue_depth_total" in rules["CeleryQueueDepthHigh"]["expr"]


def test_e5_uniex_monitor_fires_and_resolves_metrics_alerts():
    sys.path.insert(0, os.path.join(REPO_ROOT, "scripts", "monitor"))
    import monitor_lib as lib
    import uniex_monitor as um

    cfg = lib.load_config(os.path.join(REPO_ROOT, "monitoring", "monitor.json"))
    assert "metrics_alerts" in cfg

    bad_prom = (
        "icms_celery_scheduler_up 0\n"
        "icms_celery_scheduler_heartbeat_age_seconds 300\n"
        "icms_ai_budget_utilization_percent 92.5\n"
        "icms_ai_circuit_breaker_open 0\n"
        "icms_celery_queue_depth_total 250\n"
    )
    ok_prom = (
        "icms_celery_scheduler_up 1\n"
        "icms_celery_scheduler_heartbeat_age_seconds 10\n"
        "icms_ai_budget_utilization_percent 20.0\n"
        "icms_ai_circuit_breaker_open 0\n"
        "icms_celery_queue_depth_total 3\n"
    )

    state = {}
    t_now = [1000.0]
    m_fail = um.Monitor(
        cfg,
        state=state,
        docker=None,
        now=lambda: t_now[0],
        metrics_probe=lambda url, timeout: (200, bad_prom, None),
    )
    m_fail.check_metrics_alerts()
    assert state["checks"]["celery-scheduler-stopped"]["firing"] is True
    assert state["checks"]["llm-spend-threshold"]["firing"] is True
    assert state["checks"]["queue-depth-high"]["firing"] is True

    # Recover after recover_after=2 consecutive clean passes
    m_ok = um.Monitor(
        cfg,
        state=state,
        docker=None,
        now=lambda: t_now[0] + 60,
        metrics_probe=lambda url, timeout: (200, ok_prom, None),
    )
    m_ok.check_metrics_alerts()
    m_ok.check_metrics_alerts()
    assert state["checks"]["celery-scheduler-stopped"]["firing"] is False
    assert state["checks"]["llm-spend-threshold"]["firing"] is False
    assert state["checks"]["queue-depth-high"]["firing"] is False


def test_a6_github_audit_log_review_doc_present_and_complete():
    doc_path = os.path.join(REPO_ROOT, "docs", "security", "GITHUB_AUDIT_LOG_REVIEW_A6.md")
    assert os.path.isfile(doc_path)
    content = open(doc_path, encoding="utf-8").read().lower()
    for required_topic in ("login", "token", "key", "author account #1", "author account #2", "autopilot_golive_review.pdf", "check_no_payload.py"):
        assert required_topic in content
