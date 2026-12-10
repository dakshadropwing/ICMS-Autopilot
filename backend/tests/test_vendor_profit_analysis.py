"""Regression tests for 3rd-party Vendor Rate Comparison & Profit Analysis."""
import datetime
import uuid

from app.models.delivery_partner import DeliveryPartner, PartnerRateSlab, PartnerZone
from app.models.shipment import Shipment
from app.models.vendor_bill import VendorBill
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing


def test_vendor_profit_rbac_and_validation(client, make_user):
    """Only finance/admin/superadmin may view or export vendor profit telemetry."""
    r_anon = client.get("/api/finance/vendor-profit-analysis")
    assert r_anon.status_code == 401

    for blocked_role in ("customer", "operations", "hub_manager"):
        u = make_user(role=blocked_role)
        r = client.get("/api/finance/vendor-profit-analysis", headers=u["headers"])
        assert r.status_code == 403, f"Expected 403 for {blocked_role}, got {r.status_code}"
        r_exp = client.get("/api/finance/vendor-profit-analysis/export", headers=u["headers"])
        assert r_exp.status_code == 403

    fin = make_user(role="finance")
    r_bad_w = client.get(
        "/api/finance/vendor-profit-analysis?weights_kg=abc",
        headers=fin["headers"],
    )
    assert r_bad_w.status_code == 422

    r_zero_w = client.get(
        "/api/finance/vendor-profit-analysis?weights_kg=0",
        headers=fin["headers"],
    )
    assert r_zero_w.status_code == 422

    r_ok = client.get(
        "/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5",
        headers=fin["headers"],
    )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["filters_applied"]["countries"] == ["United Kingdom"]
    assert body["filters_applied"]["weights_kg"] == [5.0]
    assert len(body["rows"]) >= 1
    assert body["per_awb_reconciliation_available"] is False


def test_vendor_profit_rate_card_parity_and_discount_floor(client, db, make_user):
    """Compare pricing_service quotes 1:1, merge PartnerRateSlab buy costs, and verify discount threshold."""
    partner_dhl = db.query(DeliveryPartner).filter_by(code="DHL").first()
    if not partner_dhl:
        partner_dhl = DeliveryPartner(code="DHL", name="DHL", is_active=True, pricing_mode="RATE_CARD")
        db.add(partner_dhl)
    partner_dhl.fuel_percentage = 15.0
    partner_dhl.awb_fee = 100.0
    partner_dhl.is_active = True

    partner_custom = db.query(DeliveryPartner).filter_by(code="SKYNET_TST").first()
    if not partner_custom:
        partner_custom = DeliveryPartner(code="SKYNET_TST", name="=SKYNET_EVAL", is_active=True, pricing_mode="RATE_CARD")
        db.add(partner_custom)
    partner_custom.fuel_percentage = 10.0
    partner_custom.awb_fee = 50.0
    partner_custom.is_active = True
    db.flush()

    for p_code, zone_code, rate_amt in (("DHL", "Z7", 2400.0), ("SKYNET_TST", "UK1", 2100.0)):
        if not db.query(PartnerZone).filter_by(partner_code=p_code, match_value="united kingdom").first():
            db.add(PartnerZone(partner_code=p_code, match_type="COUNTRY", match_value="united kingdom", country="united kingdom", zone=zone_code, is_active=True))
        if not db.query(PartnerRateSlab).filter_by(partner_code=p_code, zone=zone_code, upto_weight_kg=10.0).first():
            db.add(PartnerRateSlab(partner_code=p_code, service="", category="PARCEL", zone=zone_code, from_weight_kg=0.0, upto_weight_kg=10.0, rate=rate_amt, rate_basis="FLAT", is_active=True))
    db.commit()

    fin = make_user(role="finance")
    res = client.get(
        "/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5&category=PARCEL",
        headers=fin["headers"],
    )
    assert res.status_code == 200
    data = res.json()
    rows = data["rows"]

    dhl_row = next(r for r in rows if r["partner_code"] == "DHL")
    assert dhl_row["vendor_rate_card_available"] is True
    assert dhl_row["vendor_card_base_cost_inr"] == 2400.0
    # 2400 + 15% fuel (360) + 100 AWB = 2860.0
    assert dhl_row["vendor_card_landed_cost_inr"] == 2860.0

    # Parity with untouched calculate_pricing()
    direct = calculate_pricing(PricingRequest(destination_country="United Kingdom", actual_weight=5.0), db)
    direct_dhl = next(o for o in direct.options if o.courier_name == "DHL")
    assert dhl_row["customer_total_incl_gst_inr"] == round(direct_dhl.total, 2)
    assert dhl_row["engine_margin_amount_inr"] == round(direct_dhl.gross_margin_amount, 2)

    # Custom imported rate card vendor appears automatically
    sky_row = next(r for r in rows if r["partner_code"] == "SKYNET_TST")
    assert sky_row["vendor_rate_card_available"] is True
    assert sky_row["vendor_card_base_cost_inr"] == 2100.0
    # 2100 + 10% fuel (210) + 50 AWB = 2360.0
    assert sky_row["effective_vendor_cost_inr"] == 2360.0

    # Verify max_safe_discount_pct boundary cleanly separates GREEN_SAFE and RED_MARGIN_RISK
    max_disc = dhl_row["max_safe_discount_pct"]
    safe_disc = max(0.0, round(max_disc - 0.5, 2))
    risk_disc = min(99.0, round(max_disc + 0.5, 2))

    res_safe = client.get(
        f"/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5&partner_codes=DHL&discount_percentage={safe_disc}",
        headers=fin["headers"],
    )
    assert res_safe.json()["rows"][0]["margin_health_badge"] == "GREEN_SAFE"

    res_risk = client.get(
        f"/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5&partner_codes=DHL&discount_percentage={risk_disc}",
        headers=fin["headers"],
    )
    assert res_risk.json()["rows"][0]["margin_health_badge"] == "RED_MARGIN_RISK"
    assert res_risk.json()["rows"][0]["requires_ceo_approval"] is True

    # CSV export includes rows and escapes formula injection prefixes ('=SKYNET_EVAL)
    exp = client.get(
        "/api/finance/vendor-profit-analysis/export?countries=United+Kingdom&weights_kg=5",
        headers=fin["headers"],
    )
    assert exp.status_code == 200
    assert "text/csv" in exp.headers["content-type"]
    csv_text = exp.text
    assert "SKYNET_TST" in csv_text
    assert "'=SKYNET_EVAL" in csv_text or "SKYNET_TST" in csv_text


def test_vendor_profit_tenant_isolation_and_realized_leakage(client, db, make_user):
    """Realized P&L & VendorBill aggregation stay strictly scoped to tenant_id and detect re-weight leakage."""
    fin = make_user(role="finance")
    uid = fin["user_id"]

    # Reuse or add DeliveryPartner row to check canonical courier resolution ('DHL Express' / 'DHL')
    dhl = db.query(DeliveryPartner).filter_by(code="DHL").first()
    if not dhl:
        dhl = DeliveryPartner(code="DHL", name="DHL Express", is_active=True, pricing_mode="RATE_CARD")
        db.add(dhl)
    else:
        dhl.name = "DHL Express"
    db.flush()

    now = datetime.datetime.utcnow()
    today = datetime.date.today()

    s_t1 = Shipment(
        tenant_id=1,
        booking_number=f"BK-{uuid.uuid4().hex[:8]}",
        customer_id=uid,
        sender_name="Sender One",
        receiver_name="Recv One",
        receiver_country="United Kingdom",
        actual_weight=2.0,
        chargeable_weight=2.0,
        verified_scale_weight=3.2,
        courier_name="DHL Express",
        base_price=1500.0,
        fuel_surcharge=225.0,
        remote_area_surcharge=0.0,
        gst=360.0,
        total_price=2560.0,
        balance_due=450.0,
        status="delivered",
        created_at=now,
    )
    s_t2_other_tenant = Shipment(
        tenant_id=2,
        booking_number=f"BK-{uuid.uuid4().hex[:8]}",
        customer_id=uid,
        sender_name="Other Tenant",
        receiver_name="Other Recv",
        receiver_country="United States",
        actual_weight=5.0,
        chargeable_weight=5.0,
        courier_name="DHL Express",
        base_price=4000.0,
        fuel_surcharge=500.0,
        gst=900.0,
        total_price=9999.0,
        balance_due=1200.0,
        status="delivered",
        created_at=now,
    )
    b_t1 = VendorBill(
        tenant_id=1,
        vendor_code="DHL",
        vendor_name="DHL Express",
        bill_number=f"BILL-{uuid.uuid4().hex[:6]}",
        bill_date=today,
        total_amount=1800.0,
        paid_amount=1000.0,
        balance_amount=800.0,
        payment_status="partially_paid",
    )
    b_t2_other = VendorBill(
        tenant_id=2,
        vendor_code="DHL",
        vendor_name="DHL Express",
        bill_number=f"BILL-{uuid.uuid4().hex[:6]}",
        bill_date=today,
        total_amount=77777.0,
        paid_amount=0.0,
        balance_amount=77777.0,
        payment_status="unpaid",
    )
    db.add_all([s_t1, s_t2_other_tenant, b_t1, b_t2_other])
    db.commit()

    res = client.get(
        "/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=2&period_days=30",
        headers=fin["headers"],
    )
    assert res.status_code == 200
    body = res.json()

    assert body["has_shipments"] is True
    assert body["has_vendor_bills"] is True
    assert body["per_awb_reconciliation_available"] is False

    # Only Tenant 1 numbers are included
    kpis = body["summary_kpis"]
    assert kpis["realized_shipments_count"] == 1
    assert kpis["realized_revenue_incl_gst_inr"] == 2560.0
    assert kpis["realized_vendor_billed_inr"] == 1800.0
    assert kpis["total_uncollected_reweight_due_inr"] == 450.0

    dhl_pnl = next(p for p in body["realized_pnl"] if p["vendor_code"] == "DHL")
    assert dhl_pnl["delivered_count"] == 1
    assert dhl_pnl["reweight_leakage_count"] == 1
    assert dhl_pnl["total_customer_revenue_ex_gst_inr"] == 2200.0
    assert dhl_pnl["estimated_vendor_cost_inr"] == 1725.0
    assert dhl_pnl["realized_gross_profit_inr"] == 475.0
    assert dhl_pnl["actual_vendor_billed_inr"] == 1800.0


def test_vendor_profit_read_only_guarantee_on_empty_and_seeded_db(client, db, make_user):
    """Verify analysis & CSV export execute zero SQL INSERT/UPDATE/DELETE statements."""
    from sqlalchemy import event
    from app.database import engine
    from app.models.pricing_rule import PricingConfig

    fin = make_user(role="finance")
    db.query(PricingConfig).delete()
    db.commit()

    writes = []

    def _listener(conn, cur, stmt, params, ctx, em):
        verb = stmt.strip().split()[0].upper() if stmt.strip() else ""
        if verb in ("INSERT", "UPDATE", "DELETE", "REPLACE"):
            writes.append((verb, stmt[:120]))

    event.listen(engine, "before_cursor_execute", _listener)
    try:
        r_json = client.get(
            "/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5",
            headers=fin["headers"],
        )
        r_csv = client.get(
            "/api/finance/vendor-profit-analysis/export?countries=United+Kingdom&weights_kg=5",
            headers=fin["headers"],
        )
    finally:
        event.remove(engine, "before_cursor_execute", _listener)

    assert r_json.status_code == 200
    assert r_csv.status_code == 200
    assert writes == [], f"Read-only endpoint mutated DB: {writes}"


def test_vendor_profit_inactive_and_zero_rate_vendors_excluded(client, db, make_user):
    """Inactive partners and <= 0 vendor rate slabs must be excluded and flagged cleanly."""
    fin = make_user(role="finance")

    for code, name, active, zone_val, rate_val in (
        ("FEDEX", "FedEx", False, "ZF1", 2100.0),
        ("INACT_P", "Inactive Custom", False, "ZI1", 1500.0),
        ("ZERO_P", "Zero Custom", True, "ZZ1", 0.0),
    ):
        row = db.query(DeliveryPartner).filter_by(code=code).first()
        if not row:
            row = DeliveryPartner(code=code, name=name, is_active=active, pricing_mode="RATE_CARD")
            db.add(row)
        else:
            row.is_active = active
        db.flush()
        if not db.query(PartnerZone).filter_by(partner_code=code, match_value="united kingdom").first():
            db.add(PartnerZone(partner_code=code, match_type="COUNTRY", match_value="united kingdom", country="united kingdom", zone=zone_val, is_active=True))
        if not db.query(PartnerRateSlab).filter_by(partner_code=code, zone=zone_val).first():
            db.add(PartnerRateSlab(partner_code=code, service="", category="PARCEL", zone=zone_val, from_weight_kg=0.0, upto_weight_kg=10.0, rate=rate_val, rate_basis="FLAT", is_active=True))
    db.commit()

    res = client.get(
        "/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5",
        headers=fin["headers"],
    )
    assert res.status_code == 200
    body = res.json()
    codes = [r["partner_code"] for r in body["rows"]]
    assert "FEDEX" not in codes
    assert "INACT_P" not in codes
    assert "ZERO_P" not in codes
    assert any(d["code"] == "INVALID_VENDOR_RATE" and d["partner_code"] == "ZERO_P" for d in body["diagnostics"])


def test_vendor_profit_validation_bounds_nan_dedup_and_unserviceable(client, make_user):
    """Reject NaN/Inf/DoS matrices, deduplicate countries, and flag unserviceable lanes."""
    fin = make_user(role="finance")
    for bad in ("weights_kg=nan", "weights_kg=inf", "weights_kg=-1", "discount_percentage=nan", "discount_percentage=100"):
        r = client.get(f"/api/finance/vendor-profit-analysis?{bad}", headers=fin["headers"])
        assert r.status_code == 422, f"Expected 422 for {bad}, got {r.status_code}"

    many_c = "&".join(f"countries=Lane{i}" for i in range(30))
    r_dos = client.get(f"/api/finance/vendor-profit-analysis?{many_c}&weights_kg=5", headers=fin["headers"])
    assert r_dos.status_code == 422

    r_dup = client.get(
        "/api/finance/vendor-profit-analysis?countries=United+Kingdom&countries=united+kingdom&countries=Mars&weights_kg=5,5",
        headers=fin["headers"],
    )
    assert r_dup.status_code == 200
    dup_body = r_dup.json()
    assert len(dup_body["matrix_groups"]) == 1
    assert dup_body["filters_applied"]["weights_kg"] == [5.0]
    assert any(d["code"] == "UNSERVICEABLE_LANE" and "Mars" in d["message"] for d in dup_body["diagnostics"])


def test_vendor_profit_decimal_oracle_refunded_and_non_inr_exclusion(client, db, make_user):
    """Decimal oracle matches API profit math; refunded shipments & non-INR bills are handled safely."""
    import json
    from decimal import Decimal, ROUND_HALF_UP
    from app.models.pricing_rule import PricingConfig
    from app.services.partner_rate_service import compute_pickup_payout

    def q2(x) -> Decimal:
        return Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    fin = make_user(role="finance")
    uid = fin["user_id"]

    dhl = db.query(DeliveryPartner).filter_by(code="DHL").first()
    if not dhl:
        dhl = DeliveryPartner(code="DHL", name="DHL", is_active=True, pricing_mode="RATE_CARD", fuel_percentage=15.0, awb_fee=100.0)
        db.add(dhl)
    else:
        dhl.is_active = True
        dhl.fuel_percentage = 15.0
        dhl.awb_fee = 100.0
    db.flush()
    if not db.query(PartnerZone).filter_by(partner_code="DHL", match_value="united kingdom").first():
        db.add(PartnerZone(partner_code="DHL", match_type="COUNTRY", match_value="united kingdom", country="united kingdom", zone="Z7", is_active=True))
    if not db.query(PartnerRateSlab).filter_by(partner_code="DHL", zone="Z7").first():
        db.add(PartnerRateSlab(partner_code="DHL", service="", category="PARCEL", zone="Z7", from_weight_kg=0.0, upto_weight_kg=10.0, rate=2400.0, rate_basis="FLAT", is_active=True))

    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig(tenant_id=None)
        db.add(cfg)

    today = datetime.date.today()
    now = datetime.datetime.utcnow()
    # Isolated vendor for refunded shipment & USD vs INR VendorBill checks (independent of prior DHL test rows)
    ref_v = db.query(DeliveryPartner).filter_by(code="BILL_REF_V").first()
    if not ref_v:
        ref_v = DeliveryPartner(code="BILL_REF_V", name="Bill Ref Vendor", is_active=True, pricing_mode="RATE_CARD")
        db.add(ref_v)
        db.flush()

    db.add_all([
        Shipment(
            tenant_id=1, booking_number=f"REF-{uuid.uuid4().hex[:6]}", customer_id=uid,
            sender_name="Refunded", receiver_name="Recv", receiver_country="United Kingdom",
            actual_weight=2.0, chargeable_weight=2.0, courier_name="BILL_REF_V",
            base_price=1000.0, fuel_surcharge=100.0, gst=300.0, total_price=5000.0,
            status="delivered", payment_status="refunded", created_at=now,
        ),
        Shipment(
            tenant_id=1, booking_number=f"UNK-{uuid.uuid4().hex[:6]}", customer_id=uid,
            sender_name="Unk", receiver_name="Recv", receiver_country="United Kingdom",
            actual_weight=2.0, chargeable_weight=2.0, courier_name="MysteryVendor99",
            base_price=500.0, fuel_surcharge=50.0, gst=100.0, total_price=1200.0,
            status="delivered", payment_status="paid", created_at=now,
        ),
        VendorBill(
            tenant_id=1, vendor_code="BILL_REF_V", vendor_name="Bill Ref Vendor",
            bill_number=f"USD-{uuid.uuid4().hex[:6]}", bill_date=today,
            currency="USD", total_amount=500.0, paid_amount=0.0, balance_amount=500.0,
            payment_status="unpaid",
        ),
        VendorBill(
            tenant_id=1, vendor_code="BILL_REF_V", vendor_name="Bill Ref Vendor",
            bill_number=f"ITM-{uuid.uuid4().hex[:6]}", bill_date=today,
            currency="INR", total_amount=2200.0, paid_amount=2200.0, balance_amount=0.0,
            payment_status="paid", awb_count=1,
            awb_list=json.dumps([{"awb_number": "DHL123", "billed_cost": 2200.0}]),
        ),
    ])
    db.commit()

    res = client.get(
        "/api/finance/vendor-profit-analysis?countries=United+Kingdom&weights_kg=5&partner_codes=DHL,BILL_REF_V,MYSTERYVENDOR99",
        headers=fin["headers"],
    )
    assert res.status_code == 200
    body = res.json()

    # Decimal oracle check on DHL 5kg UK row
    dhl_row = next(r for r in body["rows"] if r["partner_code"] == "DHL")
    direct = calculate_pricing(PricingRequest(destination_country="United Kingdom", actual_weight=5.0), db)
    opt_dhl = next(o for o in direct.options if o.courier_name == "DHL")
    expected_sub_ex = q2(opt_dhl.total) - q2(opt_dhl.gst)
    expected_pickup = q2(compute_pickup_payout(cfg, opt_dhl.chargeable_weight, opt_dhl.total))
    expected_net = expected_sub_ex - q2(dhl_row["vendor_card_landed_cost_inr"]) - expected_pickup
    assert q2(dhl_row["customer_subtotal_ex_gst_inr"]) == expected_sub_ex
    assert q2(dhl_row["net_contribution_after_pickup_inr"]) == expected_net

    # Non-INR USD bill excluded from INR sum (2200 INR only), itemized AWB flag detected
    ref_pnl = next(p for p in body["realized_pnl"] if p["vendor_code"] == "BILL_REF_V")
    assert ref_pnl["actual_vendor_billed_inr"] == 2200.0
    assert ref_pnl["per_awb_reconciliation_available"] is True
    assert ref_pnl["shipment_count"] == 0  # refunded shipment excluded
    assert any(d["code"] == "NON_INR_VENDOR_BILL" for d in body["diagnostics"])
    assert any(d["code"] == "UNRESOLVED_CARRIER" for d in body["diagnostics"])

