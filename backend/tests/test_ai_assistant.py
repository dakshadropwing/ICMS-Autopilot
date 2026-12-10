"""Website Customer Assistant (Agent 1) — import safety, persistence,
tenant isolation, audit trail, and the provider-failure path.

`LLM_PROVIDER` is forced to "mock" for this whole file: that is the
deliberate, explicit dev/test configuration documented in
app/ai/llm_client.py, not the silent fallback-on-exception behavior that was
removed from there. Using it here keeps the suite deterministic and off the
network, exactly like PAYMENT_MOCK_MODE is already used for Razorpay in the
rest of this test suite.
"""
import pytest

from app.ai.config import ai_settings
from app.ai.llm_client import LLMProviderError, llm_client
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog


@pytest.fixture(autouse=True)
def _mock_provider():
    original = llm_client.provider
    llm_client.provider = "mock"
    yield
    llm_client.provider = original


def test_app_ai_package_imports_cleanly():
    """Regression guard: app/ai/__init__.py used to eagerly import automation,
    which needed app/schemas/ai.py — a module that didn't exist, so the whole
    package (including this agent) failed on first import."""
    import app.ai.agents.website_assistant  # noqa: F401
    import app.ai  # noqa: F401


def test_anonymous_chat_succeeds_and_persists(client, db):
    resp = client.post("/api/ai/assistant/chat", json={"message": "Hi, what services do you offer?"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["session_id"]
    assert body["response"]

    conv = db.query(AIConversation).filter(AIConversation.session_id == body["session_id"]).first()
    assert conv is not None
    assert conv.user_id is None  # anonymous
    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).order_by(AIMessage.id).all()
    assert [m.role for m in msgs] == ["user", "assistant"]
    assert msgs[0].content == "Hi, what services do you offer?"


def test_conversation_persists_across_turns(client, db):
    r1 = client.post("/api/ai/assistant/chat", json={"message": "hello"})
    session_id = r1.json()["session_id"]

    r2 = client.post("/api/ai/assistant/chat", json={"message": "and what about customs?", "session_id": session_id})
    assert r2.status_code == 200
    assert r2.json()["session_id"] == session_id

    conv = db.query(AIConversation).filter(AIConversation.session_id == session_id).first()
    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).order_by(AIMessage.id).all()
    # 2 turns * (user + assistant) = 4 messages, not a fresh/overwritten conversation.
    assert len(msgs) == 4


def test_authenticated_chat_is_linked_to_the_user(client, db, make_user):
    auth = make_user()
    resp = client.post(
        "/api/ai/assistant/chat",
        json={"message": "hi"},
        headers=auth["headers"],
    )
    assert resp.status_code == 200
    conv = db.query(AIConversation).filter(AIConversation.session_id == resp.json()["session_id"]).first()
    assert conv.user_id == auth["user_id"]


def test_anonymous_session_is_promoted_once_visitor_logs_in(client, db, make_user):
    """A visitor who starts chatting anonymously and then logs in — same
    browser tab, same session_id — should have the rest of that same
    conversation attributed to their real account, not stay "Anonymous"
    forever. One-way only: never un-attribute an already-linked conversation."""
    anon_resp = client.post("/api/ai/assistant/chat", json={"message": "hi there"})
    session_id = anon_resp.json()["session_id"]
    conv = db.query(AIConversation).filter(AIConversation.session_id == session_id).first()
    assert conv.user_id is None

    auth = make_user()
    client.post(
        "/api/ai/assistant/chat",
        json={"message": "what are your rates to the US?", "session_id": session_id},
        headers=auth["headers"],
    )
    db.refresh(conv)
    assert conv.user_id == auth["user_id"]

    # A further message from a DIFFERENT authenticated user reusing the same
    # session_id must never reassign an already-attributed conversation.
    other_auth = make_user()
    client.post(
        "/api/ai/assistant/chat",
        json={"message": "hello again", "session_id": session_id},
        headers=other_auth["headers"],
    )
    db.refresh(conv)
    assert conv.user_id == auth["user_id"], "an already-attributed conversation must never be reassigned to a different user"


def test_tool_execution_is_audited(client, db):
    resp = client.post(
        "/api/ai/assistant/chat",
        json={"message": "what is the volumetric weight formula?"},
    )
    assert resp.status_code == 200
    body = resp.json()
    if body["tool_results"]:
        tool_name = body["tool_results"][0]["tool_name"]
        audit_row = (
            db.query(AuditLog)
            .filter(AuditLog.action == "ai.tool_execution", AuditLog.entity_id == tool_name)
            .first()
        )
        assert audit_row is not None


def test_two_tenants_with_the_same_session_id_do_not_share_history(client, db):
    """A session_id is only ever meant to identify one visitor's conversation
    with one tenant. Before this test existed, the conversation lookup didn't
    filter by tenant_id at all, so a reused/guessed session_id would silently
    continue a *different* tenant's conversation."""
    shared_session = "shared-session-for-isolation-test"

    r1 = client.post(
        "/api/ai/assistant/chat",
        json={"message": "tenant one message", "session_id": shared_session},
        headers={"X-Tenant-ID": "1"},
    )
    assert r1.status_code == 200

    convs = db.query(AIConversation).filter(AIConversation.session_id == shared_session).all()
    # Exactly one conversation exists so far, scoped to whatever tenant_id
    # this (unauthenticated, dev-fallback) request resolved to.
    assert len(convs) == 1
    first_tenant_id = convs[0].tenant_id

    # A different, explicit tenant_id can't be forced by an anonymous caller
    # (only superadmin can override X-Tenant-ID — see app/core/tenant.py), so
    # the realistic cross-tenant scenario is two *different* resolved domains.
    # We assert the structural guarantee directly instead: the lookup query
    # must include tenant_id, so a manufactured second row under a different
    # tenant is never returned for the same session_id.
    other = AIConversation(
        tenant_id=(first_tenant_id or 0) + 999,
        session_id=shared_session,
        agent_type="website_assistant",
    )
    db.add(other)
    db.commit()

    from app.services.ai_assistant_service import _get_or_create_conversation
    found = _get_or_create_conversation(db, shared_session, first_tenant_id, None)
    assert found.tenant_id == first_tenant_id, "must not cross into the other tenant's row with the same session_id"


def test_provider_failure_is_an_explicit_error_not_a_fabrication(client, db):
    """The old behavior silently substituted hardcoded mock text for any
    provider exception. Now it must raise LLMProviderError, and the service
    layer must turn that into an explicit 'unavailable' status — never
    content indistinguishable from a real answer, and never a persisted
    assistant turn for the failed call.

    No async test runner (pytest-asyncio/anyio) is set up in this project —
    see requirements.txt — so this drives the coroutine with asyncio.run()
    from a plain test function rather than adding that dependency for one test.
    """
    import asyncio
    from app.services import ai_assistant_service

    original_generate = llm_client.generate_response

    async def _boom(*args, **kwargs):
        raise LLMProviderError("mock", "simulated upstream failure")

    llm_client.generate_response = _boom
    try:
        result = asyncio.run(ai_assistant_service.handle_chat_message(
            db, message="this will fail", session_id=None, tenant_id=1, user=None,
        ))
    finally:
        llm_client.generate_response = original_generate

    assert result.status == "unavailable"
    assert "mock-uniex-ai" not in result.response

    conv = db.query(AIConversation).filter(AIConversation.session_id == result.session_id).first()
    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).all()
    assert all(m.role != "assistant" for m in msgs)

    audit_row = db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first()
    assert audit_row is not None
