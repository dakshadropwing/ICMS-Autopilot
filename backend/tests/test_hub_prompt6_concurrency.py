"""Prompt 6 — Section 5 Concurrency & Transaction Isolation Suite.

Verifies all 7 required concurrency scenarios using real SessionLocal workers
and FastAPI endpoints against the test database (with barriers to maximize overlap):
1. Two simultaneous hub merges involving overlapping hubs.
2. Two staff members accepting the same handover.
3. Multiple concurrent scans for the same AWB.
4. Concurrent inventory reconciliation.
5. Two operators dispatching the same lane/manifest simultaneously.
6. Concurrent staff transfers across hubs.
7. Report generation during active dispatch.
"""

from __future__ import annotations

import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from app.core.security import create_access_token, get_password_hash
from app.database import SessionLocal
from app.main import app
from app.models.hub import Hub
from app.models.hub_operations import HubInventoryRecord, HubInventoryScan, HubMergeLog
from app.models.kyc import KYCDocument
from app.models.manifest import Manifest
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


def _setup_ctx(db):
    if not db.query(Tenant).filter(Tenant.id == 1).first():
        db.add(
            Tenant(
                id=1,
                company_name="P6 Concurrency",
                slug=f"p6-{uuid.uuid4().hex[:6]}",
                email="p6@uniex.in",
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
        email=f"p6adm-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P6 Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    op1 = User(
        tenant_id=1,
        email=f"p6op1-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P6 Op 1",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    op2 = User(
        tenant_id=1,
        email=f"p6op2-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P6 Op 2",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    cust = User(
        tenant_id=1,
        email=f"p6cust-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P6 Customer",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db.add_all([admin, op1, op2, cust])
    db.commit()
    for u in (admin, op1, op2, cust):
        db.refresh(u)
    db.add(KYCDocument(user_id=cust.id, doc_type="aadhaar", file_url="/u/k.pdf", status="approved"))
    db.commit()
    return admin, op1, op2, cust


def _mk_shipment(db, *, tenant_id: int, cust_id: int, hub_id: int, courier: str = "DHL", status: str = "received_hub"):
    s = Shipment(
        tenant_id=tenant_id,
        customer_id=cust_id,
        hub_id=hub_id,
        booking_number=f"P6BK-{uuid.uuid4().hex[:8].upper()}",
        awb_number=f"P6AWB-{uuid.uuid4().hex[:8].upper()}",
        sender_name="Sender P6",
        sender_phone="+919876543210",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600002",
        receiver_name="Recv P6",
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
        total_price=1800.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status=status,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_simultaneous_overlapping_hub_merges_only_one_succeeds(db):
    admin, _, _, cust = _setup_ctx(db)
    src = hub_service.create_hub_record(
        db, tenant_id=1, actor=admin, body=HubCreate(name=f"P6 Src {uuid.uuid4().hex[:4]}", code=f"S6-{uuid.uuid4().hex[:3].upper()}", daily_capacity=5000)
    )
    dst1 = hub_service.create_hub_record(
        db, tenant_id=1, actor=admin, body=HubCreate(name=f"P6 Dst1 {uuid.uuid4().hex[:4]}", code=f"D1-{uuid.uuid4().hex[:3].upper()}", daily_capacity=5000)
    )
    dst2 = hub_service.create_hub_record(
        db, tenant_id=1, actor=admin, body=HubCreate(name=f"P6 Dst2 {uuid.uuid4().hex[:4]}", code=f"D2-{uuid.uuid4().hex[:3].upper()}", daily_capacity=5000)
    )
    _mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=src.id)

    p1 = hub_merge_service.preview_hub_merge(db, tenant_id=1, source_hub=src, target_hub=dst1, actor=admin, req=HubMergeRequest(target_hub_id=dst1.id))
    p2 = hub_merge_service.preview_hub_merge(db, tenant_id=1, source_hub=src, target_hub=dst2, actor=admin, req=HubMergeRequest(target_hub_id=dst2.id))

    src_id = src.id
    admin_id = admin.id
    merge_targets = [(dst1.id, p1.confirmation_token), (dst2.id, p2.confirmation_token)]
    barrier = threading.Barrier(2)

    def _run(target_id: int, token: str):
        barrier.wait()
        with SessionLocal() as s:
            s_src = s.query(Hub).filter(Hub.id == src_id).first()
            s_dst = s.query(Hub).filter(Hub.id == target_id).first()
            s_act = s.query(User).filter(User.id == admin_id).first()
            try:
                res = hub_merge_service.execute_hub_merge(
                    s,
                    tenant_id=1,
                    source_hub=s_src,
                    target_hub=s_dst,
                    actor=s_act,
                    req=HubMergeRequest(target_hub_id=target_id, confirmation_token=token),
                )
                return ("ok", res["merge_log_id"])
            except Exception as exc:
                s.rollback()
                return ("err", getattr(exc, "status_code", 500))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda args: _run(*args), merge_targets))

    oks = [r for r in results if r[0] == "ok"]
    errs = [r for r in results if r[0] == "err"]
    assert len(oks) == 1, f"Expected exactly 1 merge win, got {results}"
    assert len(errs) == 1
    assert db.query(HubMergeLog).filter(HubMergeLog.source_hub_id == src_id).count() == 1


def test_concurrent_handover_acceptance_idempotent_single_winner(db):
    admin, op1, op2, cust = _setup_ctx(db)
    h1 = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"H6A {uuid.uuid4().hex[:4]}", code=f"HA-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000))
    h2 = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"H6B {uuid.uuid4().hex[:4]}", code=f"HB-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000))
    sh = _mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=h1.id)
    ho = hub_handover_service.create_inter_hub_handover(
        db, tenant_id=1, source_hub=h1, destination_hub_id=h2.id, shipments=[sh], actor=admin
    )
    ho_id = ho.id
    dest_hub_id = h2.id
    sh_id = sh.id
    op_ids = [op1.id, op2.id]
    barrier = threading.Barrier(2)

    def _ack(actor_id: int):
        barrier.wait()
        with SessionLocal() as s:
            dest = s.query(Hub).filter(Hub.id == dest_hub_id).first()
            act = s.query(User).filter(User.id == actor_id).first()
            try:
                res = hub_handover_service.acknowledge_handover(
                    s, tenant_id=1, dest_hub=dest, handover_id=ho_id, actor=act
                )
                return ("ok", res["status"])
            except Exception as exc:
                s.rollback()
                return ("err", getattr(exc, "status_code", 500))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_ack, op_ids))

    oks = [r for r in results if r[0] == "ok"]
    errs = [r for r in results if r[0] == "err"]
    assert len(oks) == 1, f"Expected 1 winner on handover ack, got {results}"
    assert len(errs) == 1 and errs[0][1] == 409
    assert db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == sh_id).count() == 1


def test_concurrent_awb_scans_keep_single_custody_row(db):
    admin, _, _, cust = _setup_ctx(db)
    hub = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"H6S {uuid.uuid4().hex[:4]}", code=f"HS-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000))
    sh = _mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=hub.id)
    hub_id = hub.id
    admin_id = admin.id
    sh_id = sh.id
    awb = sh.awb_number

    barrier = threading.Barrier(4)

    def _scan(i: int):
        barrier.wait()
        for attempt in range(5):
            with SessionLocal() as s:
                try:
                    h_obj = s.query(Hub).filter(Hub.id == hub_id).first()
                    act = s.query(User).filter(User.id == admin_id).first()
                    return hub_inventory_service.scan_inventory_parcel(
                        s,
                        tenant_id=1,
                        hub=h_obj,
                        actor=act,
                        code=awb,
                        scan_type="putaway" if i % 2 else "inward",
                        bin_location=f"B-{i+1}",
                    )
                except Exception as exc:
                    s.rollback()
                    if "database is locked" in str(exc).lower() and attempt < 4:
                        time.sleep(0.02 * (attempt + 1))
                        continue
                    raise

    with ThreadPoolExecutor(max_workers=4) as pool:
        outs = list(pool.map(_scan, range(4)))

    assert len(outs) == 4
    assert db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == sh_id).count() == 1
    assert db.query(HubInventoryScan).filter(HubInventoryScan.shipment_id == sh_id).count() == 4


def test_concurrent_inventory_reconciliation_succeeds_cleanly(db):
    admin, op1, op2, cust = _setup_ctx(db)
    hub = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"H6R {uuid.uuid4().hex[:4]}", code=f"HR-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000))
    sh1 = _mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=hub.id)
    sh2 = _mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=hub.id)
    for sh in (sh1, sh2):
        hub_inventory_service.scan_inventory_parcel(db, tenant_id=1, hub=hub, actor=admin, code=sh.awb_number, scan_type="inward")

    hub_id = hub.id
    awb1 = sh1.awb_number
    awb2 = sh2.awb_number
    op_ids = [op1.id, op2.id]
    barrier = threading.Barrier(2)

    def _rec(actor_id: int):
        barrier.wait()
        with SessionLocal() as s:
            h_obj = s.query(Hub).filter(Hub.id == hub_id).first()
            act = s.query(User).filter(User.id == actor_id).first()
            return hub_inventory_service.reconcile_hub_inventory(
                s, tenant_id=1, hub=h_obj, actor=act, scanned_codes=[awb1, awb2], mark_unseen_missing=False
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        res = list(pool.map(_rec, op_ids))

    assert all(r["matched_count"] == 2 and r["expected_count"] == 2 for r in res)


def test_concurrent_lane_dispatch_prevents_double_manifest(db):
    admin, op1, op2, cust = _setup_ctx(db)
    hub = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"H6D {uuid.uuid4().hex[:4]}", code=f"HD-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000))
    hall = hub_dispatch_service.create_dispatch_hall(db, tenant_id=1, hub=hub, actor=admin, name="Hall C6", code=f"HC6-{uuid.uuid4().hex[:3].upper()}")
    lane = hub_dispatch_service.create_dispatch_lane(db, tenant_id=1, hub=hub, actor=admin, hall_id=hall.id, lane_code=f"LC6-{uuid.uuid4().hex[:3].upper()}", name="Lane C6", carrier_code="DHL")
    sh = _mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=hub.id, courier="DHL")
    hub_inventory_service.scan_inventory_parcel(db, tenant_id=1, hub=hub, actor=admin, code=sh.awb_number, scan_type="inward")
    hub_dispatch_service.stage_shipments_to_lane(db, tenant_id=1, hub=hub, lane_id=lane["id"], actor=admin, shipment_ids=[sh.id])

    hub_id = hub.id
    lane_id = lane["id"]
    op_ids = [op1.id, op2.id]
    barrier = threading.Barrier(2)

    def _disp(actor_id: int):
        barrier.wait()
        with SessionLocal() as s:
            h_obj = s.query(Hub).filter(Hub.id == hub_id).first()
            act = s.query(User).filter(User.id == actor_id).first()
            try:
                res = hub_dispatch_service.confirm_lane_dispatch(
                    s, tenant_id=1, hub=h_obj, lane_id=lane_id, actor=act, manifest_no=f"MC6-{uuid.uuid4().hex[:6].upper()}"
                )
                return ("ok", res.get("manifest_id"))
            except Exception as exc:
                s.rollback()
                return ("err", getattr(exc, "status_code", 500))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_disp, op_ids))

    oks = [r for r in results if r[0] == "ok"]
    errs = [r for r in results if r[0] == "err"]
    assert len(oks) == 1, f"Expected single lane dispatch winner, got {results}"
    assert len(errs) == 1 and errs[0][1] in (400, 409)
    assert db.query(Manifest).filter(Manifest.hub_id == hub_id).count() == 1


def test_concurrent_staff_transfers_preserve_consistent_single_hub(db):
    admin, _, _, _ = _setup_ctx(db)
    h1 = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"HT1 {uuid.uuid4().hex[:4]}", code=f"T1-{uuid.uuid4().hex[:3].upper()}", daily_capacity=500))
    h2 = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"HT2 {uuid.uuid4().hex[:4]}", code=f"T2-{uuid.uuid4().hex[:3].upper()}", daily_capacity=500))
    h3 = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"HT3 {uuid.uuid4().hex[:4]}", code=f"T3-{uuid.uuid4().hex[:3].upper()}", daily_capacity=500))
    staff = User(
        tenant_id=1,
        email=f"p6st-{uuid.uuid4().hex[:6]}@t1.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P6 Sorter",
        role="sorting_staff",
        hub_id=h1.id,
        is_active=True,
        is_verified=True,
    )
    db.add(staff)
    db.commit()
    db.refresh(staff)

    src_hub_id = h1.id
    dst_choices = [h2.id, h3.id]
    admin_id = admin.id
    staff_id = staff.id
    barrier = threading.Barrier(2)

    def _xfer(target_id: int):
        barrier.wait()
        with SessionLocal() as s:
            s_src = s.query(Hub).filter(Hub.id == src_hub_id).first()
            act = s.query(User).filter(User.id == admin_id).first()
            try:
                res = hub_dispatch_service.transfer_staff_between_hubs(
                    s, tenant_id=1, source_hub=s_src, user_id=staff_id, target_hub_id=target_id, actor=act, reason="Concurrent transfer"
                )
                return ("ok", res.hub_id)
            except Exception as exc:
                s.rollback()
                return ("err", getattr(exc, "status_code", 500))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_xfer, dst_choices))

    oks = [r for r in results if r[0] == "ok"]
    errs = [r for r in results if r[0] == "err"]
    assert 1 <= len(oks) <= 2
    assert all(e[1] in (400, 404, 409) for e in errs)
    db.expire_all()
    refreshed = db.query(User).filter(User.id == staff_id).first()
    assert refreshed.hub_id in (h2.id, h3.id)


def test_report_generation_during_active_dispatch(db):
    admin, _, _, cust = _setup_ctx(db)
    hub = hub_service.create_hub_record(db, tenant_id=1, actor=admin, body=HubCreate(name=f"HRD {uuid.uuid4().hex[:4]}", code=f"RD-{uuid.uuid4().hex[:3].upper()}", daily_capacity=1000))
    hall = hub_dispatch_service.create_dispatch_hall(db, tenant_id=1, hub=hub, actor=admin, name="Hall RD", code=f"HRD-{uuid.uuid4().hex[:3].upper()}")
    lane = hub_dispatch_service.create_dispatch_lane(db, tenant_id=1, hub=hub, actor=admin, hall_id=hall.id, lane_code=f"LRD-{uuid.uuid4().hex[:3].upper()}", name="Lane RD", carrier_code="DHL")
    ships = [_mk_shipment(db, tenant_id=1, cust_id=cust.id, hub_id=hub.id, courier="DHL") for _ in range(3)]
    for sh in ships:
        hub_inventory_service.scan_inventory_parcel(db, tenant_id=1, hub=hub, actor=admin, code=sh.awb_number, scan_type="inward")
    hub_dispatch_service.stage_shipments_to_lane(db, tenant_id=1, hub=hub, lane_id=lane["id"], actor=admin, shipment_ids=[s.id for s in ships])

    hub_id = hub.id
    lane_id = lane["id"]
    admin_id = admin.id
    token = create_access_token({'sub': str(admin.id), 'role': 'admin', 'email': admin.email, 'tenant_id': 1})
    client = TestClient(app)
    hdrs = {"Authorization": f"Bearer {token}"}

    def _run_report(_):
        return client.get(f"/api/hubs/{hub_id}/reports?days=7", headers=hdrs).status_code

    def _do_dispatch():
        with SessionLocal() as s:
            h_obj = s.query(Hub).filter(Hub.id == hub_id).first()
            act = s.query(User).filter(User.id == admin_id).first()
            return hub_dispatch_service.confirm_lane_dispatch(s, tenant_id=1, hub=h_obj, lane_id=lane_id, actor=act, manifest_no=f"MRD-{uuid.uuid4().hex[:6].upper()}")

    with ThreadPoolExecutor(max_workers=6) as pool:
        rep_futs = [pool.submit(_run_report, i) for i in range(5)]
        disp_fut = pool.submit(_do_dispatch)
        codes = [f.result() for f in rep_futs]
        disp_res = disp_fut.result()

    assert all(c == 200 for c in codes)
    assert disp_res["dispatched_count"] == 3
    rep_after = hub_report_service.build_single_hub_report(db, tenant_id=1, hub=hub, days=7)
    assert rep_after["inventory_count"] == 0
    assert rep_after["outbound_shipments"] == 3
