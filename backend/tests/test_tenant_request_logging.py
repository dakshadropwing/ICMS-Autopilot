"""tenant_id in structured request logs and audit events: server-resolved only, never client-supplied."""
import json
import logging
import uuid

import pytest
from sqlalchemy import text

from app.core import request_context
from app.models.audit_log import AuditLog
from app.models.tenant import Tenant, TenantDomain
from app.services import audit_service


def _make_tenant(db, with_domain=False):
    tag = uuid.uuid4().hex[:8]
    tenant = Tenant(company_name=f"Log {tag}", slug=f"log-{tag}", is_active=True)
    db.add(tenant)
    db.flush()
    domain = None
    if with_domain:
        domain = f"{tag}.logs.example.test"
        db.add(TenantDomain(tenant_id=tenant.id, domain=domain, is_verified=True))
    db.commit()
    return tenant.id, domain


def _assign(user_id, tenant_id):
    from app.database import engine
    with engine.begin() as conn:
        conn.execute(text("UPDATE users SET tenant_id=:t WHERE id=:u"), {"t": tenant_id, "u": user_id})


@pytest.fixture()
def request_logs():
    # Attach to the request logger itself: other suites change root/propagation settings (see the KYC log test).
    messages = []

    class _Grab(logging.Handler):
        def emit(self, record):
            messages.append(record.getMessage())

    audit_logger = logging.getLogger("icms.audit")
    handler, old_level, was_disabled = _Grab(level=logging.INFO), audit_logger.level, audit_logger.disabled
    audit_logger.disabled = False  # alembic's fileConfig() disables already-created loggers
    audit_logger.addHandler(handler)
    audit_logger.setLevel(logging.INFO)

    def _records(path=None):
        out = []
        for message in messages:
            try:
                data = json.loads(message)
            except ValueError:
                continue
            if path is None or data.get("path") == path:
                out.append(data)
        return out
    _records.raw = lambda: "\n".join(messages)
    try:
        yield _records
    finally:
        audit_logger.removeHandler(handler)
        audit_logger.setLevel(old_level)
        audit_logger.disabled = was_disabled


def test_authenticated_request_log_has_users_tenant_id(client, db, make_user, request_logs):
    tenant_id, _ = _make_tenant(db)
    user = make_user()
    _assign(user["user_id"], tenant_id)

    assert client.get("/api/auth/me", headers=user["headers"]).status_code == 200
    rec = request_logs("/api/auth/me")[-1]
    assert rec["tenant_id"] == tenant_id
    assert rec["tenant_source"] == "user"
    assert rec["authenticated"] is True


def test_client_supplied_tenant_ids_are_never_used(client, db, make_user, request_logs):
    own_id, _ = _make_tenant(db)
    other_id, other_domain = _make_tenant(db, with_domain=True)
    other_slug = db.query(Tenant).filter(Tenant.id == other_id).one().slug
    user = make_user()
    _assign(user["user_id"], own_id)

    # Authenticated (non-superadmin): header naming another tenant must not change the logged tenant.
    client.get("/api/auth/me", headers={**user["headers"], "X-Tenant-ID": str(other_id), "X-Tenant-Slug": other_slug})
    assert request_logs("/api/auth/me")[-1]["tenant_id"] == own_id

    # Unauthenticated: tenant header, slug header and ?domain= are all ignored.
    client.get("/api/tenant/public/features", headers={"X-Tenant-ID": str(other_id), "X-Tenant-Slug": other_slug})
    rec = request_logs("/api/tenant/public/features")[-1]
    assert rec["tenant_id"] is None and rec["tenant_source"] == "unresolved"
    client.get("/api/tenant/public/features", params={"domain": other_domain})
    rec = request_logs("/api/tenant/public/features")[-1]
    assert rec["tenant_id"] is None and rec["tenant_source"] == "unresolved"


def test_unauthenticated_request_resolves_tenant_only_from_registered_domain(client, db, request_logs):
    tenant_id, domain = _make_tenant(db, with_domain=True)
    client.get("/api/tenant/public/features", headers={"Origin": f"https://{domain}"})
    rec = request_logs("/api/tenant/public/features")[-1]
    assert (rec["tenant_id"], rec["tenant_source"]) == (tenant_id, "domain")

    client.get("/api/tenant/public/features", headers={"Origin": "https://not-registered.example.test"})
    rec = request_logs("/api/tenant/public/features")[-1]
    assert (rec["tenant_id"], rec["tenant_source"]) == (None, "unresolved")


def test_missing_or_invalid_tenant_is_unresolved_without_detail(client, db, make_user, request_logs):
    client.get("/api/tenant/public/features", headers={"X-Tenant-ID": "abc' OR 1=1 --"})
    rec = request_logs("/api/tenant/public/features")[-1]
    assert rec["tenant_id"] is None and rec["tenant_source"] == "unresolved"
    assert "OR 1=1" not in json.dumps(rec)

    # Authenticated account with no tenant: unresolved too (no fallback to a header or tenant 1).
    user = make_user()
    _assign(user["user_id"], None)
    client.get("/api/auth/me", headers={**user["headers"], "X-Tenant-ID": "1"})
    rec = request_logs("/api/auth/me")[-1]
    assert rec["tenant_id"] is None and rec["tenant_source"] == "unresolved"


def test_health_and_internal_paths_do_not_resolve_a_tenant(client, db, request_logs):
    _, domain = _make_tenant(db, with_domain=True)
    client.get("/api/health", headers={"Origin": f"https://{domain}"})
    client.get("/internal/maintenance", headers={"Origin": f"https://{domain}"})
    for path in ("/api/health", "/internal/maintenance"):
        rec = request_logs(path)[-1]
        assert rec["tenant_id"] is None and rec["tenant_source"] == "unresolved"


def test_request_logs_contain_no_tokens_or_personal_data(client, db, make_user, request_logs):
    tenant_id, _ = _make_tenant(db)
    user = make_user()
    _assign(user["user_id"], tenant_id)
    token = user["headers"]["Authorization"].split(" ", 1)[1]

    client.get(
        "/api/auth/me?page=2&token=SECRETTOKEN123&email=someone@example.com&phone=+919800000000&otp=654321",
        headers=user["headers"],
    )
    rec = request_logs("/api/auth/me")[-1]
    raw = request_logs.raw()
    for leaked in (token, "SECRETTOKEN123", "someone@example.com", "919800000000", "654321", user["email"],
                   user["password"], user["refresh_token"] or "no-refresh-token"):
        assert leaked not in raw
    assert "page=2" in rec["query"] and "token=[redacted]" in rec["query"]
    assert set(rec) == {"request_id", "method", "path", "query", "status", "duration_ms", "client_ip",
                        "authenticated", "auth_mode", "tenant_id", "tenant_source", "user_agent"}


def test_redact_query_keeps_names_and_hides_sensitive_values():
    assert request_context.redact_query("") is None
    assert request_context.redact_query("page=2&api_key=abc&Email=a%40b.c&sort=asc") == \
        "page=2&api_key=[redacted]&Email=[redacted]&sort=asc"


def test_audit_event_includes_actors_tenant_id(db, make_user):
    tenant_id, _ = _make_tenant(db)
    user = make_user()
    _assign(user["user_id"], tenant_id)
    from app.models.user import User
    actor = db.query(User).filter(User.id == user["user_id"]).one()

    audit_service.record(db, action="test.tenant_audit", actor=actor, entity_type="thing", entity_id=1, commit=True)
    row = db.query(AuditLog).filter(AuditLog.action == "test.tenant_audit").one()
    assert row.tenant_id == tenant_id and row.actor_id == actor.id


def test_audit_event_tenant_from_request_context_and_explicit_override(db):
    tenant_id, _ = _make_tenant(db)
    other_id, _ = _make_tenant(db)

    request_context.begin_request()
    request_context.set_tenant(tenant_id, "user")
    audit_service.record(db, action="test.ctx_audit", commit=True)
    audit_service.record(db, action="test.explicit_audit", tenant_id=other_id, commit=True)
    # No tenant context at all (background job): still written, tenant is null.
    request_context.begin_request()
    audit_service.record(db, action="test.no_tenant_audit", commit=True)

    tenants = {r.action: r.tenant_id for r in db.query(AuditLog).filter(AuditLog.action.like("test.%audit")).all()}
    assert tenants["test.ctx_audit"] == tenant_id
    assert tenants["test.explicit_audit"] == other_id
    assert tenants["test.no_tenant_audit"] is None


def test_audit_event_through_endpoint_has_tenant_id(client, db, make_user):
    tenant_id, _ = _make_tenant(db)
    admin = make_user(role="admin")
    target = make_user()
    _assign(admin["user_id"], tenant_id)
    _assign(target["user_id"], tenant_id)

    res = client.patch(f"/api/admin/users/{target['user_id']}", json={"full_name": "Renamed Person"},
                       headers=admin["headers"])
    assert res.status_code == 200, res.text
    row = db.query(AuditLog).filter(AuditLog.action == "user.update",
                                    AuditLog.entity_id == str(target["user_id"])).one()
    assert row.tenant_id == tenant_id
