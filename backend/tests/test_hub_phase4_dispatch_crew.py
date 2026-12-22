"""Phase 4 Hub Management tests:
- Dispatch Line Halls, Sorting Lanes, Vehicle/Driver allocation, Stage & Confirm Lane Dispatch
- Crew roles (sorting_staff, dispatch_staff) scoped exclusively to own hub
- Staff shift scheduling, attendance check-in/out (syncing User.is_on_duty), and inter-hub staff transfer
"""
import datetime
import uuid

from app.models.audit_log import AuditLog
from app.models.hub_operations import HubInventoryRecord
from app.models.kyc import KYCDocument
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.user import User


def _seed_hub(client, headers, name):
    code = f"DL-{uuid.uuid4().hex[:2].upper()}"
    return client.post(
        "/api/hubs",
        json={"name": name, "code": code, "city": "Chennai", "pincode": "600001", "daily_capacity": 500},
        headers=headers,
    ).json()


def _seed_cust(db, make_user):
    c = make_user(role="customer")
    cu = db.query(User).filter(User.id == c["user_id"]).first()
    db.add(KYCDocument(user_id=cu.id, doc_type="aadhaar", file_url="/uploads/kyc/dl.pdf", status="approved"))
    db.commit()
    return cu


def _make_ship(db, cust_id: int, hub_id: int, **over) -> Shipment:
    uid = uuid.uuid4().hex[:8].upper()
    s = Shipment(
        tenant_id=1,
        booking_number=f"UNXDL-{uid}",
        awb_number=f"AWB-DL-{uid}",
        customer_id=cust_id,
        sender_name="Sender DL",
        sender_phone="+919876543210",
        sender_address="10 Mount Road",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        receiver_name="Receiver DL",
        receiver_phone="+12125550199",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=2100.0,
        payment_mode="prepaid_online",
        payment_status=over.pop("payment_status", "paid"),
        status=over.pop("status", "received_hub"),
        hub_id=hub_id,
        **over,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_dispatch_halls_lanes_staging_release_guard_and_confirm(client, db, make_user):
    admin = make_user(role="admin")
    hm = make_user(role="hub_manager")
    drv = make_user(role="driver")
    cust = _seed_cust(db, make_user)

    hub = _seed_hub(client, admin["headers"], "Line Hall Hub")
    other_hub = _seed_hub(client, admin["headers"], "Other Hub")
    db.query(User).filter(User.id == hm["user_id"]).update({"hub_id": hub["id"]})
    db.query(User).filter(User.id == drv["user_id"]).update({"hub_id": hub["id"]})
    db.commit()

    hall = client.post(
        f"/api/hubs/{hub['id']}/dispatch-halls",
        json={"name": "International Air Hall", "code": "HALL-A", "carrier_focus": "DHL"},
        headers=hm["headers"],
    )
    assert hall.status_code == 201, hall.text

    # Duplicate hall code -> 409
    assert (
        client.post(
            f"/api/hubs/{hub['id']}/dispatch-halls",
            json={"name": "Dup", "code": "HALL-A"},
            headers=hm["headers"],
        ).status_code
        == 409
    )

    lane = client.post(
        f"/api/hubs/{hub['id']}/dispatch-lanes",
        json={
            "lane_code": "LN-US-01",
            "name": "US Express Lane",
            "hall_id": hall.json()["id"],
            "carrier_code": "DHL",
            "destination_zone": "US-EAST",
            "vehicle_no": "TN09LINE01",
            "driver_id": drv["user_id"],
            "dock_door": "DOCK-3",
        },
        headers=hm["headers"],
    )
    assert lane.status_code == 201, lane.text
    lane_id = lane.json()["id"]

    # Unscanned shipment cannot stage (409)
    unscanned = _make_ship(db, cust.id, hub["id"])
    assert (
        client.post(
            f"/api/hubs/{hub['id']}/dispatch-lanes/{lane_id}/stage",
            json={"shipment_ids": [unscanned.id]},
            headers=hm["headers"],
        ).status_code
        == 409
    )

    # Unpaid shipment scanned inward still blocked by ReleaseGate at stage
    unpaid = _make_ship(db, cust.id, hub["id"], payment_status="pending")
    client.post(
        f"/api/hubs/{hub['id']}/inventory/scan",
        json={"code": unpaid.awb_number, "scan_type": "inward"},
        headers=hm["headers"],
    )
    assert (
        client.post(
            f"/api/hubs/{hub['id']}/dispatch-lanes/{lane_id}/stage",
            json={"shipment_ids": [unpaid.id]},
            headers=hm["headers"],
        ).status_code
        == 400
    )

    # Valid shipment scans inward -> stages -> dispatches with Manifest + released custody
    ok_ship = _make_ship(db, cust.id, hub["id"], payment_status="paid")
    client.post(
        f"/api/hubs/{hub['id']}/inventory/scan",
        json={"code": ok_ship.awb_number, "scan_type": "inward"},
        headers=hm["headers"],
    )
    st = client.post(
        f"/api/hubs/{hub['id']}/dispatch-lanes/{lane_id}/stage",
        json={"shipment_ids": [ok_ship.id]},
        headers=hm["headers"],
    )
    assert st.status_code == 200, st.text
    assert st.json()["staged_count"] == 1

    floor = client.get(f"/api/hubs/{hub['id']}/dispatch-floor", headers=hm["headers"]).json()
    assert floor["lanes"][0]["staged_count"] == 1
    assert floor["lanes"][0]["status"] == "loading"

    conf = client.post(
        f"/api/hubs/{hub['id']}/dispatch-lanes/{lane_id}/dispatch",
        json={"dispatch_notes": "Sealed dock departure"},
        headers=hm["headers"],
    )
    assert conf.status_code == 200, conf.text
    cdata = conf.json()
    assert cdata["dispatched_count"] == 1
    assert cdata["manifest_no"]

    db.refresh(ok_ship)
    assert ok_ship.status == "dispatched"
    assert db.query(Manifest).filter(Manifest.manifest_no == cdata["manifest_no"]).count() == 1
    rec = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == ok_ship.id).first()
    assert rec.custody_state == "released"
    assert other_hub["id"] != hub["id"]


def test_crew_roles_shifts_attendance_and_staff_transfer(client, db, make_user):
    admin = make_user(role="admin")
    hm = make_user(role="hub_manager")

    hub_a = _seed_hub(client, admin["headers"], "Crew Hub A")
    hub_b = _seed_hub(client, admin["headers"], "Crew Hub B")
    db.query(User).filter(User.id == hm["user_id"]).update({"hub_id": hub_a["id"]})
    db.commit()

    # Hub manager can create sorting_staff and dispatch_staff in own hub
    sort_res = client.post(
        f"/api/hubs/{hub_a['id']}/staff/create",
        json={
            "email": f"sorter-{uuid.uuid4().hex[:5]}@example.com",
            "password": "StrongPassword!123",
            "full_name": "Sorter Sam",
            "role": "sorting_staff",
        },
        headers=hm["headers"],
    )
    assert sort_res.status_code == 201, sort_res.text
    sorter_id = sort_res.json()["id"]

    # Login as sorter: can view/scan own hub, blocked from other hub and from creating hubs
    from app.core.security import create_access_token

    sorter_u = db.query(User).filter(User.id == sorter_id).first()
    sorter_hdrs = {
        "Authorization": f"Bearer {create_access_token({'sub': str(sorter_u.id), 'role': 'sorting_staff', 'email': sorter_u.email, 'tenant_id': 1})}"
    }
    assert client.get(f"/api/hubs/{hub_a['id']}/inventory", headers=sorter_hdrs).status_code == 200
    assert client.get(f"/api/hubs/{hub_b['id']}/inventory", headers=sorter_hdrs).status_code == 403
    assert client.post("/api/hubs", json={"name": "Forbidden"}, headers=sorter_hdrs).status_code == 403

    # Schedule shift + check-in/check-out updates User.is_on_duty
    today_str = datetime.date.today().isoformat()
    sh = client.post(
        f"/api/hubs/{hub_a['id']}/shifts",
        json={
            "user_id": sorter_id,
            "shift_date": today_str,
            "shift_name": "Morning",
            "start_time": "08:00",
            "end_time": "16:00",
        },
        headers=hm["headers"],
    )
    assert sh.status_code == 201, sh.text
    shift_id = sh.json()["id"]

    ci = client.post(
        f"/api/hubs/{hub_a['id']}/shifts/{shift_id}/attendance",
        json={"action": "check_in"},
        headers=sorter_hdrs,
    )
    assert ci.status_code == 200
    assert ci.json()["status"] == "active"
    db.refresh(sorter_u)
    assert sorter_u.is_on_duty is True

    co = client.post(
        f"/api/hubs/{hub_a['id']}/shifts/{shift_id}/attendance",
        json={"action": "check_out"},
        headers=sorter_hdrs,
    )
    assert co.status_code == 200
    assert co.json()["status"] == "completed"
    db.refresh(sorter_u)
    assert sorter_u.is_on_duty is False

    # Transfer staff from Hub A to Hub B (admin only -> AuditLog)
    assert (
        client.post(
            f"/api/hubs/{hub_a['id']}/staff/{sorter_id}/transfer",
            json={"target_hub_id": hub_b["id"], "reason": "Peak season cover"},
            headers=hm["headers"],
        ).status_code
        == 403
    )
    tr = client.post(
        f"/api/hubs/{hub_a['id']}/staff/{sorter_id}/transfer",
        json={"target_hub_id": hub_b["id"], "reason": "Peak season cover"},
        headers=admin["headers"],
    )
    assert tr.status_code == 200, tr.text
    assert tr.json()["hub_id"] == hub_b["id"]
    assert db.query(AuditLog).filter(AuditLog.action == "hub.staff.transfer", AuditLog.entity_id == sorter_id).count() == 1
