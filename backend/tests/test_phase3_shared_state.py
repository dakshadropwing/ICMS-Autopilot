"""Phase 3 Shared Redis State, Vector Store Path Normalization & Branch Locator Tests."""
import os
from pathlib import Path

from app.ai.automation.idempotency import IdempotencyManager
from app.ai.automation.scheduler import AutomationScheduler
from app.ai.channels.voice import VoiceEngine
from app.ai.config import resolve_vector_store_path
from app.ai.tools.branch_tools import find_nearest_branch
from app.core import redis_state
from app.core.redis_state import InMemoryRedisFallback
from app.models.hub import Hub
from app.schemas.ai import ActionDefinition


def test_automation_idempotency_and_scheduler_shared_across_workers():
    shared = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared)
    try:
        mgr1 = IdempotencyManager()
        mgr2 = IdempotencyManager()
        acq1, lock_key = mgr1.acquire_event_lock("quote_created", "QT-P3-1")
        acq2, _ = mgr2.acquire_event_lock("quote_created", "QT-P3-1")
        assert acq1 is True
        assert acq2 is False
        mgr1.release_event_lock(lock_key)
        acq3, _ = mgr2.acquire_event_lock("quote_created", "QT-P3-1")
        assert acq3 is True

        sched1 = AutomationScheduler()
        sched2 = AutomationScheduler()
        action = ActionDefinition(action_type="send_email", parameters={"to": "ops@uniex.in"})
        job = sched1.schedule_delayed_action(action, {"tenant_id": 1}, delay_seconds=-5)
        pending = sched2.get_pending_jobs()
        assert any(j.job_id == job.job_id for j in pending)
        sched2.mark_job_completed(job.job_id)
        assert not any(j.job_id == job.job_id for j in sched1.get_pending_jobs())
    finally:
        redis_state.reset_redis_state()


def test_voice_session_shared_across_workers():
    shared = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared)
    try:
        v1 = VoiceEngine()
        v2 = VoiceEngine()
        sess = v1.create_session("+919800000001", intent="tracking", call_sid="CA_P3_SHARED", tenant_id=7)
        v1.process_customer_turn(sess, "Where is my parcel?")
        loaded = v2.get_session("CA_P3_SHARED", tenant_id=7)
        assert loaded is not None
        assert loaded.tenant_id == 7
        assert len(loaded.transcript) == 2
        v2.end_session(loaded)
        ended = v1.get_session("CA_P3_SHARED", tenant_id=7)
        assert ended is not None and ended.status == "completed"
    finally:
        redis_state.reset_redis_state()


def test_vector_store_path_does_not_nest_backend():
    resolved = Path(resolve_vector_store_path("backend/app/ai/rag/knowledge_store.json"))
    assert "backend/backend" not in resolved.as_posix()
    assert resolved.as_posix().endswith("/backend/app/ai/rag/knowledge_store.json")
    assert os.path.exists(resolved.parent)


def test_branch_locator_ignores_blank_city_hubs(db):
    db.add(Hub(tenant_id=881, name="Unnamed Blank City Hub", city="", pincode="", is_active=True))
    db.add(Hub(tenant_id=881, name="Surat Hub", city="Surat", pincode="395001", is_active=True))
    db.commit()

    res = find_nearest_branch("Surat", tenant_id=881)
    assert len(res["branches_found"]) == 1
    assert res["branches_found"][0]["hub_name"] == "Surat Hub"
