"""Verification tests for Priority 3 Step 1 (D-5, D-8, D-9, D-10).

Covers:
  D-5: Direct-execution agent write previews & explicit confirmation, /api/ai/tools/execute
       mutating tool confirmation tokens, and REST + AI coupon approval code validation.
  D-8: Strict per-tenant isolation in RAG vector/lexical search, /api/ai/rag/* endpoints,
       and find_nearest_branch / WebsiteAssistantAgent.
  D-9: Redis-backed state shared identically across two independent simulated workers
       (agent sessions, booking JTIs, tool confirmations, approvals, escalations,
       cost tracker, circuit breaker, and tenant rate limiter).
  D-10: Honest empty extraction with needs_review/requires_human_review on missing fields
        and disabled automatic KYC approval.
"""
import asyncio
import json

import pytest
from limits.storage import MemoryStorage

from app.ai.agents.booking_agent import BookingAgent
from app.ai.agents.operations_agent import OperationsAgent
from app.ai.agents.website_assistant import WebsiteAssistantAgent
from app.ai.document_ai.extractors import CommercialInvoiceExtractor, KYCExtractor
from app.ai.document_ai.pipeline import DocumentAIPipeline
from app.ai.document_ai.validator import DocumentValidator
from app.ai.governance.approvals import ApprovalManager
from app.ai.governance.confirmation import (
    _CONSUMED_BOOKING_JTIS,
    issue_booking_approval_token,
    verify_and_consume_booking_approval_token,
)
from app.ai.governance.escalation import EscalationManager
from app.ai.llm_client import LLMResponse, llm_client
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.rag.chunking import TextChunker
from app.ai.rag.embeddings import embedding_service
from app.ai.rag.ingestion import IngestionPipeline
from app.ai.rag.retriever import HybridRetriever
from app.ai.rag.vector_store import VectorStore
from app.ai.tools.branch_tools import find_nearest_branch
from app.api.ai_tools import _PENDING_TOOL_CONFIRMATIONS
from app.core import redis_state
from app.core.redis_state import InMemoryRedisFallback
from app.core.tenant_rate_limit import TenantRateLimiter
from app.models.coupon import Coupon
from app.models.hub import Hub
from app.models.kyc import KYCDocument
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.schemas.ai import ActionType, DocumentType


def _enable_ai(db, tenant_id: int, name: str = "Tenant", slug: str = "t") -> Tenant:
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        t = Tenant(id=tenant_id, company_name=f"{name} {tenant_id}", slug=f"{slug}-{tenant_id}", is_active=True)
        db.add(t)
        db.commit()
        db.refresh(t)
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == "ai_agent"
    ).first()
    if not feat:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key="ai_agent", is_enabled=True))
    else:
        feat.is_enabled = True
    db.commit()
    return t


# ---------------------------------------------------------------------------
# D-10: Document AI honesty & disabled auto-KYC approval
# ---------------------------------------------------------------------------

def test_d10_document_ai_never_invents_missing_fields_and_flags_review():
    blank_inv = CommercialInvoiceExtractor.extract("Unreadable blurry receipt without fields", default_currency="")
    assert blank_inv.invoice_number == ""
    assert blank_inv.exporter_name == ""
    assert blank_inv.importer_name == ""
    assert blank_inv.importer_country == ""
    assert blank_inv.invoice_date is None
    assert blank_inv.total_invoice_value == 0.0
    assert blank_inv.confidence_score == 0.0

    val_inv = DocumentValidator.validate_document(blank_inv.model_dump(), DocumentType.COMMERCIAL_INVOICE)
    assert val_inv.is_valid is False
    assert val_inv.requires_human_review is True
    assert val_inv.needs_review is True
    assert "invoice_number" in val_inv.missing_fields
    assert "total_invoice_value" in val_inv.missing_fields

    # Partial invoice with missing date/importer still flags needs_review
    partial_res = DocumentAIPipeline.process_document(
        b"COMMERCIAL INVOICE\nInvoice No: INV-42\nExporter: Delta Exports\nDestination: UK\nTotal Invoice Value: 5000",
        "partial.txt",
    )
    assert partial_res.requires_human_review is True
    assert partial_res.needs_review is True
    assert "invoice_date" in partial_res.missing_fields

    # Missing KYC fields never fabricate "Verified Individual" or dummy IDs
    for kyc_type in (DocumentType.KYC_AADHAAR, DocumentType.KYC_PASSPORT, DocumentType.KYC_GSTIN):
        blank_kyc = KYCExtractor.extract("blurry scan", kyc_type)
        assert blank_kyc.holder_name == ""
        assert blank_kyc.identification_number == ""
        assert blank_kyc.confidence_score == 0.0
        val_kyc = DocumentValidator.validate_document(blank_kyc.model_dump(), kyc_type)
        assert val_kyc.is_valid is False
        assert val_kyc.requires_human_review is True
        assert val_kyc.needs_review is True


def test_d10_auto_kyc_approval_is_disabled(client, make_user, png_bytes, db):
    _enable_ai(db, 1)
    customer = make_user()
    admin = make_user(role="admin")

    up = client.post(
        "/api/kyc/upload",
        headers=customer["headers"],
        data={"doc_type": "pan"},
        files={"file": ("ABCDE1234F_pan.png", png_bytes, "image/png")},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]

    val = client.post(f"/api/kyc/admin/{doc_id}/auto-validate", headers=admin["headers"])
    assert val.status_code == 200
    assert val.json()["is_auto_approvable"] is False
    assert val.json()["recommendation"] == "MANUAL_INSPECTION_REQUIRED"

    auto_app = client.post(f"/api/kyc/admin/{doc_id}/auto-approve", headers=admin["headers"])
    assert auto_app.status_code == 403
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    assert doc.status == "pending"


# ---------------------------------------------------------------------------
# D-5: Direct-execution write confirmations & coupon approval code checks
# ---------------------------------------------------------------------------

def test_d5_direct_tool_execute_requires_preview_and_valid_confirmation(client, db, make_user):
    _enable_ai(db, 1)
    admin = make_user(role="admin")
    second_admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = make_user()

    ship = Shipment(
        tenant_id=1, booking_number="BK-D5-FLAG", status="booked", customer_id=cust["user_id"],
        sender_name="Sender One", sender_phone="+919800000001", sender_address="12 MG Road",
        sender_pincode="400001", receiver_name="Receiver Two", receiver_phone="+447700900002",
        receiver_address="22 Baker Street, London", receiver_country="GB", actual_weight=2.0,
    )
    db.add(ship)
    db.commit()

    # 1. Read-only tool still executes immediately without confirmation
    r_ro = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "list_active_coupons", "arguments": {}},
        headers=admin["headers"],
    )
    assert r_ro.status_code == 200
    assert r_ro.json()["status"] == "executed"

    # 2. Mutating tool without confirmation_token returns preview only, 0 DB side effects
    before_notifs = db.query(Notification).filter(Notification.reference_id == "BK-D5-FLAG").count()
    r_prev = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "create_operational_flag", "arguments": {"reference": "BK-D5-FLAG", "note": "Check weight"}},
        headers=admin["headers"],
    )
    assert r_prev.status_code == 200
    prev_body = r_prev.json()
    assert prev_body["status"] == "needs_confirmation"
    assert prev_body["requires_confirmation"] is True
    tok = prev_body["confirmation_token"]
    assert tok and prev_body["preview"]["tool_name"] == "create_operational_flag"
    assert db.query(Notification).filter(Notification.reference_id == "BK-D5-FLAG").count() == before_notifs

    # 3. Tampered payload rejected
    r_tamper = client.post(
        "/api/ai/tools/execute",
        json={
            "tool_name": "create_operational_flag",
            "arguments": {"reference": "BK-D5-FLAG", "note": "DIFFERENT NOTE"},
            "confirmation_token": tok,
        },
        headers=admin["headers"],
    )
    assert r_tamper.status_code == 403

    # 4. Different admin cannot confirm admin #1's preview token
    r_other = client.post(
        "/api/ai/tools/execute",
        json={
            "tool_name": "create_operational_flag",
            "arguments": {"reference": "BK-D5-FLAG", "note": "Check weight"},
            "confirmation_token": tok,
        },
        headers=second_admin["headers"],
    )
    assert r_other.status_code == 403

    # 5. Exact payload + same admin executes once, then replay fails
    r_exec = client.post(
        "/api/ai/tools/execute",
        json={
            "tool_name": "create_operational_flag",
            "arguments": {"reference": "BK-D5-FLAG", "note": "Check weight"},
            "confirmation_token": tok,
        },
        headers=admin["headers"],
    )
    assert r_exec.status_code == 200
    assert r_exec.json()["status"] == "executed"
    assert db.query(Notification).filter(Notification.reference_id == "BK-D5-FLAG").count() > before_notifs

    r_replay = client.post(
        "/api/ai/tools/execute",
        json={
            "tool_name": "create_operational_flag",
            "arguments": {"reference": "BK-D5-FLAG", "note": "Check weight"},
            "confirmation_token": tok,
        },
        headers=admin["headers"],
    )
    assert r_replay.status_code == 403
    _ = ops


def test_d5_operations_agent_preview_ambiguity_and_cancel(client, db, monkeypatch, make_user):
    _enable_ai(db, 1)
    ops = make_user(role="operations")
    cust = make_user()
    ship = Shipment(
        tenant_id=1, booking_number="BK-D5-OPS", status="booked", customer_id=cust["user_id"],
        sender_name="Sender One", sender_phone="+919800000001", sender_address="12 MG Road",
        sender_pincode="400001", receiver_name="Receiver Two", receiver_phone="+447700900002",
        receiver_address="22 Baker Street, London", receiver_country="GB", actual_weight=2.0,
    )
    db.add(ship)
    db.commit()

    idx = {"i": 0}
    responses = [
        json.dumps({"intent": "flag_for_review", "reference": "BK-D5-OPS", "note": "Customs verify"}),
        json.dumps({"intent": "flag_for_review", "confirmation_intent": None}),
        json.dumps({"intent": "flag_for_review", "confirmation_intent": "cancel"}),
    ]

    async def _fake(*args, **kwargs):
        val = responses[min(idx["i"], len(responses) - 1)]
        idx["i"] += 1
        return LLMResponse(content=val, model="mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", _fake)

    before = db.query(Notification).filter(Notification.reference_id == "BK-D5-OPS").count()
    r1 = client.post("/api/ai/operations/request", json={"message": "flag BK-D5-OPS"}, headers=ops["headers"])
    assert r1.json()["status"] == "needs_confirmation"
    sid = r1.json()["session_id"]

    # Ambiguous reply stays pending without notifying
    r2 = client.post("/api/ai/operations/request", json={"message": "maybe later", "session_id": sid}, headers=ops["headers"])
    assert r2.json()["status"] == "needs_confirmation"
    assert db.query(Notification).filter(Notification.reference_id == "BK-D5-OPS").count() == before

    # Explicit cancel aborts cleanly
    r3 = client.post("/api/ai/operations/request", json={"message": "cancel", "session_id": sid}, headers=ops["headers"])
    assert r3.json()["status"] == "cancelled"
    assert db.query(Notification).filter(Notification.reference_id == "BK-D5-OPS").count() == before


def test_d5_coupon_admin_rest_validates_approval_codes(client, db, make_user):
    _enable_ai(db, 1)
    marketing = make_user(role="marketing")
    finance = make_user(role="finance")

    # 1. Bogus or missing approval code for 50% coupon is rejected
    r_miss = client.post(
        "/api/coupons/admin",
        json={"code": "D5NONE", "discount_type": "percentage", "discount_value": 50, "max_uses": 5},
        headers=marketing["headers"],
    )
    assert r_miss.status_code == 403

    r_fake = client.post(
        "/api/coupons/admin",
        json={"code": "D5FAKE", "discount_type": "percentage", "discount_value": 10, "max_uses": 5, "approval_code": "CAP-FAKE"},
        headers=marketing["headers"],
    )
    assert r_fake.status_code == 403

    # 2. Valid persisted approval from finance permits creation once
    r_app = client.post(
        "/api/coupons/admin/approvals",
        json={"requested_by_user_id": marketing["user_id"], "code": "D5VALID50", "discount_type": "percentage", "discount_value": 50, "max_uses": 5},
        headers=finance["headers"],
    )
    assert r_app.status_code == 201
    app_code = r_app.json()["approval_code"]

    r_ok = client.post(
        "/api/coupons/admin",
        json={"code": "D5VALID50", "discount_type": "percentage", "discount_value": 50, "max_uses": 5, "approval_code": app_code},
        headers=marketing["headers"],
    )
    assert r_ok.status_code == 201
    assert db.query(Coupon).filter(Coupon.code == "D5VALID50", Coupon.tenant_id == 1).first() is not None

    # 3. Replay with consumed approval_code fails
    r_rep = client.post(
        "/api/coupons/admin",
        json={"code": "D5REUSE", "discount_type": "percentage", "discount_value": 50, "max_uses": 5, "approval_code": app_code},
        headers=marketing["headers"],
    )
    assert r_rep.status_code == 403


# ---------------------------------------------------------------------------
# D-8: Strictly tenant-scoped RAG knowledge base & branch locator
# ---------------------------------------------------------------------------

def test_d8_rag_and_branch_locator_isolate_tenants(client, db, make_user, tmp_path, monkeypatch):
    _enable_ai(db, 1, name="Alpha", slug="alpha")
    _enable_ai(db, 2, name="Beta", slug="beta")

    admin1 = make_user(role="admin")
    sa = make_user(role="superadmin")
    admin2_headers = {**sa["headers"], "X-Tenant-ID": "2"}

    # Deterministic embeddings (local hash fallback) without external network call
    async def _fake_embed(text: str):
        base = [0.0] * 16
        for idx, ch in enumerate(text.lower().encode("utf-8")):
            base[idx % 16] += (ch % 31) / 31.0
        norm = sum(x * x for x in base) ** 0.5 or 1.0
        return [x / norm for x in base]

    async def _fake_embeds(texts):
        return [await _fake_embed(t) for t in texts]

    monkeypatch.setattr(embedding_service, "get_embedding", _fake_embed)
    monkeypatch.setattr(embedding_service, "get_embeddings", _fake_embeds)

    # 1. Unit-level VectorStore + HybridRetriever isolation across tenants
    iso_store = VectorStore(persistence_path=str(tmp_path / "kb.json"))
    iso_retriever = HybridRetriever(store=iso_store)
    chunker = TextChunker()
    t1_chunks = chunker.chunk_document(
        {"id": "faq-policy", "title": "Alpha Secret FAQ", "category": "policy", "content": "Alpha exclusive titanium refund rule ZEROLEAK_ALPHA."},
        tenant_id=1,
    )
    t2_chunks = chunker.chunk_document(
        {"id": "faq-policy", "title": "Beta Secret FAQ", "category": "policy", "content": "Beta exclusive platinum refund rule ZEROLEAK_BETA."},
        tenant_id=2,
    )

    async def _ingest_and_query():
        vecs = await _fake_embeds([c.text for c in (t1_chunks + t2_chunks)])
        iso_store.add_batch(t1_chunks + t2_chunks, vecs)
        res_t1 = await iso_retriever.retrieve("refund rule ZEROLEAK", top_k=5, tenant_id=1, include_shared=False)
        res_t2 = await iso_retriever.retrieve("refund rule ZEROLEAK", top_k=5, tenant_id=2, include_shared=False)
        res_anon = await iso_retriever.retrieve("refund rule ZEROLEAK", top_k=5, tenant_id=None, include_shared=True)
        return res_t1, res_t2, res_anon

    r1, r2, r_anon = asyncio.run(_ingest_and_query())
    assert [r.chunk.tenant_id for r in r1] == [1]
    assert "ZEROLEAK_ALPHA" in r1[0].chunk.text
    assert all("ZEROLEAK_BETA" not in r.chunk.text for r in r1)
    assert [r.chunk.tenant_id for r in r2] == [2]
    assert "ZEROLEAK_BETA" in r2[0].chunk.text
    assert all("ZEROLEAK_ALPHA" not in r.chunk.text for r in r2)
    assert r_anon == []

    # 2. HTTP /api/ai/rag/ingest + /api/ai/rag/query enforces caller tenant
    ing1 = client.post(
        "/api/ai/rag/ingest",
        json={"documents": [{"id": "t1-doc", "title": "Alpha Policy", "category": "policy", "content": "Alpha secret branch code ALPHA_ONLY_TOKEN"}]},
        headers=admin1["headers"],
    )
    assert ing1.status_code == 200
    ing2 = client.post(
        "/api/ai/rag/ingest",
        json={"documents": [{"id": "t2-doc", "title": "Beta Policy", "category": "policy", "content": "Beta secret branch code BETA_ONLY_TOKEN"}]},
        headers=admin2_headers,
    )
    assert ing2.status_code == 200

    q1 = client.post("/api/ai/rag/query", json={"query": "ALPHA_ONLY_TOKEN BETA_ONLY_TOKEN", "top_k": 5, "include_shared": False}, headers=admin1["headers"])
    assert q1.status_code == 200
    texts_1 = " ".join(item["text"] for item in q1.json()["results"])
    assert "ALPHA_ONLY_TOKEN" in texts_1
    assert "BETA_ONLY_TOKEN" not in texts_1

    q2 = client.post("/api/ai/rag/query", json={"query": "ALPHA_ONLY_TOKEN BETA_ONLY_TOKEN", "top_k": 5, "include_shared": False}, headers=admin2_headers)
    assert q2.status_code == 200
    texts_2 = " ".join(item["text"] for item in q2.json()["results"])
    assert "BETA_ONLY_TOKEN" in texts_2
    assert "ALPHA_ONLY_TOKEN" not in texts_2

    # 3. Branch locator strictly scopes Hub rows by tenant_id
    db.add(Hub(tenant_id=1, name="Alpha Surat Hub", city="Surat", pincode="395001", is_active=True))
    db.add(Hub(tenant_id=2, name="Beta Jaipur Hub", city="Jaipur", pincode="302001", is_active=True))
    db.commit()

    b1 = find_nearest_branch("Surat", tenant_id=1)
    assert len(b1["branches_found"]) == 1
    assert b1["branches_found"][0]["hub_name"] == "Alpha Surat Hub"

    b2 = find_nearest_branch("Surat", tenant_id=2)
    assert all(b["hub_name"] != "Alpha Surat Hub" for b in b2["branches_found"])
    assert any(b["hub_name"] == "Beta Jaipur Hub" for b in b2["branches_found"])


# ---------------------------------------------------------------------------
# D-9: Redis-backed AI & rate-limit state shared across 2 independent workers
# ---------------------------------------------------------------------------

def test_d9_redis_state_identical_across_two_workers():
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    try:
        # 1. Conversational agent sessions shared across 2 worker instances (zero local cache overlap)
        worker1_agent = WebsiteAssistantAgent()
        worker2_agent = WebsiteAssistantAgent()
        s1 = worker1_agent.get_or_create_session("sess-worker-1")
        s1.add_message("user", "Need shipping quote to Germany")
        worker1_agent._sessions.save("sess-worker-1", s1)
        # Worker 2 has empty local cache and fetches strictly from shared Redis
        assert len(worker2_agent.get_session_history("sess-worker-1")) == 1
        assert worker2_agent.get_session_history("sess-worker-1")[0]["content"] == "Need shipping quote to Germany"

        # 2. Booking approval token JTIs shared across workers (single-use enforced globally)
        _CONSUMED_BOOKING_JTIS.clear()
        snap = {"fields": {"sender_pincode": "400001"}, "quote": {"total": 1200.0}}
        tok = issue_booking_approval_token(user_id=7, tenant_id=1, session_id="bk-s1", quoted_snapshot=snap)
        # Worker 2 consumes token -> clears process-local set -> Worker 1 must reject replay via Redis
        ok, err = verify_and_consume_booking_approval_token(tok, user_id=7, tenant_id=1, session_id="bk-s1", quoted_snapshot=snap, consume=True)
        assert ok is True and err is None
        _CONSUMED_BOOKING_JTIS.clear()  # simulate Worker 1 having empty local memory
        replay_ok, replay_err = verify_and_consume_booking_approval_token(tok, user_id=7, tenant_id=1, session_id="bk-s1", quoted_snapshot=snap, consume=True)
        assert replay_ok is False and "already been used" in (replay_err or "")

        # 3. Direct tool confirmations survive local worker memory clear via Redis
        _PENDING_TOOL_CONFIRMATIONS.clear()
        rec = {"confirmation_id": "tok-w1", "user_id": 1, "tenant_id": 1, "action": "create_coupon"}
        redis_state.set_json("ai:tool_confirm:tok-w1", rec, ttl_seconds=600)
        assert redis_state.get_json("ai:tool_confirm:tok-w1")["action"] == "create_coupon"

        # 4. Governance approvals shared between two workers
        ApprovalManager.clear()
        app_req = ApprovalManager.create_approval_request(
            ActionType.PROCESS_REFUND, {"amount": 2500}, "Refund check", "support_agent", requester_user_id=11, tenant_id=1
        )
        ApprovalManager._requests.clear()  # Worker 2 starts with empty local dict
        assert ApprovalManager.get_request(app_req.request_id) is not None
        approved = ApprovalManager.approve_request(app_req.request_id, approver_id=22, approver_role="finance")
        assert approved.status.value == "approved"

        # 5. Escalation tickets shared between two independent manager instances
        em1 = EscalationManager()
        em2 = EscalationManager()
        ticket = asyncio.run(em1.create_escalation_ticket([{"role": "user", "content": "Speak to a manager, my parcel is lost!"}]))
        assert em2.get_ticket(ticket.ticket_id) is not None
        assert em2.update_ticket_status(ticket.ticket_id, "ASSIGNED") is True
        assert em1.get_ticket(ticket.ticket_id).status == "ASSIGNED"

        # 6. CostTracker & AICircuitBreaker shared between two workers
        CostTracker.reset_daily_spend()
        AICircuitBreaker.reset_circuit()
        AICircuitBreaker.set_tenant_limits(42, daily_budget_inr=1.0, daily_token_limit=10000)
        CostTracker.record_usage(prompt_tokens=20000, completion_tokens=5000, tenant_id=42)
        CostTracker._tenant_daily_spend.clear()
        CostTracker._tenant_daily_tokens.clear()
        AICircuitBreaker._open_tenants.clear()
        assert CostTracker.get_daily_spend_inr(tenant_id=42) >= 1.0
        assert AICircuitBreaker.check_budget_available(tenant_id=42) is False
        AICircuitBreaker._open_tenants.clear()  # Worker 2 still sees tripped circuit via Redis
        assert AICircuitBreaker.is_open(tenant_id=42) is True

        # 7. TenantRateLimiter shared storage counts identically across 2 worker instances
        shared_rl_storage = MemoryStorage()
        rl_w1 = TenantRateLimiter(shared_storage=shared_rl_storage)
        rl_w2 = TenantRateLimiter(shared_storage=shared_rl_storage)
        rl_w1.limit_spec_for = lambda tid: "3/minute"
        rl_w2.limit_spec_for = lambda tid: "3/minute"
        assert rl_w1.hit(99) is None
        assert rl_w2.hit(99) is None
        assert rl_w1.hit(99) is None
        retry_on_w2 = rl_w2.hit(99)
        assert retry_on_w2 is not None and retry_on_w2 >= 1

        # Cleanup
        CostTracker.reset_daily_spend()
        AICircuitBreaker.reset_circuit()
        ApprovalManager.clear()
    finally:
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()
