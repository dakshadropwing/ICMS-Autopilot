"""Phase 5 Hub Management tests:
- Server-aggregated single hub & network hub reports
- Inbound/outbound, custody aging (<24h/24-48h/>48h), handover health, dispatch lanes, staff productivity & exceptions
- Hub manager strictly scoped to own hub in network report
"""
import datetime
import uuid

from app.models.cash import Exception_
from app.models.hub_operations import HubHandover, HubInventoryRecord
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.user import User


def _seed_hub(client, headers, name, **extra):
    code = f"RP-{uuid.uuid4().hex[:2].upper()}"
    return client.post(
        "/api/hubs",
        json={"name": name, "code": code, "city": "Chennai", "pincode": "600001", "daily_capacity": 100, **extra},
        headers=headers,
    ).json()


def test_aggregated_hub_and_network_reports_scoping_and_kpis(client, db, make_user):
    admin = make_user(role="admin")
    hm_a = make_user(role="hub_manager")
    ops = make_user(role="operations")
    cust = make_user(role="customer")
    cust_u = db.query(User).filter(User.id == cust["user_id"]).first()
    db.add(KYCDocument(user_id=cust_u.id, doc_type="aadhaar", file_url="/uploads/kyc/rep.pdf", status="approved"))
    db.commit()

    hub_a = _seed_hub(client, admin["headers"], "Analytics Hub A", hub_type="mother_hub")
    hub_b = _seed_hub(client, admin["headers"], "Analytics Hub B", hub_type="spoke")

    db.query(User).filter(User.id == hm_a["user_id"]).update({"hub_id": hub_a["id"], "is_on_duty": True})
    db.commit()

    uid = uuid.uuid4().hex[:6].upper()
    s1 = Shipment(
        tenant_id=1,
        booking_number=f"UNXRP-{uid}-1",
        awb_number=f"AWBRP-{uid}-1",
        customer_id=cust_u.id,
        sender_name="Sender",
        sender_phone="+919876543210",
        sender_address="10 Mount Road",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        receiver_name="Receiver",
        receiver_phone="+12125550199",
        receiver_address="350 5th Ave",
        receiver_city="New York",
        receiver_state="NY",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        total_price=1500.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status="received_hub",
        hub_id=hub_a["id"],
    )
    db.add(s1)
    db.commit()
    db.refresh(s1)

    # Scan inward & age to >48h, add open handover + exception
    assert (
        client.post(
            f"/api/hubs/{hub_a['id']}/inventory/scan",
            json={"code": s1.awb_number, "scan_type": "inward", "bin_location": "BIN-R1"},
            headers=ops["headers"],
        ).status_code
        == 200
    )
    rec = db.query(HubInventoryRecord).filter(HubInventoryRecord.shipment_id == s1.id).first()
    rec.arrived_at = datetime.datetime.utcnow() - datetime.timedelta(hours=50)
    db.add(
        HubHandover(
            tenant_id=1,
            handover_no=f"HO-RP-{uid}",
            from_hub_id=hub_a["id"],
            to_hub_id=hub_b["id"],
            status="in_transit",
            total_shipments=1,
        )
    )
    db.add(
        Exception_(
            exception_type="parcel_damaged",
            severity="medium",
            shipment_id=s1.id,
            title="Corner dent",
            status="open",
        )
    )
    db.commit()

    # Single hub report matches live metrics
    single = client.get(f"/api/hubs/{hub_a['id']}/reports?days=7", headers=ops["headers"])
    assert single.status_code == 200, single.text
    sr = single.json()
    assert sr["hub_id"] == hub_a["id"]
    assert sr["inventory_count"] == 1
    assert sr["aging_over_48h"] == 1
    assert sr["pending_outgoing_handovers"] == 1
    assert sr["open_exceptions_count"] == 1
    assert sr["total_scans"] >= 1
    assert sr["on_duty_staff_count"] >= 1

    # Admin / ops network report includes both hubs
    net_all = client.get("/api/hubs/reports/network?days=7", headers=admin["headers"])
    assert net_all.status_code == 200
    na = net_all.json()
    assert na["total_hubs"] >= 2
    assert na["total_inventory"] >= 1
    assert na["total_over_48h"] >= 1
    assert na["total_open_exceptions"] >= 1

    # Hub manager scoped exclusively to own hub
    net_hm = client.get("/api/hubs/reports/network?days=7", headers=hm_a["headers"])
    assert net_hm.status_code == 200
    assert [h["hub_id"] for h in net_hm.json()["hubs"]] == [hub_a["id"]]
    assert client.get(f"/api/hubs/{hub_b['id']}/reports", headers=hm_a["headers"]).status_code == 403
