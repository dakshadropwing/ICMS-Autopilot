"""Phase 3 Hub Management tests:
- Inter-hub dispatch creates traceable HubHandover without prematurely overwriting Shipment.hub_id
- Arrival + full acknowledgement transfers custody & Shipment.hub_id to destination hub
- Partial/scanned discrepancy creates Exception_ + holds ReleaseGate
- Rejection retains source hub attribution
- Cross-hub access guard + duplicate handover 409 + closed handover 409
"""
import uuid

from app.models.audit_log import AuditLog
from app.models.cash import Exception_
from app.models.hub_operations import HubHandover, HubInventoryRecord
from app.models.kyc import KYCDocument
from app.models.release_gate import ReleaseGate
from app.models.shipment import Shipment
from app.models.user import User


def _seed_hub(client, headers, name):
    code = f"HO-{uuid.uuid4().hex[:2].upper()}"
    return client.post(
        "/api/hubs",
        json={"name": name, "code": code, "city": "Chennai", "pincode": "600001", "daily_capacity": 400},
        headers=headers,
    ).json()


def _seed_kyc_cust(db, make_user):
    c = make_user(role="customer")
    cu = db.query(User).filter(User.id == c["user_id"]).first()
    db.add(KYCDocument(user_id=cu.id, doc_type="aadhaar", file_url="/uploads/kyc/ho.pdf", status="approved"))
    db.commit()
    return cu


def _make_ship(db, cust_id: int, hub_id: int, **over) -> Shipment:
    uid = uuid.uuid4().hex[:8].upper()
    s = Shipment(
        tenant_id=1,
        booking_number=f"UNXHO-{uid}",
        awb_number=f"AWB-HO-{uid}",
        customer_id=cust_id,
        sender_name="Sender HO",
        sender_phone="+919876543210",
        sender_address="10 Mount Road",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        receiver_name="Receiver HO",
        receiver_phone="+12125550199",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=1900.0,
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


def test_inter_hub_dispatch_keeps_source_until_ack_and_transfers_custody(client, db, make_user):
    admin = make_user(role="admin")
    hm_src = make_user(role="hub_manager")
    hm_dst = make_user(role="hub_manager")
    cust = _seed_kyc_cust(db, make_user)

    hub_a = _seed_hub(client, admin["headers"], "Chennai Mother")
    hub_b = _seed_hub(client, admin["headers"], "Mumbai Gateway")

    db.query(User).filter(User.id == hm_src["user_id"]).update({"hub_id": hub_a["id"]})
    db.query(User).filter(User.id == hm_dst["user_id"]).update({"hub_id": hub_b["id"]})
    db.commit()

    s1 = _make_ship(db, cust.id, hub_a["id"], status="received_hub")
    # Putaway custody at hub A
    assert (
        client.post(
            f"/api/hubs/{hub_a['id']}/inventory/scan",
            json={"code": s1.awb_number, "scan_type": "inward"},
            headers=hm_src["headers"],
        ).status_code
        == 200
    )

    disp = client.post(
        f"/api/hubs/{hub_a['id']}/dispatch",
        json={
            "shipment_ids": [s1.id],
            "dispatch_type": "inter_hub",
            "destination_hub_id": hub_b["id"],
            "vehicle_no": "TN09AB1234",
            "dispatch_notes": "Night linehaul",
        },
        headers=hm_src["headers"],
    )
    assert disp.status_code == 200, disp.text

    # Before destination ack: Shipment.hub_id MUST still point to source hub A!
    db.refresh(s1)
    assert s1.hub_id == hub_a["id"]
    assert s1.status == "dispatched"

    rec_a = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s1.id).first()
    assert rec_a.custody_state == "in_transit_inter_hub"

    # Outgoing at Hub A, incoming at Hub B
    inc = client.get(f"/api/hubs/{hub_b['id']}/handovers?direction=incoming", headers=hm_dst["headers"])
    assert inc.status_code == 200
    assert len(inc.json()) == 1
    ho = inc.json()[0]
    assert ho["status"] == "in_transit"
    assert ho["manifest_id"] is not None

    # Source hub CANNOT acknowledge on destination's behalf
    assert (
        client.post(
            f"/api/hubs/{hub_b['id']}/handovers/{ho['id']}/acknowledge",
            json={},
            headers=hm_src["headers"],
        ).status_code
        == 403
    )

    # Destination marks arrived then acknowledges
    arr = client.post(
        f"/api/hubs/{hub_b['id']}/handovers/{ho['id']}/arrive",
        headers=hm_dst["headers"],
    )
    assert arr.status_code == 200
    assert arr.json()["status"] == "arrived"

    ack = client.post(
        f"/api/hubs/{hub_b['id']}/handovers/{ho['id']}/acknowledge",
        json={"scanned_codes": [s1.awb_number]},
        headers=hm_dst["headers"],
    )
    assert ack.status_code == 200, ack.text
    assert ack.json()["status"] == "acknowledged"
    assert ack.json()["received_shipments"] == 1

    # Now Shipment.hub_id and HubInventoryRecord belong to destination Hub B!
    db.refresh(s1)
    db.refresh(rec_a)
    assert s1.hub_id == hub_b["id"]
    assert s1.status == "received_hub"
    assert rec_a.hub_id == hub_b["id"]
    assert rec_a.custody_state == "in_hub"

    # Re-acknowledging closed handover returns 409
    assert (
        client.post(
            f"/api/hubs/{hub_b['id']}/handovers/{ho['id']}/acknowledge",
            json={},
            headers=hm_dst["headers"],
        ).status_code
        == 409
    )


def test_handover_discrepancy_and_rejection_workflows(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = _seed_kyc_cust(db, make_user)

    hub_a = _seed_hub(client, admin["headers"], "Origin Spoke")
    hub_b = _seed_hub(client, admin["headers"], "Dest Gateway")

    s1 = _make_ship(db, cust.id, hub_a["id"], status="received_hub")
    s2 = _make_ship(db, cust.id, hub_a["id"], status="received_hub")
    s3 = _make_ship(db, cust.id, hub_a["id"], status="received_hub")

    # Create explicit handover for s1 + s2
    ho1 = client.post(
        f"/api/hubs/{hub_a['id']}/handovers",
        json={"destination_hub_id": hub_b["id"], "shipment_ids": [s1.id, s2.id], "seal_number": "SEAL-77"},
        headers=ops["headers"],
    )
    assert ho1.status_code == 201, ho1.text
    ho1_id = ho1.json()["id"]

    # Duplicate active handover for s1 fails 409
    assert (
        client.post(
            f"/api/hubs/{hub_a['id']}/handovers",
            json={"destination_hub_id": hub_b["id"], "shipment_ids": [s1.id]},
            headers=ops["headers"],
        ).status_code
        == 409
    )

    # Destination scans only s1; s2 missing -> status='discrepancy', Exception + ReleaseGate hold on s2
    ack = client.post(
        f"/api/hubs/{hub_b['id']}/handovers/{ho1_id}/acknowledge",
        json={"scanned_codes": [s1.awb_number], "discrepancy_notes": "s2 missing from cage"},
        headers=ops["headers"],
    )
    assert ack.status_code == 200
    adata = ack.json()
    assert adata["status"] == "discrepancy"
    assert adata["received_shipments"] == 1
    assert db.query(Exception_).filter(Exception_.shipment_id == s2.id, Exception_.exception_type == "handover_missing").count() == 1
    g2 = db.query(ReleaseGate).filter(ReleaseGate.shipment_id == s2.id).first()
    assert g2 is not None and g2.is_no_exception_hold is False

    # Create handover for s3 and reject it completely
    ho2 = client.post(
        f"/api/hubs/{hub_a['id']}/handovers",
        json={"destination_hub_id": hub_b["id"], "shipment_ids": [s3.id]},
        headers=ops["headers"],
    ).json()
    rej = client.post(
        f"/api/hubs/{hub_b['id']}/handovers/{ho2['id']}/reject",
        json={"reason": "Incorrect routing manifest — return to origin spoke"},
        headers=ops["headers"],
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    db.refresh(s3)
    assert s3.hub_id == hub_a["id"]
    assert db.query(HubHandover).filter(HubHandover.id == ho2["id"]).first().status == "rejected"
    assert db.query(AuditLog).filter(AuditLog.action == "hub.handover.reject", AuditLog.entity_id == ho2["id"]).count() == 1
