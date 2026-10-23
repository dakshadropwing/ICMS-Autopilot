"""Plan creation rules (minimums, features shape, duplicates) and live usage reporting."""
import json
import uuid
from unittest.mock import patch

from conftest import sa_headers


def _plan(**over):
    body = {
        "name": "Test Tier", "code": f"t{uuid.uuid4().hex[:8]}",
        "price_monthly": 999.0, "price_annual": 9990.0,
        "max_users": 5, "max_shipments_per_month": 100, "max_customers": 100,
        "features": json.dumps({"crm": True}), "is_active": True,
    }
    body.update(over)
    return body


def _post(client, **over):
    return client.post("/api/superadmin/plans", json=_plan(**over), headers=sa_headers())


class TestPlanMinimums:
    def test_price_must_be_greater_than_zero(self, client):
        for field in ("price_monthly", "price_annual"):
            for bad in (0, -5, 0.5):
                assert _post(client, **{field: bad}).status_code == 422, (field, bad)

    def test_counts_must_be_at_least_one(self, client):
        for field in ("max_users", "max_shipments_per_month", "max_customers"):
            assert _post(client, **{field: 0}).status_code == 422, field

    def test_annual_cannot_be_below_one_month(self, client):
        r = _post(client, price_monthly=5000, price_annual=4000)
        assert r.status_code == 422
        assert "Annual price" in r.text

    def test_name_and_code_rules(self, client):
        assert _post(client, name=" ").status_code == 422
        assert _post(client, name="A").status_code == 422
        assert _post(client, code="Bad Code!").status_code == 422
        assert _post(client, code="ok-code_1").status_code == 201

    def test_valid_plan_is_created(self, client):
        r = _post(client)
        assert r.status_code == 201, r.text
        assert r.json()["price_monthly"] == 999.0

    def test_duplicate_code_is_a_clean_409(self, client):
        code = f"dup{uuid.uuid4().hex[:6]}"
        assert _post(client, code=code).status_code == 201
        assert _post(client, code=code).status_code == 409


class TestPlanUpdate:
    def test_update_enforces_the_same_minimums(self, client):
        pid = _post(client).json()["id"]
        h = sa_headers()
        assert client.patch(f"/api/superadmin/plans/{pid}", json={"price_monthly": 0}, headers=h).status_code == 422
        assert client.patch(f"/api/superadmin/plans/{pid}", json={"max_users": 0}, headers=h).status_code == 422
        # raising the monthly price above the stored annual price is rejected too
        r = client.patch(f"/api/superadmin/plans/{pid}", json={"price_monthly": 20000}, headers=h)
        assert r.status_code == 422
        ok = client.patch(f"/api/superadmin/plans/{pid}", json={"price_monthly": 1500, "price_annual": 15000}, headers=h)
        assert ok.status_code == 200, ok.text

    def test_legacy_plans_still_list_and_can_be_fixed(self, client, db):
        """A plan saved before the rules (free tier, feature list) must not break the listing."""
        from app.models.tenant import Plan
        legacy = Plan(name="Legacy", code=f"leg{uuid.uuid4().hex[:6]}", price_monthly=0.0, price_annual=0.0,
                      max_users=0, max_shipments_per_month=0, max_customers=0,
                      features=json.dumps(["tracking", "crm"]), is_active=True)
        db.add(legacy); db.commit(); db.refresh(legacy)
        listed = client.get("/api/superadmin/plans", headers=sa_headers())
        assert listed.status_code == 200, listed.text
        assert any(p["id"] == legacy.id for p in listed.json())
        fixed = client.patch(f"/api/superadmin/plans/{legacy.id}", headers=sa_headers(), json={
            "price_monthly": 999, "price_annual": 9990, "max_users": 3, "max_shipments_per_month": 50, "max_customers": 50,
        })
        assert fixed.status_code == 200, fixed.text


class TestPlanFeatures:
    def test_list_form_is_normalised_to_an_object(self, client):
        r = _post(client, features=json.dumps(["tracking", "crm"]))
        assert r.status_code == 201, r.text
        assert json.loads(r.json()["features"]) == {"tracking": True, "crm": True}

    def test_invalid_features_are_rejected(self, client):
        assert _post(client, features="not json").status_code == 422
        assert _post(client, features=json.dumps({"Bad Key": True})).status_code == 422
        assert _post(client, features=json.dumps({"crm": "yes"})).status_code == 422
        assert _post(client, features=json.dumps("crm")).status_code == 422

    def test_empty_features_are_allowed(self, client):
        r = _post(client, features="{}")
        assert r.status_code == 201
        assert json.loads(r.json()["features"]) == {}


def _active_tenant(db):
    from app.models.tenant import Tenant
    suffix = uuid.uuid4().hex[:8]
    tenant = Tenant(company_name=f"Usage Test {suffix}", slug=f"usage-{suffix}", is_active=True, status="active")
    db.add(tenant); db.commit(); db.refresh(tenant)
    return tenant


class TestUsageComesFromTheMonolith:
    def test_usage_reports_live_counts(self, client, db):
        tenant = _active_tenant(db)

        def fake(month_key, tenant_ids):
            return {str(tenant.id): {"shipments": 47, "customers": 12, "users": 3}}

        with patch("app.services.monolith_client.get_monthly_usage", side_effect=fake):
            r = client.get("/api/superadmin/usage", params={"month_key": "2026-10"}, headers=sa_headers())
        assert r.status_code == 200, r.text
        row = next(x for x in r.json() if x["tenant_id"] == tenant.id)
        assert (row["shipments_used"], row["customers_used"], row["users_used"]) == (47, 12, 3)

    def test_unreachable_monolith_is_an_error_not_fake_zeros(self, client, db):
        _active_tenant(db)
        from fastapi import HTTPException
        with patch("app.services.monolith_client.get_monthly_usage", side_effect=HTTPException(status_code=502, detail="down")):
            r = client.get("/api/superadmin/usage", headers=sa_headers())
        assert r.status_code == 502

    def test_bad_month_is_rejected(self, client):
        r = client.get("/api/superadmin/usage", params={"month_key": "October"}, headers=sa_headers())
        assert r.status_code == 422
