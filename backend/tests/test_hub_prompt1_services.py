"""Comprehensive Prompt 1 verification tests for Hub Management backend services:
- Hub Service (create/get/list/update/status/capacity/operational_summary/unsafe deactivation guard/AuditLog)
- Merge Service (preview/validate/capacity overflow/cross-tenant/open ops blockers/rollback/duplicate guard/history)
- Handover Service (draft->dispatch->arrive->accept/discrepancy/reject state machine + duplicate guard + history)
- Inventory Service (inward/dispatch/duplicate detection/exception/reconcile missing & unexpected/aging/history)
- Dispatch Line Hall & Staff Service (halls/lanes/carrier & inactive & dup guards/manifest/confirm/staff & shifts)
- Reporting Service (dashboard/operational/inventory/handover/dispatch/staff/performance + tenant isolation)
"""

import datetime
import uuid
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.hub_operations import HubInventoryRecord, HubMergeLog
from app.models.kyc import KYCDocument
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.user import User
from app.schemas.hub import HubCreate, HubMergeRequest, HubUpdate
from app.services import (
    hub_dispatch_service,
    hub_handover_service,
    hub_inventory_service,
    hub_merge_service,
    hub_report_service,
    hub_service,
)


def _ensure_tenant(db, tenant_id: int) -> Tenant:
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if t:
        return t
    t = Tenant(
        id=tenant_id,
        company_name=f"Tenant {tenant_id}",
        slug=f"tenant-{tenant_id}-{uuid.uuid4().hex[:4]}",
        email=f"t{tenant_id}@example.com",
        is_active=True,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


def _mk_user(
    db, *, tenant_id: int = 1, role: str = "admin", hub_id: int | None = None
) -> User:
    _ensure_tenant(db, tenant_id)
    uid = uuid.uuid4().hex[:6]
    u = User(
        tenant_id=tenant_id,
        email=f"{role}.{uid}@example.com",
        hashed_password=get_password_hash("TestPass@123"),
        full_name=f"{role.title()} {uid}",
        phone=f"+9198{abs(hash(uid)) % 100000000:08d}",
        role=role,
        hub_id=hub_id,
        is_active=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _mk_ship(
    db, *, tenant_id: int = 1, customer_id: int, hub_id: int | None = None, **over
) -> Shipment:
    uid = uuid.uuid4().hex[:8].upper()
    s = Shipment(
        tenant_id=tenant_id,
        booking_number=f"UNXP1-{uid}",
        awb_number=f"AWB-P1-{uid}",
        customer_id=customer_id,
        sender_name="Sender P1",
        sender_phone="+919876543210",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        receiver_name="Receiver P1",
        receiver_phone="+12125550199",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=1800.0,
        payment_mode="prepaid_online",
        payment_status=over.pop("payment_status", "paid"),
        status=over.pop("status", "received_hub"),
        courier_name=over.pop("courier_name", None),
        hub_id=hub_id,
        **over,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_hub_service_crud_capacity_filtering_status_and_audit(db):
    admin = _mk_user(db, tenant_id=1, role="admin")
    other_admin = _mk_user(db, tenant_id=2, role="admin")
    cust = _mk_user(db, tenant_id=1, role="customer")
    code = f"H1-{uuid.uuid4().hex[:3].upper()}"

    hub = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(
            name="Chennai Central",
            code=code,
            hub_type="mother_hub",
            city="Chennai",
            pincode="600001",
            daily_capacity=50,
        ),
    )
    assert hub.code == code

    # Reject duplicate code in same tenant, allow in tenant 2
    with pytest.raises(HTTPException) as dup_exc:
        hub_service.create_hub(
            db,
            tenant_id=1,
            actor=admin,
            body=HubCreate(
                name="Dup", code=code.lower(), city="Chennai", pincode="600001"
            ),
        )
    assert dup_exc.value.status_code == 409

    t2_hub = hub_service.create_hub(
        db,
        tenant_id=2,
        actor=other_admin,
        body=HubCreate(
            name="Other Tenant Hub", code=code, city="Mumbai", pincode="400001"
        ),
    )
    assert t2_hub.tenant_id == 2

    # Reject cross-tenant access
    with pytest.raises(HTTPException) as x_exc:
        hub_service.get_hub(db, tenant_id=2, hub_id=hub.id)
    assert x_exc.value.status_code == 404

    # Negative capacity validation (Pydantic schema + service guard)
    with pytest.raises((HTTPException, ValidationError)):
        hub_service.update_hub(
            db,
            tenant_id=1,
            hub_id=hub.id,
            actor=admin,
            body=HubUpdate(daily_capacity=-5),
        )

    hub_service.update_hub(
        db, tenant_id=1, hub_id=hub.id, actor=admin, body=HubUpdate(daily_capacity=10)
    )
    filtered = hub_service.list_hubs(
        db, tenant_id=1, is_active=True, hub_type="mother_hub", city="Chennai"
    )
    assert any(h.id == hub.id for h in filtered)

    # Seed active inventory -> blocks unsafe deactivation
    s1 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=hub.id)
    hub_inventory_service.record_inventory_scan(
        db, tenant_id=1, hub=hub, actor=admin, code=s1.awb_number, scan_type="inward"
    )
    cap = hub_service.get_hub_capacity(db, tenant_id=1, hub_id=hub.id)
    assert (
        cap["daily_capacity"] == 10
        and cap["active_inventory_count"] == 1
        and cap["remaining_headroom"] == 9
    )
    summary = hub_service.get_hub_operational_summary(db, tenant_id=1, hub_id=hub.id)
    assert summary["active_inventory"] == 1

    with pytest.raises(HTTPException) as blk_exc:
        hub_service.change_hub_status(
            db, tenant_id=1, hub_id=hub.id, is_active=False, actor=admin
        )
    assert blk_exc.value.status_code == 409

    # Deactivate eligible empty hub
    empty_hub = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(
            name="Spoke Temp",
            code=f"SP-{uuid.uuid4().hex[:3].upper()}",
            city="Salem",
            pincode="636001",
        ),
    )
    deactivated = hub_service.change_hub_status(
        db, tenant_id=1, hub_id=empty_hub.id, is_active=False, actor=admin
    )
    assert deactivated.is_active is False

    audits = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == 1, AuditLog.entity_type == "hub")
        .all()
    )
    assert any(a.action == "hub.create" and a.entity_id == str(hub.id) for a in audits)
    assert any(
        a.action == "hub.deactivate" and a.entity_id == str(empty_hub.id)
        for a in audits
    )


def test_hub_merge_validations_capacity_overflow_rollback_and_history(db):
    admin = _mk_user(db, tenant_id=1, role="admin")
    other_admin = _mk_user(db, tenant_id=2, role="admin")
    cust = _mk_user(db, tenant_id=1, role="customer")
    rider = _mk_user(db, tenant_id=1, role="pickup_executive")

    src = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(
            name="Source Hub",
            code=f"SR-{uuid.uuid4().hex[:3].upper()}",
            daily_capacity=20,
        ),
    )
    dst_small = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(
            name="Small Target",
            code=f"TG-{uuid.uuid4().hex[:3].upper()}",
            daily_capacity=1,
        ),
    )
    t2_hub = hub_service.create_hub(
        db,
        tenant_id=2,
        actor=other_admin,
        body=HubCreate(
            name="Tenant2 Hub",
            code=f"T2-{uuid.uuid4().hex[:3].upper()}",
            daily_capacity=100,
        ),
    )

    rider.hub_id = src.id
    db.commit()

    # Invalid self-merge + cross-tenant merge
    self_val = hub_merge_service.validate_hub_merge(
        db, tenant_id=1, source_hub=src, target_hub=src
    )
    assert self_val["valid"] is False and any(
        "itself" in b.lower() for b in self_val["blockers"]
    )
    xt_val = hub_merge_service.validate_hub_merge(
        db, tenant_id=1, source_hub=src, target_hub=t2_hub
    )
    assert xt_val["valid"] is False and any(
        "cross-tenant" in b.lower() for b in xt_val["blockers"]
    )

    # Seed 2 open shipments at src -> overflows dst_small (daily_capacity=1)
    s_open_1 = _mk_ship(
        db, tenant_id=1, customer_id=cust.id, hub_id=src.id, status="received_hub"
    )
    s_open_2 = _mk_ship(
        db, tenant_id=1, customer_id=cust.id, hub_id=src.id, status="received_hub"
    )
    s_closed = _mk_ship(
        db, tenant_id=1, customer_id=cust.id, hub_id=src.id, status="delivered"
    )
    hub_inventory_service.record_inventory_scan(
        db,
        tenant_id=1,
        hub=src,
        actor=admin,
        code=s_open_1.awb_number,
        scan_type="inward",
    )

    ovf_val = hub_merge_service.validate_hub_merge(
        db, tenant_id=1, source_hub=src, target_hub=dst_small
    )
    assert ovf_val["valid"] is False and any(
        "capacity exceeded" in b.lower() for b in ovf_val["blockers"]
    )

    # Active handover blocks merge
    dst_big = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(
            name="Big Target",
            code=f"BG-{uuid.uuid4().hex[:3].upper()}",
            daily_capacity=100,
        ),
    )
    ho = hub_handover_service.create_handover(
        db,
        tenant_id=1,
        source_hub=src,
        destination_hub_id=dst_big.id,
        shipments=[s_open_2],
        actor=admin,
    )
    ho_val = hub_merge_service.validate_hub_merge(
        db, tenant_id=1, source_hub=src, target_hub=dst_big
    )
    assert ho_val["valid"] is False and any(
        "handover" in b.lower() for b in ho_val["blockers"]
    )

    # Resolve handover so it stops blocking (move back to src via reject on ho)
    hub_handover_service.reject_handover(
        db,
        tenant_id=1,
        dest_hub=dst_big,
        handover_id=ho.id,
        actor=admin,
        reason="Reverting before merge",
    )

    # Transaction rollback guard: if merge fails mid-flight before commit, source remains active
    preview = hub_merge_service.preview_hub_merge(
        db,
        tenant_id=1,
        source_hub=src,
        target_hub=dst_big,
        actor=admin,
        req=HubMergeRequest(target_hub_id=dst_big.id),
    )
    assert preview.can_merge is True
    with patch(
        "app.services.hub_merge_service.audit_service.record",
        side_effect=RuntimeError("simulated db fail"),
    ):
        with pytest.raises(RuntimeError):
            hub_merge_service.execute_hub_merge(
                db,
                tenant_id=1,
                source_hub=src,
                target_hub=dst_big,
                actor=admin,
                req=HubMergeRequest(
                    target_hub_id=dst_big.id,
                    confirmation_token=preview.confirmation_token,
                ),
            )
        db.rollback()
    db.refresh(src)
    assert src.is_active is True and src.merged_into_hub_id is None

    # Clean merge execution preserves closed history + reconciles inventory & staff + creates HubMergeLog
    preview2 = hub_merge_service.preview_hub_merge(
        db,
        tenant_id=1,
        source_hub=src,
        target_hub=dst_big,
        actor=admin,
        req=HubMergeRequest(target_hub_id=dst_big.id),
    )
    res = hub_merge_service.execute_hub_merge(
        db,
        tenant_id=1,
        source_hub=src,
        target_hub=dst_big,
        actor=admin,
        req=HubMergeRequest(
            target_hub_id=dst_big.id,
            confirmation_token=preview2.confirmation_token,
            reason="Consolidate",
        ),
    )
    assert res["shipments_transferred"] == 2 and res["staff_transferred"] == 1
    db.refresh(s_closed)
    db.refresh(s_open_1)
    db.refresh(rider)
    assert s_closed.hub_id == src.id  # historical closed record preserved!
    assert s_open_1.hub_id == dst_big.id
    assert rider.hub_id == dst_big.id

    # Duplicate merge rejected
    with pytest.raises(HTTPException) as dup_m:
        hub_merge_service.execute_hub_merge(
            db,
            tenant_id=1,
            source_hub=src,
            target_hub=dst_big,
            actor=admin,
            req=HubMergeRequest(target_hub_id=dst_big.id),
        )
    assert dup_m.value.status_code == 409

    hist = hub_merge_service.get_hub_merge_history(db, tenant_id=1, hub_id=src.id)
    assert len(hist) == 1 and isinstance(hist[0], HubMergeLog)


def test_handover_state_machine_partial_discrepancy_and_duplicate_guard(db):
    admin = _mk_user(db, tenant_id=1, role="admin")
    cust = _mk_user(db, tenant_id=1, role="customer")
    db.add(
        KYCDocument(
            user_id=cust.id,
            doc_type="aadhaar",
            file_url="/uploads/kyc/p1.pdf",
            status="approved",
        )
    )
    db.commit()

    src = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(name="Origin", code=f"OR-{uuid.uuid4().hex[:3].upper()}"),
    )
    dst = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(name="Dest", code=f"DS-{uuid.uuid4().hex[:3].upper()}"),
    )

    s1 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=src.id)
    s2 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=src.id)

    # Create in draft -> cannot arrive/accept before dispatch
    ho = hub_handover_service.create_handover(
        db,
        tenant_id=1,
        source_hub=src,
        destination_hub_id=dst.id,
        shipments=[s1, s2],
        actor=admin,
        initial_status="draft",
    )
    assert ho.status == "draft"
    with pytest.raises(HTTPException) as early_exc:
        hub_handover_service.mark_handover_arrived(
            db, tenant_id=1, dest_hub=dst, handover_id=ho.id, actor=admin
        )
    assert early_exc.value.status_code == 409

    # Dispatch -> Arrive -> Partial discrepancy (s1 received, s2 missing)
    dispatched = hub_handover_service.dispatch_handover(
        db,
        tenant_id=1,
        source_hub=src,
        handover_id=ho.id,
        actor=admin,
        vehicle_no="TN01XY1111",
    )
    assert dispatched["status"] == "in_transit"
    arr = hub_handover_service.mark_handover_arrived(
        db, tenant_id=1, dest_hub=dst, handover_id=ho.id, actor=admin
    )
    assert arr["status"] == "arrived"

    disc = hub_handover_service.record_handover_discrepancy(
        db,
        tenant_id=1,
        dest_hub=dst,
        handover_id=ho.id,
        actor=admin,
        item_decisions=[
            {"shipment_id": s1.id, "status": "received"},
            {"shipment_id": s2.id, "status": "missing", "notes": "Missing parcel"},
        ],
        discrepancy_notes="One short",
    )
    assert disc["status"] == "discrepancy" and disc["received_shipments"] == 1
    db.refresh(s1)
    db.refresh(s2)
    assert s1.hub_id == dst.id
    assert s2.hub_id == src.id  # missing item never moved to dest

    # Duplicate acceptance prevented
    with pytest.raises(HTTPException) as dup_acc:
        hub_handover_service.accept_handover(
            db, tenant_id=1, dest_hub=dst, handover_id=ho.id, actor=admin
        )
    assert dup_acc.value.status_code == 409

    hist = hub_handover_service.get_handover_history(db, tenant_id=1, hub_id=dst.id)
    assert len(hist) == 1 and hist[0]["id"] == ho.id
    details = hub_handover_service.get_handover_details(
        db, tenant_id=1, hub_id=src.id, handover_id=ho.id
    )
    assert details["handover_no"] == ho.handover_no


def test_inventory_scans_duplicate_reconcile_aging_and_exceptions(db):
    admin = _mk_user(db, tenant_id=1, role="admin")
    cust = _mk_user(db, tenant_id=1, role="customer")
    hub = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(name="Inv Hub", code=f"IV-{uuid.uuid4().hex[:3].upper()}"),
    )

    s1 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=hub.id)
    s2 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=hub.id)
    s_unscanned = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=hub.id)

    # First inward scan vs duplicate inward guard
    r1 = hub_inventory_service.record_inventory_scan(
        db,
        tenant_id=1,
        hub=hub,
        actor=admin,
        code=s1.awb_number,
        scan_type="inward",
        bin_location="A-01",
    )
    assert r1["duplicate_scan"] is False
    with pytest.raises(HTTPException) as dup_scan:
        hub_inventory_service.record_inventory_scan(
            db,
            tenant_id=1,
            hub=hub,
            actor=admin,
            code=s1.awb_number,
            scan_type="inward",
            reject_duplicate_inward=True,
        )
    assert dup_scan.value.status_code == 409

    # Backdate s1 arrived_at to trigger >48h bucket
    rec1 = (
        db.query(HubInventoryRecord)
        .filter(HubInventoryRecord.shipment_id == s1.id)
        .first()
    )
    rec1.arrived_at = datetime.datetime.utcnow() - datetime.timedelta(hours=60)
    db.commit()

    hub_inventory_service.record_inventory_scan(
        db,
        tenant_id=1,
        hub=hub,
        actor=admin,
        code=s2.awb_number,
        scan_type="inward",
        bin_location="A-02",
    )

    inv = hub_inventory_service.get_hub_inventory(db, tenant_id=1, hub_id=hub.id)
    assert (
        inv["total_items"] == 2 and inv["unscanned_attributed_count"] == 1
    )  # s_unscanned excluded from physical inventory
    assert s_unscanned.booking_number not in {
        it["booking_number"] for it in inv["items"]
    }

    aging = hub_inventory_service.get_inventory_aging_report(
        db, tenant_id=1, hub_id=hub.id
    )
    assert aging["aging_summary"]["over_48h"] == 1 and len(aging["over_48h_items"]) == 1

    # Reconcile s1 present + s2 missing + unexpected code
    rec_res = hub_inventory_service.reconcile_hub_inventory(
        db,
        tenant_id=1,
        hub=hub,
        actor=admin,
        scanned_codes=[s1.awb_number, "FAKE-999"],
        mark_unseen_missing=True,
    )
    assert (
        rec_res["matched_count"] == 1
        and rec_res["missing_count"] == 1
        and rec_res["unexpected_codes"] == ["FAKE-999"]
    )

    details = hub_inventory_service.get_inventory_details(
        db, tenant_id=1, hub_id=hub.id, shipment_id=s1.id
    )
    assert len(details["scan_history"]) >= 2

    exc = hub_inventory_service.record_inventory_exception(
        db,
        tenant_id=1,
        hub=hub,
        actor=admin,
        shipment_id=s1.id,
        condition_status="damaged",
        notes="Crushed corner",
    )
    assert exc["custody_state"] == "damaged"


def test_dispatch_halls_lanes_carrier_guards_and_staff_crew_service(db):
    admin = _mk_user(db, tenant_id=1, role="admin")
    hm = _mk_user(db, tenant_id=1, role="hub_manager")
    sorter = _mk_user(db, tenant_id=1, role="sorting_staff")
    dispatcher = _mk_user(db, tenant_id=1, role="dispatch_staff")
    cust = _mk_user(db, tenant_id=1, role="customer")
    db.add(
        KYCDocument(
            user_id=cust.id,
            doc_type="aadhaar",
            file_url="/uploads/kyc/p1d.pdf",
            status="approved",
        )
    )
    db.commit()

    hub1 = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(name="Floor Hub 1", code=f"F1-{uuid.uuid4().hex[:3].upper()}"),
    )
    hub2 = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(name="Floor Hub 2", code=f"F2-{uuid.uuid4().hex[:3].upper()}"),
    )

    # Assign crew & test RBAC restriction (non-manager sorting_staff cannot assign/transfer crew)
    hub_dispatch_service.assign_staff_to_hub(
        db, tenant_id=1, hub=hub1, user_id=sorter.id, actor=admin
    )
    hub_dispatch_service.assign_staff_to_hub(
        db, tenant_id=1, hub=hub1, user_id=dispatcher.id, actor=admin
    )
    hm.hub_id = hub2.id
    db.commit()
    with pytest.raises(HTTPException) as xhub_exc:
        hub_dispatch_service.update_hub_staff_assignment(
            db, tenant_id=1, hub=hub1, user_id=sorter.id, actor=hm, is_on_duty=True
        )
    assert xhub_exc.value.status_code == 403
    driver_u = _mk_user(db, tenant_id=1, role="driver")
    with pytest.raises(HTTPException) as rbac_exc:
        hub_dispatch_service.assign_staff_to_hub(
            db, tenant_id=1, hub=hub1, user_id=driver_u.id, actor=sorter
        )
    assert rbac_exc.value.status_code == 403

    staff = hub_dispatch_service.list_hub_staff(db, tenant_id=1, hub_id=hub1.id)
    assert len(staff) == 2
    hub_dispatch_service.update_hub_staff_assignment(
        db, tenant_id=1, hub=hub1, user_id=sorter.id, actor=admin, is_on_duty=True
    )
    assert (
        hub_dispatch_service.get_hub_staff_details(
            db, tenant_id=1, hub_id=hub1.id, user_id=sorter.id
        ).is_on_duty
        is True
    )

    # Create hall & update hall & lane
    hall = hub_dispatch_service.create_dispatch_hall(
        db, tenant_id=1, hub=hub1, actor=admin, name="Hall A", code="HA-01"
    )
    hub_dispatch_service.update_dispatch_hall(
        db,
        tenant_id=1,
        hub=hub1,
        hall_id=hall.id,
        actor=admin,
        updates={"name": "Hall A Updated"},
    )
    assert (
        hub_dispatch_service.list_dispatch_halls(db, tenant_id=1, hub_id=hub1.id)[
            0
        ].name
        == "Hall A Updated"
    )

    lane_dhl = hub_dispatch_service.create_dispatch_lane(
        db,
        tenant_id=1,
        hub=hub1,
        actor=admin,
        lane_code="LN-DHL",
        name="DHL Express",
        hall_id=hall.id,
        carrier_code="DHL",
    )
    lane_closed = hub_dispatch_service.create_dispatch_lane(
        db, tenant_id=1, hub=hub1, actor=admin, lane_code="LN-CLS", name="Closed Lane"
    )
    hub_dispatch_service.update_dispatch_lane(
        db,
        tenant_id=1,
        hub=hub1,
        lane_id=lane_closed["id"],
        actor=admin,
        updates={"is_active": False, "status": "closed"},
    )

    s_dhl = _mk_ship(
        db, tenant_id=1, customer_id=cust.id, hub_id=hub1.id, courier_name="DHL"
    )
    s_fedex = _mk_ship(
        db, tenant_id=1, customer_id=cust.id, hub_id=hub1.id, courier_name="FedEx"
    )
    hub_inventory_service.record_inventory_scan(
        db,
        tenant_id=1,
        hub=hub1,
        actor=sorter,
        code=s_dhl.awb_number,
        scan_type="inward",
    )
    hub_inventory_service.record_inventory_scan(
        db,
        tenant_id=1,
        hub=hub1,
        actor=sorter,
        code=s_fedex.awb_number,
        scan_type="inward",
    )

    # Reject inactive lane + carrier mismatch
    with pytest.raises(HTTPException) as inact_exc:
        hub_dispatch_service.assign_shipments_to_lane(
            db,
            tenant_id=1,
            hub=hub1,
            lane_id=lane_closed["id"],
            shipment_ids=[s_dhl.id],
            actor=dispatcher,
        )
    assert inact_exc.value.status_code == 409

    with pytest.raises(HTTPException) as car_exc:
        hub_dispatch_service.assign_shipments_to_lane(
            db,
            tenant_id=1,
            hub=hub1,
            lane_id=lane_dhl["id"],
            shipment_ids=[s_fedex.id],
            actor=dispatcher,
        )
    assert car_exc.value.status_code == 409

    # Valid assign -> prepare manifest -> confirm dispatch -> prevent duplicate dispatch
    hub_dispatch_service.assign_shipments_to_lane(
        db,
        tenant_id=1,
        hub=hub1,
        lane_id=lane_dhl["id"],
        shipment_ids=[s_dhl.id],
        actor=dispatcher,
    )
    assert (
        len(
            hub_dispatch_service.get_dispatch_staging_queue(
                db, tenant_id=1, hub_id=hub1.id, lane_id=lane_dhl["id"]
            )
        )
        == 1
    )
    # Duplicate stage rejected
    with pytest.raises(HTTPException) as dup_stg:
        hub_dispatch_service.assign_shipments_to_lane(
            db,
            tenant_id=1,
            hub=hub1,
            lane_id=lane_dhl["id"],
            shipment_ids=[s_dhl.id],
            actor=dispatcher,
        )
    assert dup_stg.value.status_code == 409

    prep = hub_dispatch_service.prepare_dispatch_manifest(
        db, tenant_id=1, hub=hub1, lane_id=lane_dhl["id"], actor=dispatcher
    )
    assert prep["total_shipments"] == 1 and prep["ready"] is True

    disp = hub_dispatch_service.confirm_dispatch(
        db, tenant_id=1, hub=hub1, lane_id=lane_dhl["id"], actor=dispatcher
    )
    assert disp["dispatched_count"] == 1
    assert (
        db.query(Manifest).filter(Manifest.manifest_no == disp["manifest_no"]).first()
        is not None
    )

    with pytest.raises(HTTPException) as dup_disp:
        hub_dispatch_service.confirm_dispatch(
            db, tenant_id=1, hub=hub1, lane_id=lane_dhl["id"], actor=dispatcher
        )
    assert dup_disp.value.status_code == 409

    # Transfer staff between hubs preserves user identity
    moved = hub_dispatch_service.transfer_staff_between_hubs(
        db,
        tenant_id=1,
        source_hub=hub1,
        target_hub_id=hub2.id,
        user_id=sorter.id,
        actor=admin,
    )
    assert moved.id == sorter.id and moved.hub_id == hub2.id


def test_reporting_service_all_views_and_tenant_isolation(db):
    admin = _mk_user(db, tenant_id=1, role="admin")
    t2_admin = _mk_user(db, tenant_id=2, role="admin")
    cust1 = _mk_user(db, tenant_id=1, role="customer")
    cust2 = _mk_user(db, tenant_id=2, role="customer")

    h1 = hub_service.create_hub(
        db,
        tenant_id=1,
        actor=admin,
        body=HubCreate(
            name="Rep Hub 1",
            code=f"R1-{uuid.uuid4().hex[:3].upper()}",
            daily_capacity=20,
        ),
    )
    h2 = hub_service.create_hub(
        db,
        tenant_id=2,
        actor=t2_admin,
        body=HubCreate(
            name="Rep Hub 2",
            code=f"R2-{uuid.uuid4().hex[:3].upper()}",
            daily_capacity=20,
        ),
    )

    s1 = _mk_ship(
        db, tenant_id=1, customer_id=cust1.id, hub_id=h1.id, status="received_hub"
    )
    s2 = _mk_ship(
        db, tenant_id=2, customer_id=cust2.id, hub_id=h2.id, status="received_hub"
    )
    hub_inventory_service.record_inventory_scan(
        db, tenant_id=1, hub=h1, actor=admin, code=s1.awb_number, scan_type="inward"
    )
    hub_inventory_service.record_inventory_scan(
        db, tenant_id=2, hub=h2, actor=t2_admin, code=s2.awb_number, scan_type="inward"
    )

    dash = hub_report_service.get_hub_dashboard_summary(db, tenant_id=1, hub=h1, days=7)
    op_r = hub_report_service.get_hub_operational_report(
        db, tenant_id=1, hub=h1, days=7
    )
    inv_r = hub_report_service.get_hub_inventory_report(db, tenant_id=1, hub=h1, days=7)
    ho_r = hub_report_service.get_hub_handover_report(db, tenant_id=1, hub=h1, days=7)
    dp_r = hub_report_service.get_hub_dispatch_report(db, tenant_id=1, hub=h1, days=7)
    st_r = hub_report_service.get_hub_staff_report(db, tenant_id=1, hub=h1, days=7)
    pf_r = hub_report_service.get_hub_performance_report(
        db, tenant_id=1, hub=h1, days=7
    )

    assert dash["inventory_count"] == 1 and op_r["inbound_shipments"] == 1
    assert inv_r["inventory_count"] == 1 and pf_r["inward_scans"] == 1
    assert (
        ho_r["hub_id"] == h1.id and dp_r["hub_id"] == h1.id and st_r["hub_id"] == h1.id
    )

    # Tenant isolation on network summary
    net_t1 = hub_report_service.build_network_hub_reports(
        db, tenant_id=1, current_user=admin, days=7
    )
    assert all(h["hub_id"] != h2.id for h in net_t1["hubs"])
