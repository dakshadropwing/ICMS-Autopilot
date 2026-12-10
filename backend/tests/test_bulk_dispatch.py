from app.models.shipment import Shipment
from app.models.user import User


def _shipment(client, headers):
    res = client.post("/api/shipments", json={
        "sender_name": "Test Sender", "sender_phone": "+919876543210",
        "sender_address": "101 High Street", "sender_city": "Mumbai",
        "sender_state": "MH", "sender_pincode": "400001",
        "receiver_name": "Test Receiver", "receiver_phone": "+12125550199",
        "receiver_address": "456 Broadway Ave", "receiver_city": "New York",
        "receiver_state": "NY", "receiver_pincode": "10001", "receiver_country": "US",
        "box_count": 1, "actual_weight": 2.0, "is_documents": False,
        "declared_value": 5000,
    }, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_bulk_dispatch_reports_per_shipment_results(client, make_user, db):
    cust = make_user(role="customer", email="bd_cust@tenant1.com")
    admin = make_user(role="admin", email="bd_admin@tenant1.com")
    db.query(User).filter(User.id.in_([cust["user_id"], admin["user_id"]])).update({"tenant_id": 1}, synchronize_session=False)
    db.commit()
    unpaid = _shipment(client, cust["headers"])
    paid = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == paid).update({"payment_status": "paid"})
    db.commit()

    r = client.post("/api/carriers/shipments/bulk/create", json={"shipment_ids": [unpaid, paid, 999999], "carrier_code": "dhl"}, headers=admin["headers"])
    assert r.status_code == 200, r.text
    by_id = {x["shipment_id"]: x for x in r.json()["results"]}
    assert by_id[unpaid]["success"] is False
    assert by_id[999999]["success"] is False


def _stub_carrier(monkeypatch, success=True):
    from app.api import carriers as carriers_api
    from app.carriers.base import CarrierShipmentResponse

    def fake(carrier_code, request, fallback_to_shiprocket=True, **kwargs):
        assert fallback_to_shiprocket is False
        if not success:
            return CarrierShipmentResponse(success=False, error_message="Carrier says no")
        return CarrierShipmentResponse(success=True, carrier_code=carrier_code, carrier_shipment_id=f"CS-{request.shipment_id}", carrier_awb=f"CAWB{request.shipment_id}", service_name="Express")

    monkeypatch.setattr(carriers_api.carrier_registry, "create_shipment_with_fallback", fake)


def _setup(client, make_user, db, email):
    from app.models.kyc import KYCDocument
    cust = make_user(role="customer", email=f"{email}_c@tenant1.com")
    admin = make_user(role="admin", email=f"{email}_a@tenant1.com")
    db.query(User).filter(User.id.in_([cust["user_id"], admin["user_id"]])).update({"tenant_id": 1}, synchronize_session=False)
    db.add(KYCDocument(user_id=cust["user_id"], doc_type="pan", status="approved", is_superseded=False, file_url="/p.jpg", file_name="p.jpg"))
    db.commit()
    return cust, admin


def test_bulk_dispatch_succeeds_for_paid_and_collected_cod(client, make_user, db, monkeypatch):
    _stub_carrier(monkeypatch)
    cust, admin = _setup(client, make_user, db, "bd_ok")
    paid = _shipment(client, cust["headers"])
    cod = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == paid).update({"payment_status": "paid", "status": "received_hub", "carrier_code": "DHL", "courier_name": "DHL", "carrier_assignment_status": "admin_assigned"})
    db.query(Shipment).filter(Shipment.id == cod).update({"payment_mode": "cash_on_pickup", "payment_status": "cash_collected", "status": "picked_up", "carrier_code": "DHL", "courier_name": "DHL", "carrier_assignment_status": "admin_assigned"})
    db.commit()

    r = client.post("/api/carriers/shipments/bulk/create", json={"shipment_ids": [paid, cod], "carrier_code": "DHL"}, headers=admin["headers"])
    assert r.status_code == 200, r.text
    assert all(x["success"] for x in r.json()["results"]), r.json()
    db.expire_all()
    for sid in (paid, cod):
        ship = db.query(Shipment).filter(Shipment.id == sid).first()
        assert ship.status == "dispatched"
        assert ship.carrier_awb == f"CAWB{sid}"


def test_bulk_dispatch_explains_each_blocked_shipment(client, make_user, db, monkeypatch):
    _stub_carrier(monkeypatch)
    cust, admin = _setup(client, make_user, db, "bd_block")
    unpaid_hub = _shipment(client, cust["headers"])
    too_early = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == unpaid_hub).update({"status": "received_hub"})
    db.query(Shipment).filter(Shipment.id == too_early).update({"payment_status": "paid", "status": "pickup_assigned"})
    db.commit()

    r = client.post("/api/carriers/shipments/bulk/create", json={"shipment_ids": [unpaid_hub, too_early], "carrier_code": "dhl"}, headers=admin["headers"])
    assert r.status_code == 200, r.text
    by_id = {x["shipment_id"]: x for x in r.json()["results"]}
    assert by_id[unpaid_hub]["success"] is False and "Payment is pending" in by_id[unpaid_hub]["error"]
    assert by_id[too_early]["success"] is False and "Invalid transition" in by_id[too_early]["error"]


def test_bulk_dispatch_surfaces_carrier_rejection(client, make_user, db, monkeypatch):
    _stub_carrier(monkeypatch, success=False)
    cust, admin = _setup(client, make_user, db, "bd_rej")
    sid = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == sid).update({"payment_status": "paid", "status": "received_hub", "carrier_code": "DHL", "courier_name": "DHL", "carrier_assignment_status": "admin_assigned"})
    db.commit()
    r = client.post("/api/carriers/shipments/bulk/create", json={"shipment_ids": [sid], "carrier_code": "dhl"}, headers=admin["headers"])
    assert r.status_code == 200
    assert r.json()["results"][0]["error"] == "Carrier says no"
    db.expire_all()
    assert db.query(Shipment).filter(Shipment.id == sid).first().status == "received_hub"
