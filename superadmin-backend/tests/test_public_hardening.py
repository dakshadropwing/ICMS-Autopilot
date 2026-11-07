"""Regression tests for the public router hardening (domain verification auth, signup)."""
import inspect

from app.api import public as public_api
from app.services import superadmin_service as svc
from conftest import sa_headers as _sa_headers, tenant_headers as _tenant_headers

DV_TOKEN = "/api/public/domain-verification-token?tenant_id=1&domain=example.com"
DV_VERIFY = "/api/public/domain-verification?tenant_id=1&domain=example.com"


def test_domain_verification_token_requires_login(client):
    assert client.get(DV_TOKEN).status_code in (401, 403)


def test_domain_verification_requires_login(client):
    assert client.post(DV_VERIFY).status_code in (401, 403)


def test_domain_verification_rejects_tenant_admin(client):
    # a tenant admin must not be able to claim a domain for another tenant
    assert client.get(DV_TOKEN, headers=_tenant_headers()).status_code in (401, 403)
    assert client.post(DV_VERIFY, headers=_tenant_headers()).status_code in (401, 403)


def test_domain_verification_token_allows_superadmin(client):
    r = client.get(DV_TOKEN, headers=_sa_headers())
    assert r.status_code == 200
    assert r.json()["record_name"] == "_uniex-verify.example.com"


def test_signup_trial_has_rate_limit_decorator():
    # RATE_LIMITS_ENABLED=false in tests, so assert the limit is registered on the route
    from app.middleware import limiter
    name = f"{public_api.self_service_trial_signup.__module__}.{public_api.self_service_trial_signup.__name__}"
    assert name in limiter._route_limits, "trial signup must be rate limited"


def test_signup_provisioning_call_matches_service_signature():
    # the call used to pass wrong kwargs; the TypeError was swallowed and provisioning never ran
    sig = inspect.signature(svc._advance_tenant_provisioning)
    src = inspect.getsource(public_api.self_service_trial_signup)
    for name in sig.parameters:
        if name in ("db", "tenant"):
            continue
        param = sig.parameters[name]
        if param.default is inspect.Parameter.empty:
            assert f"{name}=" in src, f"signup does not pass required argument {name}"
    assert "admin_claims" not in src


def test_delete_plan_with_history_is_refused_and_keeps_subscriptions(client, db):
    import datetime
    from app.models.tenant import Plan, Tenant, TenantSubscription
    plan = Plan(name="HistPlan-del", code="histplan-del", price_monthly=1, price_annual=1)
    db.add(plan); db.flush()
    t = Tenant(company_name="HistCo-del", slug="histco-del", status="active", plan_id=plan.id)
    db.add(t); db.flush()
    now = datetime.datetime.utcnow()
    db.add(TenantSubscription(tenant_id=t.id, plan_id=plan.id, status="active", amount=1,
                              start_date=now,
                              renewal_date=now + datetime.timedelta(days=30)))
    db.commit()
    r = client.delete(f"/api/superadmin/plans/{plan.id}", headers=_sa_headers())
    assert r.status_code == 409
    db.expire_all()
    assert db.query(TenantSubscription).filter(TenantSubscription.plan_id == plan.id).count() == 1


def test_delete_unused_plan_still_works(client, db):
    from app.models.tenant import Plan
    plan = Plan(name="Unused-del", code="unused-del", price_monthly=1, price_annual=1)
    db.add(plan); db.commit()
    assert client.delete(f"/api/superadmin/plans/{plan.id}", headers=_sa_headers()).status_code == 200


# ── shared token revocation ────────────────────────────────────────────────────

def _token(jti, role="superadmin"):
    from conftest import _mint_token
    from jose import jwt
    import datetime
    # mint with a specific jti
    now = datetime.datetime.utcnow()
    return jwt.encode(
        {"sub": "1", "role": role, "email": "sa@example.com", "iat": now,
         "exp": now + datetime.timedelta(hours=1), "jti": jti},
        "test-secret-key-that-is-long-enough-to-pass-checks", algorithm="HS256")


def test_revoke_and_is_revoked_roundtrip():
    from app.core.revocation import revoke_jti, is_revoked
    assert not is_revoked("jti-new-1")
    revoke_jti("jti-new-1")
    assert is_revoked("jti-new-1")
    assert not is_revoked(None)


def test_revoked_token_rejected_on_rest(client):
    from app.core.revocation import revoke_jti
    tok = _token("jti-rest-1")
    h = {"Authorization": f"Bearer {tok}"}
    assert client.get(DV_TOKEN, headers=h).status_code == 200
    revoke_jti("jti-rest-1")
    assert client.get(DV_TOKEN, headers=h).status_code == 401


def test_websocket_handlers_consult_revocation_store(client, monkeypatch):
    """Both WebSocket endpoints must check the revoked-JTI store (they previously did not)."""
    import pytest
    from starlette.websockets import WebSocketDisconnect
    import app.core.revocation as rev
    seen = []
    monkeypatch.setattr(rev, "is_revoked", lambda jti: seen.append(jti) or True)
    tok = _token("jti-ws-1")
    for path in ("/api/superadmin/logs/stream/anything", "/api/superadmin/support/ws/1"):
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(f"{path}?token={tok}"):
                pass
    assert seen.count("jti-ws-1") == 2


def test_usage_listing_still_works_with_batched_plans(client, monkeypatch):
    from app.services import monolith_client
    monkeypatch.setattr(monolith_client, "get_monthly_usage", lambda month_key, ids: {})
    r = client.get("/api/superadmin/usage", headers=_sa_headers())
    assert r.status_code == 200
