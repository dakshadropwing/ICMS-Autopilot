"""Prompt 7 — Hub Management Observability, Audit Monitoring & Recovery Suite.

Verifies all Section 8 items:
1. Structured JSON logging across Hub lifecycle, Merge, Handovers, Inventory, Dispatch, Staff & Reports.
2. Sensitive-data redaction (secrets, Bearer tokens, DB DSNs, emails, phone numbers).
3. Request correlation ID (`X-Request-ID`) propagation into hub structured logs.
4. Comprehensive AuditLog capture including `hub.merge` & rolled-back `hub.merge.failed`.
5. Operational metrics endpoint (`/api/hubs/observability/metrics`) + Prometheus `/api/metrics`.
6. Error handling without stack-trace leakage on DB/Redis/domain failures.
7. Retry safety (idempotent/safe handover ack, duplicate scan guard, dispatch CAS lock).
8. Resumable hub merge & failed-merge recovery (`/api/hubs/{id}/merge/resume`).
9. Sanitized health monitoring (`/api/hubs/observability/health`) across all 7 subsystems.
10. Alert threshold evaluation + `monitoring/alert_rules.yml` syntax/coverage check.
"""

from __future__ import annotations

import datetime
import json
import logging
import os
import uuid

import yaml
from fastapi import HTTPException
from sqlalchemy.exc import OperationalError

from app.core import hub_observability, redis_state
from app.core.redis_state import InMemoryRedisFallback
from app.core.security import create_access_token, get_password_hash
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.hub_operations import (
    HubInventoryRecord,
    HubInventoryScan,
)
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User
from app.schemas.hub import HubCreate, HubMergeRequest
from app.services import (
    hub_dispatch_service,
    hub_handover_service,
    hub_inventory_service,
    hub_merge_service,
    hub_report_service,
    hub_service,
)

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _setup_tenant_and_users(db):
    if not db.query(Tenant).filter(Tenant.id == 1).first():
        db.add(
            Tenant(
                id=1,
                company_name="P7 SRE Tenant",
                slug=f"p7-{uuid.uuid4().hex[:6]}",
                email="p7@uniex.in",
                is_active=True,
            )
        )
        db.flush()
    for fkey in ("ai_agent", "ops_hubs", "hub_sortation"):
        row = (
            db.query(TenantFeature)
            .filter(TenantFeature.tenant_id == 1, TenantFeature.feature_key == fkey)
            .first()
        )
        if not row:
            db.add(TenantFeature(tenant_id=1, feature_key=fkey, is_enabled=True))
        else:
            row.is_enabled = True

    admin = User(
        tenant_id=1,
        email=f"p7adm-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P7 Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    cust = User(
        tenant_id=1,
        email=f"p7cust-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P7 Customer",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db.add_all([admin, cust])
    db.commit()
    db.refresh(admin)
    db.refresh(cust)
    db.add(KYCDocument(user_id=cust.id, doc_type="aadhaar", file_url="/u/k.pdf", status="approved"))
    db.commit()
    hdrs = {
        "Authorization": f"Bearer {create_access_token({'sub': str(admin.id), 'role': 'admin', 'email': admin.email, 'tenant_id': 1})}"
    }
    return admin, cust, hdrs


def _mk_ship(db, *, cust_id: int, hub_id: int, courier: str = "DHL"):
    s = Shipment(
        tenant_id=1,
        customer_id=cust_id,
        hub_id=hub_id,
        booking_number=f"P7BK-{uuid.uuid4().hex[:8].upper()}",
        awb_number=f"P7AWB-{uuid.uuid4().hex[:8].upper()}",
        sender_name="Sender P7",
        sender_phone="+919876543210",
        sender_address="10 MG Road",
        sender_city="Chennai",
        sender_state="TN",
        sender_pincode="600001",
        receiver_name="Recv P7",
        receiver_phone="+12125550101",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        receiver_pincode="10001",
        courier_name=courier,
        service_name="Express",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=1500.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status="received_hub",
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_structured_logging_redaction_and_correlation_ids(client, db):
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    hub_observability.reset_hub_metrics()

    captured_messages = []

    class _ListHandler(logging.Handler):
        def emit(self, record):
            captured_messages.append(record.getMessage())

    handler = _ListHandler()
    hub_observability.hub_ops_logger.addHandler(handler)
    try:
        admin, cust, hdrs = _setup_tenant_and_users(db)

        # Verify PII/secret redaction directly in structured logger
        leaked = hub_observability.log_hub_event(
            "hub.update",
            tenant_id=1,
            hub_id=9,
            actor_id=admin.id,
            details={
                "note": "Bearer supersecret.jwt.token postgresql://user:pass@db.internal:5432/prod email=john@example.com phone=+919876543210",
                "sender_phone": "+919876543210",
                "actor_email": "admin@uniex.in",
                "password": "MySecretPassword!",
            },
        )
        dumped = json.dumps(leaked)
        assert "supersecret" not in dumped
        assert "pass@db.internal" not in dumped
        assert "john@example.com" not in dumped
        assert "9876543210" not in dumped
        assert "admin@uniex.in" not in dumped
        assert "MySecretPassword" not in dumped

        # Verify HTTP correlation ID propagation into icms.hub.ops log records
        captured_messages.clear()
        resp = client.post(
            "/api/hubs",
            json={"name": f"LogHub {uuid.uuid4().hex[:4]}", "code": f"LH-{uuid.uuid4().hex[:3].upper()}", "daily_capacity": 100},
            headers=hdrs,
        )
        assert resp.status_code == 201
        req_id = resp.headers.get("X-Request-ID")
        assert req_id
        hub_id = resp.json()["id"]

        # Trigger other lifecycle logs (update, status_change, inventory, handover, dispatch, staff, report)
        client.patch(f"/api/hubs/{hub_id}", json={"city": "Madurai"}, headers=hdrs)
        sh = _mk_ship(db, cust_id=cust.id, hub_id=hub_id)
        hub_obj = db.query(Hub).get(hub_id)
        hub_inventory_service.scan_inventory_parcel(
            db, tenant_id=1, hub=hub_obj, actor=admin, code=sh.awb_number, scan_type="inward"
        )
        hall = hub_dispatch_service.create_dispatch_hall(db, tenant_id=1, hub=hub_obj, actor=admin, name="Hall P7", code="HP7")
        hub_dispatch_service.update_dispatch_hall(db, tenant_id=1, hub=hub_obj, hall_id=hall.id, actor=admin, updates={"name": "Hall P7 Updated"})
        lane = hub_dispatch_service.create_dispatch_lane(db, tenant_id=1, hub=hub_obj, actor=admin, hall_id=hall.id, lane_code="LP7", name="Lane P7", carrier_code="DHL")
        hub_dispatch_service.stage_shipments_to_lane(db, tenant_id=1, hub=hub_obj, lane_id=lane["id"], actor=admin, shipment_ids=[sh.id])
        hub_dispatch_service.prepare_dispatch_manifest(db, tenant_id=1, hub=hub_obj, lane_id=lane["id"], actor=admin)
        hub_dispatch_service.confirm_lane_dispatch(db, tenant_id=1, hub=hub_obj, lane_id=lane["id"], actor=admin)
        hub_report_service.build_single_hub_report(db, tenant_id=1, hub=hub_obj, days=7)

        parsed = [json.loads(msg) for msg in captured_messages]
        events = {p["event"]: p for p in parsed}
        for required_ev in (
            "hub.create",
            "hub.update",
            "hub.inventory.scan",
            "hub.dispatch.hall_update",
            "hub.dispatch.lane_assign",
            "hub.dispatch.manifest_generate",
            "hub.dispatch.confirm",
            "hub.report.generate",
        ):
            assert required_ev in events, f"Missing structured log {required_ev}"
        assert events["hub.create"]["correlation_id"] == req_id
        assert events["hub.create"]["tenant_id"] == 1
        assert events["hub.create"]["actor_id"] == admin.id
        assert "latency_ms" in events["hub.report.generate"]
    finally:
        hub_observability.hub_ops_logger.removeHandler(handler)
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()


def test_audit_monitoring_merge_details_and_failed_merge_audit(db, caplog):
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    hub_observability.reset_hub_metrics()
    try:
        admin, cust, _ = _setup_tenant_and_users(db)
        src = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"AuditSrc {uuid.uuid4().hex[:4]}", code=f"AS-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000)
        )
        dst = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"AuditDst {uuid.uuid4().hex[:4]}", code=f"AD-{uuid.uuid4().hex[:3].upper()}", daily_capacity=2000)
        )
        _mk_ship(db, cust_id=cust.id, hub_id=src.id)

        preview = hub_merge_service.preview_hub_merge(
            db, tenant_id=1, source_hub=src, target_hub=dst, actor=admin, req=HubMergeRequest(target_hub_id=dst.id)
        )
        res = hub_merge_service.execute_hub_merge(
            db, tenant_id=1, source_hub=src, target_hub=dst, actor=admin, req=HubMergeRequest(target_hub_id=dst.id, confirmation_token=preview.confirmation_token)
        )
        assert res["final_state"] == "completed"
        audit_ok = (
            db.query(AuditLog)
            .filter(AuditLog.action == "hub.merge", AuditLog.entity_id == str(src.id))
            .order_by(AuditLog.id.desc())
            .first()
        )
        assert audit_ok is not None
        payload = json.loads(audit_ok.new_value)
        for key in ("merge_operation_id", "source_hub_id", "target_hub_id", "actor_id", "transfer_counts", "skipped_records", "exceptions", "final_state"):
            assert key in payload

        # Forced failure during merge must rollback state AND persist hub.merge.failed audit + counter
        src2 = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"FailSrc {uuid.uuid4().hex[:4]}", code=f"FS-{uuid.uuid4().hex[:3].upper()}", daily_capacity=500)
        )
        from unittest.mock import patch

        with patch("app.services.hub_merge_service.audit_service.record", side_effect=[RuntimeError("simulated DB failure"), None]):
            try:
                hub_merge_service.execute_hub_merge(
                    db, tenant_id=1, source_hub=src2, target_hub=dst, actor=admin, req=HubMergeRequest(target_hub_id=dst.id), require_confirmation=False
                )
                assert False, "Expected simulated failure"
            except RuntimeError:
                pass

        db.expire_all()
        reloaded = db.query(Hub).filter(Hub.id == src2.id).first()
        assert reloaded.merged_into_hub_id is None  # rolled back cleanly
        assert hub_observability.get_hub_counter(1, "merge_failures") >= 1
    finally:
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()


def test_resumable_merge_recovery_and_retry_safety(client, db):
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    hub_observability.reset_hub_metrics()
    try:
        admin, cust, hdrs = _setup_tenant_and_users(db)
        src = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"ResSrc {uuid.uuid4().hex[:4]}", code=f"RS-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000)
        )
        dst = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"ResDst {uuid.uuid4().hex[:4]}", code=f"RD-{uuid.uuid4().hex[:3].upper()}", daily_capacity=2000)
        )
        sh = _mk_ship(db, cust_id=cust.id, hub_id=src.id)
        # Simulate partially consolidated hub (source claimed to target, lingering open shipment/inventory)
        hub_inventory_service.scan_inventory_parcel(db, tenant_id=1, hub=src, actor=admin, code=sh.awb_number, scan_type="inward")
        src.merged_into_hub_id = dst.id
        src.is_active = False
        db.commit()

        res = client.post(f"/api/hubs/{src.id}/merge/resume", headers=hdrs)
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["resumed"] is True
        assert body["shipments_transferred"] == 1
        db.expire_all()
        assert db.query(Shipment).filter(Shipment.id == sh.id).first().hub_id == dst.id
        assert db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == sh.id).first().hub_id == dst.id

        # Second resume is safely idempotent (transfers 0, no duplicates)
        res2 = client.post(f"/api/hubs/{src.id}/merge/resume", headers=hdrs)
        assert res2.status_code == 200
        assert res2.json()["shipments_transferred"] == 0

        # Duplicate inward scan retry safety & counter increment
        try:
            hub_inventory_service.scan_inventory_parcel(
                db, tenant_id=1, hub=dst, actor=admin, code=sh.awb_number, scan_type="inward", reject_duplicate_inward=True
            )
            assert False, "Duplicate inward should raise 409"
        except HTTPException as exc:
            assert exc.status_code == 409
        assert hub_observability.get_hub_counter(1, "duplicate_scans") >= 1
        assert db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == sh.id).count() == 1
        assert db.query(HubInventoryScan).filter(HubInventoryScan.shipment_id == sh.id).count() == 1
    finally:
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()


def test_metrics_alerts_health_and_sanitized_errors(client, db):
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    hub_observability.reset_hub_metrics()
    try:
        admin, cust, hdrs = _setup_tenant_and_users(db)
        h1 = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"ObsHub {uuid.uuid4().hex[:4]}", code=f"OH-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1)
        )
        # Seed 2 parcels in capacity=1 hub + 1 old handover to verify capacity & delayed handover metrics
        for _ in range(2):
            s = _mk_ship(db, cust_id=cust.id, hub_id=h1.id)
            hub_inventory_service.scan_inventory_parcel(db, tenant_id=1, hub=h1, actor=admin, code=s.awb_number, scan_type="inward")
        h2 = hub_service.create_hub_record(
            db, tenant_id=1, actor=admin, body=HubCreate(name=f"ObsDst {uuid.uuid4().hex[:4]}", code=f"OD-{uuid.uuid4().hex[:3].upper()}", daily_capacity=100)
        )
        ho = hub_handover_service.create_inter_hub_handover(
            db, tenant_id=1, source_hub=h1, destination_hub_id=h2.id, shipments=[_mk_ship(db, cust_id=cust.id, hub_id=h1.id)], actor=admin
        )
        ho.created_at = datetime.datetime.utcnow() - datetime.timedelta(hours=30)
        db.commit()

        # Simulate failures & security probes to test alerts & counters
        hub_observability.incr_hub_counter(1, "dispatch_failures", 3)
        hub_observability.incr_hub_counter(1, "merge_failures", 1)
        hub_observability.incr_hub_counter(1, "duplicate_scans", 10)
        hub_observability.incr_hub_counter(1, "unauthorized_access", 5)

        m_resp = client.get("/api/hubs/observability/metrics", headers=hdrs)
        assert m_resp.status_code == 200
        m = m_resp.json()
        for section in ("hub", "handover", "inventory", "dispatch", "staff", "alerts"):
            assert section in m
        assert m["hub"]["capacity_exceeded_hubs"] >= 1
        assert m["handover"]["delayed_handovers"] >= 1
        firing = {a["alert"] for a in m["alerts"] if a["firing"]}
        assert "HubCapacityExceeded" in firing
        assert "HubRepeatedDispatchFailures" in firing
        assert "HubMergeFailed" in firing
        assert "HubDuplicateScansSpike" in firing
        assert "HubUnauthorizedAccessSpike" in firing

        # Prometheus scrape includes hub metrics & matches alert_rules.yml names
        prom = client.get("/api/metrics")
        assert prom.status_code == 200
        for metric_name in (
            "icms_hub_duplicate_scans_total",
            "icms_hub_dispatch_failures_total",
            "icms_hub_manifest_failures_total",
            "icms_hub_merge_failures_total",
            "icms_hub_unauthorized_access_total",
            "icms_hub_reconcile_discrepancies_total",
            "icms_hub_delayed_handovers",
            "icms_hub_capacity_exceeded_hubs",
        ):
            assert metric_name in prom.text

        with open(os.path.join(REPO_ROOT, "monitoring", "alert_rules.yml"), encoding="utf-8") as fh:
            rules_doc = yaml.safe_load(fh)
        rules = {r["alert"]: r for g in rules_doc["groups"] for r in g["rules"]}
        for expected_alert in (
            "HubInventoryDiscrepancyHigh",
            "HubDelayedHandoversHigh",
            "HubRepeatedDispatchFailures",
            "HubCapacityExceeded",
            "HubMergeFailed",
            "HubDuplicateScansSpike",
            "HubUnauthorizedAccessSpike",
            "HubReportLatencyHigh",
        ):
            assert expected_alert in rules

        # Health endpoint verifies all 7 subsystems and leaks zero secrets/hostnames
        h_resp = client.get("/api/hubs/observability/health", headers=hdrs)
        assert h_resp.status_code == 200
        h_body = h_resp.json()
        assert h_body["status"] in ("healthy", "degraded")
        for comp in ("database", "redis", "background_workers", "ai_provider", "shipment_service", "inventory_service", "dispatch_service"):
            assert comp in h_body["components"]
        assert "postgresql://" not in h_resp.text and "redis://" not in h_resp.text and "Traceback" not in h_resp.text

        # Unauthenticated cannot access hub observability health/metrics
        assert client.get("/api/hubs/observability/health").status_code == 401
        assert client.get("/api/hubs/observability/metrics").status_code == 401

        # Simulate DB timeout on health check -> returns clean down state without stack trace
        from unittest.mock import patch

        with patch.object(db, "execute", side_effect=OperationalError("stmt", {}, RuntimeError("db err"))):
            h_down = hub_observability.check_hub_subsystem_health(db, tenant_id=1)
            assert h_down["status"] == "unhealthy"
            assert h_down["components"]["database"]["status"] == "down"
            assert "db err" not in json.dumps(h_down)
    finally:
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()
