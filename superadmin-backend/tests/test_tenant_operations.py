"""Webhooks, feature matrix, domains, integrations, provisioning state, sessions and usage history."""
import json
import uuid
from unittest.mock import patch

import pytest

from conftest import sa_headers
from app.core.config import settings

API = "/api/superadmin"


def _tenant(db, **over):
    from app.models.tenant import Tenant
    suffix = uuid.uuid4().hex[:8]
    t = Tenant(company_name=f"Ops Test {suffix}", slug=f"ops-{suffix}", is_active=True, status="active",
               provisioning_status=over.pop("provisioning_status", "ready"), **over)
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@pytest.fixture(autouse=True)
def _allow_private_and_no_sync(monkeypatch):
    monkeypatch.setattr(settings, "WEBHOOK_ALLOW_PRIVATE", True, raising=False)
    monkeypatch.setattr(settings, "WEBHOOK_ALLOW_INSECURE", True, raising=False)
    with patch("app.services.monolith_client.sync_tenant_features"), \
         patch("app.services.monolith_client.sync_tenant_domain"), \
         patch("app.services.monolith_client.sync_tenant_integration"), \
         patch("app.services.monolith_client.delete_tenant_feature"), \
         patch("app.services.monolith_client.delete_tenant_integration"):
        yield


# ── webhook ──────────────────────────────────────────────────────────────────

class _Resp:
    def __init__(self, code=200, text="ok"):
        self.status_code, self.text = code, text


def test_webhook_url_is_validated(client, db):
    t = _tenant(db)
    h = sa_headers()
    for bad in ("ftp://x.example.com", "not a url", "https://user:pw@example.com/h", "https://"):
        r = client.put(f"{API}/tenants/{t.id}/webhook", json={"url": bad}, headers=h)
        assert r.status_code == 422, (bad, r.text)
    monkey = pytest.MonkeyPatch()
    monkey.setattr(settings, "WEBHOOK_ALLOW_PRIVATE", False, raising=False)
    monkey.setattr(settings, "WEBHOOK_ALLOW_INSECURE", False, raising=False)
    try:
        for bad in ("http://example.com/hook", "https://127.0.0.1/hook", "https://localhost/hook"):
            r = client.put(f"{API}/tenants/{t.id}/webhook", json={"url": bad}, headers=h)
            assert r.status_code == 422, (bad, r.text)
    finally:
        monkey.undo()


def test_webhook_secret_is_shown_once_and_rotates(client, db):
    t = _tenant(db)
    h = sa_headers()
    r = client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://hooks.example.com/in"}, headers=h)
    assert r.status_code == 200, r.text
    first = r.json()["secret"]
    assert first.startswith("whsec_") and r.json()["enabled"] is True
    again = client.get(f"{API}/tenants/{t.id}/webhook", headers=h).json()
    assert "secret" not in again and again["has_secret"] and again["secret_masked"]
    rotated = client.post(f"{API}/tenants/{t.id}/webhook/rotate-secret", headers=h).json()["secret"]
    assert rotated != first
    # saving the URL again does not change the secret
    assert "secret" not in client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://hooks.example.com/in"}, headers=h).json()


def test_events_and_clearing(client, db):
    t = _tenant(db)
    h = sa_headers()
    assert client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://h.example.com", "events": ["nope"]}, headers=h).status_code == 422
    assert client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://h.example.com", "events": []}, headers=h).status_code == 422
    ok = client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://h.example.com", "events": ["tenant.suspended"]}, headers=h)
    assert ok.status_code == 200 and ok.json()["events"] == ["tenant.suspended"]
    off = client.put(f"{API}/tenants/{t.id}/webhook", json={"url": ""}, headers=h).json()
    assert off["enabled"] is False and off["url"] is None


def test_test_event_is_signed_and_recorded(client, db):
    t = _tenant(db)
    h = sa_headers()
    secret = client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://h.example.com/x"}, headers=h).json()["secret"]
    sent = {}

    def fake_post(url, content=None, headers=None, timeout=None, follow_redirects=None):
        sent.update(url=url, body=content, headers=headers)
        return _Resp(200, "received")

    with patch("httpx.post", side_effect=fake_post):
        r = client.post(f"{API}/tenants/{t.id}/webhook/test", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "success" and r.json()["http_status"] == 200
    from app.services import webhook_service
    ts = sent["headers"]["X-Webhook-Timestamp"]
    assert sent["headers"]["X-Webhook-Signature"] == "sha256=" + webhook_service.sign(secret, ts, sent["body"])
    assert json.loads(sent["body"])["event"] == "webhook.test"
    rows = client.get(f"{API}/tenants/{t.id}/webhook/deliveries", headers=h).json()
    assert rows and rows[0]["event"] == "webhook.test" and rows[0]["status"] == "success"


def test_failed_delivery_is_recorded_with_a_reason_and_can_be_retried(client, db):
    t = _tenant(db)
    h = sa_headers()
    client.put(f"{API}/tenants/{t.id}/webhook", json={"url": "https://h.example.com/x"}, headers=h)
    with patch("httpx.post", return_value=_Resp(500, "boom")):
        r = client.post(f"{API}/tenants/{t.id}/webhook/test", headers=h).json()
    assert r["status"] == "failed" and r["http_status"] == 500 and "500" in r["error"]
    failed = client.get(f"{API}/tenants/{t.id}/webhook/deliveries", params={"status": "failed"}, headers=h).json()
    assert failed and failed[0]["http_status"] == 500
    with patch("httpx.post", return_value=_Resp(200, "ok")):
        retry = client.post(f"{API}/tenants/{t.id}/webhook/deliveries/{failed[0]['id']}/retry", headers=h).json()
    assert retry["status"] == "success"


def test_status_change_fires_the_matching_event(client, db):
    t = _tenant(db, webhook_url="https://h.example.com/x")
    h = sa_headers()
    fired = []
    with patch("app.services.webhook_service.fire_tenant_event", side_effect=lambda event, *a, **kw: fired.append(event)), \
         patch("app.services.monolith_client.sync_tenant_status"), patch("app.services.monolith_client.revoke_tenant_sessions"):
        r = client.post(f"{API}/tenants/{t.id}/status", json={"status": "suspended"}, headers=h)
    assert r.status_code == 200, r.text
    assert fired == ["tenant.suspended"]


# ── features ─────────────────────────────────────────────────────────────────

def test_matrix_has_modules_with_subfeatures_and_a_parent_gates_children(client, db):
    t = _tenant(db)
    h = sa_headers()
    m = client.get(f"{API}/tenants/{t.id}/features-matrix", headers=h).json()
    keys = {mod["key"]: mod for mod in m["modules"]}
    assert {"crm", "operations", "invoices", "marketing", "support"} <= set(keys)
    assert {c["key"] for c in keys["crm"]["children"]} >= {"crm_leads", "crm_pipeline", "crm_quotes"}
    # every child starts enabled, so turning the module off disables them all effectively
    assert all(c["effective"] for c in keys["crm"]["children"])
    assert client.post(f"{API}/tenants/{t.id}/features", json={"feature_key": "crm", "is_enabled": False}, headers=h).status_code == 200
    m = client.get(f"{API}/tenants/{t.id}/features-matrix", headers=h).json()
    crm = next(x for x in m["modules"] if x["key"] == "crm")
    assert crm["effective"] is False and all(c["effective"] is False and c["is_enabled"] is True for c in crm["children"])


def test_new_tenants_and_new_catalog_entries_get_flag_rows(client, db):
    t = _tenant(db)
    h = sa_headers()
    client.get(f"{API}/tenants/{t.id}/features-matrix", headers=h)
    flags = {f["feature_key"]: f["is_enabled"] for f in client.get(f"{API}/tenants/{t.id}/features", headers=h).json()}
    assert flags["crm_leads"] is True and flags["ai_agent"] is False


def test_legacy_flags_carry_over_and_can_be_removed(client, db):
    from app.models.tenant import TenantFeature
    t = _tenant(db)
    # a tenant from before the current catalog: only legacy keys (the startup seeder may already have
    # given this brand-new row its defaults, so clear them to reproduce that state)
    db.query(TenantFeature).filter(TenantFeature.tenant_id == t.id).delete()
    db.add_all([TenantFeature(tenant_id=t.id, feature_key="invoicing", is_enabled=False, config="{}"),
                TenantFeature(tenant_id=t.id, feature_key="sso", is_enabled=True, config="{}")])
    db.commit()
    h = sa_headers()
    m = client.get(f"{API}/tenants/{t.id}/features-matrix", headers=h).json()
    assert next(x for x in m["modules"] if x["key"] == "invoices")["is_enabled"] is False   # carried from "invoicing"
    assert "sso" in [l["feature_key"] for l in m["legacy"]]
    assert client.delete(f"{API}/tenants/{t.id}/features/sso", headers=h).status_code == 200
    assert client.delete(f"{API}/tenants/{t.id}/features/crm", headers=h).status_code == 422


# ── domains ──────────────────────────────────────────────────────────────────

def test_domains_are_normalised_and_validated(client, db):
    t = _tenant(db)
    h = {**sa_headers(), "X-Tenant-ID": str(t.id)}
    for bad in ("localhost", "10.0.0.1", "not a domain", "foo", "a.local", ""):
        assert client.post("/api/tenant/domains", json={"domain": bad}, headers=h).status_code == 422, bad
    name = f"Shop-{uuid.uuid4().hex[:6]}.Example.com"
    r = client.post("/api/tenant/domains", json={"domain": f"HTTPS://{name}/path?x=1", "is_primary": True}, headers=h)
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["domain"] == name.lower() and d["is_primary"] is True and d["is_verified"] is False
    dup = client.post("/api/tenant/domains", json={"domain": name}, headers=h)
    assert dup.status_code == 409
    other = _tenant(db)
    dup2 = client.post("/api/tenant/domains", json={"domain": name}, headers={**sa_headers(), "X-Tenant-ID": str(other.id)})
    assert dup2.status_code == 409 and "another tenant" in dup2.json()["detail"]
    # primary needs a verified domain
    assert client.post(f"{API}/tenants/{t.id}/domains/{d['id']}/primary", headers=sa_headers()).status_code == 422


def test_domain_verification_checks_dns(client, db):
    t = _tenant(db)
    h = {**sa_headers(), "X-Tenant-ID": str(t.id)}
    name = f"dns-{uuid.uuid4().hex[:6]}.example.com"
    d = client.post("/api/tenant/domains", json={"domain": name}, headers=h).json()
    info = client.get(f"{API}/tenants/{t.id}/domains/{d['id']}/dns", headers=sa_headers()).json()
    assert info["record_name"] == f"_uniex-verify.{name}" and info["record_value"].startswith("uniex-verify=")
    with patch("app.api.tenant_ops._txt_values", return_value=[]):
        miss = client.post(f"{API}/tenants/{t.id}/domains/{d['id']}/verify", headers=sa_headers()).json()
    assert miss["verified"] is False and "TXT" in miss["message"]
    with patch("app.api.tenant_ops._txt_values", return_value=["something-else"]):
        wrong = client.post(f"{API}/tenants/{t.id}/domains/{d['id']}/verify", headers=sa_headers()).json()
    assert wrong["verified"] is False and "does not match" in wrong["message"]
    with patch("app.api.tenant_ops._txt_values", return_value=[info["record_value"]]):
        ok = client.post(f"{API}/tenants/{t.id}/domains/{d['id']}/verify", headers=sa_headers()).json()
    assert ok["verified"] is True
    assert client.post(f"{API}/tenants/{t.id}/domains/{d['id']}/primary", headers=sa_headers()).status_code == 200
    shown = client.get("/api/tenant/domains", headers=h).json()
    assert shown[0]["is_verified"] and shown[0]["is_primary"]


# ── integrations ─────────────────────────────────────────────────────────────

def test_integration_listing_describes_the_fields_each_provider_needs(client, db):
    t = _tenant(db)
    rows = {r["provider_code"]: r for r in client.get(f"{API}/tenants/{t.id}/integrations", headers=sa_headers()).json()}
    assert {"razorpay", "dhl", "twilio"} <= set(rows)
    assert [f["key"] for f in rows["razorpay"]["fields"]][:2] == ["api_key", "api_secret"]
    assert rows["razorpay"]["fields"][0]["label"] == "Key ID"


def test_integration_credentials_are_validated_masked_and_testable(client, db):
    t = _tenant(db)
    h = sa_headers()
    url = f"{API}/tenants/{t.id}/integrations/razorpay"
    assert client.patch(url, json={"api_key": "abc"}, headers=h).status_code == 422
    assert client.patch(url, json={"credentials": {"bogus": "x"}}, headers=h).status_code == 422
    partial = client.patch(url, json={"api_key": "rzp_test_12345678"}, headers=h)
    assert partial.status_code == 200 and partial.json()["credentials_masked"]["api_key"]
    assert "rzp_test_12345678" not in json.dumps(partial.json())
    bad = client.post(f"{url}/test", headers=h).json()
    assert bad["success"] is False and "Key secret" in bad["message"] and bad["live_check"] is False
    client.patch(url, json={"api_secret": "s3cr3t-value"}, headers=h)
    good = client.post(f"{url}/test", headers=h).json()
    assert good["success"] is True and good["using"] == "tenant"
    assert client.delete(url, headers=h).status_code == 200
    assert client.delete(url, headers=h).status_code == 404


# ── provisioning, users, sessions, usage ─────────────────────────────────────

def test_legacy_completed_provisioning_reads_as_ready(client, db):
    t = _tenant(db, provisioning_status="completed")
    r = client.get(f"{API}/tenants/{t.id}", headers=sa_headers()).json()
    assert r["provisioning_status"] == "ready"
    assert client.get(f"{API}/tenants/{t.id}/provisioning", headers=sa_headers()).json()["provisioning_status"] == "ready"


def test_user_list_survives_rows_without_verified_flag(client, db):
    t = _tenant(db)
    rows = [{"id": 1, "email": "a@uniex.in", "full_name": "A", "phone": None, "role": "admin", "is_active": True,
             "created_at": "2025-08-03T09:00:00"}]
    with patch("app.services.monolith_client.list_tenant_users", return_value=rows):
        r = client.get(f"{API}/tenants/{t.id}/users", headers=sa_headers())
    assert r.status_code == 200 and r.json()[0]["is_verified"] is False


def test_sessions_pass_through_with_the_callers_session_marked(client):
    seen = {}
    with patch("app.services.monolith_client.list_sessions", side_effect=lambda sid=None: seen.setdefault("sid", sid) and []):
        client.get(f"{API}/sessions", headers=sa_headers())
    with patch("app.services.monolith_client.revoke_sessions", return_value={"success": True, "ended": 2}) as rv:
        ok = client.post(f"{API}/sessions/revoke", json={"session_ids": ["a", "b"]}, headers=sa_headers())
        assert ok.status_code == 200 and rv.call_args[0][0] == ["a", "b"]
        assert client.post(f"{API}/sessions/revoke", json={"session_ids": []}, headers=sa_headers()).status_code == 422
        assert client.delete(f"{API}/sessions/abc-uuid", headers=sa_headers()).status_code == 200


def test_usage_history_reports_months_and_limits(client, db):
    t = _tenant(db)
    def fake(month, ids):
        return {str(ids[0]): {"shipments": 3, "shipments_total": 40, "customers": 2, "users": 1}}
    with patch("app.services.monolith_client.get_monthly_usage", side_effect=fake):
        r = client.get(f"{API}/tenants/{t.id}/usage", params={"months": 4}, headers=sa_headers())
    body = r.json()
    assert r.status_code == 200 and len(body["history"]) == 4 and body["history"][-1]["month"] == body["month"]
    assert body["shipments_total"] == 40 and body["current"]["shipments"] == 3
    with patch("app.services.monolith_client.get_monthly_usage", side_effect=RuntimeError("down")):
        assert client.get(f"{API}/tenants/{t.id}/usage", headers=sa_headers()).status_code == 502


def test_custom_feature_can_sit_under_a_module(client, db):
    h = sa_headers()
    key = f"custom_{uuid.uuid4().hex[:6]}"
    bad = client.post(f"{API}/platform-features", json={"key": key, "name": "Custom", "parent_key": "nope"}, headers=h)
    assert bad.status_code == 422
    sub = client.post(f"{API}/platform-features", json={"key": f"{key}_x", "name": "Sub", "parent_key": "crm"}, headers=h)
    assert sub.status_code == 201 and sub.json()["parent_key"] == "crm"
    nested = client.post(f"{API}/platform-features", json={"key": f"{key}_y", "name": "Deep", "parent_key": f"{key}_x"}, headers=h)
    assert nested.status_code == 422 and "top-level" in nested.text
    t = _tenant(db)
    m = client.get(f"{API}/tenants/{t.id}/features-matrix", headers=h).json()
    custom = {c["key"]: c for c in m["custom"]}
    assert f"{key}_x" in custom
    client.post(f"{API}/tenants/{t.id}/features", json={"feature_key": "crm", "is_enabled": False}, headers=h)
    m = client.get(f"{API}/tenants/{t.id}/features-matrix", headers=h).json()
    assert next(c for c in m["custom"] if c["key"] == f"{key}_x")["effective"] is False


# ── business verification (KYC) ──────────────────────────────────────────────

def test_business_kyc_proxies_and_review_fires_the_agency_webhook(client, db):
    t = _tenant(db, webhook_url="https://h.example.com/x")
    h = sa_headers()
    overview = [{"tenant_id": t.id, "tenant_name": t.company_name, "slug": t.slug, "tenant_status": "active", "status": "in_review",
                 "required_total": 5, "required_approved": 0, "pending": 1, "rejected": 0, "last_submitted_at": None}]
    detail = {"tenant_id": t.id, "status": "in_review", "required_total": 5, "required_approved": 0, "pending": 1, "rejected": 0,
              "last_submitted_at": None, "items": []}
    with patch("app.services.monolith_client.list_business_kyc", return_value=overview), \
         patch("app.services.monolith_client.get_tenant_business_kyc", return_value=detail):
        assert client.get(f"{API}/kyc/business", headers=h).json()[0]["tenant_id"] == t.id
        d = client.get(f"{API}/tenants/{t.id}/business-kyc", headers=h).json()
        assert d["tenant_name"] == t.company_name and d["status"] == "in_review"
    assert client.get(f"{API}/tenants/99999999/business-kyc", headers=h).status_code == 404

    fired = []
    result = {"success": True, "doc_id": 7, "status": "rejected", "doc_type": "biz_pan", "tenant_id": t.id}
    with patch("app.services.monolith_client.review_kyc_document", return_value=result), \
         patch("app.services.webhook_service.fire_tenant_event", side_effect=lambda event, *a, **kw: fired.append(event)):
        r = client.post(f"{API}/kyc/7/review", json={"status": "rejected", "rejection_reason": "Image is blurry"}, headers=h)
    assert r.status_code == 200 and fired == ["kyc.rejected"]
    # a customer-level document review does not notify the agency's webhook
    fired.clear()
    other = {"success": True, "doc_id": 8, "status": "approved", "doc_type": "aadhaar", "tenant_id": t.id}
    with patch("app.services.monolith_client.review_kyc_document", return_value=other), \
         patch("app.services.webhook_service.fire_tenant_event", side_effect=lambda event, *a, **kw: fired.append(event)):
        client.post(f"{API}/kyc/8/review", json={"status": "approved"}, headers=h)
    assert fired == []
