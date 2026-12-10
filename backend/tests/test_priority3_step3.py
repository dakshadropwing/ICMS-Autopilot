"""Verification tests for Priority 3 Step 3 / Go-Live Gates (F-7, F-8, F-9 & Pilot Guardrails)."""
import asyncio
import hashlib
import os
import shutil
import sqlite3
import subprocess

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.ai.llm_client import LLMProviderError, llm_client
from app.core import redis_state
from app.core.config import settings
from app.core.feature_flags import clear_global_ai_override, effective_flags
from app.core.redis_state import InMemoryRedisFallback
from app.models.tenant import Tenant, TenantFeature


REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BACKEND_DIR = os.path.join(REPO_ROOT, "backend")


def _ensure_tenant(db, tenant_id: int, ai_enabled: bool = True) -> Tenant:
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        t = Tenant(id=tenant_id, company_name=f"PilotOrg {tenant_id}", slug=f"pilot-{tenant_id}", is_active=True)
        db.add(t)
        db.flush()
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == "ai_agent"
    ).first()
    if not feat:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key="ai_agent", is_enabled=ai_enabled))
    else:
        feat.is_enabled = ai_enabled
    db.commit()
    return t


# ---------------------------------------------------------------------------
# F-7: Backup & Fresh-Host Restore Rehearsal
# ---------------------------------------------------------------------------

def test_f7_backup_and_fresh_host_restore_rehearsal(tmp_path):
    # 1. Verify Unix LF line endings and syntax on new Step 3 operational scripts
    for script_name in ("restore_fresh_host.sh", "rollback_release.sh"):
        p = os.path.join(REPO_ROOT, "scripts", script_name)
        raw = open(p, "rb").read()
        assert b"\r" not in raw, f"{script_name} has CRLF line endings"
        chk = subprocess.run(["bash", "-n", p], capture_output=True, text=True)
        assert chk.returncode == 0, chk.stderr

    # 2. Verify restore_fresh_host.sh --dry-run validates SHA-256, gzip & trailer
    import gzip
    dump_path = tmp_path / "uniex_backup_test.sql.gz"
    sql_payload = b"-- PostgreSQL database dump\nCREATE TABLE probe(id int);\n-- PostgreSQL database dump complete\n"
    with gzip.open(dump_path, "wb") as gz:
        gz.write(sql_payload)
    digest = hashlib.sha256(dump_path.read_bytes()).hexdigest()
    (tmp_path / "uniex_backup_test.sql.gz.sha256").write_text(f"{digest}  uniex_backup_test.sql.gz\n")
    r_dry = subprocess.run(
        ["bash", os.path.join(REPO_ROOT, "scripts", "restore_fresh_host.sh"), str(dump_path), "--dry-run"],
        capture_output=True,
        text=True,
    )
    assert r_dry.returncode == 0, r_dry.stderr
    assert "DRY-RUN complete" in r_dry.stdout

    # 3. Full SQLite fresh-host restore drill: seed source DB -> copy/restore to fresh DB -> migrate -> verify app queries
    import sys as _sys
    src_db_path = tmp_path / "source_host.db"
    fresh_db_path = tmp_path / "fresh_host.db"
    src_url = f"sqlite:///{src_db_path}"
    fresh_url = f"sqlite:///{fresh_db_path}"

    def _run_alembic(db_url: str) -> None:
        env = dict(os.environ, DATABASE_URL=db_url, ALLOW_SQLITE_FALLBACK="true")
        proc = subprocess.run(
            [_sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
        )
        assert proc.returncode == 0, proc.stderr + proc.stdout

    _run_alembic(src_url)
    src_engine = create_engine(src_url)
    SrcSession = sessionmaker(bind=src_engine)
    sdb = SrcSession()
    sdb.add(Tenant(id=77, company_name="Restored Courier", slug="restored-77", is_active=True))
    sdb.commit()
    sdb.close()
    src_engine.dispose()

    # Backup via SQLite online backup API & restore into completely separate fresh-host DB path
    backup_copy = tmp_path / "backup_copy.db"
    with sqlite3.connect(src_db_path) as s_conn, sqlite3.connect(backup_copy) as b_conn:
        s_conn.backup(b_conn)
    shutil.copy2(backup_copy, fresh_db_path)

    _run_alembic(fresh_url)
    fresh_engine = create_engine(fresh_url)
    FreshSession = sessionmaker(bind=fresh_engine)
    fdb = FreshSession()
    restored = fdb.query(Tenant).filter(Tenant.id == 77).first()
    assert restored is not None and restored.company_name == "Restored Courier"
    fdb.close()
    fresh_engine.dispose()


# ---------------------------------------------------------------------------
# F-8 & Pilot Guardrails: Runbook, Rollback Rehearsal, Global/Per-Tenant Kill Switch
# ---------------------------------------------------------------------------

def test_f8_rollback_rehearsal_and_pilot_runbook_present():
    runbook = os.path.join(REPO_ROOT, "docs", "operations", "AUTOPILOT_PILOT_RUNBOOK.md")
    assert os.path.isfile(runbook)
    txt = open(runbook, encoding="utf-8").read().lower()
    for term in ("kill switch", "ai_pilot_tenant_ids", "rollback_release.sh", "restore_fresh_host.sh", "daily pilot review"):
        assert term in txt

    res = subprocess.run(
        ["bash", os.path.join(REPO_ROOT, "scripts", "rollback_release.sh"), "--dry-run"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stderr
    assert "Rehearsal complete (--dry-run)" in res.stdout


def test_f8_global_and_per_tenant_kill_switches_and_pilot_guardrails(client, db, make_user):
    shared_redis = InMemoryRedisFallback()
    redis_state.set_test_redis_client(shared_redis)
    old_pilot = settings.AI_PILOT_TENANT_IDS
    old_global = settings.AI_GLOBAL_ENABLED
    try:
        clear_global_ai_override()
        settings.AI_GLOBAL_ENABLED = True
        settings.AI_PILOT_TENANT_IDS = ""

        _ensure_tenant(db, 1, ai_enabled=True)
        _ensure_tenant(db, 2, ai_enabled=True)

        sa = make_user(role="superadmin")
        ops1 = make_user(role="operations")
        sa_t2_headers = {**sa["headers"], "X-Tenant-ID": "2"}

        # 1. Both tenants work when AI is enabled
        assert client.get("/api/ai/tools", headers=ops1["headers"]).status_code == 200
        assert client.get("/api/ai/tools", headers=sa_t2_headers).status_code == 200

        # 2. Pilot restriction guardrail (`AI_PILOT_TENANT_IDS="1"`) blocks non-pilot tenant 2 immediately
        settings.AI_PILOT_TENANT_IDS = "1"
        assert client.get("/api/ai/tools", headers=ops1["headers"]).status_code == 200
        r_non_pilot = client.get("/api/ai/tools", headers=sa_t2_headers)
        assert r_non_pilot.status_code == 403
        assert "AI_PILOT_RESTRICTED" in r_non_pilot.json()["detail"]
        pub_t2 = client.get("/api/public/tenant/features", headers={"X-Tenant-ID": "2"})
        assert pub_t2.status_code == 200 and pub_t2.json()["ai_agent"] is False
        settings.AI_PILOT_TENANT_IDS = ""

        # 3. Per-tenant kill switch disables tenant 1 only, leaving tenant 2 operational
        ks_t1_off = client.post(
            "/api/ai-control/kill-switch",
            json={"tenant_id": 1, "tenant_enabled": False, "reason": "Pilot tenant pause"},
            headers=sa["headers"],
        )
        assert ks_t1_off.status_code == 200
        assert client.get("/api/ai/tools", headers=ops1["headers"]).status_code == 403
        assert client.get("/api/ai/tools", headers=sa_t2_headers).status_code == 200

        # Re-enable tenant 1
        client.post(
            "/api/ai-control/kill-switch",
            json={"tenant_id": 1, "tenant_enabled": True},
            headers=sa["headers"],
        )
        assert client.get("/api/ai/tools", headers=ops1["headers"]).status_code == 200

        # 4. Global kill switch disables ALL tenants + LLMClient immediately across workers
        ks_glob_off = client.post(
            "/api/ai-control/kill-switch",
            json={"global_enabled": False, "reason": "Emergency global halt"},
            headers=sa["headers"],
        )
        assert ks_glob_off.status_code == 200
        assert ks_glob_off.json()["global_enabled"] is False
        assert client.get("/api/ai/tools", headers=ops1["headers"]).status_code == 403
        assert client.get("/api/ai/tools", headers=sa_t2_headers).status_code == 403
        assert client.get("/api/public/tenant/features").json()["ai_agent"] is False
        assert effective_flags({"ai_agent": True}, tenant_id=1)["ai_agent"] is False

        with pytest.raises(LLMProviderError, match="kill switch"):
            asyncio.run(llm_client.generate_response(messages=[{"role": "user", "content": "hi"}]))

        # Non-superadmin cannot flip global kill switch
        assert client.post(
            "/api/ai-control/kill-switch",
            json={"global_enabled": True},
            headers=ops1["headers"],
        ).status_code == 403

        # Re-enable globally restores normal operation cleanly
        client.post(
            "/api/ai-control/kill-switch",
            json={"global_enabled": True, "reason": "Resume after check"},
            headers=sa["headers"],
        )
        assert client.get("/api/ai/tools", headers=ops1["headers"]).status_code == 200
    finally:
        clear_global_ai_override()
        settings.AI_PILOT_TENANT_IDS = old_pilot
        settings.AI_GLOBAL_ENABLED = old_global
        redis_state.set_test_redis_client(None)
        redis_state.reset_redis_state()


# ---------------------------------------------------------------------------
# F-9: End-to-End Staging Conversation Suite
# ---------------------------------------------------------------------------

def test_f9_e2e_staging_script_enforces_zero_leaks_money_or_invented_tracking():
    import sys
    scripts_dir = os.path.join(REPO_ROOT, "scripts")
    if scripts_dir not in sys.path:
        sys.path.insert(0, scripts_dir)
    import e2e_autopilot_staging as f9

    report = f9.run_f9_in_process_e2e(use_real_llm=False)
    assert report["passed"] is True, report
    assert report["cross_tenant_leaks"] == 0
    assert report["unapproved_money_actions"] == 0
    assert report["invented_tracking_numbers"] == 0
