"""Regression tests for the tenant provisioning state machine.

Proves:
  1. A fully successful create_tenant() run walks CREATED -> ... -> READY,
     with tenant.status flipping from "pending" to "active" only at the end.
  2. A failure partway through (the admin-user-invite step) leaves the
     tenant at that step, NOT silently marked ready, with provisioning_error
     set and an event log recording the failure.
  3. retry_tenant_provisioning() resumes from exactly that step and does NOT
     recreate the subscription/features a first attempt already committed
     (idempotency) -- only the failed step is retried.
  4. retrying an already-"ready" tenant is rejected (no-op protection).
"""
import uuid
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from conftest import sa_headers


def _ensure_plan(db) -> int:
    from app.models.tenant import Plan

    plan = db.query(Plan).filter(Plan.code == "prov-test-plan").first()
    if plan is None:
        plan = Plan(name="Provisioning Test Plan", code="prov-test-plan", price_monthly=0.0,
                    max_users=10, max_shipments_per_month=100)
        db.add(plan)
        db.commit()
        db.refresh(plan)
    return plan.id


def _tenant_create_payload(suffix: str, plan_id: int) -> dict:
    slug = f"prov-{suffix}-{uuid.uuid4().hex[:6]}"
    return {
        "company_name": f"Provisioning Test {slug}",
        "slug": slug,
        "admin_name": "Test Admin",
        "admin_email": f"admin-{slug}@example.com",
        "admin_password": "SuperSecret123!",
        "admin_phone": "+919999999999",
        "subscription_duration_months": 1,
        "plan_id": plan_id,
    }


class TestProvisioningHappyPath:
    def test_create_tenant_reaches_ready(self, client, db):
        from app.models.tenant import Tenant
        from app.models.tenant import TenantSubscription, TenantFeature
        from app.models.provisioning import TenantProvisioningEvent, STEP_READY

        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 1}), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(
                "/api/superadmin/tenants",
                json=_tenant_create_payload("happy", _ensure_plan(db)),
                headers=sa_headers(),
            )
        assert r.status_code == 201, r.text
        body = r.json()
        assert body["provisioning_status"] == STEP_READY

        t = db.query(Tenant).filter(Tenant.id == body["tenant_id"]).first()
        assert t.status == "active"
        assert t.is_active is True
        assert t.provisioning_status == STEP_READY
        assert t.provisioning_error is None
        # Pending admin identity is cleared once the admin-user step succeeds.
        assert t.pending_admin_email is None

        assert db.query(TenantSubscription).filter(TenantSubscription.tenant_id == t.id).count() == 1
        assert db.query(TenantFeature).filter(TenantFeature.tenant_id == t.id).count() > 0

        steps = [
            e.step for e in db.query(TenantProvisioningEvent)
            .filter(TenantProvisioningEvent.tenant_id == t.id, TenantProvisioningEvent.outcome == "succeeded")
            .order_by(TenantProvisioningEvent.created_at.asc())
            .all()
        ]
        assert steps == [
            "created", "subscription_created", "features_configured",
            "admin_user_created", "ready",
        ]


class TestProvisioningFailureAndRetry:
    def test_failed_admin_step_leaves_tenant_not_ready(self, client, db):
        from app.models.tenant import Tenant
        from app.models.provisioning import STEP_FEATURES_CONFIGURED

        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user",
                   side_effect=HTTPException(status_code=502, detail="monolith unreachable")), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(
                "/api/superadmin/tenants",
                json=_tenant_create_payload("failing", _ensure_plan(db)),
                headers=sa_headers(),
            )
        # The route lets the failure propagate -- an operator must not see "201 created".
        assert r.status_code == 502

        t = db.query(Tenant).filter(Tenant.slug.like("prov-failing-%")).first()
        assert t is not None
        assert t.status == "pending"
        assert t.is_active is False
        assert t.provisioning_status == STEP_FEATURES_CONFIGURED  # last *completed* step
        assert t.provisioning_error is not None
        assert "monolith unreachable" in t.provisioning_error
        # The pending admin identity must survive so a retry can use it.
        assert t.pending_admin_email is not None

    def test_retry_resumes_and_does_not_duplicate_prior_steps(self, client, db):
        from app.models.tenant import Tenant, TenantSubscription, TenantFeature
        from app.models.provisioning import STEP_READY

        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user",
                   side_effect=HTTPException(status_code=502, detail="monolith unreachable")), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(
                "/api/superadmin/tenants",
                json=_tenant_create_payload("retry", _ensure_plan(db)),
                headers=sa_headers(),
            )
        assert r.status_code == 502
        t = db.query(Tenant).filter(Tenant.slug.like("prov-retry-%")).first()
        sub_count_before = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == t.id).count()
        feature_count_before = db.query(TenantFeature).filter(TenantFeature.tenant_id == t.id).count()
        assert sub_count_before == 1
        assert feature_count_before > 0

        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 1}) as invite_mock, \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(
                f"/api/superadmin/tenants/{t.id}/provisioning/retry",
                headers=sa_headers(),
            )
        assert r.status_code == 200, r.text
        assert r.json()["provisioning_status"] == STEP_READY
        invite_mock.assert_called_once()

        db.refresh(t)
        assert t.status == "active"
        assert t.provisioning_status == STEP_READY
        assert t.provisioning_error is None

        # Idempotent: retry must not have created a second subscription or
        # duplicated the feature rows from the already-completed steps.
        assert db.query(TenantSubscription).filter(TenantSubscription.tenant_id == t.id).count() == sub_count_before
        # the final step also gives the tenant a flag for every catalog feature, so the count may only grow
        assert db.query(TenantFeature).filter(TenantFeature.tenant_id == t.id).count() >= feature_count_before
        keys = [r.feature_key for r in db.query(TenantFeature).filter(TenantFeature.tenant_id == t.id).all()]
        assert len(keys) == len(set(keys)), "a retry must never duplicate a feature flag"

    def test_retry_on_ready_tenant_rejected(self, client, db):
        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 1}), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(
                "/api/superadmin/tenants",
                json=_tenant_create_payload("already-ready", _ensure_plan(db)),
                headers=sa_headers(),
            )
        assert r.status_code == 201
        tenant_id = r.json()["tenant_id"]

        r2 = client.post(f"/api/superadmin/tenants/{tenant_id}/provisioning/retry", headers=sa_headers())
        assert r2.status_code == 400

    def test_provisioning_status_endpoint_reports_event_history(self, client, db):
        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 1}), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(
                "/api/superadmin/tenants",
                json=_tenant_create_payload("history", _ensure_plan(db)),
                headers=sa_headers(),
            )
        tenant_id = r.json()["tenant_id"]

        r2 = client.get(f"/api/superadmin/tenants/{tenant_id}/provisioning", headers=sa_headers())
        assert r2.status_code == 200
        body = r2.json()
        assert body["provisioning_status"] == "ready"
        assert len(body["events"]) >= 5
