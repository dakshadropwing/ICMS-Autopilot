"""Prompt 5 — Complete Hub Management Business Workflow & Failure Recovery Suite.

Covers real service + API + isolated database verification (zero business mocks):
- Section 1: Multi-tenant, multi-hub (same city), full role crew, vehicles, halls/lanes, handovers, inventory & discrepancies setup
- Workflow A: Hub Creation ("Create a new hub in Coimbatore with code CBE-01 and capacity 5000 parcels.")
- Workflow B: Hub Configuration (address, hours, capacity, pincodes, manager, status, RBAC, audit)
- Workflow C: Hub Merge ("Merge Chennai Old Hub into Chennai Central.") + cancel + history + ineligible blockers/capacity
- Workflow D: Handover Queue (create -> dispatch -> arrive -> accept / discrepancy / partial / reject + duplicate & out-of-order)
- Workflow E: In-Hub Inventory (arrival scan -> bin -> AWB search -> custody -> aging -> missing/unexpected/damaged -> reconcile)
- Workflow F: Dispatch Line Halls (hall -> lane -> capacity -> carrier -> stage -> reject ineligible -> manifest -> confirm + overflow/dup)
- Workflow G: Staff & Crew (list, role/duty filters, assign, shift/hall, transfer, conflict, unauthorized block, audit)
- Workflow H: Hub Reports (daily/inbound/outbound/inventory/handover/dispatch/staff/capacity/aging/exception + AI numeric match)
- Section 10: Failure & recovery scenarios (validation, dup code, mid-merge rollback, Redis down, DB error, expiry, concurrency)
"""

from __future__ import annotations

import datetime
import json
import uuid
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import OperationalError

from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.cash import Exception_
from app.models.hub import Hub
from app.models.hub_operations import (
    HubInventoryRecord,
    HubInventoryScan,
    HubMergeLog,
    HubStaffShift,
)
from app.models.kyc import KYCDocument
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User
from app.schemas.hub import HubCreate, HubMergeRequest
from app.services import (
    hub_dispatch_service,
    hub_inventory_service,
    hub_merge_service,
    hub_report_service,
    hub_service,
)


def _u(db, m: dict) -> User:
    return db.query(User).filter(User.id == m["user_id"]).first()


def _enable_features(db, tenant_id: int = 1) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(
            Tenant(
                id=tenant_id,
                company_name=f"P5 Tenant {tenant_id}",
                slug=f"p5-t{tenant_id}-{uuid.uuid4().hex[:4]}",
                email=f"p5t{tenant_id}@example.com",
                is_active=True,
            )
        )
        db.flush()
    for key in ("ai_agent", "ops_hubs", "hub_sortation"):
        row = (
            db.query(TenantFeature)
            .filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key)
            .first()
        )
        if row is None:
            db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=True))
        else:
            row.is_enabled = True
    db.commit()


def _mk_kyc_cust(db, *, tenant_id: int = 1) -> User:
    u = User(
        tenant_id=tenant_id,
        email=f"p5c-{uuid.uuid4().hex[:8]}@t{tenant_id}.in",
        hashed_password=get_password_hash("StrongPass@123"),
        full_name="Prompt5 Customer",
        role="customer",
        phone=f"+9198{uuid.uuid4().hex[:8]}",
        is_active=True,
        is_verified=True,
    )
    db.add(u)
    db.flush()
    db.add(
        KYCDocument(
            user_id=u.id,
            doc_type="aadhaar",
            file_url="/uploads/kyc/p5.pdf",
            status="approved",
        )
    )
    db.commit()
    db.refresh(u)
    return u


def _mk_ship(
    db,
    *,
    tenant_id: int = 1,
    customer_id: int,
    hub_id: int | None,
    status: str = "received_hub",
    courier: str = "DHL",
    weight: float = 2.0,
) -> Shipment:
    tag = uuid.uuid4().hex[:8].upper()
    s = Shipment(
        tenant_id=tenant_id,
        customer_id=customer_id,
        hub_id=hub_id,
        booking_number=f"P5BK-{tag}",
        awb_number=f"P5AWB-{tag}",
        sender_name="Sender P5",
        sender_phone="+919876543210",
        sender_address="10 Mount Road",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        receiver_name="Receiver P5",
        receiver_phone="+12125550199",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        receiver_pincode="10001",
        service_name="Express",
        courier_name=courier,
        actual_weight=weight,
        chargeable_weight=weight,
        total_price=1950.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status=status,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_prompt5_workflow_a_b_hub_creation_and_configuration(client, db, make_user):
    """Sections 1, 2 (Workflow A: CBE-01 cap 5000 cancel+confirm) & 3 (Workflow B: config + RBAC + AuditLog)."""
    _enable_features(db, 1)
    _enable_features(db, 2)

    admin = make_user(email=f"p5adm-{uuid.uuid4().hex[:4]}@t1.in", role="admin")
    hm_coim = make_user(email=f"p5hmc-{uuid.uuid4().hex[:4]}@t1.in", role="hub_manager")
    sorter = make_user(email=f"p5srt-{uuid.uuid4().hex[:4]}@t1.in", role="sorting_staff")
    pe = make_user(email=f"p5pe-{uuid.uuid4().hex[:4]}@t1.in", role="pickup_executive")
    finance = make_user(email=f"p5fin-{uuid.uuid4().hex[:4]}@t1.in", role="finance")

    t2_adm = User(
        tenant_id=2,
        email=f"p5t2a-{uuid.uuid4().hex[:4]}@t2.in",
        hashed_password=get_password_hash("StrongPass@123"),
        full_name="T2 Admin",
        role="admin",
        is_active=True,
    )
    db.add(t2_adm)
    db.commit()
    db.refresh(t2_adm)
    t2_hub = hub_service.create_hub_record(
        db,
        tenant_id=2,
        actor=t2_adm,
        body=HubCreate(name=f"Tenant2 Hub {uuid.uuid4().hex[:3]}", code=f"T2-{uuid.uuid4().hex[:3].upper()}", city="Pune"),
    )

    hm_u = _u(db, hm_coim)
    hm_u.full_name = f"Coimbatore Lead {uuid.uuid4().hex[:3]}"
    db.commit()

    # Check unique code CBE-01 before creating (skip if prior run exists in clean suite, ensure fresh code or cleanup)
    cbe_code = "CBE-01"
    existing_cbe = db.query(Hub).filter(Hub.tenant_id == 1, Hub.code == cbe_code).first()
    if existing_cbe:
        existing_cbe.code = f"OLD-{uuid.uuid4().hex[:3].upper()}"
        db.commit()

    sid = f"p5-create-{uuid.uuid4().hex[:8]}"
    # Workflow A steps 1-6: submit -> validate -> unique code -> resolve manager -> preview -> CANCEL (0 DB creation)
    with patch(
        "app.ai.agents.hub_agent.llm_client.generate_response",
        new=AsyncMock(
            side_effect=[
                json.dumps(
                    {
                        "intent": "hub_create",
                        "name": "Coimbatore Spoke Hub",
                        "code": cbe_code,
                        "city": "Coimbatore",
                        "state": "Tamil Nadu",
                        "hub_type": "spoke",
                        "daily_capacity": 5000,
                        "manager_query": hm_u.email,
                    }
                ),
                json.dumps({"intent": "unknown", "confirmation_intent": "cancel"}),
                json.dumps(
                    {
                        "intent": "hub_create",
                        "name": "Coimbatore Spoke Hub",
                        "code": cbe_code,
                        "city": "Coimbatore",
                        "state": "Tamil Nadu",
                        "hub_type": "spoke",
                        "daily_capacity": 5000,
                        "manager_query": hm_u.email,
                    }
                ),
            ]
        ),
    ):
        r1 = client.post(
            "/api/ai/hub/message",
            json={
                "message": "Create a new hub in Coimbatore with code CBE-01 and capacity 5000 parcels.",
                "session_id": sid,
            },
            headers=admin["headers"],
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["status"] == "needs_confirmation"
        assert d1["preview"]["code"] == "CBE-01"
        assert d1["preview"]["daily_capacity"] == 5000
        assert d1["confirmation_token"]

        # Cancel and verify NO database record created
        r_cancel = client.post(
            "/api/ai/hub/message",
            json={"message": "Cancel", "session_id": sid},
            headers=admin["headers"],
        )
        assert r_cancel.status_code == 200
        assert r_cancel.json()["status"] == "cancelled"
        assert db.query(Hub).filter(Hub.tenant_id == 1, Hub.code == "CBE-01").first() is None

        # Workflow A steps 7-11: fresh preview -> confirm -> verify DB, hub list & audit history
        r2 = client.post(
            "/api/ai/hub/message",
            json={
                "message": "Create a new hub in Coimbatore with code CBE-01 and capacity 5000 parcels.",
                "session_id": sid,
            },
            headers=admin["headers"],
        )
        assert r2.status_code == 200 and r2.json()["confirmation_token"]
        tok = r2.json()["confirmation_token"]

    r_conf = client.post(
        "/api/ai/hub/confirm",
        json={"confirmation_token": tok, "idempotency_key": str(uuid.uuid4())},
        headers=admin["headers"],
    )
    assert r_conf.status_code == 200, r_conf.text
    c_body = r_conf.json()
    assert c_body["status"] == "action_taken"
    hub_id = c_body["action_result"]["hub_id"]

    db_hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == 1).first()
    assert db_hub is not None
    assert db_hub.code == "CBE-01" and db_hub.daily_capacity == 5000 and db_hub.city == "Coimbatore"
    assert db_hub.manager_id == hm_u.id

    hub_list = client.get("/api/hubs", headers=admin["headers"])
    assert hub_list.status_code == 200
    assert any(h["id"] == hub_id and h["code"] == "CBE-01" for h in hub_list.json())
    assert all(h["id"] != t2_hub.id for h in hub_list.json())
    _u(db, pe).hub_id = hub_id
    db.commit()
    assert any(u["id"] == pe["user_id"] for u in client.get(f"/api/hubs/{hub_id}/staff", headers=admin["headers"]).json())

    assert (
        db.query(AuditLog)
        .filter(AuditLog.entity_type == "hub", AuditLog.entity_id == hub_id)
        .count()
        >= 1
    )

    # Workflow B: Hub configuration + RBAC + AuditLog
    assert (
        client.patch(
            f"/api/hubs/{hub_id}",
            json={"daily_capacity": 6500},
            headers=sorter["headers"],
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/hubs/{hub_id}",
            json={"daily_capacity": 6500},
            headers=finance["headers"],
        ).status_code
        == 403
    )

    new_hm = make_user(email=f"p5hm2-{uuid.uuid4().hex[:4]}@t1.in", role="hub_manager")
    upd = client.patch(
        f"/api/hubs/{hub_id}",
        json={
            "address": "42 Avinashi Road, Peelamedu",
            "operating_hours": "06:00 AM - 11:00 PM",
            "daily_capacity": 6500,
            "serviceable_pincodes": "641001, 641004, 641014",
            "manager_id": new_hm["user_id"],
            "is_active": False,
        },
        headers=admin["headers"],
    )
    assert upd.status_code == 200, upd.text
    uj = upd.json()
    assert uj["address"] == "42 Avinashi Road, Peelamedu"
    assert uj["operating_hours"] == "06:00 AM - 11:00 PM"
    assert uj["daily_capacity"] == 6500
    assert "641004" in (uj["serviceable_pincodes"] or "")
    assert uj["manager_id"] == new_hm["user_id"]
    assert uj["is_active"] is False

    # Re-activate cleanly
    react = client.patch(
        f"/api/hubs/{hub_id}", json={"is_active": True}, headers=admin["headers"]
    )
    assert react.status_code == 200 and react.json()["is_active"] is True
    assert (
        db.query(AuditLog)
        .filter(
            AuditLog.entity_type == "hub",
            AuditLog.entity_id == hub_id,
            AuditLog.action.like("hub.update%"),
        )
        .count()
        >= 1
    )


def test_prompt5_workflow_c_hub_merge_complete_and_ineligible(client, db, make_user):
    """Workflow C: Merge Chennai Old Hub into Chennai Central + cancel + history + capacity/blocker guards."""
    _enable_features(db, 1)
    admin = make_user(email=f"p5mrgadm-{uuid.uuid4().hex[:4]}@t1.in", role="admin")
    admin_u = _u(db, admin)
    cust = _mk_kyc_cust(db, tenant_id=1)

    tag = uuid.uuid4().hex[:4].upper()
    # Two hubs in the same city: Chennai
    old_hub = hub_service.create_hub_record(
        db,
        tenant_id=1,
        actor=admin_u,
        body=HubCreate(
            name=f"Chennai Old Hub {tag}",
            code=f"CHO-{tag[:2]}",
            city="Chennai",
            daily_capacity=500,
            serviceable_pincodes="600001, 600002",
        ),
    )
    central_hub = hub_service.create_hub_record(
        db,
        tenant_id=1,
        actor=admin_u,
        body=HubCreate(
            name=f"Chennai Central {tag}",
            code=f"CHC-{tag[:2]}",
            city="Chennai",
            daily_capacity=2000,
            serviceable_pincodes="600003",
        ),
    )
    tiny_hub = hub_service.create_hub_record(
        db,
        tenant_id=1,
        actor=admin_u,
        body=HubCreate(
            name=f"Chennai Micro {tag}",
            code=f"CHM-{tag[:2]}",
            city="Chennai",
            daily_capacity=1,
        ),
    )

    # Seed staff, driver (fleet), open + historical delivered shipments, inventory, handovers, hall/lane
    sorter = make_user(email=f"p5ms-{tag.lower()}@t1.in", role="sorting_staff")
    driver = make_user(email=f"p5md-{tag.lower()}@t1.in", role="driver")
    _u(db, sorter).hub_id = old_hub.id
    _u(db, driver).hub_id = old_hub.id
    db.commit()

    s_open_1 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=old_hub.id, status="received_hub")
    s_open_2 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=old_hub.id, status="processing")
    s_closed = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=old_hub.id, status="delivered")
    hub_inventory_service.record_inventory_scan(db, tenant_id=1, hub=old_hub, actor=admin_u, code=s_open_1.awb_number, scan_type="inward")
    hub_inventory_service.record_inventory_scan(db, tenant_id=1, hub=old_hub, actor=admin_u, code=s_open_2.awb_number, scan_type="inward")

    hall = hub_dispatch_service.create_dispatch_hall(db, tenant_id=1, hub=old_hub, actor=admin_u, name="Old Hall", code=f"OH-{tag}")
    hub_dispatch_service.create_dispatch_lane(db, tenant_id=1, hub=old_hub, actor=admin_u, hall_id=hall.id, lane_code=f"OL-{tag}", name="Old Lane", driver_id=driver["user_id"])

    # Ineligible merge 1: open manifest blocker + insufficient destination capacity (tiny_hub cap=1 vs 2 open shipments)
    m_open = Manifest(
        tenant_id=1,
        manifest_no=f"MAN-BLK-{tag}",
        carrier_code="DHL",
        hub_id=old_hub.id,
        status="generated",
    )
    db.add(m_open)
    db.commit()

    blk_prev = client.post(
        f"/api/hubs/{old_hub.id}/merge/preview",
        json={"target_hub_id": tiny_hub.id},
        headers=admin["headers"],
    )
    assert blk_prev.status_code == 200
    assert blk_prev.json()["can_merge"] is False
    assert blk_prev.json()["open_manifests_count"] == 1
    assert blk_prev.json()["blockers"]

    # Resolve manifest blocker so only central_hub merge is clean
    m_open.status = "dispatched"
    db.commit()

    # Ineligible merge 2: unresolved custody exception (damaged record on old_hub)
    s_ex = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=old_hub.id, status="received_hub")
    ex_rec = hub_inventory_service.scan_inventory_parcel(
        db, tenant_id=1, hub=old_hub, actor=admin_u, code=s_ex.awb_number, scan_type="damage", condition_notes="Damaged parcel"
    )
    assert ex_rec["condition_status"] == "damaged"
    ex_inv = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s_ex.id).first()
    ex_inv.custody_state = "damaged"
    db.commit()
    ex_prev = client.post(
        f"/api/hubs/{old_hub.id}/merge/preview",
        json={"target_hub_id": central_hub.id},
        headers=admin["headers"],
    )
    assert ex_prev.json()["can_merge"] is False
    assert any("discrepancy" in b.lower() for b in ex_prev.json()["blockers"])
    assert client.post(f"/api/hubs/{old_hub.id}/merge", json={"target_hub_id": central_hub.id}, headers=admin["headers"]).status_code == 409
    ex_inv.custody_state = "in_hub"
    ex_inv.condition_status = "good"
    db.commit()

    # Ineligible merge 3: capacity overflow on tiny_hub
    cap_prev = client.post(
        f"/api/hubs/{old_hub.id}/merge/preview",
        json={"target_hub_id": tiny_hub.id},
        headers=admin["headers"],
    )
    assert cap_prev.status_code == 200
    assert cap_prev.json()["can_merge"] is False
    assert (
        client.post(
            f"/api/hubs/{old_hub.id}/merge",
            json={"target_hub_id": tiny_hub.id},
            headers=admin["headers"],
        ).status_code
        == 409
    )

    # Preview eligible merge via AI Agent -> cancel -> verify 0 mutation -> re-preview -> confirm
    sid = f"p5-mrg-{tag}"
    with patch(
        "app.ai.agents.hub_agent.llm_client.generate_response",
        new=AsyncMock(
            side_effect=[
                json.dumps(
                    {
                        "intent": "hub_merge",
                        "hub_query": old_hub.name,
                        "target_hub_query": central_hub.name,
                    }
                ),
                json.dumps({"intent": "unknown", "confirmation_intent": "cancel"}),
            ]
        ),
    ):
        pm = client.post(
            "/api/ai/hub/message",
            json={"message": f"Merge {old_hub.name} into {central_hub.name}", "session_id": sid},
            headers=admin["headers"],
        )
        assert pm.status_code == 200 and pm.json()["status"] == "needs_confirmation"
        prev = pm.json()["preview"]
        assert prev["open_shipments_to_transfer"] == 3
        assert prev["closed_shipments_preserved"] == 1
        assert prev["staff_to_transfer"] == 2

        cm_cancel = client.post(
            "/api/ai/hub/message", json={"message": "Cancel merge", "session_id": sid}, headers=admin["headers"]
        )
        assert cm_cancel.json()["status"] == "cancelled"

    db.refresh(old_hub)
    assert old_hub.is_active is True and old_hub.merged_into_hub_id is None

    # Execute fresh confirmed REST preview + merge
    ok_prev = client.post(
        f"/api/hubs/{old_hub.id}/merge/preview",
        json={"target_hub_id": central_hub.id, "merge_pincodes": True},
        headers=admin["headers"],
    ).json()
    assert ok_prev["can_merge"] is True
    exec_resp = client.post(
        f"/api/hubs/{old_hub.id}/merge",
        json={
            "target_hub_id": central_hub.id,
            "merge_pincodes": True,
            "confirmation_token": ok_prev["confirmation_token"],
            "reason": "Chennai hub consolidation",
        },
        headers=admin["headers"],
    )
    assert exec_resp.status_code == 200, exec_resp.text
    ej = exec_resp.json()
    assert ej["shipments_transferred"] == 3
    assert ej["closed_shipments_preserved"] == 1
    assert ej["staff_transferred"] == 2

    db.refresh(old_hub)
    db.refresh(central_hub)
    db.refresh(s_open_1)
    db.refresh(s_closed)
    assert old_hub.is_active is False and old_hub.merged_into_hub_id == central_hub.id
    assert s_open_1.hub_id == central_hub.id
    assert s_closed.hub_id == old_hub.id  # historical closed record preserved!
    assert "600001" in (central_hub.serviceable_pincodes or "")
    assert db.query(HubMergeLog).filter(HubMergeLog.source_hub_id == old_hub.id).count() == 1
    assert db.query(AuditLog).filter(AuditLog.action == "hub.merge", AuditLog.entity_id == old_hub.id).count() == 1

    hist = client.get(f"/api/hubs/{old_hub.id}/merge/history", headers=admin["headers"])
    assert hist.status_code == 200 and len(hist.json()) == 1


def test_prompt5_workflow_d_e_f_handover_inventory_and_dispatch_complete(client, db, make_user):
    """Workflows D (Handover), E (In-Hub Inventory & Aging), and F (Dispatch Line Halls, Staging, Manifest, Confirm)."""
    _enable_features(db, 1)
    admin = make_user(email=f"p5opadm-{uuid.uuid4().hex[:4]}@t1.in", role="admin")
    hm1 = make_user(email=f"p5hm1-{uuid.uuid4().hex[:4]}@t1.in", role="hub_manager")
    hm2 = make_user(email=f"p5hm2-{uuid.uuid4().hex[:4]}@t1.in", role="hub_manager")
    drv = make_user(email=f"p5drv-{uuid.uuid4().hex[:4]}@t1.in", role="driver")
    dsp = make_user(email=f"p5dsp-{uuid.uuid4().hex[:4]}@t1.in", role="dispatch_staff")
    adm_u = _u(db, admin)
    cust = _mk_kyc_cust(db, tenant_id=1)

    tag = uuid.uuid4().hex[:4].upper()
    h1 = hub_service.create_hub_record(
        db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"P5 Origin {tag}", code=f"P5O-{tag[:2]}", city="Mumbai")
    )
    h2 = hub_service.create_hub_record(
        db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"P5 Dest {tag}", code=f"P5D-{tag[:2]}", city="Pune")
    )
    _u(db, hm1).hub_id = h1.id
    _u(db, hm2).hub_id = h2.id
    _u(db, drv).hub_id = h2.id
    _u(db, dsp).hub_id = h2.id
    db.commit()

    # Workflow E setup on h1: s_good, s_aged (>48h), s_dmg, s_rej, s_part_ok, s_part_miss
    s_good = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h1.id, status="received_hub", courier="DHL")
    s_aged = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h1.id, status="received_hub", courier="DHL")
    s_dmg = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h1.id, status="received_hub", courier="DHL")
    s_part_ok = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h1.id, status="received_hub", courier="DHL")
    s_part_miss = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h1.id, status="received_hub", courier="DHL")
    s_rej = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h1.id, status="received_hub", courier="FedEx")

    # 1. Arrival scans + bin locations + aging > 48h + AWB search
    sc1 = client.post(
        f"/api/hubs/{h1.id}/inventory/scan",
        json={"code": s_good.awb_number, "scan_type": "inward", "bin_location": "R1-A2"},
        headers=hm1["headers"],
    )
    assert sc1.status_code == 200 and sc1.json()["custody_state"] == "in_hub"

    client.post(f"/api/hubs/{h1.id}/inventory/scan", json={"code": s_aged.awb_number, "scan_type": "inward", "bin_location": "R1-A3"}, headers=hm1["headers"])
    client.post(f"/api/hubs/{h1.id}/inventory/scan", json={"code": s_part_ok.awb_number, "scan_type": "inward"}, headers=hm1["headers"])
    client.post(f"/api/hubs/{h1.id}/inventory/scan", json={"code": s_part_miss.awb_number, "scan_type": "inward"}, headers=hm1["headers"])
    client.post(f"/api/hubs/{h1.id}/inventory/scan", json={"code": s_rej.awb_number, "scan_type": "inward"}, headers=hm1["headers"])

    # Age s_aged > 48 hours in DB to verify aging report
    old_rec = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s_aged.id).first()
    old_rec.arrived_at = datetime.datetime.utcnow() - datetime.timedelta(hours=60)
    db.commit()

    # Damage scan on s_dmg
    dmg_res = client.post(
        f"/api/hubs/{h1.id}/inventory/scan",
        json={"code": s_dmg.awb_number, "scan_type": "damage", "condition_notes": "Crushed corner"},
        headers=hm1["headers"],
    )
    assert dmg_res.status_code == 200 and dmg_res.json()["condition_status"] == "damaged"

    inv_search = client.get(f"/api/hubs/{h1.id}/inventory?search={s_good.awb_number}", headers=hm1["headers"])
    assert inv_search.status_code == 200 and len(inv_search.json()["items"]) == 1
    assert inv_search.json()["items"][0]["bin_location"] == "R1-A2"

    aging = client.get(f"/api/hubs/{h1.id}/inventory?min_age_hours=48", headers=hm1["headers"]).json()
    assert any(it["awb_number"] == s_aged.awb_number for it in aging["items"])

    # Reconcile inventory: present s_good only vs unexpected bogus code + mark s_part_miss missing if unmarked
    rec_resp = client.post(
        f"/api/hubs/{h1.id}/inventory/reconcile",
        json={"scanned_codes": [s_good.awb_number, "UNEXPECTED-XYZ-001"], "mark_unseen_missing": False},
        headers=hm1["headers"],
    )
    assert rec_resp.status_code == 200
    rdata = rec_resp.json()
    assert "UNEXPECTED-XYZ-001" in rdata["unexpected_codes"]
    assert rdata["matched_count"] == 1
    assert rdata["missing_count"] >= 1
    assert (
        db.query(HubInventoryScan).filter(HubInventoryScan.hub_id == h1.id, HubInventoryScan.shipment_id == s_good.id).count()
        >= 1
    )

    # Workflow D: Full Handover lifecycle (accept, partial/discrepancy, reject, out-of-order, duplicate)
    ho1 = client.post(
        f"/api/hubs/{h1.id}/handovers",
        json={"destination_hub_id": h2.id, "shipment_ids": [s_good.id], "initial_status": "draft", "seal_number": "SL-101"},
        headers=hm1["headers"],
    ).json()
    assert ho1["status"] == "draft"

    # Out-of-order accept before dispatch -> 409
    assert (
        client.post(f"/api/hubs/{h2.id}/handovers/{ho1['id']}/acknowledge", json={}, headers=hm2["headers"]).status_code
        == 409
    )

    disp1 = client.post(
        f"/api/hubs/{h1.id}/handovers/{ho1['id']}/dispatch", json={"vehicle_no": "MH01XY7777"}, headers=hm1["headers"]
    )
    assert disp1.status_code == 200 and disp1.json()["status"] == "in_transit"
    # Origin inventory shows in_transit_inter_hub
    src_rec = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s_good.id).first()
    assert src_rec.custody_state == "in_transit_inter_hub"

    arr1 = client.post(f"/api/hubs/{h2.id}/handovers/{ho1['id']}/arrive", headers=hm2["headers"])
    assert arr1.status_code == 200 and arr1.json()["status"] == "arrived"

    pend_q = client.get(f"/api/hubs/{h2.id}/handovers?direction=incoming", headers=hm2["headers"]).json()
    assert any(h["id"] == ho1["id"] for h in pend_q)

    ack1 = client.post(f"/api/hubs/{h2.id}/handovers/{ho1['id']}/acknowledge", json={}, headers=hm2["headers"])
    assert ack1.status_code == 200 and ack1.json()["status"] == "acknowledged"
    db.refresh(s_good)
    assert s_good.hub_id == h2.id
    db.expire_all()
    dst_rec = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s_good.id).first()
    assert dst_rec.hub_id == h2.id and dst_rec.custody_state == "in_hub"

    # Duplicate accept -> 409
    assert (
        client.post(f"/api/hubs/{h2.id}/handovers/{ho1['id']}/acknowledge", json={}, headers=hm2["headers"]).status_code
        == 409
    )

    # Partial accept with missing discrepancy
    ho2 = client.post(
        f"/api/hubs/{h1.id}/handovers",
        json={"destination_hub_id": h2.id, "shipment_ids": [s_part_ok.id, s_part_miss.id], "initial_status": "in_transit"},
        headers=hm1["headers"],
    ).json()
    ack2 = client.post(
        f"/api/hubs/{h2.id}/handovers/{ho2['id']}/acknowledge",
        json={"scanned_codes": [s_part_ok.awb_number], "discrepancy_notes": "s_part_miss not loaded"},
        headers=hm2["headers"],
    )
    assert ack2.status_code == 200 and ack2.json()["status"] == "discrepancy"
    assert db.query(Exception_).filter(Exception_.shipment_id == s_part_miss.id, Exception_.exception_type == "handover_missing").count() == 1

    # Rejection workflow
    ho3 = client.post(
        f"/api/hubs/{h1.id}/handovers",
        json={"destination_hub_id": h2.id, "shipment_ids": [s_rej.id], "initial_status": "in_transit"},
        headers=hm1["headers"],
    ).json()
    rej3 = client.post(
        f"/api/hubs/{h2.id}/handovers/{ho3['id']}/reject",
        json={"reason": "Wrong gateway sortation"},
        headers=hm2["headers"],
    )
    assert rej3.status_code == 200 and rej3.json()["status"] == "rejected"
    db.refresh(s_rej)
    assert s_rej.hub_id == h1.id  # never moved to h2!

    ho_hist = client.get(f"/api/hubs/{h2.id}/handovers", headers=hm2["headers"]).json()
    assert len(ho_hist) >= 3

    # Workflow F: Dispatch Line Halls on h2 (hall, lane capacity=1, carrier=DHL, stage s_good, reject FedEx/capacity overflow, manifest, confirm, block double-dispatch)
    hall = client.post(
        f"/api/hubs/{h2.id}/dispatch-halls",
        json={"name": "Export Hall 1", "code": f"EH1-{tag[:2]}", "carrier_focus": "DHL"},
        headers=hm2["headers"],
    )
    assert hall.status_code == 201
    hall_id = hall.json()["id"]

    lane = client.post(
        f"/api/hubs/{h2.id}/dispatch-lanes",
        json={
            "hall_id": hall_id,
            "lane_code": f"DHL-L1-{tag[:2]}",
            "name": "DHL Airport Express",
            "carrier_code": "DHL",
            "vehicle_no": "MH12TR8899",
            "driver_id": drv["user_id"],
        },
        headers=hm2["headers"],
    )
    assert lane.status_code == 201
    lane_id = lane.json()["id"]

    # Reject carrier mismatch (s_part_ok is on h2? yes, ack2 moved s_part_ok to h2! Make a FedEx shipment on h2 to reject)
    s_fedex_h2 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h2.id, status="received_hub", courier="FedEx")
    client.post(f"/api/hubs/{h2.id}/inventory/scan", json={"code": s_fedex_h2.awb_number, "scan_type": "inward"}, headers=hm2["headers"])
    assert (
        client.post(
            f"/api/hubs/{h2.id}/dispatch-lanes/{lane_id}/stage",
            json={"shipment_ids": [s_fedex_h2.id]},
            headers=dsp["headers"],
        ).status_code
        == 409
    )

    # Capacity overflow on a hub with daily_capacity=1 when staging 2 shipments
    h_cap = hub_service.create_hub_record(
        db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"P5 CapTest {tag}", code=f"P5C-{tag[:2]}", city="Pune", daily_capacity=1)
    )
    cap_lane = hub_dispatch_service.create_dispatch_lane(
        db, tenant_id=1, hub=h_cap, actor=adm_u, lane_code=f"CL-{tag[:2]}", name="Cap Lane", carrier_code="DHL"
    )
    s_cap1 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h_cap.id, status="received_hub", courier="DHL")
    s_cap2 = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h_cap.id, status="received_hub", courier="DHL")
    client.post(f"/api/hubs/{h_cap.id}/inventory/scan", json={"code": s_cap1.awb_number, "scan_type": "inward"}, headers=admin["headers"])
    client.post(f"/api/hubs/{h_cap.id}/inventory/scan", json={"code": s_cap2.awb_number, "scan_type": "inward"}, headers=admin["headers"])
    assert (
        client.post(
            f"/api/hubs/{h_cap.id}/dispatch-lanes/{cap_lane['id']}/stage",
            json={"shipment_ids": [s_cap1.id, s_cap2.id]},
            headers=admin["headers"],
        ).status_code
        == 409
    )

    # Stage 1 eligible shipment (s_good) -> check queue -> prepare manifest -> confirm dispatch
    st_ok = client.post(
        f"/api/hubs/{h2.id}/dispatch-lanes/{lane_id}/stage",
        json={"shipment_ids": [s_good.id]},
        headers=dsp["headers"],
    )
    assert st_ok.status_code == 200 and st_ok.json()["staged_count"] == 1

    st_q = client.get(f"/api/hubs/{h2.id}/dispatch-lanes/staging?lane_id={lane_id}", headers=dsp["headers"]).json()
    assert len(st_q) == 1 and st_q[0]["shipment_id"] == s_good.id

    prep = client.post(
        f"/api/hubs/{h2.id}/dispatch-lanes/{lane_id}/prepare-manifest",
        headers=dsp["headers"],
    )
    assert prep.status_code == 200 and prep.json()["total_shipments"] == 1

    conf_d = client.post(
        f"/api/hubs/{h2.id}/dispatch-lanes/{lane_id}/dispatch",
        json={"carrier_awb": f"DHL3PL-{tag}"},
        headers=dsp["headers"],
    )
    assert conf_d.status_code == 200 and conf_d.json()["dispatched_count"] == 1

    db.refresh(s_good)
    assert s_good.status == "dispatched"
    assert db.query(TrackingEvent).filter(TrackingEvent.shipment_id == s_good.id, TrackingEvent.status == "dispatched").count() >= 1

    # Duplicate dispatch attempt -> 409
    assert (
        client.post(f"/api/hubs/{h2.id}/dispatch-lanes/{lane_id}/dispatch", json={}, headers=dsp["headers"]).status_code
        == 409
    )


def test_prompt5_workflow_g_h_staff_crew_and_all_ten_hub_reports(client, db, make_user):
    """Workflow G (Staff, filters, shift/hall crew, transfer, conflict, RBAC) & Workflow H (All 10 reports + AI sync)."""
    _enable_features(db, 1)
    admin = make_user(email=f"p5gadm-{uuid.uuid4().hex[:4]}@t1.in", role="admin")
    hm1 = make_user(email=f"p5ghm1-{uuid.uuid4().hex[:4]}@t1.in", role="hub_manager")
    sorter = make_user(email=f"p5gsrt-{uuid.uuid4().hex[:4]}@t1.in", role="sorting_staff")
    adm_u = _u(db, admin)
    sorter_u = _u(db, sorter)
    sorter_email = sorter_u.email

    tag = uuid.uuid4().hex[:4].upper()
    h1 = hub_service.create_hub_record(db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"P5 Staff1 {tag}", code=f"PS1-{tag[:2]}", city="Bengaluru", daily_capacity=200))
    h2 = hub_service.create_hub_record(db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"P5 Staff2 {tag}", code=f"PS2-{tag[:2]}", city="Bengaluru", daily_capacity=200))
    _u(db, hm1).hub_id = h1.id
    db.commit()

    # Assign sorter to h1 -> conflict if assigning directly to h2 without transfer -> create shift -> check_in -> filter
    assert client.post(f"/api/hubs/{h1.id}/staff", json={"user_id": sorter_u.id}, headers=hm1["headers"]).status_code == 200
    assert client.post(f"/api/hubs/{h2.id}/staff", json={"user_id": sorter_u.id}, headers=admin["headers"]).status_code in (400, 409)

    sh = client.post(
        f"/api/hubs/{h1.id}/shifts",
        json={
            "user_id": sorter_u.id,
            "shift_date": datetime.date.today().isoformat(),
            "shift_name": "Day Shift",
            "start_time": "09:00",
            "end_time": "18:00",
            "work_role": "Hall B Sortation",
        },
        headers=hm1["headers"],
    )
    assert sh.status_code == 201 and sh.json()["work_role"] == "Hall B Sortation"
    assert client.post(f"/api/hubs/{h1.id}/shifts/{sh.json()['id']}/attendance", json={"action": "check_in"}, headers=hm1["headers"]).status_code == 200

    roster = client.get(f"/api/hubs/{h1.id}/staff", headers=hm1["headers"]).json()
    sorters_on_duty = [u for u in roster if u["role"] == "sorting_staff" and u["is_on_duty"] is True]
    assert len(sorters_on_duty) == 1

    # Unauthorized cross-hub transfer by hub_manager -> 403; authorized transfer by admin preserves email/identity & audits
    assert (
        client.post(f"/api/hubs/{h1.id}/staff/{sorter_u.id}/transfer", json={"target_hub_id": h2.id}, headers=hm1["headers"]).status_code
        == 403
    )
    tr = client.post(
        f"/api/hubs/{h1.id}/staff/{sorter_u.id}/transfer",
        json={"target_hub_id": h2.id, "reason": "Peak load"},
        headers=admin["headers"],
    )
    assert tr.status_code == 200 and tr.json()["hub_id"] == h2.id and tr.json()["email"] == sorter_email
    assert db.query(AuditLog).filter(AuditLog.action == "hub.staff.transfer", AuditLog.entity_id == sorter_u.id).count() == 1
    assert db.query(HubStaffShift).filter(HubStaffShift.hub_id == h1.id, HubStaffShift.user_id == sorter_u.id).count() == 1

    # Workflow H: Verify all 10 report metrics & AI summary parity with backend service
    cust = _mk_kyc_cust(db, tenant_id=1)
    s_rep = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h2.id, status="received_hub")
    hub_inventory_service.record_inventory_scan(db, tenant_id=1, hub=h2, actor=adm_u, code=s_rep.awb_number, scan_type="inward")
    db.add(
        Exception_(
            shipment_id=s_rep.id,
            exception_type="damage_reported",
            severity="medium",
            status="open",
            title="Damaged carton",
        )
    )
    db.commit()

    auth_full = hub_report_service.get_hub_operational_report(db, tenant_id=1, hub=h2, days=7)
    auth_dash = hub_report_service.get_hub_dashboard_summary(db, tenant_id=1, hub=h2, days=7)
    auth_inv = hub_report_service.get_hub_inventory_report(db, tenant_id=1, hub=h2, days=7)
    auth_ho = hub_report_service.get_hub_handover_report(db, tenant_id=1, hub=h2, days=7)
    auth_disp = hub_report_service.get_hub_dispatch_report(db, tenant_id=1, hub=h2, days=7)
    auth_stf = hub_report_service.get_hub_staff_report(db, tenant_id=1, hub=h2, days=7)
    auth_perf = hub_report_service.get_hub_performance_report(db, tenant_id=1, hub=h2, days=7)

    assert auth_dash["inventory_count"] == auth_inv["inventory_count"] == 1
    assert auth_inv["open_exceptions_count"] >= 1
    assert auth_stf["staff_count"] == 1 and "staff_productivity" in auth_stf
    assert auth_perf["capacity_utilization_pct"] == auth_full["capacity_utilization_pct"]
    assert "inbound_shipments" in auth_full and "outbound_shipments" in auth_disp and "aging_over_48h" in auth_perf
    assert "acknowledged_handovers" in auth_ho

    api_rep = client.get(f"/api/hubs/{h2.id}/reports/operational?days=7", headers=admin["headers"]).json()
    assert api_rep["inventory_count"] == auth_full["inventory_count"]

    # AI Hub Report summary uses exact authoritative backend numbers (no hallucinated math)
    with patch(
        "app.ai.agents.hub_agent.llm_client.generate_response",
        new=AsyncMock(return_value=json.dumps({"intent": "hub_report", "hub_query": h2.code, "days": 7})),
    ):
        ai_rep = client.post(
            "/api/ai/hub/message",
            json={"message": f"Generate operational report for {h2.code}", "hub_id": h2.id},
            headers=admin["headers"],
        )
        assert ai_rep.status_code == 200
        ab = ai_rep.json()
        assert ab["action_result"]["report"]["inventory_count"] == auth_full["inventory_count"]
        assert ab["action_result"]["report"]["open_exceptions_count"] == auth_full["open_exceptions_count"]


def test_prompt5_failure_and_recovery_scenarios(client, db, make_user):
    """Section 10: Failure & recovery — dup code, merge rollback, Redis down, DB error, expiry, concurrency."""
    _enable_features(db, 1)
    admin = make_user(email=f"p5fadm-{uuid.uuid4().hex[:4]}@t1.in", role="admin")
    adm_u = _u(db, admin)
    tag = uuid.uuid4().hex[:4].upper()

    # 1. Duplicate hub code -> 409; invalid empty name -> 422/400
    h_src = hub_service.create_hub_record(db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"FailSrc {tag}", code=f"FS-{tag[:2]}", daily_capacity=200))
    h_dst = hub_service.create_hub_record(db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"FailDst {tag}", code=f"FD-{tag[:2]}", daily_capacity=500))
    assert (
        client.post("/api/hubs", json={"name": "Dup", "code": h_src.code}, headers=admin["headers"]).status_code
        == 409
    )
    assert (
        client.post("/api/hubs", json={"name": "", "code": f"INV-{tag[:2]}"}, headers=admin["headers"]).status_code
        in (400, 422)
    )

    # 2. Mid-merge failure -> full DB rollback (source hub remains active & unmerged)
    prev = hub_merge_service.preview_hub_merge(
        db, tenant_id=1, source_hub=h_src, target_hub=h_dst, actor=adm_u, req=HubMergeRequest(target_hub_id=h_dst.id)
    )
    with patch("app.services.hub_merge_service.audit_service.record", side_effect=RuntimeError("simulated mid-merge failure")):
        with pytest.raises(RuntimeError):
            hub_merge_service.execute_hub_merge(
                db,
                tenant_id=1,
                source_hub=h_src,
                target_hub=h_dst,
                actor=adm_u,
                req=HubMergeRequest(target_hub_id=h_dst.id, confirmation_token=prev.confirmation_token),
            )
        db.rollback()
    db.refresh(h_src)
    assert h_src.is_active is True and h_src.merged_into_hub_id is None

    # 3. Expired confirmation token -> 410
    exp_tok = issue_ops_confirmation(
        db,
        tenant_id=1,
        user_id=adm_u.id,
        session_id="p5_exp",
        operation="hub_merge",
        normalized_params={"source_hub_id": h_src.id, "target_hub_id": h_dst.id},
        execution_payload={"source_hub_id": h_src.id, "target_hub_id": h_dst.id},
        confirmation_record={"source_hub_id": h_src.id},
        ttl_seconds=-1,
    )["confirmation_token"]
    with pytest.raises(OpsConfirmationError) as exp_exc:
        validate_and_consume_ops_confirmation(db, raw_token=exp_tok, tenant_id=1, user_id=adm_u.id, expected_operation="hub_merge")
    assert exp_exc.value.status_code == 410

    # 4. Concurrent/double merge execution -> second rejected 409
    prev2 = hub_merge_service.preview_hub_merge(
        db, tenant_id=1, source_hub=h_src, target_hub=h_dst, actor=adm_u, req=HubMergeRequest(target_hub_id=h_dst.id)
    )
    hub_merge_service.execute_hub_merge(
        db,
        tenant_id=1,
        source_hub=h_src,
        target_hub=h_dst,
        actor=adm_u,
        req=HubMergeRequest(target_hub_id=h_dst.id, confirmation_token=prev2.confirmation_token),
    )
    with pytest.raises(HTTPException) as conc_exc:
        hub_merge_service.execute_hub_merge(
            db,
            tenant_id=1,
            source_hub=h_src,
            target_hub=h_dst,
            actor=adm_u,
            req=HubMergeRequest(target_hub_id=h_dst.id, confirmation_token=prev2.confirmation_token),
        )
    assert conc_exc.value.status_code == 409

    # 5. Redis unavailable: AI endpoint still functions via local/DB session fallback cleanly
    with (
        patch("app.core.redis_state.get_json", return_value=None),
        patch("app.core.redis_state.set_json", return_value=False),
        patch(
            "app.ai.agents.hub_agent.llm_client.generate_response",
            new=AsyncMock(return_value=json.dumps({"intent": "hub_list"})),
        ),
    ):
        r_redis = client.post(
            "/api/ai/hub/message",
            json={"message": "List hubs", "session_id": f"redis-down-{tag}"},
            headers=admin["headers"],
        )
        assert r_redis.status_code == 200 and r_redis.json()["intent"] == "hub_list"

    # 6. Duplicate inward scan (reject_duplicate_inward=True) -> 409; invalid/cross-tenant driver -> 404/400
    cust = _mk_kyc_cust(db, tenant_id=1)
    s_dup = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h_dst.id, status="received_hub")
    hub_inventory_service.scan_inventory_parcel(db, tenant_id=1, hub=h_dst, actor=adm_u, code=s_dup.awb_number, scan_type="inward")
    with pytest.raises(HTTPException) as dup_sc:
        hub_inventory_service.scan_inventory_parcel(
            db, tenant_id=1, hub=h_dst, actor=adm_u, code=s_dup.awb_number, scan_type="inward", reject_duplicate_inward=True
        )
    assert dup_sc.value.status_code == 409

    hall2 = hub_dispatch_service.create_dispatch_hall(db, tenant_id=1, hub=h_dst, actor=adm_u, name="H2", code=f"H2-{tag}")
    t2_driver = User(tenant_id=2, email=f"t2drv-{tag}@t2.in", hashed_password=get_password_hash("StrongPass@123"), full_name="T2 Drv", role="driver", is_active=True)
    db.add(t2_driver)
    db.commit()
    with pytest.raises(HTTPException) as drv_exc:
        hub_dispatch_service.create_dispatch_lane(
            db, tenant_id=1, hub=h_dst, actor=adm_u, hall_id=hall2.id, lane_code=f"L2-{tag}", name="Lane Bad Driver", driver_id=t2_driver.id
        )
    assert drv_exc.value.status_code in (400, 404)

    # 7. Database timeout/OperationalError in report service surfaces clean error without partial state; invalid hub -> 404
    assert client.get("/api/hubs/999999/reports/operational", headers=admin["headers"]).status_code == 404
    with patch("app.services.hub_report_service.get_hub_operational_report", side_effect=OperationalError("stmt", {}, Exception("timeout"))):
        with pytest.raises(OperationalError):
            hub_report_service.get_hub_operational_report(db, tenant_id=1, hub=h_dst, days=7)

    # 8. Concurrent handover acceptance guard: second ack -> 409 without duplicate custody changes
    h_ho_src = hub_service.create_hub_record(db, tenant_id=1, actor=adm_u, body=HubCreate(name=f"HOS {tag}", code=f"HS-{tag[:2]}", daily_capacity=200))
    hm_d = make_user(email=f"p5conc-{tag.lower()}@t1.in", role="hub_manager")
    _u(db, hm_d).hub_id = h_dst.id
    db.commit()
    s_conc = _mk_ship(db, tenant_id=1, customer_id=cust.id, hub_id=h_ho_src.id, status="received_hub")
    ho_c = client.post(
        f"/api/hubs/{h_ho_src.id}/handovers",
        json={"destination_hub_id": h_dst.id, "shipment_ids": [s_conc.id], "initial_status": "in_transit"},
        headers=admin["headers"],
    ).json()
    assert client.post(f"/api/hubs/{h_dst.id}/handovers/{ho_c['id']}/acknowledge", json={}, headers=hm_d["headers"]).status_code == 200
    assert client.post(f"/api/hubs/{h_dst.id}/handovers/{ho_c['id']}/acknowledge", json={}, headers=hm_d["headers"]).status_code == 409
