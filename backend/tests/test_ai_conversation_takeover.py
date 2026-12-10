"""Website Customer Assistant — real, persisted human takeover.

Covers: concurrent claims, tenant isolation, unauthorized takeover, AI/human
responder switching, process restart, stale assignments, escalation
persistence, and assignment history. test_ai_assistant.py /
test_ai_conversations_admin.py cover the existing regression surface
unchanged by this feature.
"""
import datetime
import uuid

import pytest

from app.ai.llm_client import llm_client
from app.models.ai_conversation import AIConversation, AIConversationAssignmentEvent, AIMessage
from app.models.audit_log import AuditLog
from app.models.tenant import Tenant
from app.models.user import User
from app.services import ai_conversation_takeover_service as takeover
from app.services.ai_conversation_takeover_service import TakeoverError


@pytest.fixture(autouse=True)
def _mock_provider():
    original = llm_client.provider
    llm_client.provider = "mock"
    yield
    llm_client.provider = original


def _tenant(db):
    tenant_id = uuid.uuid4().int % 100000 + 700000
    db.add(Tenant(id=tenant_id, company_name="Takeover Co", slug=f"takeover-{tenant_id}", status="active", is_active=True))
    db.commit()
    return tenant_id


def _tenant_headers(tenant_id: int) -> dict:
    """The public chat endpoint resolves tenant from domain/slug, never a
    raw numeric id (see app.core.deps.resolve_tenant_from_request) — an
    anonymous request with no header at all would silently resolve to
    settings.DEFAULT_TENANT_ID instead of this test's own tenant, creating
    (and asserting against) an unrelated conversation row that merely
    happens to share a session_id string. X-Tenant-Slug is the real,
    DB-validated way a client selects a tenant for this endpoint."""
    return {"X-Tenant-Slug": f"takeover-{tenant_id}"}


def _staff(db, make_user, role, tenant_id):
    u = make_user(role=role)
    row = db.query(User).filter(User.id == u["user_id"]).first()
    row.tenant_id = tenant_id
    db.commit()
    return u


def _conversation(db, tenant_id, *, agent_type="website_assistant", responder_status="ai", escalated=False):
    conv = AIConversation(
        tenant_id=tenant_id, session_id=uuid.uuid4().hex, agent_type=agent_type,
        responder_status=responder_status,
        escalation_ticket_id=f"ESC-{uuid.uuid4().hex[:5]}" if escalated else None,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


# ---------------------------------------------------------------------------
# Unauthorized takeover / tenant isolation
# ---------------------------------------------------------------------------

def test_customer_cannot_claim(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    customer = make_user(role="customer")

    resp = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=customer["headers"])
    assert resp.status_code == 403


def test_unauthenticated_cannot_claim(client, db):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    resp = client.post(f"/api/admin/ai-conversations/{conv.id}/claim")
    assert resp.status_code in (401, 403)


def test_cross_tenant_claim_is_404(client, db, make_user):
    tenant_a = _tenant(db)
    tenant_b = _tenant(db)
    conv_b = _conversation(db, tenant_b, responder_status="pending_human", escalated=True)
    staff_a = _staff(db, make_user, "operations", tenant_a)

    resp = client.post(f"/api/admin/ai-conversations/{conv_b.id}/claim", headers=staff_a["headers"])
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Claim — concurrency, idempotency, scoping
# ---------------------------------------------------------------------------

def test_claim_succeeds_and_persists_state(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff = _staff(db, make_user, "operations", tenant_id)

    resp = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["responder_status"] == "human"
    assert body["assigned_to_id"] == staff["user_id"]

    db.refresh(conv)
    assert conv.responder_status == "human"
    assert conv.assigned_to_id == staff["user_id"]
    assert conv.assigned_at is not None


def test_second_staff_member_cannot_claim_already_claimed_conversation(client, db, make_user):
    """The concurrency guarantee: once claimed, a second claimant is rejected
    with a real conflict, never silently overwriting the first."""
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff_1 = _staff(db, make_user, "operations", tenant_id)
    staff_2 = _staff(db, make_user, "crm", tenant_id)

    first = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff_1["headers"])
    assert first.status_code == 200

    second = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff_2["headers"])
    assert second.status_code == 409

    db.refresh(conv)
    assert conv.assigned_to_id == staff_1["user_id"]  # unchanged by the losing attempt


def test_reclaiming_your_own_conversation_is_idempotent(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff = _staff(db, make_user, "operations", tenant_id)

    first = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])
    assert first.status_code == 200
    second = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])
    assert second.status_code == 200

    events = db.query(AIConversationAssignmentEvent).filter(AIConversationAssignmentEvent.conversation_id == conv.id).all()
    assert len(events) == 1  # the idempotent re-claim writes no second event


def test_claim_scoped_to_website_assistant_only(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, agent_type="lead_agent", responder_status="ai")
    staff = _staff(db, make_user, "operations", tenant_id)

    resp = client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])
    assert resp.status_code == 400


# ---------------------------------------------------------------------------
# Transfer
# ---------------------------------------------------------------------------

def test_transfer_requires_current_assignee_or_admin(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    bystander = _staff(db, make_user, "crm", tenant_id)
    target = _staff(db, make_user, "marketing", tenant_id)

    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])

    denied = client.post(
        f"/api/admin/ai-conversations/{conv.id}/transfer", json={"to_user_id": target["user_id"]}, headers=bystander["headers"],
    )
    assert denied.status_code == 403

    allowed = client.post(
        f"/api/admin/ai-conversations/{conv.id}/transfer", json={"to_user_id": target["user_id"]}, headers=owner["headers"],
    )
    assert allowed.status_code == 200
    assert allowed.json()["assigned_to_id"] == target["user_id"]


def test_admin_can_transfer_someone_elses_conversation(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    admin = _staff(db, make_user, "admin", tenant_id)
    target = _staff(db, make_user, "marketing", tenant_id)

    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])
    resp = client.post(
        f"/api/admin/ai-conversations/{conv.id}/transfer", json={"to_user_id": target["user_id"]}, headers=admin["headers"],
    )
    assert resp.status_code == 200


def test_transfer_to_ineligible_user_rejected(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    ineligible = _staff(db, make_user, "driver", tenant_id)

    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])
    resp = client.post(
        f"/api/admin/ai-conversations/{conv.id}/transfer", json={"to_user_id": ineligible["user_id"]}, headers=owner["headers"],
    )
    assert resp.status_code == 400


def test_transfer_requires_conversation_already_claimed(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="ai")
    staff = _staff(db, make_user, "operations", tenant_id)
    target = _staff(db, make_user, "crm", tenant_id)

    resp = client.post(
        f"/api/admin/ai-conversations/{conv.id}/transfer", json={"to_user_id": target["user_id"]}, headers=staff["headers"],
    )
    assert resp.status_code == 409


# ---------------------------------------------------------------------------
# Release
# ---------------------------------------------------------------------------

def test_release_to_ai_and_to_queue(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff = _staff(db, make_user, "operations", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])

    resp = client.post(
        f"/api/admin/ai-conversations/{conv.id}/release", json={"target": "ai"}, headers=staff["headers"],
    )
    assert resp.status_code == 200
    assert resp.json()["responder_status"] == "ai"
    assert resp.json()["assigned_to_id"] is None

    # Claim and release to queue instead.
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])
    resp2 = client.post(
        f"/api/admin/ai-conversations/{conv.id}/release", json={"target": "queue"}, headers=staff["headers"],
    )
    assert resp2.status_code == 200
    assert resp2.json()["responder_status"] == "pending_human"


def test_bystander_cannot_release(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    bystander = _staff(db, make_user, "crm", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])

    resp = client.post(
        f"/api/admin/ai-conversations/{conv.id}/release", json={"target": "ai"}, headers=bystander["headers"],
    )
    assert resp.status_code == 403


# ---------------------------------------------------------------------------
# AI/human responder switching — the actual chat guard
# ---------------------------------------------------------------------------

def test_ai_never_replies_while_pending_human(client, db):
    resp1 = client.post("/api/ai/assistant/chat", json={"message": "I want to talk to a human agent please"})
    assert resp1.status_code == 200
    body1 = resp1.json()
    assert body1["status"] == "escalated"
    session_id = body1["session_id"]

    conv = db.query(AIConversation).filter(AIConversation.session_id == session_id).first()
    assert conv.responder_status == "pending_human"

    resp2 = client.post("/api/ai/assistant/chat", json={"message": "hello? anyone there?", "session_id": session_id})
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert body2["status"] == "pending_human"
    assert "team member" in body2["response"].lower() or "queue" in body2["response"].lower()

    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).order_by(AIMessage.id).all()
    # Real user message persisted, but NO new assistant-generated reply for it.
    assert msgs[-1].role == "user"
    assert msgs[-1].content == "hello? anyone there?"


def test_ai_never_replies_while_human_assigned(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="human")
    staff = _staff(db, make_user, "operations", tenant_id)
    db_row = db.query(AIConversation).filter(AIConversation.id == conv.id).first()
    db_row.assigned_to_id = staff["user_id"]
    db.commit()

    resp = client.post(
        "/api/ai/assistant/chat", json={"message": "are you there?", "session_id": conv.session_id},
        headers=_tenant_headers(tenant_id),
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "human_assigned"


def test_release_to_ai_resumes_real_ai_responses(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff = _staff(db, make_user, "operations", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])
    client.post(f"/api/admin/ai-conversations/{conv.id}/release", json={"target": "ai"}, headers=staff["headers"])

    resp = client.post(
        "/api/ai/assistant/chat", json={"message": "what are your rates to the UK?", "session_id": conv.session_id},
        headers=_tenant_headers(tenant_id),
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"  # a real AI turn again, not a canned queue message


# ---------------------------------------------------------------------------
# Staff reply
# ---------------------------------------------------------------------------

def test_only_current_assignee_can_reply_as_staff(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    bystander = _staff(db, make_user, "crm", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])

    denied = client.post(
        f"/api/admin/ai-conversations/{conv.id}/reply", json={"message": "Hi, this is support."}, headers=bystander["headers"],
    )
    assert denied.status_code == 403

    allowed = client.post(
        f"/api/admin/ai-conversations/{conv.id}/reply", json={"message": "Hi, this is support."}, headers=owner["headers"],
    )
    assert allowed.status_code == 200

    msg = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id, AIMessage.role == "staff").first()
    assert msg is not None
    assert msg.author_user_id == owner["user_id"]
    assert msg.content == "Hi, this is support."


def test_admin_cannot_reply_on_behalf_of_another_assignee(client, db, make_user):
    """Deliberately stricter than transfer/release: no admin override for
    posting as a staff member you are not."""
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    admin = _staff(db, make_user, "admin", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])

    resp = client.post(
        f"/api/admin/ai-conversations/{conv.id}/reply", json={"message": "hi"}, headers=admin["headers"],
    )
    assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Process restart / fresh session durability
# ---------------------------------------------------------------------------

def test_claim_persists_across_a_fresh_db_session(client, db, make_user):
    from app.database import SessionLocal

    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff = _staff(db, make_user, "operations", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])

    fresh = SessionLocal()
    try:
        reloaded = fresh.query(AIConversation).filter(AIConversation.id == conv.id).first()
        assert reloaded.responder_status == "human"
        assert reloaded.assigned_to_id == staff["user_id"]
    finally:
        fresh.close()


# ---------------------------------------------------------------------------
# Stale assignment reclaim
# ---------------------------------------------------------------------------

def test_stale_assignment_is_reclaimed(db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="human")
    staff = _staff(db, make_user, "operations", tenant_id)
    conv.assigned_to_id = staff["user_id"]
    conv.assigned_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=60)
    conv.last_message_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=45)
    db.commit()

    result = takeover.reclaim_stale_assignments(db, stale_after_minutes=30)
    assert conv.id in result["reclaimed_ids"]

    db.refresh(conv)
    assert conv.responder_status == "pending_human"
    assert conv.assigned_to_id is None

    event = db.query(AIConversationAssignmentEvent).filter(
        AIConversationAssignmentEvent.conversation_id == conv.id,
        AIConversationAssignmentEvent.event_type == "auto_reclaimed_stale",
    ).first()
    assert event is not None
    assert event.actor_id is None  # system-initiated, not a staff action


def test_recently_active_assignment_is_not_reclaimed(db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="human")
    staff = _staff(db, make_user, "operations", tenant_id)
    conv.assigned_to_id = staff["user_id"]
    conv.assigned_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=60)
    conv.last_message_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=5)
    db.commit()

    result = takeover.reclaim_stale_assignments(db, stale_after_minutes=30)
    assert conv.id not in result["reclaimed_ids"]
    db.refresh(conv)
    assert conv.responder_status == "human"


def test_scheduler_job_runs_the_real_reclaim_function(db, make_user, monkeypatch):
    import app.core.scheduler as scheduler_module

    called = {}

    def _fake_reclaim(db_arg, **kwargs):
        called["ran"] = True
        return {"reclaimed_count": 0, "reclaimed_ids": []}

    monkeypatch.setattr("app.services.ai_conversation_takeover_service.reclaim_stale_assignments", _fake_reclaim)
    scheduler_module._run_stale_conversation_reclaim()
    assert called.get("ran") is True


# ---------------------------------------------------------------------------
# Escalation persistence unaffected
# ---------------------------------------------------------------------------

def test_escalation_ticket_and_audit_still_recorded(client, db):
    resp = client.post("/api/ai/assistant/chat", json={"message": "I am furious, this is a scam, I want a supervisor"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "escalated"
    assert body["escalation_ticket_id"]

    conv = db.query(AIConversation).filter(AIConversation.session_id == body["session_id"]).first()
    assert conv.escalation_ticket_id == body["escalation_ticket_id"]
    assert conv.responder_status == "pending_human"

    audit_row = db.query(AuditLog).filter(
        AuditLog.action == "ai.escalation", AuditLog.entity_id == str(conv.id),
    ).first()
    assert audit_row is not None


# ---------------------------------------------------------------------------
# Assignment history
# ---------------------------------------------------------------------------

def test_assignment_history_records_full_lifecycle(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    owner = _staff(db, make_user, "operations", tenant_id)
    target = _staff(db, make_user, "crm", tenant_id)

    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=owner["headers"])
    client.post(f"/api/admin/ai-conversations/{conv.id}/transfer", json={"to_user_id": target["user_id"]}, headers=owner["headers"])
    client.post(f"/api/admin/ai-conversations/{conv.id}/release", json={"target": "ai"}, headers=target["headers"])

    resp = client.get(f"/api/admin/ai-conversations/{conv.id}/assignment-history", headers=owner["headers"])
    assert resp.status_code == 200
    events = resp.json()
    assert [e["event_type"] for e in events] == ["claimed", "transferred", "released_to_ai"]


# ---------------------------------------------------------------------------
# Admin console response shape
# ---------------------------------------------------------------------------

def test_console_list_and_detail_expose_responder_fields(client, db, make_user):
    tenant_id = _tenant(db)
    conv = _conversation(db, tenant_id, responder_status="pending_human", escalated=True)
    staff = _staff(db, make_user, "operations", tenant_id)
    client.post(f"/api/admin/ai-conversations/{conv.id}/claim", headers=staff["headers"])

    listing = client.get(
        "/api/admin/ai-conversations", params={"agent_type": "website_assistant"}, headers=staff["headers"],
    ).json()
    row = next(r for r in listing if r["id"] == conv.id)
    assert row["responder_status"] == "human"
    assert row["assigned_to_id"] == staff["user_id"]

    detail = client.get(f"/api/admin/ai-conversations/{conv.id}", params={"agent_type": "website_assistant"}, headers=staff["headers"]).json()
    assert detail["responder_status"] == "human"
    assert detail["assigned_to_name"]
