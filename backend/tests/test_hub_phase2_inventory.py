"""Phase 2 Hub Management tests:
- Physical parcel custody backed by scan/inward events (never inferred from Shipment.hub_id alone)
- Putaway bins, aging buckets, damage/missing flags + ReleaseGate hold
- Cycle-count reconciliation
- Persisted Master Bag (HubBag) + duplicate tag 409 + weight discrepancy flagging
- Multi-tenant and cross-hub RBAC isolation on inventory/bags
"""
import datetime
import uuid

from app.models.cash import Exception_
from app.models.hub_operations import HubBag, HubInventoryRecord, HubInventoryScan
from app.models.kyc import KYCDocument
from app.models.release_gate import ReleaseGate
from app.models.shipment import Shipment
from app.models.tenant import TenantFeature
from app.models.user import User


def _seed_hub(client, headers, name="Inventory Hub"):
    code = f"IN-{uuid.uuid4().hex[:2].upper()}"
    return client.post(
        "/api/hubs",
        json={"name": name, "code": code, "city": "Chennai", "pincode": "600001", "daily_capacity": 400},
        headers=headers,
    ).json()


def _seed_kyc_approved_customer(db, make_user):
    cust = make_user(role="customer")
    cust_u = db.query(User).filter(User.id == cust["user_id"]).first()
    db.add(
        KYCDocument(
            user_id=cust_u.id,
            doc_type="aadhaar",
            file_url="/uploads/kyc/test-aadhaar.pdf",
            status="approved",
        )
    )
    db.commit()
    return cust_u


def _create_shipment(db, tenant_id: int, customer_id: int, **over) -> Shipment:
    uid = uuid.uuid4().hex[:8].upper()
    s = Shipment(
        tenant_id=tenant_id,
        booking_number=f"UNXINV-{uid}",
        awb_number=f"AWB-INV-{uid}",
        customer_id=customer_id,
        sender_name="Sender Inv",
        sender_phone="+919876543210",
        sender_address="12 Mount Road, Guindy",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600032",
        receiver_name="Receiver Inv",
        receiver_phone="+12125550199",
        receiver_address="350 Fifth Avenue",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=2000.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status=over.pop("status", "picked_up"),
        hub_id=over.pop("hub_id", None),
        **over,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_inventory_not_assumed_without_scan_and_inward_creates_custody(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = _seed_kyc_approved_customer(db, make_user)
    hub = _seed_hub(client, admin["headers"], "Custody Check Hub")

    # Shipment merely has hub_id + received_hub status without any physical scan
    unscanned = _create_shipment(db, 1, cust.id, status="received_hub", hub_id=hub["id"])
    inv_before = client.get(f"/api/hubs/{hub['id']}/inventory", headers=ops["headers"])
    assert inv_before.status_code == 200
    bdata = inv_before.json()
    assert bdata["total_items"] == 0
    assert bdata["unscanned_attributed_count"] >= 1

    # Handover inward scan records physical custody + scan history
    handover_s = _create_shipment(db, 1, cust.id, status="picked_up", hub_id=hub["id"])
    ho = client.post(
        f"/api/hubs/{hub['id']}/handover",
        json={"shipment_id": handover_s.id, "verified_scale_weight": 2.05, "seal_number": "SEAL-88"},
        headers=ops["headers"],
    )
    assert ho.status_code == 200, ho.text

    inv_after = client.get(f"/api/hubs/{hub['id']}/inventory", headers=ops["headers"]).json()
    assert inv_after["total_items"] == 1
    assert inv_after["items"][0]["shipment_id"] == handover_s.id
    assert inv_after["items"][0]["custody_state"] == "in_hub"
    assert db.query(HubInventoryScan).filter(HubInventoryScan.shipment_id == handover_s.id).count() == 1
    assert unscanned.id != handover_s.id


def test_putaway_bin_aging_damage_flag_and_cycle_reconciliation(client, db, make_user):
    admin = make_user(role="admin")
    cust = _seed_kyc_approved_customer(db, make_user)
    hub = _seed_hub(client, admin["headers"], "Putaway Hub")

    s1 = _create_shipment(db, 1, cust.id, status="received_hub", hub_id=hub["id"])
    s2 = _create_shipment(db, 1, cust.id, status="received_hub", hub_id=hub["id"])

    # Putaway scans assign bins
    r1 = client.post(
        f"/api/hubs/{hub['id']}/inventory/scan",
        json={"code": s1.booking_number, "scan_type": "putaway", "bin_location": "BIN-A1", "bay_code": "BAY-1"},
        headers=admin["headers"],
    )
    assert r1.status_code == 200, r1.text
    assert r1.json()["bin_location"] == "BIN-A1"

    r2 = client.post(
        f"/api/hubs/{hub['id']}/inventory/scan",
        json={"code": s2.awb_number, "scan_type": "putaway", "bin_location": "BIN-A1", "bay_code": "BAY-1"},
        headers=admin["headers"],
    )
    assert r2.status_code == 200

    # Backdate s1 arrived_at to test >48h aging bucket
    rec1 = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s1.id).first()
    rec1.arrived_at = datetime.datetime.utcnow() - datetime.timedelta(hours=52)
    db.commit()

    aged = client.get(f"/api/hubs/{hub['id']}/inventory?min_age_hours=48", headers=admin["headers"]).json()
    assert aged["total_items"] == 1
    assert aged["aging_summary"]["over_48h"] == 1

    # Flag s1 damaged -> exception + release gate hold
    dmg = client.post(
        f"/api/hubs/{hub['id']}/inventory/scan",
        json={
            "code": s1.booking_number,
            "scan_type": "damage",
            "condition_status": "damaged",
            "condition_notes": "Outer carton wet",
        },
        headers=admin["headers"],
    )
    assert dmg.status_code == 200
    assert dmg.json()["custody_state"] == "damaged"
    gate = db.query(ReleaseGate).filter(ReleaseGate.shipment_id == s1.id).first()
    assert gate is not None and gate.is_no_exception_hold is False
    assert db.query(Exception_).filter(Exception_.shipment_id == s1.id, Exception_.exception_type == "parcel_damaged").count() == 1

    # Cycle count scanning only s1 missing s2 -> marks s2 missing when mark_unseen_missing=True
    # Restore s1 condition to good first or check s2 missing directly:
    rec = client.post(
        f"/api/hubs/{hub['id']}/inventory/reconcile",
        json={
            "scanned_codes": [s1.booking_number, "UNKNOWN-999"],
            "bin_location": "BIN-A1",
            "mark_unseen_missing": True,
        },
        headers=admin["headers"],
    )
    assert rec.status_code == 200, rec.text
    rdata = rec.json()
    assert rdata["matched_count"] == 1
    assert rdata["missing_count"] == 1
    assert s2.booking_number in rdata["missing_bookings"]
    assert "UNKNOWN-999" in rdata["unexpected_codes"]
    assert rdata["marked_missing"] is True

    inv_missing = client.get(f"/api/hubs/{hub['id']}/inventory?condition_status=missing", headers=admin["headers"]).json()
    assert inv_missing["total_items"] == 1


def test_persisted_master_bag_and_cross_hub_inventory_isolation(client, db, make_user):
    admin = make_user(role="admin")
    hm_a = make_user(role="hub_manager")
    cust = _seed_kyc_approved_customer(db, make_user)

    feat = db.query(TenantFeature).filter(TenantFeature.tenant_id == 1, TenantFeature.feature_key == "hub_sortation").first()
    if not feat:
        db.add(TenantFeature(tenant_id=1, feature_key="hub_sortation", is_enabled=True))
    else:
        feat.is_enabled = True
    db.commit()

    hub_a = _seed_hub(client, admin["headers"], "Sort Hub A")
    hub_b = _seed_hub(client, admin["headers"], "Sort Hub B")
    hm_u = db.query(User).filter(User.id == hm_a["user_id"]).first()
    hm_u.hub_id = hub_a["id"]
    db.commit()

    s = _create_shipment(db, 1, cust.id, status="received_hub", hub_id=hub_b["id"])
    bag_tag = f"BAG-PERSIST-{uuid.uuid4().hex[:5].upper()}"

    bag_resp = client.post(
        f"/api/hubs/{hub_b['id']}/bags",
        json={
            "bag_tag": bag_tag,
            "destination_hub_code": hub_a["code"],
            "awb_numbers": [s.awb_number],
            "scale_weight_kg": 2.6,
            "cage_id": "CAGE-4",
            "seal_number": "S-44",
        },
        headers=admin["headers"],
    )
    assert bag_resp.status_code == 200, bag_resp.text
    bdata = bag_resp.json()
    assert bdata["id"] is not None
    assert bdata["weight_discrepancy_flag"] is True

    # Duplicate bag_tag in tenant -> 409
    dup = client.post(
        f"/api/hubs/{hub_b['id']}/bags",
        json={
            "bag_tag": bag_tag,
            "destination_hub_code": hub_a["code"],
            "awb_numbers": [s.awb_number],
            "scale_weight_kg": 2.0,
        },
        headers=admin["headers"],
    )
    assert dup.status_code == 409

    # GET /bags returns persisted HubBag rows, custody shows 'bagged'
    bags_list = client.get(f"/api/hubs/{hub_b['id']}/bags", headers=admin["headers"])
    assert bags_list.status_code == 200
    assert len(bags_list.json()) == 1
    assert db.query(HubBag).filter(HubBag.bag_tag == bag_tag).count() == 1

    inv = client.get(f"/api/hubs/{hub_b['id']}/inventory", headers=admin["headers"]).json()
    assert inv["items"][0]["custody_state"] == "bagged"
    assert inv["items"][0]["bag_id"] == bdata["id"]

    # Cross-hub manager isolation
    assert client.get(f"/api/hubs/{hub_b['id']}/inventory", headers=hm_a["headers"]).status_code == 403
    assert (
        client.post(
            f"/api/hubs/{hub_b['id']}/inventory/scan",
            json={"code": s.booking_number, "scan_type": "cycle_count"},
            headers=hm_a["headers"],
        ).status_code
        == 403
    )
