"""Comprehensive Integration, Analytical, Task Orchestration & Security Test Suite
for the UniEx AI Admin Command Center (/api/admin-ai/*).

Covers:
1. Business Intelligence accuracy, timezone & date boundary correctness, missing source error reporting
2. Pending Work discovery, cross-module deduplication, pagination, department/priority filtering
3. Deterministic P0/P1/P2/P3 priority engine, SLA breach scoring & audited priority overrides
4. Guided One-by-One Task Orchestrator: execute -> confirm -> DB verify -> auto-advance, idempotency, skip, defer
5. Secure Page Handoff enforcement (KYC / Business Verification never exposed or approved in chat) & live DB revalidation on resume/verify
6. Persistent AdminAIWorkSession lifecycle & resume summary
7. Admin Knowledge Assistant, Proactive Operational Insights, and Profit Decision read-only delegation
8. Strict RBAC, non-staff blocking, cross-tenant isolation, cross-admin session isolation & Staff Tools preservation
"""
import datetime
import json
import uuid

from app.ai.llm_client import LLMResponse, llm_client
from app.ai_admin import bi_engine
from app.ai_admin.access import period_bounds_utc
from app.core.security import create_access_token, get_password_hash
from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction, Exception_
from app.models.crm import CRMFollowUp, CRMLead
from app.models.hub import Hub
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.support import SupportTicket
from app.models.tenant import Tenant
from app.models.user import User
from app.models.vendor_bill import VendorBill


def _ensure_tenant(db, tid: int, name: str = "Test Agency", slug: str | None = None):
    t = db.query(Tenant).filter(Tenant.id == tid).first()
    if not t:
        t = Tenant(id=tid, company_name=name, slug=slug or f"tenant-{tid}")
        db.add(t)
        db.commit()
    return t


def _create_user_with_headers(
    db,
    *,
    role: str,
    tenant_id: int,
    full_name: str = "Test User",
    hub_id: int | None = None,
    is_on_duty: bool = False,
) -> dict:
    email = f"cmd_{role}_{tenant_id}_{uuid.uuid4().hex[:6]}@t.test"
    user = User(
        tenant_id=tenant_id,
        email=email,
        full_name=full_name,
        phone="9876543210",
        role=role,
        hashed_password=get_password_hash("Password123!"),
        is_active=True,
        is_verified=True,
        hub_id=hub_id,
        is_on_duty=is_on_duty,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(
        data={"sub": str(user.id), "email": user.email, "role": user.role, "tenant_id": user.tenant_id}
    )
    return {"user": user, "user_id": user.id, "email": user.email, "headers": {"Authorization": f"Bearer {token}"}}


def _seed_operations_data(db, tenant_id: int = 1):
    _ensure_tenant(db, tenant_id)
    now = datetime.datetime.utcnow()
    sfx = f"{tenant_id}_{uuid.uuid4().hex[:5]}"

    admin = _create_user_with_headers(db, role="admin", tenant_id=tenant_id, full_name=f"Admin {tenant_id}")
    ops = _create_user_with_headers(db, role="operations", tenant_id=tenant_id, full_name=f"Ops {tenant_id}")
    mkt = _create_user_with_headers(db, role="marketing", tenant_id=tenant_id, full_name=f"Mkt {tenant_id}")
    fin = _create_user_with_headers(db, role="finance", tenant_id=tenant_id, full_name=f"Fin {tenant_id}")
    cust = _create_user_with_headers(db, role="customer", tenant_id=tenant_id, full_name=f"Cust {tenant_id}")
    cust_verified = _create_user_with_headers(db, role="customer", tenant_id=tenant_id, full_name=f"Verified Cust {tenant_id}")

    hub = Hub(tenant_id=tenant_id, name=f"Mumbai Hub {sfx}", code=f"MUM{sfx[:4].upper()}", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)

    rider = _create_user_with_headers(
        db,
        role="pickup_executive",
        tenant_id=tenant_id,
        full_name="OnDuty Rider",
        hub_id=hub.id,
        is_on_duty=True,
    )

    # Approved customer KYC doc so auto_assign_pickup succeeds for booked shipment
    db.add(
        KYCDocument(
            user_id=cust_verified["user_id"],
            doc_type="passport",
            file_url="/uploads/p.pdf",
            status="approved",
            is_superseded=False,
        )
    )

    # Pending customer KYC exceeding 48h SLA (2 pending docs for same user -> deduplicated to 1 task)
    old_ts = now - datetime.timedelta(hours=55)
    db.add(
        KYCDocument(
            user_id=cust["user_id"],
            doc_type="aadhaar",
            file_url="/uploads/a.jpg",
            status="pending",
            is_superseded=False,
            created_at=old_ts,
        )
    )
    db.add(
        KYCDocument(
            user_id=cust["user_id"],
            doc_type="pan",
            file_url="/uploads/pan.jpg",
            status="pending",
            is_superseded=False,
            created_at=old_ts,
        )
    )

    # Shipments:
    # s1: booked, unassigned pickup
    s1 = Shipment(
        tenant_id=tenant_id,
        booking_number=f"BK-AI-{sfx}-1",
        customer_id=cust_verified["user_id"],
        hub_id=hub.id,
        sender_name="Sender A",
        sender_phone="9876543210",
        sender_address="Andheri East",
        sender_pincode="400069",
        receiver_name="Receiver A",
        receiver_phone="1234567890",
        receiver_address="NY USA",
        receiver_pincode="10001",
        receiver_country="United States",
        actual_weight=3.0,
        chargeable_weight=3.0,
        courier_name="DHL",
        total_price=4500.0,
        payment_status="paid",
        status="booked",
        pickup_date="2026-08-29",
        created_at=now - datetime.timedelta(hours=7),
    )
    # s2: NDR shipment WITH open critical exception (must deduplicate and surface exception, not double-count NDR)
    s2 = Shipment(
        tenant_id=tenant_id,
        booking_number=f"BK-AI-{sfx}-2",
        customer_id=cust_verified["user_id"],
        hub_id=hub.id,
        sender_name="Sender B",
        sender_phone="9876543211",
        sender_address="Mumbai",
        sender_pincode="400001",
        receiver_name="Receiver B",
        receiver_phone="1234567891",
        receiver_address="London UK",
        receiver_pincode="SW1A",
        receiver_country="United Kingdom",
        actual_weight=5.0,
        chargeable_weight=5.0,
        courier_name="FedEx",
        total_price=12000.0,
        payment_status="paid",
        status="ndr",
        created_at=now - datetime.timedelta(hours=10),
    )
    db.add_all([s1, s2])
    db.flush()

    # Critical open exception on s2 -> P0 CRITICAL (older than sibling tests' items to test oldest-first queue selection)
    exc = Exception_(
        shipment_id=s2.id,
        exception_type="customs_hold",
        severity="critical",
        status="open",
        title="Commercial customs hold at UK border",
        detail="Missing exporter HS invoice copy",
        created_at=now - datetime.timedelta(days=5),
    )
    # Closed exception (must NOT appear in pending queue)
    exc_closed = Exception_(
        shipment_id=s1.id,
        exception_type="address_mismatch",
        severity="low",
        status="resolved",
        title="Resolved pin check",
        created_at=now - datetime.timedelta(hours=12),
    )
    db.add_all([exc, exc_closed])

    # Overdue CRM Lead + FollowUp on same lead (must deduplicate per lead!)
    lead = CRMLead(
        tenant_id=tenant_id,
        full_name="Priya Exporter",
        phone=f"98{uuid.uuid4().int % 100000000:08d}",
        email=f"priya_{sfx}@ex.test",
        pipeline_stage="Qualified",
        status="active",
        assigned_user_id=admin["user_id"],
        next_follow_up_at=now - datetime.timedelta(hours=5),
        estimated_monthly_value=30000.0,
    )
    db.add(lead)
    db.flush()
    db.add(
        CRMFollowUp(
            tenant_id=tenant_id,
            lead_id=lead.id,
            title="Send revised US rate slab",
            type="call",
            assigned_user_id=admin["user_id"],
            due_date=now - datetime.timedelta(hours=4),
            status="pending",
        )
    )

    # Support ticket + Vendor bill + Unreconciled cash
    db.add(
        SupportTicket(
            tenant_id=tenant_id,
            ticket_number=f"TKT-{sfx}",
            user_id=cust_verified["user_id"],
            shipment_id=s2.id,
            subject="Urgent customs hold",
            message="Please check",
            status="open",
            priority="high",
            created_at=now - datetime.timedelta(hours=3),
        )
    )
    db.add(
        VendorBill(
            tenant_id=tenant_id,
            hub_id=hub.id,
            vendor_code="DHL",
            vendor_name="DHL Express",
            bill_number=f"VB-{sfx}",
            bill_date=(now - datetime.timedelta(days=10)).date(),
            due_date=(now - datetime.timedelta(days=2)).date(),
            currency="INR",
            total_amount=8500.0,
            balance_amount=8500.0,
            payment_status="overdue",
        )
    )
    db.add(
        CashTransaction(
            transaction_ref=f"CASH-{sfx}",
            shipment_id=s1.id,
            booking_number=s1.booking_number,
            customer_id=cust_verified["user_id"],
            collector_id=rider["user_id"],
            amount=3500.0,
            branch="MUM",
            collected_at=now - datetime.timedelta(hours=6),
            is_reconciled=False,
        )
    )
    db.commit()
    return {
        "admin": admin,
        "ops": ops,
        "mkt": mkt,
        "fin": fin,
        "cust": cust,
        "kyc_cust_id": cust["user_id"],
        "s1": s1,
        "s2": s2,
        "exc": exc,
        "exc_closed": exc_closed,
        "lead": lead,
        "rider": rider,
    }


def test_bi_daily_report_accuracy_and_missing_source_handling(client, db, monkeypatch):
    seed = _seed_operations_data(db, tenant_id=1)

    res = client.get("/api/admin-ai/daily-report?period=today&compare=true", headers=seed["admin"]["headers"])
    assert res.status_code == 200
    body = res.json()
    assert body["timezone"] == "Asia/Kolkata"
    assert len(body["source_departments"]) >= 6
    assert body["total_pending_work_count"] > 0
    assert body["department_with_most_pending_work"]
    assert body["comparison"] is not None

    ship_sec = next(d for d in body["departments"] if d["department"] == "shipments")
    m_map = {m["key"]: m["value"] for m in ship_sec["metrics"]}
    assert m_map["total_bookings"] >= 2
    assert m_map["open_exceptions"] >= 1

    # Verify failed source reporting (never silently turned into zeros!)
    orig_agg = bi_engine._aggregate_department_metrics

    def _broken_agg(db_arg, **kwargs):
        secs, errs = orig_agg(db_arg, **kwargs)
        errs.append(bi_engine.DataSourceError(department="vendor_bills", error="Simulated vendor source outage"))
        return secs, errs

    monkeypatch.setattr(bi_engine, "_aggregate_department_metrics", _broken_agg)
    res2 = client.get("/api/admin-ai/daily-report?period=yesterday", headers=seed["admin"]["headers"])
    assert res2.status_code == 200
    assert any(e["department"] == "vendor_bills" for e in res2.json()["missing_or_unavailable"])

    # Timezone boundary sanity: Asia/Kolkata midnight is 18:30 UTC prior day
    s_utc, e_utc, _ = period_bounds_utc("today", "Asia/Kolkata", now_utc=datetime.datetime(2026, 12, 5, 10, 0, 0))
    assert (e_utc - s_utc).total_seconds() == 86400
    assert s_utc == datetime.datetime(2026, 12, 4, 18, 30, 0)


def test_pending_work_deduplication_filtering_pagination_and_priority(client, db):
    seed = _seed_operations_data(db, tenant_id=1)

    res = client.get("/api/admin-ai/pending-work?limit=50&offset=0", headers=seed["admin"]["headers"])
    assert res.status_code == 200
    data = res.json()
    task_ids = [t["task_id"] for t in data["items"]]

    # Deduplication checks:
    # 1) 2 KYC docs for same customer -> 1 task `kyc_user:<id>`
    kyc_tasks = [t for t in data["items"] if t["task_id"] == f"kyc_user:{seed['kyc_cust_id']}"]
    assert len(kyc_tasks) == 1
    assert kyc_tasks[0]["requires_secure_handoff"] is True
    assert kyc_tasks[0]["sla_breached"] is True
    assert kyc_tasks[0]["priority"] in ("P0", "P1")

    # 2) s2 has NDR + open exception -> surfaced via exception, NOT duplicated as `shipment_issue`
    assert f"exception:{seed['exc'].id}" in task_ids
    assert f"shipment_issue:{seed['s2'].id}" not in task_ids

    # 3) Closed exception must NOT be present
    assert f"exception:{seed['exc_closed'].id}" not in task_ids

    # 4) Lead + FollowUp on same lead deduplicated (`crm_followup` included, duplicate `crm_lead` suppressed)
    assert f"crm_lead:{seed['lead'].id}" not in task_ids
    assert any(t["source_module"] == "crm" for t in data["items"])

    # 5) Critical exception ranked P0 at top
    assert data["items"][0]["priority"] == "P0"
    assert "critical" in data["items"][0]["priority_explanation"]["why_priority"].lower()

    # Filtering & pagination
    res_p0 = client.get("/api/admin-ai/pending-work?priority=P0", headers=seed["admin"]["headers"])
    assert res_p0.status_code == 200
    assert all(i["priority"] == "P0" for i in res_p0.json()["items"])

    res_page = client.get("/api/admin-ai/pending-work?limit=2&offset=1", headers=seed["admin"]["headers"])
    assert res_page.status_code == 200
    assert len(res_page.json()["items"]) <= 2
    assert res_page.json()["total"] == data["total"]


def test_task_orchestrator_confirm_verify_idempotency_skip_defer_and_handoff(client, db):
    seed = _seed_operations_data(db, tenant_id=1)
    # Ensure this test's critical exception is strictly oldest across shared test-session DB
    seed["exc"].created_at = datetime.datetime.utcnow() - datetime.timedelta(days=14)
    db.commit()
    hdrs = seed["admin"]["headers"]

    # Start persistent work session
    ws_res = client.post("/api/admin-ai/work-sessions", json={}, headers=hdrs)
    assert ws_res.status_code == 200
    ws = ws_res.json()
    ws_id = ws["session_id"]
    assert ws["progress"]["total_tasks"] >= 4
    first_task = ws["current_task"]
    assert first_task["task_id"] == f"exception:{seed['exc'].id}"

    # 1. Execute -> creates bound pending confirmation (does NOT execute unconfirmed!)
    exec_res = client.post(
        f"/api/admin-ai/tasks/{first_task['task_id']}/execute",
        json={"work_session_id": ws_id, "arguments": {"resolution_note": "Customs invoice attached"}, "idempotency_key": "idem-exc-1"},
        headers=hdrs,
    )
    assert exec_res.status_code == 200
    exec_body = exec_res.json()
    action_id = exec_body["pending_action"]["action_id"]
    db.refresh(seed["exc"])
    assert seed["exc"].status == "open"  # unchanged until confirmed!

    # 2. Confirm action -> resolves exception, verifies live DB, marks task completed, advances queue!
    conf_res = client.post(
        f"/api/admin-ai/actions/{action_id}/confirm",
        json={"idempotency_key": "idem-exc-1"},
        headers=hdrs,
    )
    assert conf_res.status_code == 200
    conf_body = conf_res.json()
    assert conf_body["verified"] is True
    assert conf_body["task"]["status"] == "completed"
    db.refresh(seed["exc"])
    assert seed["exc"].status == "resolved"
    assert conf_body["work_session"]["current_task_id"] != first_task["task_id"]

    # 3. Duplicate confirmation prevented cleanly via idempotency
    dup_res = client.post(f"/api/admin-ai/actions/{action_id}/confirm", json={}, headers=hdrs)
    assert dup_res.status_code == 200
    assert "already executed" in dup_res.json()["message"].lower()

    # 4. Priority override + audit log
    pickup_tid = f"pickup_unassigned:{seed['s1'].id}"
    prio_res = client.post(
        f"/api/admin-ai/tasks/{pickup_tid}/prioritize",
        json={"priority": "P0", "reason": "VIP express shipper", "work_session_id": ws_id},
        headers=hdrs,
    )
    assert prio_res.status_code == 200
    assert prio_res.json()["task"]["priority"] == "P0"
    assert db.query(AuditLog).filter(AuditLog.action == "admin_ai.task_priority_overridden").count() >= 1

    # 5. Pickup auto-assignment execute -> confirm -> real rider assigned
    p_exec = client.post(f"/api/admin-ai/tasks/{pickup_tid}/execute", json={"work_session_id": ws_id}, headers=hdrs).json()
    p_conf = client.post(f"/api/admin-ai/actions/{p_exec['pending_action']['action_id']}/confirm", json={}, headers=hdrs).json()
    assert p_conf["verified"] is True
    db.refresh(seed["s1"])
    assert seed["s1"].assigned_rider_id is not None
    assigned_u = db.query(User).filter(User.id == seed["s1"].assigned_rider_id).first()
    assert assigned_u is not None and assigned_u.tenant_id == 1 and assigned_u.role == "pickup_executive"

    # 6. Secure Page Handoff enforcement on Customer KYC + live DB revalidation after approval!
    kyc_tid = f"kyc_user:{seed['kyc_cust_id']}"
    kyc_exec = client.post(f"/api/admin-ai/tasks/{kyc_tid}/execute", json={"work_session_id": ws_id}, headers=hdrs).json()
    assert kyc_exec["secure_handoff"]["required"] is True
    assert f"/kyc?user_id={seed['kyc_cust_id']}" == kyc_exec["secure_handoff"]["record_url"]
    assert kyc_exec["pending_action"] is None  # never executed in chat!

    # Verify before approving -> still pending
    ver_before = client.post(f"/api/admin-ai/tasks/{kyc_tid}/verify?work_session_id={ws_id}", headers=hdrs).json()
    assert ver_before["verified"] is False

    # Simulate Admin approving KYC docs in /kyc
    for doc in db.query(KYCDocument).filter(KYCDocument.user_id == seed["kyc_cust_id"]).all():
        doc.status = "approved"
    db.commit()

    # Resume session -> automatically detects completed KYC in live DB & marks completed!
    resumed = client.post(f"/api/admin-ai/work-sessions/{ws_id}/resume", headers=hdrs).json()
    kyc_state = next(t for t in resumed["tasks"] if t["task_id"] == kyc_tid)
    assert kyc_state["status"] == "completed"
    assert "welcome back" in resumed["resumed_summary"].lower()

    # 7. NDR Shipment task (`shipment_issue:<id>`) execute -> confirm works without 500
    ndr_ship = Shipment(
        tenant_id=1,
        booking_number=f"BK-NDR-{uuid.uuid4().hex[:6]}",
        customer_id=seed["s1"].customer_id,
        hub_id=seed["s1"].hub_id,
        sender_name="Sender N",
        sender_phone="9876543219",
        sender_address="Mumbai",
        sender_pincode="400001",
        receiver_name="Receiver N",
        receiver_phone="1234567899",
        receiver_address="Toronto",
        receiver_pincode="M5V",
        receiver_country="Canada",
        actual_weight=2.0,
        chargeable_weight=2.0,
        courier_name="DHL",
        total_price=11274.0,
        payment_status="paid",
        status="ndr",
        created_at=datetime.datetime.utcnow() - datetime.timedelta(hours=200),
    )
    db.add(ndr_ship)
    db.commit()
    db.refresh(ndr_ship)

    ndr_tid = f"shipment_issue:{ndr_ship.id}"
    ndr_exec = client.post(f"/api/admin-ai/tasks/{ndr_tid}/execute", json={"work_session_id": ws_id}, headers=hdrs)
    assert ndr_exec.status_code == 200
    ndr_act_id = ndr_exec.json()["pending_action"]["action_id"]
    ndr_conf = client.post(f"/api/admin-ai/actions/{ndr_act_id}/confirm", json={}, headers=hdrs)
    assert ndr_conf.status_code == 200
    assert ndr_conf.json()["verified"] is True
    assert ndr_conf.json()["task"]["status"] == "completed"

    # 8. Skip & Defer remaining tasks
    resumed2 = client.post(f"/api/admin-ai/work-sessions/{ws_id}/resume", headers=hdrs).json()
    cur_t = resumed2["current_task"]
    assert cur_t is not None
    skip_res = client.post(f"/api/admin-ai/tasks/{cur_t['task_id']}/skip", json={"work_session_id": ws_id}, headers=hdrs).json()
    assert skip_res["task"]["status"] == "skipped"

    next_cur = skip_res["work_session"]["current_task"]
    if next_cur:
        def_res = client.post(
            f"/api/admin-ai/tasks/{next_cur['task_id']}/defer",
            json={"reason": "Waiting for carrier invoice PDF", "defer_hours": 12, "work_session_id": ws_id},
            headers=hdrs,
        ).json()
        assert def_res["task"]["status"] == "deferred"


def test_chat_command_center_report_knowledge_insights_and_staff_tools_preserved(client, db, monkeypatch):
    seed = _seed_operations_data(db, tenant_id=1)
    hdrs = seed["admin"]["headers"]

    # 1. Combined daily business report + pending work + guided queue prompt
    chat1 = client.post(
        "/api/admin-ai/chat",
        json={"message": "Give me today's complete business report and show me all pending work across every department. Assign priorities and guide me through completing them one by one."},
        headers=hdrs,
    )
    assert chat1.status_code == 200
    b1 = chat1.json()
    assert b1["intent"] == "report_and_queue"
    assert b1["report"] is not None
    assert b1["pending_work"] is not None
    assert b1["work_session"] is not None
    sid = b1["session_id"]

    # 2. Knowledge Assistant question (separate from live operational data)
    chat2 = client.post(
        "/api/admin-ai/chat",
        json={"message": "How does the pricing engine work and what is the difference between gross profit and net profit?", "session_id": sid},
        headers=hdrs,
    )
    assert chat2.status_code == 200
    b2 = chat2.json()
    assert b2["intent"] == "knowledge"
    assert "5000" in b2["reply"]
    assert "net profit" in b2["reply"].lower()

    # 3. Proactive insights
    chat3 = client.post(
        "/api/admin-ai/chat",
        json={"message": "What should I pay attention to right now?", "session_id": sid},
        headers=hdrs,
    )
    assert chat3.status_code == 200
    assert chat3.json()["intent"] == "insights"
    assert chat3.json()["insights"]["total"] >= 1

    # 4. Existing Staff Tools delegation & role gating preserved (mock LLM safely)
    async def _fake_llm(messages, *args, **kwargs):
        txt = str(messages[-1]["content"]) if messages else ""
        if "fourteen internal tools" in txt or "routing classifier" in txt:
            return LLMResponse(content=json.dumps({"intent": "pickup"}), model="mock", provider="mock")
        return LLMResponse(
            content=json.dumps({"action": "lookup", "booking_number": seed["s1"].booking_number}),
            model="mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", _fake_llm)
    # Marketing cannot access pickup even through Admin AI chat
    mkt_chat = client.post(
        "/api/admin-ai/chat",
        json={"message": f"Check pickup status for {seed['s1'].booking_number}"},
        headers=seed["mkt"]["headers"],
    )
    assert mkt_chat.status_code == 200
    assert mkt_chat.json()["status"] == "forbidden"


def test_security_tenant_isolation_rbac_and_cross_admin_session_isolation(client, db):
    s1 = _seed_operations_data(db, tenant_id=1)
    s2 = _seed_operations_data(db, tenant_id=2)

    # Customer blocked (403)
    res_cust = client.get("/api/admin-ai/overview", headers=s1["cust"]["headers"])
    assert res_cust.status_code == 403

    # Tenant 2 Admin cannot access Tenant 1 WorkSession or PendingAction
    ws1 = client.post("/api/admin-ai/work-sessions", json={}, headers=s1["admin"]["headers"]).json()
    res_cross_tenant = client.get(f"/api/admin-ai/work-sessions/{ws1['session_id']}", headers=s2["admin"]["headers"])
    assert res_cross_tenant.status_code == 404

    # Operations employee in same tenant cannot hijack Admin's work session
    res_cross_user = client.get(f"/api/admin-ai/work-sessions/{ws1['session_id']}", headers=s1["ops"]["headers"])
    assert res_cross_user.status_code == 404

    # Role-scoped pending work: Marketing user does NOT see Finance vendor bills or Customer KYC
    res_mkt_pw = client.get("/api/admin-ai/pending-work", headers=s1["mkt"]["headers"])
    assert res_mkt_pw.status_code == 200
    mods = {item["source_module"] for item in res_mkt_pw.json()["items"]}
    assert "kyc" not in mods
    assert "vendor_bills" not in mods
    assert "cash" not in mods
    assert "crm" in mods

    # Finance user blocked from KYC / CRM
    res_fin_pw = client.get("/api/admin-ai/pending-work", headers=s1["fin"]["headers"])
    assert res_fin_pw.status_code == 200
    fin_mods = {item["source_module"] for item in res_fin_pw.json()["items"]}
    assert "kyc" not in fin_mods
    assert "crm" not in fin_mods
    assert "vendor_bills" in fin_mods

    # Conversation history & session_id collision protection
    c1 = client.post(
        "/api/admin-ai/chat",
        json={"message": "How do I approve KYC?", "session_id": "shared-cmd-sid"},
        headers=s1["admin"]["headers"],
    ).json()
    c2 = client.post(
        "/api/admin-ai/chat",
        json={"message": "How do I generate a shipment manifest?", "session_id": "shared-cmd-sid"},
        headers=s1["ops"]["headers"],
    ).json()
    assert c1["session_id"] == "shared-cmd-sid"
    assert c2["session_id"] != "shared-cmd-sid"  # rotated cleanly!

    # History endpoint returns scoped records + rename/pin/delete persistence + isolation
    hist = client.get("/api/admin-ai/history", headers=s1["admin"]["headers"])
    assert hist.status_code == 200
    assert len(hist.json()["conversations"]) >= 1
    assert len(hist.json()["work_sessions"]) >= 1

    # Cross-user cannot rename or delete s1["admin"]'s conversation
    assert client.patch(
        f"/api/admin-ai/history/{c1['session_id']}",
        json={"title": "Hijacked Title"},
        headers=s1["ops"]["headers"],
    ).status_code == 404
    assert client.delete(
        f"/api/admin-ai/history/{c1['session_id']}",
        headers=s1["ops"]["headers"],
    ).status_code == 404

    # Owner renames & pins conversation
    upd = client.patch(
        f"/api/admin-ai/history/{c1['session_id']}",
        json={"title": "Q4 KYC Ops SOP", "pinned": True},
        headers=s1["admin"]["headers"],
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "Q4 KYC Ops SOP"
    assert upd.json()["pinned"] is True

    msg_res = client.get(f"/api/admin-ai/history/{c1['session_id']}", headers=s1["admin"]["headers"])
    assert msg_res.status_code == 200
    assert msg_res.json()["title"] == "Q4 KYC Ops SOP"
    assert msg_res.json()["pinned"] is True

    # Owner deletes (archives for retention) -> hidden from history and 404 on fetch
    del_res = client.delete(f"/api/admin-ai/history/{c1['session_id']}", headers=s1["admin"]["headers"])
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
    assert client.get(f"/api/admin-ai/history/{c1['session_id']}", headers=s1["admin"]["headers"]).status_code == 404
    hist_after = client.get("/api/admin-ai/history", headers=s1["admin"]["headers"]).json()
    assert not any(c["session_id"] == c1["session_id"] for c in hist_after["conversations"])
