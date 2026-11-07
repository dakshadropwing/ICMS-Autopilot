"""Request log carries the tenant from the verified token only; never from client headers; no secrets in the log."""
import json
import logging

import pytest

from conftest import mint_token, sa_headers


@pytest.fixture()
def request_logs():
    messages = []

    class _Grab(logging.Handler):
        def emit(self, record):
            messages.append(record.getMessage())

    audit_logger = logging.getLogger("superadmin.audit")
    handler, old_level, was_disabled = _Grab(level=logging.INFO), audit_logger.level, audit_logger.disabled
    audit_logger.disabled = False  # alembic's fileConfig() disables already-created loggers
    audit_logger.addHandler(handler)
    audit_logger.setLevel(logging.INFO)

    def _records(path):
        return [d for d in (json.loads(m) for m in messages) if d.get("path") == path]
    _records.raw = lambda: "\n".join(messages)
    try:
        yield _records
    finally:
        audit_logger.removeHandler(handler)
        audit_logger.setLevel(old_level)
        audit_logger.disabled = was_disabled


def test_token_tenant_claim_is_logged(client, request_logs):
    token = mint_token(role="superadmin", tenant_id=7)
    client.get("/api/superadmin/tenants", headers={"Authorization": f"Bearer {token}"})
    rec = request_logs("/api/superadmin/tenants")[-1]
    assert (rec["tenant_id"], rec["tenant_source"]) == (7, "user")


def test_client_tenant_header_is_ignored(client, request_logs):
    token = mint_token(role="superadmin", tenant_id=7)
    client.get("/api/superadmin/tenants", headers={"Authorization": f"Bearer {token}", "X-Tenant-ID": "99"})
    assert request_logs("/api/superadmin/tenants")[-1]["tenant_id"] == 7

    # Platform superadmin without a tenant claim: unresolved, whatever the header says.
    client.get("/api/superadmin/tenants", headers={**sa_headers(), "X-Tenant-ID": "99"})
    rec = request_logs("/api/superadmin/tenants")[-1]
    assert (rec["tenant_id"], rec["tenant_source"]) == (None, "unresolved")


def test_unauthenticated_and_invalid_token_are_unresolved(client, request_logs):
    client.get("/api/superadmin/tenants", headers={"X-Tenant-ID": "5"})
    client.get("/api/superadmin/tenants", headers={"Authorization": "Bearer not-a-token", "X-Tenant-ID": "5"})
    for rec in request_logs("/api/superadmin/tenants"):
        assert (rec["tenant_id"], rec["tenant_source"]) == (None, "unresolved")


def test_log_has_no_token_or_query_secrets(client, request_logs):
    token = mint_token(role="superadmin", tenant_id=7, email="person@example.com")
    client.get("/api/superadmin/tenants?page=2&token=SECRETTOKEN&email=person@example.com",
               headers={"Authorization": f"Bearer {token}"})
    raw = request_logs.raw()
    for leaked in (token, "SECRETTOKEN", "person@example.com"):
        assert leaked not in raw
    assert "page=2" in raw and "token=[redacted]" in raw
