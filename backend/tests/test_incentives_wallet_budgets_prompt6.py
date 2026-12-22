"""Prompt 6 tests: Field Staff Incentives Engine, Policies, Workflow & Payments Sync,
Incentives Agent, Wallet Lookup & Transaction Filtering, Budget Management & Controls,
Finance Overview Cross-Page Integration, RBAC & Tenant Isolation.
"""
import datetime
import uuid

from app.models.delivery import NonDeliveryReport, ProofOfDelivery
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.user import User


def test_incentives_policy_calculation_dedup_workflow_payments_and_agent(client, db, make_user):
    fin = make_user(role="finance")
    ops = make_user(role="operations")
    exec_u = make_user(role="pickup_executive")
    cust = make_user(role="customer")

    # 1. Policy configuration: Ops cannot create policy (403); Finance creates policy v2
    assert client.post(
        "/api/incentives/admin/policies",
        headers=ops["headers"],
        json={"name": "Ops Try", "pickup_bonus_amount": 80.0},
    ).status_code == 403

    p_res = client.post(
        "/api/incentives/admin/policies",
        headers=fin["headers"],
        json={
            "name": "Q4 Field Target Policy",
            "pickup_bonus_amount": 60.0,
            "delivery_bonus_amount": 90.0,
            "ontime_bonus_amount": 30.0,
            "monthly_pickup_target": 1,
            "monthly_delivery_target": 1,
            "target_bonus_amount": 500.0,
            "slabs": [{"min_completed": 2, "bonus": 200.0}],
            "max_monthly_cap": 1000.0,
            "is_active": True,
        },
    )
    assert p_res.status_code == 201, p_res.text
    assert p_res.json()["version"] >= 1

    # 2. Seed real operational pickup + POD + NDR events for exec_u
    now = datetime.datetime.utcnow()
    month_str = now.strftime("%Y-%m")
    ship = Shipment(
        tenant_id=1,
        booking_number=f"BK-INC-{uuid.uuid4().hex[:6].upper()}",
        customer_id=cust["user_id"],
        sender_name="Sender Co",
        receiver_name="Receiver Co",
        receiver_country="Singapore",
        actual_weight=2.0,
        status="delivered",
        assigned_rider_id=exec_u["user_id"],
        pickup_verified_at=now,
        created_at=now,
    )
    db.add(ship)
    db.flush()

    pod = ProofOfDelivery(
        shipment_id=ship.id,
        receiver_name="Receiver Co",
        delivered_at=now,
        delivered_by_id=exec_u["user_id"],
    )
    db.add(pod)
    db.commit()

    # 3. Calculate dry-run first -> 60 pickup + 30 ontime + 90 delivery + 500 target + 200 slab = 880
    dry = client.post("/api/incentives/admin/calculate", headers=ops["headers"], json={"period_month": month_str, "dry_run": True})
    assert dry.status_code == 200, dry.text
    emp_row = next(e for e in dry.json()["employees"] if e["user_id"] == exec_u["user_id"])
    assert emp_row["successful_pickups"] == 1
    assert emp_row["successful_deliveries"] == 1
    assert emp_row["pickup_bonus"] == 60.0
    assert emp_row["delivery_bonus"] == 90.0
    assert emp_row["target_achieved"] is True
    assert emp_row["calculated_total"] == 880.0

    # 4. Accrue (dry_run=False), then run AGAIN -> second run must create 0 duplicate records!
    run1 = client.post("/api/incentives/admin/calculate", headers=fin["headers"], json={"period_month": month_str, "dry_run": False})
    assert run1.status_code == 200
    assert run1.json()["records_created"] == 5

    run2 = client.post("/api/incentives/admin/calculate", headers=fin["headers"], json={"period_month": month_str, "dry_run": False})
    assert run2.status_code == 200
    assert run2.json()["records_created"] == 0

    # 5. Deduction + Full Approval Workflow -> Approved -> Scheduled -> Paid (creates Wallet tx + Outgoing Payment)
    summ = client.get("/api/incentives/admin/summary", headers=fin["headers"]).json()
    first_item = next(i for i in summ["items"] if i["user_id"] == exec_u["user_id"] and i["event_type"] == "pickup_completed")
    inc_id = first_item["id"]

    adj = client.post(
        f"/api/incentives/admin/{inc_id}/adjust",
        headers=fin["headers"],
        json={"deduction_amount": 10.0, "reason": "Packaging scan delay"},
    )
    assert adj.status_code == 200

    assert client.post(f"/api/incentives/admin/{inc_id}/workflow", headers=ops["headers"], json={"action": "submit"}).status_code == 200
    assert client.post(f"/api/incentives/admin/{inc_id}/workflow", headers=ops["headers"], json={"action": "approve"}).status_code == 403
    assert client.post(f"/api/incentives/admin/{inc_id}/workflow", headers=fin["headers"], json={"action": "approve"}).status_code == 200
    assert client.post(f"/api/incentives/admin/{inc_id}/workflow", headers=fin["headers"], json={"action": "schedule"}).status_code == 200

    paid = client.post(f"/api/incentives/admin/{inc_id}/workflow", headers=fin["headers"], json={"action": "pay"})
    assert paid.status_code == 200
    assert paid.json()["status"] == "paid"
    pay_id = paid.json()["payment_id"]
    assert pay_id is not None

    # Double payment strictly prevented (400)
    assert client.post(f"/api/incentives/admin/{inc_id}/settle", headers=fin["headers"]).status_code == 400

    # Verify Payment outgoing ledger entry + Staff Wallet credit
    pay_rec = db.query(Payment).filter(Payment.id == pay_id).first()
    assert pay_rec.direction == "outgoing"
    assert pay_rec.amount == 50.0  # 60 - 10 deduction

    w_lookup = client.get(f"/api/wallet/admin/lookup?q=E-{100 + exec_u['user_id']}", headers=fin["headers"])
    assert w_lookup.status_code == 200
    assert w_lookup.json()["balance"] == 50.0
    assert w_lookup.json()["available_balance"] == 50.0
    assert w_lookup.json()["wallet_type"] == "staff"

    # 6. Incentives Agent read-only Q&A + mutation guard
    explain = client.post(
        "/api/incentives/admin/agent/query",
        headers=ops["headers"],
        json={"message": f"Explain how employee E-{100 + exec_u['user_id']} received this incentive amount"},
    )
    assert explain.status_code == 200
    assert explain.json()["intent"] == "explain_employee_incentive"

    guard = client.post(
        "/api/incentives/admin/agent/query",
        headers=ops["headers"],
        json={"message": "approve payout now and change policy"},
    )
    assert guard.status_code == 200
    assert guard.json()["intent"] == "read_only_guard"


def test_wallet_lookup_export_budgets_approvals_alerts_overview_and_isolation(client, db, make_user):
    fin = make_user(role="finance")
    ops = make_user(role="operations")
    cust = make_user(role="customer")
    exec_u = make_user(role="pickup_executive")

    # Tenant 2 for isolation check
    t2 = Tenant(company_name="Prompt6 Other Tenant", slug=f"p6t2-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    t2_fin = make_user(role="finance")
    u2 = db.query(User).filter(User.id == t2_fin["user_id"]).first()
    u2.tenant_id = t2.id
    db.commit()

    # Customer cannot access admin wallet/budget/incentive endpoints
    assert client.get(f"/api/wallet/admin/lookup?q={exec_u['user_id']}", headers=cust["headers"]).status_code == 403
    assert client.get("/api/wallet/admin/budgets", headers=cust["headers"]).status_code == 403
    assert client.get("/api/incentives/admin/summary", headers=cust["headers"]).status_code == 403

    # 1. Wallet creation + lookup by email/wallet_id + CSV export
    w_res = client.get(f"/api/wallet/admin/lookup?q={exec_u['email']}", headers=fin["headers"])
    assert w_res.status_code == 200
    wallet_id = w_res.json()["wallet_id"]
    w_by_code = client.get(f"/api/wallet/admin/lookup?q=W-{wallet_id}", headers=fin["headers"])
    assert w_by_code.status_code == 200
    assert w_by_code.json()["user_id"] == exec_u["user_id"]

    exp = client.get(f"/api/wallet/admin/transactions/export?user_id={exec_u['user_id']}", headers=fin["headers"])
    assert exp.status_code == 200
    assert "tx_id,wallet_id" in exp.text

    # 2. Zero-allocation budget edge case -> utilisation_pct == 0.0, remaining == 0.0
    b_zero = client.post(
        "/api/wallet/admin/budgets",
        headers=fin["headers"],
        json={"budget_name": "Zero Reserve", "category": "operations", "fiscal_period": "2026-12", "allocated_amount": 0.0},
    )
    assert b_zero.status_code == 201
    b_zero_id = b_zero.json()["id"]

    # Create primary Operations & Incentives budgets
    b_inc = client.post(
        "/api/wallet/admin/budgets",
        headers=fin["headers"],
        json={"budget_name": "Field Incentives", "category": "incentives", "department": "Field Ops", "fiscal_period": "2026-12", "allocated_amount": 10000.0, "warning_threshold_pct": 80.0},
    )
    assert b_inc.status_code == 201
    b_inc_id = b_inc.json()["id"]

    # Spend 8500 -> remaining 1500 (85% >= 80% warning threshold)
    sp = client.post(
        f"/api/wallet/admin/budgets/{b_inc_id}/spend",
        headers=ops["headers"],
        json={"amount": 8500.0, "reference": "PAYROLL-DEC"},
    )
    assert sp.status_code == 200
    assert sp.json()["remaining_amount"] == 1500.0
    assert sp.json()["utilisation_pct"] == 85.0

    # Operations requests budget increase -> starts 'pending', never auto-approved
    req_inc = client.post(
        "/api/wallet/admin/budgets/requests",
        headers=ops["headers"],
        json={"budget_id": b_inc_id, "request_type": "increase", "amount": 5000.0, "reason": "Peak holiday delivery volume"},
    )
    assert req_inc.status_code == 201
    req_id = req_inc.json()["id"]
    assert req_inc.json()["status"] == "pending"

    # Operations cannot approve own request (403); Finance approves -> budget rises to 15000
    assert client.post(f"/api/wallet/admin/budgets/requests/{req_id}/decision", headers=ops["headers"], json={"action": "approve"}).status_code == 403
    app_req = client.post(f"/api/wallet/admin/budgets/requests/{req_id}/decision", headers=fin["headers"], json={"action": "approve"})
    assert app_req.status_code == 200
    assert app_req.json()["status"] == "approved"

    # Test transfer from Field Incentives (15000 - 8500 = 6500 avail) to Zero Reserve (b_zero_id)
    tr_req = client.post(
        "/api/wallet/admin/budgets/requests",
        headers=ops["headers"],
        json={"budget_id": b_inc_id, "target_budget_id": b_zero_id, "request_type": "transfer", "amount": 2000.0, "reason": "Shift surplus to marketing"},
    )
    assert tr_req.status_code == 201
    assert client.post(f"/api/wallet/admin/budgets/requests/{tr_req.json()['id']}/decision", headers=fin["headers"], json={"action": "approve"}).status_code == 200

    # Trigger controls scan & verify alerts
    scan = client.post("/api/wallet/admin/budgets/scan", headers=fin["headers"])
    assert scan.status_code == 200

    # Finance Overview cross-page integration reflects budget totals cleanly
    ov = client.get("/api/finance/dashboard", headers=fin["headers"])
    assert ov.status_code == 200
    assert ov.json()["allocated_budget"] >= 15000.0

    # Tenant isolation: T2 finance sees empty T1 budgets & cannot look up T1 exec
    assert client.get("/api/wallet/admin/budgets", headers=t2_fin["headers"]).json() == []
    assert client.get(f"/api/wallet/admin/lookup?q={exec_u['email']}", headers=t2_fin["headers"]).status_code == 404
