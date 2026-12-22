"""Hub Management SRE Observability: Structured Logging, Metrics, Health & Alerts.

Provides:
- Tenant/Hub/Actor/Correlation-tagged structured JSON logging on `icms.hub.ops`
  with recursive secret & customer PII redaction (`redact()` + key scrub).
- Multi-worker Redis-backed operational counters (`metrics:hub:...`).
- Live SQL operational metrics across Hub, Handover, Inventory, Dispatch & Staff.
- Threshold alert evaluation matching `monitoring/alert_rules.yml`.
- Sanitized dependency health probes (DB, Redis, workers, AI, shipment/inventory/dispatch).
"""

from __future__ import annotations

import datetime
import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import and_, case, exists, func, text
from sqlalchemy.orm import Session

from app.core import redis_state, request_context
from app.core.config import settings
from app.core.observability import redact

hub_ops_logger = logging.getLogger("icms.hub.ops")
hub_ops_logger.setLevel(logging.INFO)

_HUB_METRIC_PREFIX = "metrics:hub"

# Keys whose values are stripped before hitting structured logs (PII / credentials).
_SCRUB_KEYS = {
    "password",
    "hashed_password",
    "token",
    "confirmation_token",
    "secret",
    "api_key",
    "phone",
    "mobile",
    "sender_phone",
    "receiver_phone",
    "email",
    "actor_email",
    "sender_email",
    "receiver_email",
    "sender_address",
    "receiver_address",
    "address",
    "Authorization",
    "authorization",
}

ALERT_THRESHOLDS = {
    "inventory_discrepancy_rate_pct": 5.0,
    "delayed_handovers_count": 5,
    "dispatch_failures_count": 3,
    "capacity_exceeded_hubs": 1,
    "merge_failures_count": 1,
    "duplicate_scans_count": 10,
    "unauthorized_access_count": 5,
    "report_latency_p95_ms": 1000.0,
}


def sanitize_log_payload(value: Any, *, depth: int = 0) -> Any:
    """Recursively scrub secrets, credentials, and customer PII from structured logs."""
    if depth > 4:
        return "[truncated]"
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, dict):
        cleaned: Dict[str, Any] = {}
        for k, v in list(value.items())[:30]:
            ks = str(k)
            if ks.lower() in _SCRUB_KEYS:
                cleaned[ks] = "[redacted]"
            else:
                cleaned[ks] = sanitize_log_payload(v, depth=depth + 1)
        return cleaned
    if isinstance(value, (list, tuple, set)):
        return [sanitize_log_payload(v, depth=depth + 1) for v in list(value)[:25]]
    return redact(str(value), limit=240)


def new_operation_id(prefix: str = "hop") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


def log_hub_event(
    event: str,
    *,
    tenant_id: Optional[int],
    hub_id: Optional[int],
    actor_id: Optional[int],
    operation_id: Optional[str] = None,
    result: str = "success",
    details: Optional[Dict[str, Any]] = None,
    level: str = "info",
    latency_ms: Optional[float] = None,
) -> Dict[str, Any]:
    """Emit one structured JSON log record for a Hub Management operation."""
    corr_id = request_context.current_request_id()
    op_id = operation_id or new_operation_id()
    record: Dict[str, Any] = {
        "ts": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "service": settings.SERVICE_NAME,
        "environment": settings.ENV,
        "event": str(event),
        "tenant_id": int(tenant_id) if tenant_id is not None else None,
        "hub_id": int(hub_id) if hub_id is not None else None,
        "actor_id": int(actor_id) if actor_id is not None else None,
        "operation_id": op_id,
        "correlation_id": corr_id or op_id,
        "result": str(result),
    }
    if latency_ms is not None:
        record["latency_ms"] = round(float(latency_ms), 2)
    if details:
        record["details"] = sanitize_log_payload(details)

    line = json.dumps(record, default=str, sort_keys=True)
    hub_ops_logger.disabled = False
    if hub_ops_logger.level == logging.NOTSET or hub_ops_logger.level > logging.INFO:
        hub_ops_logger.setLevel(logging.INFO)
    log_fn = getattr(hub_ops_logger, level.lower(), hub_ops_logger.info)
    log_fn(line)
    return record


# ---------------------------------------------------------------------------
# Redis-backed hub operational counters
# ---------------------------------------------------------------------------
def _counter_key(tenant_id: Optional[int], metric: str) -> str:
    tid = int(tenant_id) if tenant_id is not None else 0
    return f"{_HUB_METRIC_PREFIX}:t{tid}:{metric}"


def incr_hub_counter(tenant_id: Optional[int], metric: str, amount: int = 1) -> None:
    try:
        client = redis_state.get_state_client()
        client.incrby(_counter_key(tenant_id, metric), int(amount))
        client.incrby(_counter_key(None, metric), int(amount))
    except Exception:
        pass


def get_hub_counter(tenant_id: Optional[int], metric: str) -> int:
    try:
        val = redis_state.get_state_client().get(_counter_key(tenant_id, metric))
        return int(float(val or 0))
    except Exception:
        return 0


def record_report_latency(tenant_id: Optional[int], elapsed_ms: float) -> None:
    ms_int = max(0, int(round(elapsed_ms)))
    incr_hub_counter(tenant_id, "report_latency_ms_total", ms_int)
    incr_hub_counter(tenant_id, "report_generations_total", 1)
    if elapsed_ms >= ALERT_THRESHOLDS["report_latency_p95_ms"]:
        incr_hub_counter(tenant_id, "report_high_latency_total", 1)


def reset_hub_metrics() -> None:
    redis_state.delete_prefix(f"{_HUB_METRIC_PREFIX}:")


# ---------------------------------------------------------------------------
# SQL Operational Metrics Snapshot (Section 3)
# ---------------------------------------------------------------------------
def collect_hub_operational_metrics(db: Session, *, tenant_id: int) -> Dict[str, Any]:
    """Compute live tenant-scoped operational metrics across Hub, Handover, Inventory, Dispatch & Staff."""
    from app.models.cash import Exception_
    from app.models.hub import Hub
    from app.models.hub_operations import (
        HubDispatchLane,
        HubHandover,
        HubInventoryRecord,
    )
    from app.models.manifest import Manifest
    from app.models.shipment import Shipment
    from app.models.user import User

    now = datetime.datetime.utcnow()
    cutoff_48h = now - datetime.timedelta(hours=48)
    cutoff_24h = now - datetime.timedelta(hours=24)

    # 1. Hub metrics & capacity utilization
    hub_rows = db.query(Hub).filter(Hub.tenant_id == tenant_id).all()
    active_hubs = sum(1 for h in hub_rows if h.is_active)
    inactive_hubs = len(hub_rows) - active_hubs
    total_capacity = sum(int(h.daily_capacity or 0) for h in hub_rows if h.is_active)

    inv_by_hub = dict(
        db.query(HubInventoryRecord.hub_id, func.count(HubInventoryRecord.id))
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.custody_state != "released",
        )
        .group_by(HubInventoryRecord.hub_id)
        .all()
    )
    capacity_exceeded_hubs = 0
    for h in hub_rows:
        if h.is_active and (h.daily_capacity or 0) > 0:
            if inv_by_hub.get(h.id, 0) > int(h.daily_capacity):
                capacity_exceeded_hubs += 1

    total_active_inventory = sum(inv_by_hub.values())
    capacity_utilization_pct = (
        round((total_active_inventory / total_capacity) * 100.0, 2)
        if total_capacity > 0
        else 0.0
    )

    hub_ids = [h.id for h in hub_rows]
    operational_exceptions = (
        int(
            db.query(func.count(Exception_.id))
            .join(Shipment, Exception_.shipment_id == Shipment.id)
            .filter(
                Shipment.tenant_id == tenant_id,
                Exception_.status == "open",
                Shipment.hub_id.in_(hub_ids) if hub_ids else False,
            )
            .scalar()
            or 0
        )
        if hub_ids
        else 0
    )

    # 2. Handover metrics
    ho_agg = (
        db.query(
            func.count(HubHandover.id),
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.to_hub_id.isnot(None),
                            HubHandover.status.in_(("pending", "in_transit", "arrived")),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.from_hub_id.isnot(None),
                            HubHandover.status.in_(("draft", "pending", "in_transit")),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            func.sum(case((HubHandover.status.in_(("in_transit", "arrived")), 1), else_=0)),
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.status.in_(("pending", "in_transit", "arrived")),
                            HubHandover.created_at <= cutoff_24h,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            func.sum(case((HubHandover.status == "rejected", 1), else_=0)),
            func.sum(case((HubHandover.status == "discrepancy", 1), else_=0)),
        )
        .filter(HubHandover.tenant_id == tenant_id)
        .first()
    )
    total_handovers = int((ho_agg[0] if ho_agg else 0) or 0)
    incoming_handovers = int((ho_agg[1] if ho_agg else 0) or 0)
    outgoing_handovers = int((ho_agg[2] if ho_agg else 0) or 0)
    pending_acceptance = int((ho_agg[3] if ho_agg else 0) or 0)
    delayed_handovers = int((ho_agg[4] if ho_agg else 0) or 0)
    rejected_handovers = int((ho_agg[5] if ho_agg else 0) or 0)
    discrepancy_handovers = int((ho_agg[6] if ho_agg else 0) or 0)
    handover_discrepancy_rate_pct = (
        round((discrepancy_handovers / total_handovers) * 100.0, 2)
        if total_handovers > 0
        else 0.0
    )

    # 3. Inventory metrics
    inv_agg = (
        db.query(
            func.count(HubInventoryRecord.id),
            func.sum(case((HubInventoryRecord.arrived_at <= cutoff_48h, 1), else_=0)),
            func.sum(case((HubInventoryRecord.condition_status == "missing", 1), else_=0)),
            func.sum(case((HubInventoryRecord.condition_status.in_(("damaged", "tampered")), 1), else_=0)),
        )
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.custody_state != "released",
        )
        .first()
    )
    physical_inventory_count = int((inv_agg[0] if inv_agg else 0) or 0)
    aging_parcels = int((inv_agg[1] if inv_agg else 0) or 0)
    missing_parcels = int((inv_agg[2] if inv_agg else 0) or 0)
    damaged_parcels = int((inv_agg[3] if inv_agg else 0) or 0)
    unscanned_parcels = int(
        db.query(func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id.isnot(None),
            Shipment.status.in_(("received_hub", "weight_verified", "processing")),
            ~exists().where(
                and_(
                    HubInventoryRecord.tenant_id == tenant_id,
                    HubInventoryRecord.shipment_id == Shipment.id,
                    HubInventoryRecord.custody_state != "released",
                )
            ),
        )
        .scalar()
        or 0
    )
    reconcile_discrepancies = get_hub_counter(tenant_id, "reconcile_discrepancies")
    inv_discrepancy_denom = max(physical_inventory_count, 1)
    inventory_discrepancy_rate_pct = round(
        ((missing_parcels + damaged_parcels) / inv_discrepancy_denom) * 100.0, 2
    ) if physical_inventory_count > 0 else 0.0

    # 4. Dispatch metrics
    staged_shipments = int(
        db.query(func.count(HubInventoryRecord.id))
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.custody_state == "staged_dispatch",
        )
        .scalar()
        or 0
    )
    dispatches_completed = int(
        db.query(func.count(Manifest.id))
        .filter(Manifest.tenant_id == tenant_id, Manifest.hub_id.isnot(None), Manifest.status == "dispatched")
        .scalar()
        or 0
    )
    dispatch_delays = int(
        db.query(func.count(Manifest.id))
        .filter(
            Manifest.tenant_id == tenant_id,
            Manifest.hub_id.isnot(None),
            Manifest.status == "generated",
            Manifest.created_at <= cutoff_24h,
        )
        .scalar()
        or 0
    )
    lanes = db.query(HubDispatchLane).filter(HubDispatchLane.tenant_id == tenant_id, HubDispatchLane.is_active.is_(True)).all()
    busy_lanes = sum(1 for ln in lanes if ln.status in ("loading", "dispatched"))
    lane_utilization_pct = (
        round((busy_lanes / len(lanes)) * 100.0, 2)
        if lanes
        else 0.0
    )

    # 5. Staff metrics
    staff_roles = ("hub_manager", "sorting_staff", "dispatch_staff", "pickup_executive", "driver")
    staff_agg = (
        db.query(
            func.sum(case((User.hub_id.isnot(None), 1), else_=0)),
            func.sum(case((and_(User.hub_id.isnot(None), User.is_on_duty.is_(True)), 1), else_=0)),
            func.sum(case((User.hub_id.is_(None), 1), else_=0)),
        )
        .filter(User.tenant_id == tenant_id, User.is_active.is_(True), User.role.in_(staff_roles))
        .first()
    )
    assigned_crew = int((staff_agg[0] if staff_agg else 0) or 0)
    on_duty_staff = int((staff_agg[1] if staff_agg else 0) or 0)
    unassigned_staff = int((staff_agg[2] if staff_agg else 0) or 0)

    rep_count = get_hub_counter(tenant_id, "report_generations_total")
    rep_ms_sum = get_hub_counter(tenant_id, "report_latency_ms_total")

    snapshot = {
        "tenant_id": tenant_id,
        "hub": {
            "active_hubs": active_hubs,
            "inactive_hubs": inactive_hubs,
            "capacity_utilization_pct": capacity_utilization_pct,
            "operational_exceptions": operational_exceptions,
            "capacity_exceeded_hubs": capacity_exceeded_hubs,
            "merge_failures": get_hub_counter(tenant_id, "merge_failures"),
        },
        "handover": {
            "incoming_handovers": incoming_handovers,
            "outgoing_handovers": outgoing_handovers,
            "pending_acceptance": pending_acceptance,
            "delayed_handovers": delayed_handovers,
            "rejected_handovers": rejected_handovers,
            "discrepancy_rate_pct": handover_discrepancy_rate_pct,
        },
        "inventory": {
            "physical_inventory_count": physical_inventory_count,
            "unscanned_parcels": unscanned_parcels,
            "aging_parcels": aging_parcels,
            "missing_parcels": missing_parcels,
            "damaged_parcels": damaged_parcels,
            "reconciliation_discrepancies": reconcile_discrepancies,
            "discrepancy_rate_pct": inventory_discrepancy_rate_pct,
            "duplicate_scans": get_hub_counter(tenant_id, "duplicate_scans"),
        },
        "dispatch": {
            "staged_shipments": staged_shipments,
            "dispatches_completed": dispatches_completed,
            "dispatch_delays": dispatch_delays,
            "lane_utilization_pct": lane_utilization_pct,
            "manifest_failures": get_hub_counter(tenant_id, "manifest_failures"),
            "dispatch_failures": get_hub_counter(tenant_id, "dispatch_failures"),
        },
        "staff": {
            "assigned_crew": assigned_crew,
            "on_duty_staff": on_duty_staff,
            "unassigned_staff": unassigned_staff,
            "assignment_conflicts": get_hub_counter(tenant_id, "staff_assignment_conflicts"),
        },
        "security_and_latency": {
            "unauthorized_access": get_hub_counter(tenant_id, "unauthorized_access"),
            "report_generations": rep_count,
            "report_avg_latency_ms": round(rep_ms_sum / rep_count, 2) if rep_count > 0 else 0.0,
            "report_high_latency_events": get_hub_counter(tenant_id, "report_high_latency_total"),
        },
    }
    snapshot["alerts"] = evaluate_hub_alerts(snapshot)
    return snapshot


def evaluate_hub_alerts(metrics_snapshot: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Evaluate all 8 Section 7 SRE alerting conditions against live snapshot & counters."""
    alerts: List[Dict[str, Any]] = []
    hub_m = metrics_snapshot.get("hub", {})
    ho_m = metrics_snapshot.get("handover", {})
    inv_m = metrics_snapshot.get("inventory", {})
    disp_m = metrics_snapshot.get("dispatch", {})
    sec_m = metrics_snapshot.get("security_and_latency", {})

    checks = [
        (
            "HubInventoryDiscrepancyHigh",
            "warning",
            inv_m.get("discrepancy_rate_pct", 0.0) >= ALERT_THRESHOLDS["inventory_discrepancy_rate_pct"],
            inv_m.get("discrepancy_rate_pct", 0.0),
            ALERT_THRESHOLDS["inventory_discrepancy_rate_pct"],
            "Abnormal inventory missing/damaged discrepancy rate detected.",
        ),
        (
            "HubDelayedHandoversHigh",
            "warning",
            ho_m.get("delayed_handovers", 0) >= ALERT_THRESHOLDS["delayed_handovers_count"],
            ho_m.get("delayed_handovers", 0),
            ALERT_THRESHOLDS["delayed_handovers_count"],
            "Delayed inter-hub handovers (>24h open) exceeded threshold.",
        ),
        (
            "HubRepeatedDispatchFailures",
            "critical",
            (disp_m.get("dispatch_failures", 0) + disp_m.get("manifest_failures", 0)) >= ALERT_THRESHOLDS["dispatch_failures_count"],
            disp_m.get("dispatch_failures", 0) + disp_m.get("manifest_failures", 0),
            ALERT_THRESHOLDS["dispatch_failures_count"],
            "Repeated dispatch or manifest preparation failures detected.",
        ),
        (
            "HubCapacityExceeded",
            "warning",
            hub_m.get("capacity_exceeded_hubs", 0) >= ALERT_THRESHOLDS["capacity_exceeded_hubs"],
            hub_m.get("capacity_exceeded_hubs", 0),
            ALERT_THRESHOLDS["capacity_exceeded_hubs"],
            "One or more active hubs exceeded configured daily parcel capacity.",
        ),
        (
            "HubMergeFailed",
            "critical",
            hub_m.get("merge_failures", 0) >= ALERT_THRESHOLDS["merge_failures_count"],
            hub_m.get("merge_failures", 0),
            ALERT_THRESHOLDS["merge_failures_count"],
            "Hub merge execution failed; inspect HubMergeLog recovery state.",
        ),
        (
            "HubDuplicateScansSpike",
            "warning",
            inv_m.get("duplicate_scans", 0) >= ALERT_THRESHOLDS["duplicate_scans_count"],
            inv_m.get("duplicate_scans", 0),
            ALERT_THRESHOLDS["duplicate_scans_count"],
            "Repeated duplicate inward scans detected on hub floor.",
        ),
        (
            "HubUnauthorizedAccessSpike",
            "critical",
            sec_m.get("unauthorized_access", 0) >= ALERT_THRESHOLDS["unauthorized_access_count"],
            sec_m.get("unauthorized_access", 0),
            ALERT_THRESHOLDS["unauthorized_access_count"],
            "Repeated cross-hub/unauthorized hub access attempts blocked.",
        ),
        (
            "HubReportLatencyHigh",
            "warning",
            sec_m.get("report_high_latency_events", 0) >= 1 or sec_m.get("report_avg_latency_ms", 0.0) >= ALERT_THRESHOLDS["report_latency_p95_ms"],
            sec_m.get("report_avg_latency_ms", 0.0),
            ALERT_THRESHOLDS["report_latency_p95_ms"],
            "Hub report generation latency exceeded 1000ms SLO.",
        ),
    ]
    for name, severity, firing, current_val, threshold, summary in checks:
        alerts.append(
            {
                "alert": name,
                "severity": severity,
                "firing": bool(firing),
                "current": current_val,
                "threshold": threshold,
                "summary": summary,
            }
        )
    return alerts


# ---------------------------------------------------------------------------
# Sanitized Health Check (Section 6)
# ---------------------------------------------------------------------------
def check_hub_subsystem_health(db: Session, *, tenant_id: int) -> Dict[str, Any]:
    """Verify DB, Redis, Celery workers, AI provider, and Shipment/Inventory/Dispatch services.

    Never leaks raw connection strings, hostnames, credentials, or internal tracebacks.
    """
    from app.core.celery_app import celery_app
    from app.core.metrics import get_beat_heartbeat_timestamp

    components: Dict[str, Dict[str, Any]] = {}

    # 1. Database
    t0 = time.perf_counter()
    try:
        db.execute(text("SELECT 1"))
        components["database"] = {"status": "ok", "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2)}
    except Exception:
        components["database"] = {"status": "down"}

    # 2. Redis (non-fatal fallback in dev, degraded when configured Redis unreachable)
    try:
        if not settings.REDIS_URL:
            components["redis"] = {"status": "fallback_memory", "configured": False}
        else:
            import redis

            redis.from_url(settings.REDIS_URL, socket_connect_timeout=1, socket_timeout=1).ping()
            components["redis"] = {"status": "ok", "configured": True}
    except Exception:
        components["redis"] = {"status": "degraded", "configured": True}

    # 3. Background workers (Celery beat heartbeat age + registered tasks count)
    beat_ts = get_beat_heartbeat_timestamp()
    worker_tasks = len([k for k in (celery_app.tasks or {}) if not str(k).startswith("celery.")])
    if beat_ts is not None and (time.time() - beat_ts) <= 180.0:
        components["background_workers"] = {"status": "ok", "registered_tasks": worker_tasks}
    else:
        components["background_workers"] = {"status": "no_recent_heartbeat", "registered_tasks": worker_tasks}

    # 4. AI provider / circuit breaker (no API keys exposed)
    try:
        from app.ai.monitoring.circuit_breaker import AICircuitBreaker

        cb_open = AICircuitBreaker.is_open()
        has_ai_key = bool(
            getattr(settings, "OPENAI_API_KEY", "")
            or getattr(settings, "GEMINI_API_KEY", "")
            or getattr(settings, "ANTHROPIC_API_KEY", "")
        )
        components["ai_provider"] = {
            "status": "circuit_open" if cb_open else ("configured" if has_ai_key else "deterministic_only"),
            "circuit_breaker_open": cb_open,
        }
    except Exception:
        components["ai_provider"] = {"status": "unknown"}

    # 5-7. Core logistics services (lightweight tenant-scoped query/service readiness)
    try:
        from app.models.shipment import Shipment

        db.query(Shipment.id).filter(Shipment.tenant_id == tenant_id).limit(1).all()
        components["shipment_service"] = {"status": "ok"}
    except Exception:
        components["shipment_service"] = {"status": "down"}

    try:
        from app.models.hub_operations import HubInventoryRecord

        db.query(HubInventoryRecord.id).filter(HubInventoryRecord.tenant_id == tenant_id).limit(1).all()
        components["inventory_service"] = {"status": "ok"}
    except Exception:
        components["inventory_service"] = {"status": "down"}

    try:
        from app.models.hub_operations import HubDispatchLane

        db.query(HubDispatchLane.id).filter(HubDispatchLane.tenant_id == tenant_id).limit(1).all()
        components["dispatch_service"] = {"status": "ok"}
    except Exception:
        components["dispatch_service"] = {"status": "down"}

    critical_down = any(
        components[k]["status"] == "down"
        for k in ("database", "shipment_service", "inventory_service", "dispatch_service")
    )
    degraded = any(
        components[k]["status"] in ("degraded", "circuit_open")
        for k in ("redis", "ai_provider")
    )
    overall = "unhealthy" if critical_down else ("degraded" if degraded else "healthy")
    return {"status": overall, "components": components}


def hub_prometheus_lines() -> List[str]:
    """Export Redis-backed global Hub Management counters for Prometheus scraping."""
    pairs = [
        ("icms_hub_duplicate_scans_total", "Total duplicate inward hub scans blocked.", "duplicate_scans"),
        ("icms_hub_dispatch_failures_total", "Total hub lane dispatch failures.", "dispatch_failures"),
        ("icms_hub_manifest_failures_total", "Total hub manifest generation failures.", "manifest_failures"),
        ("icms_hub_merge_failures_total", "Total hub merge execution failures.", "merge_failures"),
        ("icms_hub_unauthorized_access_total", "Total unauthorized/cross-hub access blocks.", "unauthorized_access"),
        ("icms_hub_reconcile_discrepancies_total", "Total cycle-count missing/unexpected items observed.", "reconcile_discrepancies"),
        ("icms_hub_report_high_latency_total", "Total hub report requests exceeding 1000ms SLO.", "report_high_latency_total"),
    ]
    lines: List[str] = []
    for prom_name, help_text, metric_key in pairs:
        val = get_hub_counter(None, metric_key)
        lines.append(f"# HELP {prom_name} {help_text}")
        lines.append(f"# TYPE {prom_name} counter")
        lines.append(f"{prom_name} {val}")

    delayed_ho = 0
    exceeded_hubs = 0
    try:
        from app.database import SessionLocal
        from app.models.hub import Hub
        from app.models.hub_operations import HubHandover, HubInventoryRecord

        cutoff_24h = datetime.datetime.utcnow() - datetime.timedelta(hours=24)
        with SessionLocal() as s:
            delayed_ho = int(
                s.query(func.count(HubHandover.id))
                .filter(
                    HubHandover.status.in_(("pending", "in_transit", "arrived")),
                    HubHandover.created_at <= cutoff_24h,
                )
                .scalar()
                or 0
            )
            inv_counts = dict(
                s.query(HubInventoryRecord.hub_id, func.count(HubInventoryRecord.id))
                .filter(HubInventoryRecord.custody_state != "released")
                .group_by(HubInventoryRecord.hub_id)
                .all()
            )
            for h_id, cap in (
                s.query(Hub.id, Hub.daily_capacity)
                .filter(Hub.is_active.is_(True), Hub.daily_capacity > 0)
                .all()
            ):
                if inv_counts.get(h_id, 0) > int(cap):
                    exceeded_hubs += 1
    except Exception:
        pass

    lines.append("# HELP icms_hub_delayed_handovers Inter-hub handovers open > 24 hours.")
    lines.append("# TYPE icms_hub_delayed_handovers gauge")
    lines.append(f"icms_hub_delayed_handovers {delayed_ho}")

    lines.append("# HELP icms_hub_capacity_exceeded_hubs Active hubs exceeding configured daily parcel capacity.")
    lines.append("# TYPE icms_hub_capacity_exceeded_hubs gauge")
    lines.append(f"icms_hub_capacity_exceeded_hubs {exceeded_hubs}")
    return lines
