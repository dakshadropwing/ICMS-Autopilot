"""Admin Agent 1 — Customer Assistant Console: list/detail read access,
tenant isolation, role restriction, escalation-detail recovery from the real
audit log, and search/filter. Pure read layer — no mutation endpoints exist,
consistent with AIConversation having no assignment/status/takeover fields.
"""
import datetime
import json

from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog


def _make_conversation(db, *, tenant_id=1, session_id="sess-1", user_id=None,
                        agent_type="website_assistant", escalation_ticket_id=None,
                        agent_state=None, linked_entity_type=None, linked_entity_id=None):
    conv = AIConversation(
        tenant_id=tenant_id, session_id=session_id, user_id=user_id,
        agent_type=agent_type, escalation_ticket_id=escalation_ticket_id,
        agent_state=agent_state, linked_entity_type=linked_entity_type,
        linked_entity_id=linked_entity_id,
        created_at=datetime.datetime.utcnow(), last_message_at=datetime.datetime.utcnow(),
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    db.add(AIMessage(conversation_id=conv.id, role="user", content="Hi, where's my order?"))
    db.add(AIMessage(conversation_id=conv.id, role="assistant", content="Let me check that for you."))
    db.commit()
    return conv


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.get("/api/admin/ai-conversations")
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_console(client, db, make_user):
    u = make_user(role="customer")
    resp = client.get("/api/admin/ai-conversations", headers=u["headers"])
    assert resp.status_code == 403


def test_staff_can_list_conversations_for_their_tenant(client, db, make_user):
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-list-1")
    _make_conversation(db, tenant_id=1, session_id="sess-list-2")

    resp = client.get("/api/admin/ai-conversations", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    session_ids = {c["session_id"] for c in body}
    assert "sess-list-1" in session_ids
    assert "sess-list-2" in session_ids
    # message_count reflects the real AIMessage rows, not a guess.
    item = next(c for c in body if c["session_id"] == "sess-list-1")
    assert item["message_count"] == 2
    assert item["is_escalated"] is False


def test_cross_tenant_conversations_are_never_visible(client, db, make_user):
    staff = make_user(role="operations")
    other_tenant_conv = _make_conversation(db, tenant_id=999, session_id="sess-other-tenant")

    resp = client.get("/api/admin/ai-conversations", headers=staff["headers"])
    assert resp.status_code == 200
    assert "sess-other-tenant" not in {c["session_id"] for c in resp.json()}

    detail_resp = client.get(f"/api/admin/ai-conversations/{other_tenant_conv.id}", headers=staff["headers"])
    assert detail_resp.status_code == 404, "cross-tenant detail fetch must 404, never leak another tenant's conversation"


def test_escalated_only_filter(client, db, make_user):
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-not-escalated")
    _make_conversation(db, tenant_id=1, session_id="sess-escalated", escalation_ticket_id="ESC-99001")

    resp = client.get("/api/admin/ai-conversations?escalated_only=true", headers=staff["headers"])
    body = resp.json()
    session_ids = {c["session_id"] for c in body}
    assert "sess-escalated" in session_ids
    assert "sess-not-escalated" not in session_ids
    assert next(c for c in body if c["session_id"] == "sess-escalated")["escalation_ticket_id"] == "ESC-99001"


def test_conversation_detail_includes_real_message_history(client, db, make_user):
    staff = make_user(role="operations")
    conv = _make_conversation(db, tenant_id=1, session_id="sess-detail-1")

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["session_id"] == "sess-detail-1"
    assert len(body["messages"]) == 2
    assert body["messages"][0]["role"] == "user"
    assert body["messages"][1]["role"] == "assistant"


def test_escalation_detail_recovered_from_real_audit_log(client, db, make_user):
    """The EscalationTicket object itself is in-memory-only — the audit row
    written by ai_assistant_service at escalation time is the only durable
    source of the full ticket detail. Confirms the console reads that real
    row rather than fabricating escalation detail."""
    staff = make_user(role="operations")
    conv = _make_conversation(db, tenant_id=1, session_id="sess-escalation-detail", escalation_ticket_id="ESC-55001")

    db.add(AuditLog(
        tenant_id=1, action="ai.escalation", entity_type="ai_conversation", entity_id=str(conv.id),
        new_value=json.dumps({
            "ticket_id": "ESC-55001", "severity": "HIGH", "category": "DELIVERY_DELAY",
            "issue_summary": "Customer reports a lost parcel.",
        }),
        reason="Customer reports a lost parcel.",
    ))
    db.commit()

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}", headers=staff["headers"])
    body = resp.json()
    assert body["is_escalated"] is True
    assert body["escalation_detail"]["severity"] == "HIGH"
    assert body["escalation_detail"]["ticket_id"] == "ESC-55001"


def test_no_audit_row_means_no_fabricated_escalation_detail(client, db, make_user):
    """If the process restarted and the in-memory ticket is gone, with no
    audit row either, the console must report None — never invent plausible
    escalation detail to fill the gap."""
    staff = make_user(role="operations")
    conv = _make_conversation(db, tenant_id=1, session_id="sess-no-audit-row", escalation_ticket_id="ESC-00404")

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}", headers=staff["headers"])
    body = resp.json()
    assert body["is_escalated"] is True
    assert body["escalation_detail"] is None


def test_search_matches_session_id_and_customer_email(client, db, make_user):
    staff = make_user(role="operations")
    customer = make_user(role="customer", email="findme@example.com")
    _make_conversation(db, tenant_id=1, session_id="sess-aaaa", user_id=customer["user_id"])
    _make_conversation(db, tenant_id=1, session_id="sess-bbbb")

    by_session = client.get("/api/admin/ai-conversations?search=aaaa", headers=staff["headers"]).json()
    assert {c["session_id"] for c in by_session} == {"sess-aaaa"}

    by_email = client.get("/api/admin/ai-conversations?search=findme", headers=staff["headers"]).json()
    assert any(c["session_id"] == "sess-aaaa" for c in by_email)
    assert all(c["session_id"] != "sess-bbbb" for c in by_email)


def test_other_agent_types_are_not_shown(client, db, make_user):
    """Without an explicit agent_type, the console defaults to the Website
    Customer Assistant — a Lead Qualification Agent conversation must not
    leak into that default view."""
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-website", agent_type="website_assistant")
    _make_conversation(db, tenant_id=1, session_id="sess-lead", agent_type="lead_agent")

    resp = client.get("/api/admin/ai-conversations", headers=staff["headers"])
    session_ids = {c["session_id"] for c in resp.json()}
    assert "sess-website" in session_ids
    assert "sess-lead" not in session_ids


def test_unsupported_agent_type_is_rejected(client, db, make_user):
    """A made-up agent_type must be refused with a real 400 rather than
    silently returning an empty or wrong-looking list for a mode that
    doesn't exist in this console (or, worse, in the backend at all)."""
    staff = make_user(role="operations")

    resp = client.get("/api/admin/ai-conversations?agent_type=not_a_real_agent", headers=staff["headers"])
    assert resp.status_code == 400

    detail_resp = client.get("/api/admin/ai-conversations/1?agent_type=not_a_real_agent", headers=staff["headers"])
    assert detail_resp.status_code == 400


def test_lead_agent_conversations_visible_when_selected(client, db, make_user):
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-website", agent_type="website_assistant")
    _make_conversation(db, tenant_id=1, session_id="sess-lead", agent_type="lead_agent")

    resp = client.get("/api/admin/ai-conversations?agent_type=lead_agent", headers=staff["headers"])
    assert resp.status_code == 200
    session_ids = {c["session_id"] for c in resp.json()}
    assert "sess-lead" in session_ids
    assert "sess-website" not in session_ids


def test_detail_requires_matching_agent_type_query_param(client, db, make_user):
    """A conversation id from one agent type must not be fetchable while the
    console is asking for a different agent_type — prevents agent-switching
    in the UI from ever showing one agent's conversation under another's
    chrome (e.g. CRM lead panel rendered for a Website Assistant thread)."""
    staff = make_user(role="operations")
    conv = _make_conversation(db, tenant_id=1, session_id="sess-lead-only", agent_type="lead_agent")

    wrong_type = client.get(f"/api/admin/ai-conversations/{conv.id}", headers=staff["headers"])  # defaults to website_assistant
    assert wrong_type.status_code == 404

    right_type = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=lead_agent", headers=staff["headers"])
    assert right_type.status_code == 200


def test_lead_agent_detail_includes_linked_lead_and_collected_fields(client, db, make_user):
    staff = make_user(role="operations")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-lead-complete", agent_type="lead_agent",
        agent_state={"full_name": "Jane Doe", "phone": "+911234567890", "company_name": "Acme Exports"},
        linked_entity_type="crm_lead", linked_entity_id=4242,
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=lead_agent", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["linked_entity_type"] == "crm_lead"
    assert body["linked_entity_id"] == 4242
    assert body["collected_fields"]["full_name"] == "Jane Doe"
    assert body["missing_fields"] == []
    # No User row on this conversation — the customer name must fall back to
    # the collected field instead of staying null / "Anonymous visitor".
    assert body["customer_name"] == "Jane Doe"


def test_lead_agent_missing_fields_reflects_real_required_fields(client, db, make_user):
    """full_name and phone are the Lead Qualification agent's own required
    fields (app/ai/agents/lead_agent.py::REQUIRED_FIELDS) — this must read
    that same constant, not a second, driftable copy of the rule."""
    staff = make_user(role="operations")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-lead-incomplete", agent_type="lead_agent",
        agent_state={"full_name": "Partial Visitor"},
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=lead_agent", headers=staff["headers"])
    body = resp.json()
    assert body["missing_fields"] == ["phone"]
    assert body["linked_entity_id"] is None


def test_website_assistant_never_reports_missing_fields(client, db, make_user):
    """website_assistant has no structured required-fields concept — must
    always report [] rather than something borrowed from a different agent."""
    staff = make_user(role="operations")
    conv = _make_conversation(db, tenant_id=1, session_id="sess-plain-assistant")

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}", headers=staff["headers"])
    assert resp.json()["missing_fields"] == []


def test_quotation_agent_conversations_visible_when_selected(client, db, make_user):
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-website", agent_type="website_assistant")
    _make_conversation(db, tenant_id=1, session_id="sess-quote", agent_type="quotation_agent")

    resp = client.get("/api/admin/ai-conversations?agent_type=quotation_agent", headers=staff["headers"])
    assert resp.status_code == 200
    session_ids = {c["session_id"] for c in resp.json()}
    assert "sess-quote" in session_ids
    assert "sess-website" not in session_ids


def test_quotation_agent_detail_includes_linked_quote_and_collected_fields(client, db, make_user):
    """quotation_agent uses customer_name/customer_email keys (matching
    app.schemas.crm.QuotationRequestCreate), not lead_agent's full_name/email
    — the customer-name fallback must handle both conventions."""
    staff = make_user(role="operations")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-quote-complete", agent_type="quotation_agent",
        agent_state={
            "customer_name": "Ravi Traders", "customer_phone": "+911234567890",
            "destination_country": "United States", "actual_weight": 5.0,
        },
        linked_entity_type="crm_quotation", linked_entity_id=777,
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=quotation_agent", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["linked_entity_type"] == "crm_quotation"
    assert body["linked_entity_id"] == 777
    assert body["collected_fields"]["destination_country"] == "United States"
    assert body["missing_fields"] == []
    assert body["customer_name"] == "Ravi Traders"


def test_quotation_agent_missing_fields_reflects_real_required_fields(client, db, make_user):
    """destination_country/actual_weight/customer_name/customer_phone are the
    Sales & Quotation agent's own required fields
    (app/ai/agents/quotation_agent.py::REQUIRED_FIELDS) — read from that
    constant directly, never a second, driftable copy of the rule."""
    staff = make_user(role="operations")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-quote-incomplete", agent_type="quotation_agent",
        agent_state={"customer_name": "Partial Shipper"},
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=quotation_agent", headers=staff["headers"])
    body = resp.json()
    assert set(body["missing_fields"]) == {"customer_phone", "destination_country", "actual_weight"}
    assert body["linked_entity_id"] is None


def test_customer_support_agent_conversations_visible_when_selected(client, db, make_user):
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-website", agent_type="website_assistant")
    _make_conversation(db, tenant_id=1, session_id="sess-support", agent_type="customer_support_agent")

    resp = client.get("/api/admin/ai-conversations?agent_type=customer_support_agent", headers=staff["headers"])
    assert resp.status_code == 200
    session_ids = {c["session_id"] for c in resp.json()}
    assert "sess-support" in session_ids
    assert "sess-website" not in session_ids


def test_customer_support_agent_unwraps_nested_collected_fields(client, db, make_user):
    """customer_support_agent stores collected contact fields NESTED under
    agent_state["collected"], alongside sibling keys (last_reference,
    active_ticket_number) that are its own session bookkeeping, not visitor-
    provided details (see app/services/ai_support_service.py). The console
    must unwrap this, not show last_reference/active_ticket_number as if
    they were collected fields, and the customer-name fallback must reach
    into the nested shape too."""
    staff = make_user(role="operations")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-support-nested", agent_type="customer_support_agent",
        agent_state={
            "collected": {"customer_name": "Deepa Nair", "customer_email": "deepa@example.com"},
            "last_reference": "AWB123456",
            "active_ticket_number": "TKT-ABC123",
        },
        linked_entity_type="support_ticket", linked_entity_id=55,
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=customer_support_agent", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["linked_entity_type"] == "support_ticket"
    assert body["linked_entity_id"] == 55
    assert body["collected_fields"] == {"customer_name": "Deepa Nair", "customer_email": "deepa@example.com"}
    assert "last_reference" not in body["collected_fields"]
    assert "active_ticket_number" not in body["collected_fields"]
    assert body["customer_name"] == "Deepa Nair"
    # No fixed required-fields concept for this agent (the fields it needs
    # vary by intent — tracking vs payment vs ticket filing — not a single
    # list), so missing_fields is always [] here, never a guessed value.
    assert body["missing_fields"] == []


def test_customer_support_agent_pure_lookup_conversation_has_no_linked_ticket(client, db, make_user):
    """A tracking or payment-status lookup never files a ticket — confirms
    the console doesn't assume every support conversation has one (the
    discovery question this task explicitly asks not to assume away)."""
    staff = make_user(role="operations")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-support-lookup-only", agent_type="customer_support_agent",
        agent_state={"collected": {}, "last_reference": "AWB999999", "active_ticket_number": None},
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=customer_support_agent", headers=staff["headers"])
    body = resp.json()
    assert body["linked_entity_id"] is None
    assert body["linked_entity_type"] is None


def test_operations_agent_conversations_visible_when_selected(client, db, make_user):
    staff = make_user(role="operations")
    _make_conversation(db, tenant_id=1, session_id="sess-website", agent_type="website_assistant")
    _make_conversation(db, tenant_id=1, session_id="sess-ops", agent_type="operations_agent")

    resp = client.get("/api/admin/ai-conversations?agent_type=operations_agent", headers=staff["headers"])
    assert resp.status_code == 200
    session_ids = {c["session_id"] for c in resp.json()}
    assert "sess-ops" in session_ids
    assert "sess-website" not in session_ids


def test_operations_agent_never_sets_linked_entity_and_shows_flat_reference(client, db, make_user):
    """operations_agent never sets linked_entity_type/id (see
    app/services/ai_operations_service.py — only a free-text last_reference
    in agent_state, never a real FK) — the console must not pretend it has
    one, and must surface the flat (not nested) last_reference as a
    collected field rather than dropping it."""
    staff = make_user(role="operations")
    ops_staffer = make_user(role="operations", email="rider-ops@example.com")
    conv = _make_conversation(
        db, tenant_id=1, session_id="sess-ops-reference", agent_type="operations_agent",
        user_id=ops_staffer["user_id"],
        agent_state={"last_reference": "BK-20261009-0007"},
    )

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}?agent_type=operations_agent", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["linked_entity_type"] is None
    assert body["linked_entity_id"] is None
    assert body["collected_fields"] == {"last_reference": "BK-20261009-0007"}
    assert body["missing_fields"] == []
    # This agent is never anonymous — the "customer_name" shown is really
    # the staff member who had the conversation, straight from conv.user,
    # never a guess from agent_state. (make_user always registers "Test
    # User" as full_name — asserting the real literal, not re-deriving it.)
    assert body["customer_name"] == "Test User"


def test_operations_agent_requires_staff_role_same_as_every_other_mode(client, db, make_user):
    """This console's own STAFF_ROLES gate is unchanged for Operations &
    Shipment — a customer must still be rejected, same as every other
    agent_type (the agent's OWN, narrower OPS_ROLES check is a separate,
    already-enforced authorization on POST /api/ai/operations/request
    itself, not something this read-only list/detail route re-derives)."""
    customer = make_user(role="customer")
    resp = client.get("/api/admin/ai-conversations?agent_type=operations_agent", headers=customer["headers"])
    assert resp.status_code == 403
