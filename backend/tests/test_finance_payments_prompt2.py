"""Prompt 2 tests: Finance Overview KPIs/charts/alerts/filters + Payments Ledger/reconciliation/RBAC."""
import datetime
import uuid

from app.models.incentive import StaffIncentive
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.user import User
from app.models.vendor_bill import VendorBill
from app.models.wallet import WalletAccount


def _make_shipment(db, *, tenant_id=1, customer_id=None, sender_name="Acme Exports", total_price=4000.0,
                   payment_status="paid", status="booked", courier_name="DHL Express", created_at=None):
    awb = f"FP2-{uuid.uuid4().hex[:8].upper()}"
    s = Shipment(
        tenant_id=tenant_id,
        booking_number=awb,
        awb_number=awb,
        invoice_number=f"INV-{awb}",
        customer_id=customer_id,
        sender_name=sender_name,
        sender_phone="+919840011223",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_pincode="600002",
        receiver_name="Global Imports",
        receiver_phone="+447700900123",
        receiver_address="20 Oxford St",
        receiver_city="London",
        receiver_pincode="W1D 1AN",
        receiver_country="United Kingdom",
        actual_weight=2.0,
        chargeable_weight=2.0,
        courier_name=courier_name,
        service_name="Express",
        base_price=round(total_price * 0.55, 2),
        fuel_surcharge=round(total_price * 0.05, 2),
        gst=round(total_price * 0.12, 2),
        total_price=total_price,
        payment_mode="bank_transfer",
        payment_status=payment_status,
        status=status,
        created_at=created_at or datetime.datetime.utcnow(),
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_finance_overview_kpis_charts_alerts_and_filters(client, db, make_user):
    fin = make_user(role="finance")
    cust_user = make_user(role="customer")

    # Wallet balance
    w = db.query(WalletAccount).filter(WalletAccount.user_id == cust_user["user_id"]).first()
    if w is None:
        w = WalletAccount(user_id=cust_user["user_id"], balance=2500.0)
        db.add(w)
    else:
        w.balance = (w.balance or 0.0) + 2500.0
    db.commit()

    # Overdue shipment receivable + paid shipment
    old_date = datetime.datetime.utcnow() - datetime.timedelta(days=20)
    paid_ship = _make_shipment(db, customer_id=cust_user["user_id"], sender_name="Orion Paid", total_price=12000.0, payment_status="paid")
    overdue_ship = _make_shipment(
        db,
        customer_id=cust_user["user_id"],
        sender_name="Orion Overdue",
        total_price=6000.0,
        payment_status="unpaid",
        created_at=old_date,
    )

    # Confirmed proforma invoice on unpaid shipment
    pinv = Invoice(
        tenant_id=1,
        shipment_id=overdue_ship.id,
        invoice_number=overdue_ship.invoice_number,
        status="confirmed",
        shipper_name="Orion Overdue",
        shipper_address="10 Anna Salai",
        consignee_name="Global Imports",
        consignee_address="20 Oxford St",
        final_destination="United Kingdom",
        items_json="[]",
    )
    db.add(pinv)

    # Overdue vendor bill
    vb = VendorBill(
        tenant_id=1,
        bill_number=f"VB-{uuid.uuid4().hex[:6].upper()}",
        vendor_code="DHL",
        vendor_name="DHL Express",
        total_amount=4000.0,
        paid_amount=1000.0,
        balance_amount=3000.0,
        payment_status="partially_paid",
        due_date=datetime.date.today() - datetime.timedelta(days=2),
    )
    db.add(vb)

    # Accrued staff incentive
    inc = StaffIncentive(
        user_id=fin["user_id"],
        role="pickup_executive",
        event_type="pickup_completed",
        amount=750.0,
        status="accrued",
    )
    db.add(inc)
    db.commit()

    # Create a FinanceBudget exceeding 80% warning threshold
    b_res = client.post(
        "/api/finance/budgets",
        headers=fin["headers"],
        json={
            "category": "carrier_payouts",
            "fiscal_period": datetime.date.today().strftime("%Y-%m"),
            "allocated_amount": 10000.0,
            "warning_threshold_pct": 80.0,
        },
    )
    assert b_res.status_code == 201, b_res.text

    # Mutate spent_amount >= 85% to verify budget threshold alert
    from app.models.finance_budget import FinanceBudget
    bud = db.query(FinanceBudget).filter(FinanceBudget.id == b_res.json()["id"]).first()
    bud.spent_amount = 8500.0
    db.commit()

    # Record mismatch payment to trigger reconciliation discrepancy alert
    rec = client.post(
        "/api/payments/record",
        headers=fin["headers"],
        json={
            "direction": "incoming",
            "amount": paid_ship.total_price + 500.0,
            "paid_amount": paid_ship.total_price + 500.0,
            "shipment_id": paid_ship.id,
            "payment_method": "bank_transfer",
            "transaction_reference": f"UTR-{uuid.uuid4().hex[:8].upper()}",
            "status": "paid",
        },
    )
    assert rec.status_code == 201, rec.text
    reconcile_bad = client.post(f"/api/payments/{rec.json()['id']}/reconcile", headers=fin["headers"], json={})
    assert reconcile_bad.status_code == 200
    assert reconcile_bad.json()["reconciliation_status"] == "mismatch"

    res = client.get("/api/finance/dashboard", headers=fin["headers"])
    assert res.status_code == 200, res.text
    data = res.json()

    # Summary KPIs present & reflect DB
    assert data["total_revenue_received"] >= 12000.0
    assert data["total_pending_receivables"] >= 6000.0
    assert data["total_overdue_payments"] >= 6000.0
    assert data["total_vendor_liabilities"] >= 4000.0
    assert data["total_paid_vendor_bills"] >= 1000.0
    assert data["outstanding_vendor_bills"] >= 3000.0
    assert data["total_approved_proforma_invoices"] >= 1
    assert data["total_wallet_balances"] >= 2500.0
    assert data["allocated_budget"] >= 10000.0
    assert data["available_budget"] >= 1500.0
    assert data["accrued_staff_incentives"] >= 750.0

    # Charts populated
    assert len(data["monthly_payment_collection_trend"]) >= 1
    assert len(data["paid_vs_unpaid_distribution"]) >= 1
    assert len(data["receivables_ageing"]) == 4
    assert len(data["budget_utilisation"]) >= 1
    assert len(data["financial_activity_timeline"]) >= 1

    # Actionable alerts link strictly to existing sidebar routes
    alert_cats = {a["category"]: a for a in data["finance_alerts"]}
    assert "overdue_customer_payment" in alert_cats
    assert alert_cats["overdue_customer_payment"]["target_route"] == "/payments"
    assert "overdue_vendor_bill" in alert_cats
    assert alert_cats["overdue_vendor_bill"]["target_route"] == "/vendor-bills"
    assert "budget_threshold" in alert_cats
    assert alert_cats["budget_threshold"]["target_route"] == "/wallet"
    assert "reconciliation_discrepancy" in alert_cats
    assert "unpaid_approved_invoice" in alert_cats

    # Verify filter responsiveness (vendor_code="NONEXISTENT" zeroes out vendor liabilities)
    filtered = client.get("/api/finance/dashboard?vendor_code=NONE&category=marketing", headers=fin["headers"])
    assert filtered.status_code == 200
    assert filtered.json()["total_vendor_liabilities"] == 0.0
    assert filtered.json()["allocated_budget"] == 0.0


def test_payments_record_partial_evidence_duplicate_idempotency_and_reconcile(client, db, make_user):
    fin = make_user(role="finance")
    cust_p = make_user(role="customer")
    ship = _make_shipment(db, customer_id=cust_p["user_id"], sender_name="Partial Co", total_price=5000.0, payment_status="pending")
    tx_ref = f"NEFT-{uuid.uuid4().hex[:8].upper()}"

    # 1. Evidence rule: cannot mark paid without transaction_reference or evidence_note
    no_ev = client.post(
        "/api/payments/record",
        headers=fin["headers"],
        json={
            "direction": "incoming",
            "amount": 5000.0,
            "shipment_id": ship.id,
            "payment_method": "bank_transfer",
            "status": "paid",
        },
    )
    assert no_ev.status_code == 400

    # 2. Record partial payment with Idempotency-Key
    idem_key = f"idem-{uuid.uuid4().hex[:10]}"
    payload = {
        "direction": "incoming",
        "amount": 5000.0,
        "paid_amount": 2000.0,
        "shipment_id": ship.id,
        "payment_method": "bank_transfer",
        "transaction_reference": tx_ref,
        "evidence_note": "Part 1 NEFT slip verified",
        "status": "partially_paid",
    }
    r1 = client.post("/api/payments/record", headers={**fin["headers"], "Idempotency-Key": idem_key}, json=payload)
    assert r1.status_code == 201, r1.text
    pay_id = r1.json()["id"]
    assert r1.json()["status"] == "partially_paid"
    assert r1.json()["outstanding_amount"] == 3000.0

    # Replay with same Idempotency-Key returns same ID (no duplicate row)
    r2 = client.post("/api/payments/record", headers={**fin["headers"], "Idempotency-Key": idem_key}, json=payload)
    assert r2.status_code == 201
    assert r2.json()["id"] == pay_id

    # 3. Duplicate transaction_reference with new key -> 409 Conflict
    dup = client.post(
        "/api/payments/record",
        headers=fin["headers"],
        json={
            "direction": "incoming",
            "amount": 1000.0,
            "paid_amount": 1000.0,
            "payment_method": "upi",
            "transaction_reference": tx_ref,
            "status": "paid",
        },
    )
    assert dup.status_code == 409

    # 4. Complete remaining balance via PATCH -> marks Payment & Shipment paid
    upd = client.patch(
        f"/api/payments/{pay_id}",
        headers=fin["headers"],
        json={"add_paid_amount": 3000.0, "notes": "Final tranche cleared"},
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["status"] == "paid"
    assert upd.json()["outstanding_amount"] == 0.0

    db.refresh(ship)
    assert ship.payment_status == "paid"
    assert ship.balance_due == 0.0

    # 5. Reconcile Payment -> clean match
    rec = client.post(f"/api/payments/{pay_id}/reconcile", headers=fin["headers"], json={})
    assert rec.status_code == 200, rec.text
    assert rec.json()["is_reconciled"] is True
    assert rec.json()["reconciliation_status"] == "matched"

    # 6. Payment history contains recorded, updated, and reconciled events
    hist = client.get(f"/api/payments/{pay_id}/history", headers=fin["headers"])
    assert hist.status_code == 200
    actions = [h["action"] for h in hist.json()["items"]]
    assert "finance.payment_recorded" in actions
    assert "finance.payment_updated" in actions
    assert "finance.payment_reconciled" in actions

    # 7. Ledger search + CSV export
    ledger = client.get(f"/api/payments/ledger?q={tx_ref}", headers=fin["headers"])
    assert ledger.status_code == 200
    assert any(item["id"] == pay_id for item in ledger.json()["items"])

    csv_res = client.get(f"/api/payments/ledger/export?q={tx_ref}", headers=fin["headers"])
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert tx_ref in csv_res.text


def test_rbac_and_cross_tenant_isolation(client, db, make_user):
    fin = make_user(role="finance")
    hub_mgr = make_user(role="hub_manager")
    driver = make_user(role="pickup_executive")
    cust = make_user(role="customer")

    # hub_manager can read dashboard & ledger, cannot mutate
    assert client.get("/api/finance/dashboard", headers=hub_mgr["headers"]).status_code == 200
    assert client.get("/api/payments/ledger", headers=hub_mgr["headers"]).status_code == 200
    assert client.post(
        "/api/payments/record",
        headers=hub_mgr["headers"],
        json={"direction": "incoming", "amount": 100.0, "status": "pending"},
    ).status_code == 403
    assert client.post(
        "/api/finance/budgets",
        headers=hub_mgr["headers"],
        json={"category": "general", "fiscal_period": "2026-12", "allocated_amount": 5000.0},
    ).status_code == 403

    # pickup_executive and customer rejected from finance & ledger
    for u in (driver, cust):
        assert client.get("/api/finance/dashboard", headers=u["headers"]).status_code == 403
        assert client.get("/api/payments/ledger", headers=u["headers"]).status_code == 403

    # Cross-tenant isolation
    t2 = Tenant(company_name="Tenant Two", slug=f"t2-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)

    fin_t2 = make_user(role="finance")
    u_row = db.query(User).filter(User.id == fin_t2["user_id"]).first()
    u_row.tenant_id = t2.id
    db.commit()

    p_t1 = Payment(
        tenant_id=1,
        payment_reference=f"T1-{uuid.uuid4().hex[:8].upper()}",
        booking_number=f"BK-T1-{uuid.uuid4().hex[:6].upper()}",
        amount=3333.0,
        paid_amount=3333.0,
        payment_method="upi",
        transaction_id=f"T1TX-{uuid.uuid4().hex[:6]}",
        status="paid",
    )
    db.add(p_t1)
    db.commit()
    db.refresh(p_t1)

    # Tenant 2 finance user cannot see or mutate Tenant 1 payment
    t2_ledger = client.get(f"/api/payments/ledger?q={p_t1.payment_reference}", headers=fin_t2["headers"])
    assert t2_ledger.status_code == 200
    assert t2_ledger.json()["total"] == 0
    assert client.patch(f"/api/payments/{p_t1.id}", headers=fin_t2["headers"], json={"notes": "hijack"}).status_code == 404
    assert client.post(f"/api/payments/{p_t1.id}/reconcile", headers=fin_t2["headers"], json={}).status_code == 404
    assert client.get(f"/api/payments/{p_t1.id}/history", headers=fin_t2["headers"]).status_code == 404
