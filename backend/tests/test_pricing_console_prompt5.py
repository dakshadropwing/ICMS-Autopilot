"""Prompt 5 tests: Pricing Console Rate Directory, Interactive Calculator,
Spreadsheet Rate Sheet Importer & Versioning, Pricing Automation, Quote Integration,
and Tenant/RBAC isolation.
"""
import datetime
import io
import uuid

import openpyxl

from app.models.crm import CRMQuotation
from app.models.tenant import Tenant
from app.models.user import User


def test_pricing_rate_directory_calculator_and_missing_rate_guard(client, db, make_user):
    fin = make_user(role="finance")
    ops = make_user(role="operations")
    cust = make_user(role="customer")

    # 1. Create active per-km transport rate + pickup/delivery/handling add-on rates
    r_dist = client.post(
        "/api/pricing/console/rates",
        headers=fin["headers"],
        json={
            "carrier_code": "BLUEJET",
            "carrier_name": "BlueJet Linehaul",
            "rate_type": "distance",
            "service_type": "Surface Express",
            "transport_mode": "road",
            "origin": "Mumbai",
            "destination": "Pune",
            "charge_basis": "per_km",
            "base_rate": 500.0,
            "per_unit_rate": 18.0,
            "min_charge": 1200.0,
            "fuel_surcharge_pct": 10.0,
            "pickup_charge": 150.0,
            "delivery_charge": 200.0,
            "handling_charge": 75.0,
            "additional_charges": 50.0,
            "tax_pct": 18.0,
            "currency": "INR",
        },
    )
    assert r_dist.status_code == 200, r_dist.text
    assert r_dist.json()["status"] == "active"

    # 2. Create volume-based freight rate for competitor comparison
    r_vol = client.post(
        "/api/pricing/console/rates",
        headers=fin["headers"],
        json={
            "carrier_code": "SKYLINK",
            "carrier_name": "SkyLink Freight",
            "rate_type": "volume",
            "service_type": "Air Cargo",
            "transport_mode": "air",
            "origin": "Mumbai",
            "destination": "Pune",
            "charge_basis": "volume_cbm",
            "base_rate": 800.0,
            "per_unit_rate": 4500.0,
            "fuel_surcharge_pct": 12.0,
            "transit_days": "1-2 Days",
            "tax_pct": 18.0,
            "currency": "INR",
        },
    )
    assert r_vol.status_code == 200, r_vol.text

    # 3. Calculate using dimensions (volumetric = (50*40*30)/5000 = 12 kg * 2 pkgs = 24 kg vs 10 kg actual -> 24 kg chargeable)
    calc = client.post(
        "/api/pricing/console/calculate",
        headers=ops["headers"],
        json={
            "origin": "Mumbai",
            "destination": "Pune",
            "distance_km": 150.0,
            "carrier_code": "ALL",
            "shipment_weight_kg": 5.0,
            "length_cm": 50.0,
            "width_cm": 40.0,
            "height_cm": 30.0,
            "num_packages": 2,
            "pickup_required": True,
            "delivery_required": True,
            "handling_required": True,
            "currency": "INR",
        },
    )
    assert calc.status_code == 200, calc.text
    data = calc.json()
    assert data["actual_weight_kg"] == 10.0
    assert data["volumetric_weight_kg"] == 24.0
    assert data["chargeable_weight_kg"] == 24.0
    assert len(data["options"]) >= 2
    bluejet = next(o for o in data["options"] if o["carrier_code"] == "BLUEJET")
    # base_conv = 500 + 18*150 = 3200; fuel = 320; pickup=150, deliv=200, hand=75, addl=50 -> pre_tax=3995; tax=719.1; final=4714.1
    assert bluejet["transportation_charge"] == 3200.0
    assert bluejet["fuel_surcharge"] == 320.0
    assert bluejet["pickup_charge"] == 150.0
    assert bluejet["delivery_charge"] == 200.0
    assert bluejet["handling_charge"] == 75.0
    assert bluejet["transit_time"] is None  # Never invented when missing

    # 4. Never invent rates when route has no valid rate
    no_rate = client.post(
        "/api/pricing/console/calculate",
        headers=ops["headers"],
        json={
            "origin": "Delhi",
            "destination": "Antarctica Research Base",
            "carrier_code": "BLUEJET",
            "shipment_weight_kg": 3.0,
            "currency": "INR",
        },
    )
    assert no_rate.status_code == 200
    assert no_rate.json()["status"] == "no_valid_rate"
    assert no_rate.json()["options"] == []
    assert len(no_rate.json()["missing_rates"]) == 1

    # 5. Customer RBAC denied from Pricing Console endpoints
    assert client.get("/api/pricing/console/rates", headers=cust["headers"]).status_code == 403
    assert client.post(
        "/api/pricing/console/rates",
        headers=cust["headers"],
        json={"carrier_code": "X", "destination": "Y", "base_rate": 100.0},
    ).status_code == 403


def test_rate_sheet_importer_csv_xlsx_versioning_expiry_automation_and_quote_preservation(client, db, make_user):
    ops = make_user(role="operations")
    fin = make_user(role="finance")

    # Tenant 2 for isolation testing
    t2 = Tenant(company_name=f"Other Logistics {uuid.uuid4().hex[:5]}", slug=f"other-{uuid.uuid4().hex[:5]}", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    t2_fin = make_user(role="finance")
    u2 = db.query(User).filter(User.id == t2_fin["user_id"]).first()
    u2.tenant_id = t2.id
    db.commit()

    # 1. CSV upload with invalid row + duplicate row + valid rows
    csv_body = "\n".join([
        "origin,destination,zone,service_type,weight_from,weight_to,base_rate,fuel_surcharge,currency,effective_date,expiry_date",
        "Chennai,Singapore,Z1,Express Air,0,5,2400,12,INR,2026-01-01,2027-12-31",
        "Chennai,Singapore,Z1,Express Air,0,5,2400,12,INR,2026-01-01,2027-12-31",  # duplicate
        "Chennai,Malaysia,Z2,Express Air,5,2,1800,10,INR,2026-01-01,2027-12-31",    # invalid weight slab
        "Chennai,Thailand,Z2,Economy Sea,0,10,1500,8,INR,2026-01-01,2027-12-31",   # valid
    ]).encode("utf-8")

    prev = client.post(
        "/api/pricing/console/rate-sheets/preview",
        headers=ops["headers"],
        data={"carrier_code": "TIGER"},
        files={"file": ("tiger_v1.csv", io.BytesIO(csv_body), "text/csv")},
    )
    assert prev.status_code == 200, prev.text
    pjson = prev.json()
    assert pjson["total_data_rows"] == 4
    mapping = pjson["suggested_mapping"]
    assert mapping["destination"] is not None
    assert mapping["base_rate"] is not None

    # Dry-run catches 1 duplicate & 1 invalid without writing
    dry = client.post(
        "/api/pricing/console/rate-sheets/commit",
        headers=ops["headers"],
        json={
            "import_token": pjson["import_token"],
            "carrier_code": "TIGER",
            "column_mapping": mapping,
            "dry_run": True,
        },
    )
    assert dry.status_code == 200, dry.text
    assert dry.json()["valid_rows"] == 2
    assert dry.json()["duplicate_rows"] == 1
    assert dry.json()["invalid_rows"] == 1

    # Commit v1 -> immediately active because no prior active sheet exists
    commit1 = client.post(
        "/api/pricing/console/rate-sheets/commit",
        headers=ops["headers"],
        json={
            "import_token": pjson["import_token"],
            "carrier_code": "TIGER",
            "column_mapping": mapping,
            "dry_run": False,
        },
    )
    assert commit1.status_code == 200, commit1.text
    v1_id = commit1.json()["version"]["id"]
    assert commit1.json()["version"]["version_number"] == "v1"
    assert commit1.json()["import_status"] == "active"

    # Error report CSV download works & contains failed rows
    err_csv = client.get(f"/api/pricing/console/rate-sheets/{v1_id}/error-report", headers=ops["headers"])
    assert err_csv.status_code == 200
    assert "Invalid weight slab" in err_csv.text

    # 2. Generate CRM Quote against TIGER Singapore v1 BEFORE rate sheet update
    q_res = client.post(
        "/api/crm/quotes",
        headers=fin["headers"],
        json={
            "origin_country": "Chennai",
            "destination_country": "Singapore",
            "actual_weight": 3.0,
            "courier_name": "TIGER",
            "service_name": "Express Air",
            "status": "sent",
        },
    )
    assert q_res.status_code in (200, 201), q_res.text
    quote_id = q_res.json()["id"]
    original_total = q_res.json()["final_total"]
    assert original_total > 0

    # 3. Upload XLSX v2 with massive +50% rate increase -> triggers overwrite & unusual rate approval gate!
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["origin", "destination", "zone", "service_type", "weight_from", "weight_to", "base_rate", "currency"])
    ws.append(["Chennai", "Singapore", "Z1", "Express Air", 0, 5, 3600, "INR"])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    prev2 = client.post(
        "/api/pricing/console/rate-sheets/preview",
        headers=ops["headers"],
        data={"carrier_code": "TIGER"},
        files={"file": ("tiger_v2.xlsx", buf, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert prev2.status_code == 200, prev2.text
    p2 = prev2.json()
    assert p2["has_existing_active_sheet"] is True

    commit2 = client.post(
        "/api/pricing/console/rate-sheets/commit",
        headers=ops["headers"],
        json={
            "import_token": p2["import_token"],
            "carrier_code": "TIGER",
            "column_mapping": p2["suggested_mapping"],
            "skip_duplicates": False,
            "dry_run": False,
        },
    )
    assert commit2.status_code == 200, commit2.text
    v2_id = commit2.json()["version"]["id"]
    assert commit2.json()["version"]["version_number"] == "v2"
    assert commit2.json()["import_status"] == "pending_approval"
    assert commit2.json()["requires_approval"] is True

    # Operations cannot approve overwrite/unusual rate sheet (403); Finance approves -> v1 becomes superseded, v2 active
    assert client.post(
        f"/api/pricing/console/rate-sheets/{v2_id}/decision",
        headers=ops["headers"],
        json={"action": "approve"},
    ).status_code == 403

    app_v2 = client.post(
        f"/api/pricing/console/rate-sheets/{v2_id}/decision",
        headers=fin["headers"],
        json={"action": "approve"},
    )
    assert app_v2.status_code == 200, app_v2.text
    assert app_v2.json()["import_status"] == "active"

    # Historical quotation MUST preserve its original rate total!
    hist_quote = db.query(CRMQuotation).filter(CRMQuotation.id == quote_id).first()
    db.refresh(hist_quote)
    assert hist_quote.final_total == original_total

    # 4. Expired rate must not be returned by calculator; soon-expiring rate generates automation alert
    expired_rec = client.post(
        "/api/pricing/console/rates",
        headers=fin["headers"],
        json={
            "carrier_code": "EXPIRECAR",
            "destination": "NowhereExpiredLand",
            "base_rate": 999.0,
            "effective_from": (datetime.datetime.utcnow() - datetime.timedelta(days=10)).isoformat(),
            "effective_to": (datetime.datetime.utcnow() - datetime.timedelta(days=1)).isoformat(),
        },
    )
    assert expired_rec.status_code == 200
    exp_calc = client.post(
        "/api/pricing/console/calculate",
        headers=fin["headers"],
        json={"destination": "NowhereExpiredLand", "carrier_code": "EXPIRECAR", "shipment_weight_kg": 1.0},
    )
    assert exp_calc.status_code == 200
    assert exp_calc.json()["status"] == "no_valid_rate"

    soon_rec = client.post(
        "/api/pricing/console/rates",
        headers=fin["headers"],
        json={
            "carrier_code": "SOONCAR",
            "destination": "Tokyo",
            "base_rate": 3200.0,
            "effective_to": (datetime.datetime.utcnow() + datetime.timedelta(days=4)).isoformat(),
        },
    )
    assert soon_rec.status_code == 200

    scan = client.post("/api/pricing/console/automation/scan", headers=fin["headers"])
    assert scan.status_code == 200
    assert scan.json()["expired_rates_marked"] >= 1
    assert scan.json()["alerts_created"] >= 1

    alerts = client.get("/api/pricing/console/automation/alerts", headers=fin["headers"])
    assert alerts.status_code == 200
    assert any(a["alert_type"] == "rate_expiry" and a["carrier_code"] == "SOONCAR" for a in alerts.json())

    # 5. Cross-tenant isolation: Tenant 2 sees zero T1 rates or versions and cannot approve T1 version
    assert client.get("/api/pricing/console/rates", headers=t2_fin["headers"]).json()["total"] == 0
    assert client.get("/api/pricing/console/rate-sheets", headers=t2_fin["headers"]).json() == []
    assert client.post(
        f"/api/pricing/console/rate-sheets/{v2_id}/decision",
        headers=t2_fin["headers"],
        json={"action": "reject"},
    ).status_code == 404
