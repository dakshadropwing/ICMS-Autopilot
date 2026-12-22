"""Phase 2 Hub Management API Integration, Validation Schema & AI Hub Tool Tests."""

import uuid

from app.ai.tools import hub_tools
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.user import User


def _mk_hub(client, headers, **over):
    suf = uuid.uuid4().hex[:3].upper()
    payload = {
        "name": f"Hub {suf}",
        "code": f"P2-{suf}",
        "hub_type": "mother_hub",
        "city": "Chennai",
        "pincode": "600001",
        "daily_capacity": 100,
    }
    payload.update(over)
    resp = client.post("/api/hubs", json=payload, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def _mk_ship(db, cust_id: int, hub_id: int, **over) -> Shipment:
    uid = uuid.uuid4().hex[:8].upper()
    s = Shipment(
        tenant_id=1,
        booking_number=f"UNXP2A-{uid}",
        awb_number=f"AWB-P2A-{uid}",
        customer_id=cust_id,
        sender_name="Sender Two",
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
        status=over.pop("status", "received_hub"),
        hub_id=hub_id,
        **over,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_phase2_hub_api_lifecycle_inventory_handover_dispatch_staff_reports(
    client, db, make_user, monkeypatch
):
    admin = make_user(role="admin")
    sorter = make_user(role="sorting_staff")
    cust_raw = make_user(role="customer")
    cust = db.query(User).filter(User.id == cust_raw["user_id"]).first()
    db.add(
        KYCDocument(
            user_id=cust.id,
            doc_type="aadhaar",
            file_url="/uploads/kyc/p2api.pdf",
            status="approved",
        )
    )
    db.commit()

    hub1 = _mk_hub(
        client,
        admin["headers"],
        name="Phase2 Chennai Hub",
        city="Chennai",
        hub_type="mother_hub",
    )
    hub2 = _mk_hub(
        client,
        admin["headers"],
        name="Phase2 Bangalore Hub",
        city="Bengaluru",
        hub_type="spoke",
    )

    # 1. Filtered list + capacity + operational-summary + merge validate
    lst = client.get(
        "/api/hubs?hub_type=mother_hub&city=Chennai&is_active=true",
        headers=admin["headers"],
    )
    assert lst.status_code == 200
    assert any(h["id"] == hub1["id"] for h in lst.json())
    assert all(h["hub_type"] == "mother_hub" for h in lst.json())

    cap = client.get(f"/api/hubs/{hub1['id']}/capacity", headers=admin["headers"])
    assert cap.status_code == 200 and cap.json()["daily_capacity"] == 100

    ops = client.get(
        f"/api/hubs/{hub1['id']}/operational-summary", headers=admin["headers"]
    )
    assert ops.status_code == 200 and ops.json()["hub_name"] == "Phase2 Chennai Hub"

    m_val = client.post(
        f"/api/hubs/{hub1['id']}/merge/validate",
        json={"target_hub_id": hub1["id"]},
        headers=admin["headers"],
    )
    assert m_val.status_code == 200 and m_val.json()["valid"] is False

    # 2. Inventory scan -> detail timeline -> aging -> exception -> blocks status deactivate (409)
    s1 = _mk_ship(db, cust.id, hub1["id"])
    sc = client.post(
        f"/api/hubs/{hub1['id']}/inventory/scan",
        json={"code": s1.awb_number, "scan_type": "inward", "bin_location": "B-10"},
        headers=admin["headers"],
    )
    assert sc.status_code == 200

    det = client.get(
        f"/api/hubs/{hub1['id']}/inventory/{s1.id}", headers=admin["headers"]
    )
    assert det.status_code == 200 and len(det.json()["scan_history"]) >= 1

    aging = client.get(
        f"/api/hubs/{hub1['id']}/inventory/aging", headers=admin["headers"]
    )
    assert aging.status_code == 200 and aging.json()["total_items"] == 1

    # Status change to inactive blocked by active inventory
    blk = client.patch(
        f"/api/hubs/{hub1['id']}/status",
        json={"is_active": False, "reason": "Maintenance"},
        headers=admin["headers"],
    )
    assert blk.status_code == 409

    # Exception API
    exc = client.post(
        f"/api/hubs/{hub1['id']}/inventory/exception",
        json={"shipment_id": s1.id, "condition_status": "damaged", "notes": "Wet box"},
        headers=admin["headers"],
    )
    assert exc.status_code == 200 and exc.json()["custody_state"] == "damaged"

    # 3. Draft handover -> dispatch -> details -> arrive -> discrepancy -> history
    s2 = _mk_ship(db, cust.id, hub1["id"])
    client.post(
        f"/api/hubs/{hub1['id']}/inventory/scan",
        json={"code": s2.awb_number, "scan_type": "inward"},
        headers=admin["headers"],
    )
    ho = client.post(
        f"/api/hubs/{hub1['id']}/handovers",
        json={
            "destination_hub_id": hub2["id"],
            "shipment_ids": [s2.id],
            "initial_status": "draft",
        },
        headers=admin["headers"],
    )
    assert ho.status_code == 201 and ho.json()["status"] == "draft"
    ho_id = ho.json()["id"]

    ho_disp = client.post(
        f"/api/hubs/{hub1['id']}/handovers/{ho_id}/dispatch",
        json={"vehicle_no": "TN01P21234"},
        headers=admin["headers"],
    )
    assert ho_disp.status_code == 200 and ho_disp.json()["status"] == "in_transit"

    ho_det = client.get(
        f"/api/hubs/{hub2['id']}/handovers/{ho_id}", headers=admin["headers"]
    )
    assert ho_det.status_code == 200 and ho_det.json()["id"] == ho_id

    assert (
        client.post(
            f"/api/hubs/{hub2['id']}/handovers/{ho_id}/arrive", headers=admin["headers"]
        ).status_code
        == 200
    )
    ho_disc = client.post(
        f"/api/hubs/{hub2['id']}/handovers/{ho_id}/discrepancy",
        json={
            "item_decisions": [{"shipment_id": s2.id, "status": "received"}],
            "discrepancy_notes": "Clean check",
        },
        headers=admin["headers"],
    )
    assert ho_disc.status_code == 200

    ho_hist = client.get(
        f"/api/hubs/{hub2['id']}/handovers/history", headers=admin["headers"]
    )
    assert ho_hist.status_code == 200 and any(h["id"] == ho_id for h in ho_hist.json())

    # 4. Dispatch halls GET/PATCH + staging + prepare-manifest
    hall = client.post(
        f"/api/hubs/{hub1['id']}/dispatch-halls",
        json={"name": "Export Hall", "code": "EH-01"},
        headers=admin["headers"],
    ).json()
    halls = client.get(
        f"/api/hubs/{hub1['id']}/dispatch-halls", headers=admin["headers"]
    )
    assert halls.status_code == 200 and len(halls.json()) == 1
    up_hall = client.patch(
        f"/api/hubs/{hub1['id']}/dispatch-halls/{hall['id']}",
        json={"name": "Export Hall Renamed"},
        headers=admin["headers"],
    )
    assert (
        up_hall.status_code == 200 and up_hall.json()["name"] == "Export Hall Renamed"
    )

    lane = client.post(
        f"/api/hubs/{hub1['id']}/dispatch-lanes",
        json={
            "lane_code": "LN-P2",
            "name": "Lane P2",
            "hall_id": hall["id"],
            "carrier_code": "DHL",
        },
        headers=admin["headers"],
    ).json()
    s3 = _mk_ship(db, cust.id, hub1["id"], courier_name="DHL")
    client.post(
        f"/api/hubs/{hub1['id']}/inventory/scan",
        json={"code": s3.awb_number, "scan_type": "inward"},
        headers=admin["headers"],
    )
    assert (
        client.post(
            f"/api/hubs/{hub1['id']}/dispatch-lanes/{lane['id']}/stage",
            json={"shipment_ids": [s3.id]},
            headers=admin["headers"],
        ).status_code
        == 200
    )

    st_q = client.get(
        f"/api/hubs/{hub1['id']}/dispatch-lanes/staging?lane_id={lane['id']}",
        headers=admin["headers"],
    )
    assert st_q.status_code == 200 and len(st_q.json()) == 1

    prep = client.post(
        f"/api/hubs/{hub1['id']}/dispatch-lanes/{lane['id']}/prepare-manifest",
        headers=admin["headers"],
    )
    assert prep.status_code == 200 and prep.json()["ready"] is True

    # 5. Staff listing + detail + duty update
    assert (
        client.post(
            f"/api/hubs/{hub1['id']}/staff",
            json={"user_id": sorter["user_id"]},
            headers=admin["headers"],
        ).status_code
        == 200
    )
    st_list = client.get(
        f"/api/hubs/{hub1['id']}/staff?role=sorting_staff", headers=admin["headers"]
    )
    assert st_list.status_code == 200 and len(st_list.json()) == 1
    assert (
        client.get(
            f"/api/hubs/{hub1['id']}/staff/{sorter['user_id']}",
            headers=admin["headers"],
        ).status_code
        == 200
    )
    patch_st = client.patch(
        f"/api/hubs/{hub1['id']}/staff/{sorter['user_id']}",
        json={"is_on_duty": True},
        headers=admin["headers"],
    )
    assert patch_st.status_code == 200 and patch_st.json()["is_on_duty"] is True

    # 6. All 7 report sections + unknown section 404
    for sec in (
        "dashboard",
        "operational",
        "inventory",
        "handover",
        "dispatch",
        "staff",
        "performance",
    ):
        r = client.get(
            f"/api/hubs/{hub1['id']}/reports/{sec}?days=7", headers=admin["headers"]
        )
        assert r.status_code == 200, f"{sec} failed: {r.text}"
        assert r.json()["hub_id"] == hub1["id"]
    assert (
        client.get(
            f"/api/hubs/{hub1['id']}/reports/unknown", headers=admin["headers"]
        ).status_code
        == 404
    )

    # 7. Authorization guard + AI hub_tools summary check
    assert (
        client.get(
            f"/api/hubs/{hub1['id']}/capacity", headers=cust_raw["headers"]
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/hubs/{hub1['id']}/status",
            json={"is_active": False},
            headers=sorter["headers"],
        ).status_code
        == 403
    )

    # AI hub tool test (keep session open for fixture cleanup)
    orig_close = db.close
    monkeypatch.setattr(db, "close", lambda: None)
    monkeypatch.setattr(hub_tools, "SessionLocal", lambda: db)
    ai_res = hub_tools.get_hub_summary(
        tenant_id=1, requester_user_id=admin["user_id"], hub_id=hub1["id"]
    )
    monkeypatch.setattr(db, "close", orig_close)
    assert ai_res["success"] is True and ai_res["hubs"][0]["hub_id"] == hub1["id"]
    assert (
        "inventory_count" in ai_res["hubs"][0]
        and "capacity_utilization_pct" in ai_res["hubs"][0]
    )
