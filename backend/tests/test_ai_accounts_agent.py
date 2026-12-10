"""Accounts Agent — real invoice/payment retrieval, tenant isolation, role
rejection, overdue aging calculation, invalid input, missing-ledger-data
handling, audit events, provider failures, and the honest refusal to ever
claim general-ledger/double-entry reconciliation.

Also re-confirms, as this task's explicit prerequisite, that the invoice
value-cap and draft-PDF safeguards (repaired earlier in this codebase's
history) are still enforced through the real HTTP API before any financial
action is allowed through this agent.
"""
import datetime
import json
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.audit_log import AuditLog
from app.models.ai_conversation import AIConversation
from app.models.shipment import Shipment
from app.models.user import User


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {"intent": "unclear", "customer_reference": None, "reference": None, "follow_up_question": None}
    base.update(overrides)
    return json.dumps(base)


def _create_sample_shipment(db, customer_id: int):
    # Deliberately NOT "John Smith" (the default receiver name used
    # throughout test_ai_booking_agent.py's own fixtures) — this test file
    # sorts alphabetically before that one in a full-suite run, and a shared
    # default name would leave this file's shipments polluting that file's
    # own `count() == 0 for that name` assertions.
    uniq = uuid.uuid4().hex[:8]
    s = Shipment(
        tenant_id=1, booking_number=f"BK-INV-{uniq}", customer_id=customer_id,
        sender_name="Jebakumar Paulraj", sender_phone="+91 9944784251",
        sender_address="12/4 Gandhi Street, T Nagar", sender_city="Chennai",
        sender_state="Tamil Nadu", sender_pincode="600017",
        receiver_name="Accounts Agent Test Receiver", receiver_phone="+1 415 555 0199",
        receiver_address="742 Evergreen Terrace", receiver_city="Springfield",
        receiver_state="OR", receiver_pincode="97477", receiver_country="United States",
        actual_weight=2.5, chargeable_weight=3.0, category="Cotton Garments",
        declared_value=2400.0, base_price=3500.0, total_price=4130.0,
        status="weight_verified", awb_number=f"AWB-INV-{uniq}", invoice_number=f"INV-BK-INV-{uniq}",
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _staff_headers(make_user, role="finance"):
    u = make_user(role=role)
    return u["headers"], u["user_id"]


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/accounts/message", json={"message": "summary for customer 1"})
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_accounts_agent(client, db, make_user):
    u = make_user(role="customer")
    resp = client.post("/api/ai/accounts/message", json={"message": "summary"}, headers=u["headers"])
    assert resp.status_code == 403


def test_account_summary_real_retrieval(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    customer = make_user(role="customer", email=f"acct-{uuid.uuid4().hex[:8]}@uniex.in")

    s1 = Shipment(
        tenant_id=1, booking_number=f"BK-ACC-{uuid.uuid4().hex[:8]}", customer_id=customer["user_id"],
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="GB", actual_weight=1.0,
        total_price=1000.0, status="delivered", payment_status="paid",
    )
    s2 = Shipment(
        tenant_id=1, booking_number=f"BK-ACC-{uuid.uuid4().hex[:8]}", customer_id=customer["user_id"],
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="GB", actual_weight=1.0,
        total_price=500.0, status="in_transit", payment_status="pending",
    )
    db.add(s1); db.add(s2); db.commit()

    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference=customer["email"]))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": f"summary for {customer['email']}"}, headers=staff_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["total_billed"] == 1500.0
    assert body["total_outstanding"] == 500.0
    assert body["is_general_ledger"] is False
    assert "ledger" in body["reply"].lower()


def test_tenant_isolation_on_account_summary(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    other_tenant_email = f"acct-other-tenant-{uuid.uuid4().hex[:8]}@uniex.in"
    other_customer = User(
        email=other_tenant_email, hashed_password="x", role="customer", tenant_id=2,
        full_name="Other Tenant Customer", is_active=True, is_verified=True, phone="9000000000",
    )
    db.add(other_customer)
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference=other_tenant_email))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": f"summary for {other_tenant_email}"}, headers=staff_headers,
    )
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert body.get("total_billed") is None


def test_overdue_aging_calculation(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    customer = make_user(role="customer", email=f"acct-aging-{uuid.uuid4().hex[:8]}@uniex.in")

    old_shipment = Shipment(
        tenant_id=1, booking_number=f"BK-AGE-{uuid.uuid4().hex[:8]}", customer_id=customer["user_id"],
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="GB", actual_weight=1.0,
        total_price=2000.0, status="in_transit", payment_status="pending",
        created_at=datetime.datetime.utcnow() - datetime.timedelta(days=20),
    )
    db.add(old_shipment)
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference=customer["email"]))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": f"summary for {customer['email']}"}, headers=staff_headers,
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert body["total_outstanding"] == 2000.0
    # 20 days overdue -> the real "16-30_days" bucket, never a 0-7-day guess.
    assert "16-30 days" in body["reply"] or "16-30" in body["reply"]


def test_invalid_customer_reference_reports_honestly(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference="no-such-customer@nowhere.com"))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": "summary for no-such-customer@nowhere.com"}, headers=staff_headers,
    )
    body = resp.json()
    assert body["status"] == "invalid_input"


def test_missing_ledger_data_reports_honestly(client, db, monkeypatch, make_user):
    """A real customer with zero shipments — must honestly report nothing
    found, never fabricate a zero-everything summary."""
    staff_headers, _ = _staff_headers(make_user)
    customer = make_user(role="customer", email=f"acct-empty-{uuid.uuid4().hex[:8]}@uniex.in")

    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference=customer["email"]))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": f"summary for {customer['email']}"}, headers=staff_headers,
    )
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert "no shipment" in body["reply"].lower()


def test_invoice_status_lookup_real_data(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    customer = make_user(role="customer")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # No invoice row exists yet for this shipment (never auto-created by a
    # read-only agent tool).
    _mock_llm(monkeypatch, _extraction_json(intent="invoice_status", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": f"invoice status for {shipment.booking_number}"},
        headers=staff_headers,
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert "no performa invoice yet" in body["reply"].lower()

    # Now create one via the real admin endpoint (auto-initializes a draft)
    # and confirm the agent reports its real, current state.
    client.get(f"/api/admin/invoices/{shipment.id}", headers=staff_headers)
    _mock_llm(monkeypatch, _extraction_json(intent="invoice_status", reference=shipment.booking_number))
    resp2 = client.post(
        "/api/ai/accounts/message", json={"message": f"invoice status for {shipment.booking_number}"},
        headers=staff_headers,
    )
    body2 = resp2.json()
    assert body2["status"] == "ok"
    assert body2["invoice_status"] == "draft"


def test_ledger_reconciliation_request_is_honestly_refused(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, _extraction_json(intent="ledger_reconciliation_request"))
    resp = client.post(
        "/api/ai/accounts/message", json={"message": "give me a full double-entry ledger reconciliation"},
        headers=staff_headers,
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert "no general ledger" in body["reply"].lower() or "no such system" in body["reply"].lower() or "double-entry" in body["reply"].lower()
    assert body["is_general_ledger"] is False


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/accounts/message", json={"message": "summary please"}, headers=staff_headers)
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, "not json, the model misbehaved")
    resp = client.post("/api/ai/accounts/message", json={"message": "help"}, headers=staff_headers)
    body = resp.json()
    assert body["status"] == "invalid_input"


def test_audit_event_recorded_on_account_summary_view(client, db, monkeypatch, make_user):
    staff_headers, staff_id = _staff_headers(make_user)
    customer = make_user(role="customer", email=f"acct-audit-{uuid.uuid4().hex[:8]}@uniex.in")
    db.add(Shipment(
        tenant_id=1, booking_number=f"BK-AUD-{uuid.uuid4().hex[:8]}", customer_id=customer["user_id"],
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="GB", actual_weight=1.0,
        total_price=300.0, status="delivered", payment_status="paid",
    ))
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference=customer["email"]))
    client.post(
        "/api/ai/accounts/message", json={"message": f"summary for {customer['email']}"}, headers=staff_headers,
    )
    audit_row = (
        db.query(AuditLog)
        .filter(AuditLog.action == "ai.accounts_summary_viewed", AuditLog.actor_id == staff_id)
        .order_by(AuditLog.id.desc())
        .first()
    )
    assert audit_row is not None


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_accounts_service

    staff_a = make_user(role="finance", email="accounts-tenant-a@uniex.in")
    staff_b = make_user(role="finance", email="accounts-tenant-b@uniex.in")
    staff_a_row = db.query(User).filter(User.id == staff_a["user_id"]).first()
    staff_b_row = db.query(User).filter(User.id == staff_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(intent="account_summary", customer_reference="nobody@nowhere.com"))
    session_id = "shared-session-accounts-tenant-test"

    asyncio.run(ai_accounts_service.handle_accounts_request(
        db, message="summary", session_id=session_id, tenant_id=1, user=staff_a_row,
    ))
    asyncio.run(ai_accounts_service.handle_accounts_request(
        db, message="summary", session_id=session_id, tenant_id=2, user=staff_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "accounts_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}


# ---------------------------------------------------------------------------
# Prerequisite regression: invoice value-cap and draft-PDF safeguards must
# still be repaired and enforced through the real HTTP API before this
# agent's financial-reporting actions are considered safe to enable.
# ---------------------------------------------------------------------------

def test_prerequisite_draft_pdf_still_blocked(client, db, make_user):
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    resp = client.get(f"/api/admin/invoices/{shipment.id}/pdf", headers=ops_user["headers"])
    assert resp.status_code == 403, resp.text
    assert "must be confirmed before download" in resp.json()["detail"]


def test_prerequisite_invoice_value_cap_still_enforced(client, db, make_user):
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    over_cap_rows = [
        {"id": "r1", "description": "GOLD JEWELLERY", "hsn_code": "71131900", "qty": 1.0, "unit_value": 30000.0},
    ]
    resp = client.patch(
        f"/api/admin/invoices/{shipment.id}", json={"goods_rows": over_cap_rows}, headers=ops_user["headers"],
    )
    assert resp.status_code == 422, resp.text
