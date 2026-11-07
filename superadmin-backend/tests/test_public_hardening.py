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
