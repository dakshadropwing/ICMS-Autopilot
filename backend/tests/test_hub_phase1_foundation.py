"""Phase 1 Hub Management tests:
- Hub configuration (hub_type, manager_id, tenant-scoped unique code)
- Lifecycle guards (merged hub cannot reactivate, open handover blocks deactivation)
- Safe merge (preview blockers/warnings, confirmation token, historical shipment preservation, HubMergeLog)
- Security & RBAC fixes (operations can operate hub floor, hub_manager blocked on cross-hub /bags, cross-tenant rider blocked)
"""
import uuid

from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction
from app.models.hub_operations import HubHandover, HubMergeLog
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User
from app.core.security import create_access_token, get_password_hash


def _create_hub_payload(**over):
    suf = uuid.uuid4().hex[:4].upper()
    base = {
        "name": f"Hub {suf}",
        "code": f"H{suf[:2]}-01",
        "hub_type": "spoke",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "pincode": "600001",
        "serviceable_pincodes": "600001, 600002",
        "daily_capacity": 300,
        "operating_hours": "08:00 AM - 08:00 PM",
    }
    base.update(over)
    return base


def _create_shipment(db, tenant_id: int, customer_id: int, **over) -> Shipment:
    s = Shipment(
        tenant_id=tenant_id,
        booking_number=f"UNXPH1-{uuid.uuid4().hex[:8].upper()}",
        customer_id=customer_id,
        sender_name="Sender One",
        sender_phone="+919876543210",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        receiver_name="Receiver Two",
        receiver_phone="+12125550199",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=1800.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status=over.pop("status", "booked"),
        hub_id=over.pop("hub_id", None),
        **over,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_hub_type_manager_binding_and_tenant_unique_code(client, db, make_user):
    admin = make_user(role="admin")
    hm = make_user(role="hub_manager")
    hm_user = db.query(User).filter(User.id == hm["user_id"]).first()

    # Invalid hub_type rejected 422
    bad_type = client.post(
        "/api/hubs",
        json=_create_hub_payload(hub_type="orbital_station"),
        headers=admin["headers"],
    )
    assert bad_type.status_code == 422

    code = f"MAA-{uuid.uuid4().hex[:2].upper()}"
    r1 = client.post(
        "/api/hubs",
        json=_create_hub_payload(name="Chennai Mother Hub", code=code.lower(), hub_type="mother_hub", manager_id=hm_user.id),
        headers=admin["headers"],
    )
    assert r1.status_code == 201, r1.text
    h1 = r1.json()
    assert h1["hub_type"] == "mother_hub"
    assert h1["code"] == code
    assert h1["manager_id"] == hm_user.id
    assert h1["manager_name"]

    db.refresh(hm_user)
    assert hm_user.hub_id == h1["id"]

    # Duplicate code in same tenant -> 409
    dup = client.post(
        "/api/hubs",
        json=_create_hub_payload(name="Duplicate Code Hub", code=code),
        headers=admin["headers"],
    )
    assert dup.status_code == 409

    # Same code in a different tenant is allowed
    t2 = Tenant(company_name=f"T2-{uuid.uuid4().hex[:5]}", slug=f"t2-{uuid.uuid4().hex[:5]}", is_active=True)
    db.add(t2)
    db.flush()
    t2_admin = User(
        tenant_id=t2.id,
        email=f"t2admin-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="T2 Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add(t2_admin)
    db.commit()
    t2_hdrs = {
        "Authorization": f"Bearer {create_access_token({'sub': str(t2_admin.id), 'role': 'admin', 'email': t2_admin.email, 'tenant_id': t2.id})}"
    }
    ok_other_tenant = client.post(
        "/api/hubs",
        json=_create_hub_payload(name="T2 Hub", code=code, hub_type="gateway"),
        headers=t2_hdrs,
    )
    assert ok_other_tenant.status_code == 201, ok_other_tenant.text


def test_hub_merge_preview_blockers_history_preservation_and_no_reactivate(client, db, make_user):
    admin = make_user(role="admin")
    cust = make_user(role="customer")
    rider = make_user(role="pickup_executive")

    h_src = client.post(
        "/api/hubs",
        json=_create_hub_payload(name="Old Spoke", code=f"OS-{uuid.uuid4().hex[:3]}", serviceable_pincodes="600001, 600099"),
        headers=admin["headers"],
    ).json()
    h_dst = client.post(
        "/api/hubs",
        json=_create_hub_payload(name="Main Gateway", code=f"MG-{uuid.uuid4().hex[:3]}", serviceable_pincodes="600001, 600005"),
        headers=admin["headers"],
    ).json()

    rider_u = db.query(User).filter(User.id == rider["user_id"]).first()
    rider_u.hub_id = h_src["id"]
    db.commit()

    open_s = _create_shipment(db, 1, cust["user_id"], status="booked", hub_id=h_src["id"])
    closed_s = _create_shipment(db, 1, cust["user_id"], status="delivered", hub_id=h_src["id"])

    # Unreconciled cash warns cleanly; open generated manifest blocks merge
    db.add(
        CashTransaction(
            transaction_ref=f"CASH-{uuid.uuid4().hex[:8]}",
            shipment_id=open_s.id,
            customer_id=cust["user_id"],
            collector_id=rider_u.id,
            amount=500.0,
            is_reconciled=False,
        )
    )
    open_m = Manifest(
        tenant_id=1,
        manifest_no=f"MAN-OPEN-{uuid.uuid4().hex[:6]}",
        carrier_code="DHL",
        hub_id=h_src["id"],
        status="generated",
        total_shipments=1,
        total_pcs=1,
        total_weight=2.0,
        total_amount=1800.0,
    )
    db.add(open_m)
    db.commit()

    prev_blocked = client.post(
        f"/api/hubs/{h_src['id']}/merge/preview",
        json={"target_hub_id": h_dst["id"]},
        headers=admin["headers"],
    )
    assert prev_blocked.status_code == 200
    pb = prev_blocked.json()
    assert pb["can_merge"] is False
    assert pb["open_manifests_count"] == 1
    assert pb["unreconciled_cash_count"] == 1
    assert pb["confirmation_token"] is None

    # Direct merge must refuse 409 while manifest blocker active
    blocked_exec = client.post(
        f"/api/hubs/{h_src['id']}/merge",
        json={"target_hub_id": h_dst["id"]},
        headers=admin["headers"],
    )
    assert blocked_exec.status_code == 409

    # Resolve manifest blocker -> re-preview gets confirmation token
    open_m.status = "dispatched"
    db.commit()

    # Open inter-hub handover also blocks deactivation & merge
    ho = HubHandover(
        tenant_id=1,
        handover_no=f"HO-{uuid.uuid4().hex[:6]}",
        from_hub_id=h_src["id"],
        to_hub_id=h_dst["id"],
        status="in_transit",
        total_shipments=1,
    )
    db.add(ho)
    db.commit()
    assert client.delete(f"/api/hubs/{h_src['id']}", headers=admin["headers"]).status_code == 409
    assert (
        client.post(f"/api/hubs/{h_src['id']}/merge", json={"target_hub_id": h_dst["id"]}, headers=admin["headers"]).status_code
        == 409
    )

    ho.status = "acknowledged"
    db.commit()

    prev_ok = client.post(
        f"/api/hubs/{h_src['id']}/merge/preview",
        json={"target_hub_id": h_dst["id"], "merge_pincodes": True},
        headers=admin["headers"],
    )
    assert prev_ok.status_code == 200, prev_ok.text
    p_data = prev_ok.json()
    assert p_data["can_merge"] is True
    assert p_data["staff_to_transfer"] == 1
    assert p_data["open_shipments_to_transfer"] == 1
    assert p_data["closed_shipments_preserved"] == 1
    assert p_data["confirmation_token"]

    merged = client.post(
        f"/api/hubs/{h_src['id']}/merge",
        json={
            "target_hub_id": h_dst["id"],
            "merge_pincodes": True,
            "reason": "Nightly spoke consolidation",
            "confirmation_token": p_data["confirmation_token"],
        },
        headers=admin["headers"],
    )
    assert merged.status_code == 200, merged.text
    m_out = merged.json()
    assert m_out["staff_transferred"] == 1
    assert m_out["shipments_transferred"] == 1
    assert m_out["closed_shipments_preserved"] == 1
    assert "600099" in (m_out["serviceable_pincodes"] or "")

    # Replay same token fails
    replay = client.post(
        f"/api/hubs/{h_src['id']}/merge",
        json={"target_hub_id": h_dst["id"], "confirmation_token": p_data["confirmation_token"]},
        headers=admin["headers"],
    )
    assert replay.status_code == 409

    # Open shipment transferred; closed delivered shipment history preserved on source hub
    db.refresh(open_s)
    db.refresh(closed_s)
    db.refresh(rider_u)
    assert open_s.hub_id == h_dst["id"]
    assert closed_s.hub_id == h_src["id"]
    assert rider_u.hub_id == h_dst["id"]

    # Source hub marked merged & cannot be reactivated
    react = client.patch(
        f"/api/hubs/{h_src['id']}",
        json={"is_active": True},
        headers=admin["headers"],
    )
    assert react.status_code == 409

    # Immutable merge log + history endpoint + AuditLog
    hist = client.get(f"/api/hubs/{h_dst['id']}/merge/history", headers=admin["headers"])
    assert hist.status_code == 200
    assert len(hist.json()) == 1
    assert db.query(HubMergeLog).filter(HubMergeLog.source_hub_id == h_src["id"]).count() == 1
    assert db.query(AuditLog).filter(AuditLog.action == "hub.merge", AuditLog.entity_id == h_src["id"]).count() == 1


def test_hub_security_fixes_operations_operate_cross_hub_bags_and_tenant_rider(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    hm_a = make_user(role="hub_manager")
    cust = make_user(role="customer")

    feat = db.query(TenantFeature).filter(TenantFeature.tenant_id == 1, TenantFeature.feature_key == "hub_sortation").first()
    if not feat:
        db.add(TenantFeature(tenant_id=1, feature_key="hub_sortation", is_enabled=True))
    else:
        feat.is_enabled = True
    db.commit()

    hub_a = client.post("/api/hubs", json=_create_hub_payload(name="Hub A"), headers=admin["headers"]).json()
    hub_b = client.post("/api/hubs", json=_create_hub_payload(name="Hub B"), headers=admin["headers"]).json()

    hm_u = db.query(User).filter(User.id == hm_a["user_id"]).first()
    hm_u.hub_id = hub_a["id"]
    db.commit()

    # Operations can assign shipments / seal bags on hub floor, still cannot create hubs
    assert client.post("/api/hubs", json=_create_hub_payload(name="Ops Blocked"), headers=ops["headers"]).status_code == 403

    s = _create_shipment(db, 1, cust["user_id"], status="booked", hub_id=hub_b["id"])
    s.awb_number = f"AWB-{uuid.uuid4().hex[:6].upper()}"
    db.commit()

    assign_ops = client.post(
        f"/api/hubs/{hub_b['id']}/shipments",
        json={"shipment_id": s.id},
        headers=ops["headers"],
    )
    assert assign_ops.status_code == 200, assign_ops.text

    bag_ops = client.post(
        f"/api/hubs/{hub_b['id']}/bags",
        json={
            "bag_tag": f"BAG-{uuid.uuid4().hex[:5]}",
            "destination_hub_code": "DEL-01",
            "awb_numbers": [s.awb_number],
            "scale_weight_kg": 2.0,
        },
        headers=ops["headers"],
    )
    assert bag_ops.status_code == 200, bag_ops.text

    # Hub A manager CANNOT seal bags under Hub B (fixed missing hub scope check)
    bag_cross = client.post(
        f"/api/hubs/{hub_b['id']}/bags",
        json={
            "bag_tag": f"BAG-X-{uuid.uuid4().hex[:5]}",
            "destination_hub_code": "DEL-01",
            "awb_numbers": [s.awb_number],
            "scale_weight_kg": 2.0,
        },
        headers=hm_a["headers"],
    )
    assert bag_cross.status_code == 403

    # Cross-tenant rider cannot be assigned to a Tenant 1 hub shipment
    t2 = Tenant(company_name=f"OtherT-{uuid.uuid4().hex[:5]}", slug=f"ot-{uuid.uuid4().hex[:5]}", is_active=True)
    db.add(t2)
    db.flush()
    t2_rider = User(
        tenant_id=t2.id,
        email=f"t2r-{uuid.uuid4().hex[:5]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="T2 Rider",
        role="pickup_executive",
        is_active=True,
        is_verified=True,
    )
    db.add(t2_rider)
    db.commit()

    cross_rider_resp = client.post(
        f"/api/hubs/{hub_b['id']}/shipments/assign",
        json={"shipment_id": s.id, "rider_id": t2_rider.id},
        headers=admin["headers"],
    )
    assert cross_rider_resp.status_code == 404
