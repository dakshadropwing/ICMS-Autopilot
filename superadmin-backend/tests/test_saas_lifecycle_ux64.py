"""Automated verification suite for UX-64:
[SAAS-01] Super Admin Multi-Tenant Lifecycle, Provisioning Engine & KYC Compliance Hub.

Verifies:
1. Scenario 1 (Gherkin): Super Admin provisions a new tenant workspace with isolated tenant_id,
   initial configuration, branding customization, and public white-label resolution.
2. Scenario 2 (Gherkin): Shipper & Corporate KYC review pipeline: pending document fetch,
   mandatory rejection reason validation, document approval/rejection proxying, and audit trail.
3. Scenario 3: Executive dashboard metrics aggregation (KPIs, active/suspended tenants) and
   tenant status lifecycle state transitions (active <-> suspended, public route access gating).
"""
import datetime
import json
import uuid
from unittest.mock import patch

import pytest
from conftest import sa_headers


def _ensure_test_plan(db) -> int:
    from app.models.tenant import Plan

    plan = db.query(Plan).filter(Plan.code == "ux64-enterprise-plan").first()
    if plan is None:
        plan = Plan(
            name="UX64 Enterprise Cargo Plan",
            code="ux64-enterprise-plan",
            price_monthly=4999.0,
            max_users=50,
            max_shipments_per_month=5000,
            max_customers=1000,
        )
        db.add(plan)
        db.commit()
        db.refresh(plan)
    return plan.id


class TestTenantProvisioningAndBrandingLifecycle:
    """Acceptance Scenario 1: Provisioning & White-Label Binding."""

    def test_tenant_provisioning_and_white_label_propagation(self, client, db):
        from app.models.tenant import Tenant, TenantBranding, TenantSubscription, TenantFeature
        from app.models.provisioning import STEP_READY
        from app.models.audit_log import AuditLog

        plan_id = _ensure_test_plan(db)
        slug = f"swift-cargo-{uuid.uuid4().hex[:6]}"
        payload = {
            "company_name": "Swift Cargo Global",
            "slug": slug,
            "admin_name": "Swift Admin",
            "admin_email": f"admin@{slug}.com",
            "admin_password": "SecurePassword123!",
            "admin_phone": "+919876543210",
            "subscription_duration_months": 12,
            "plan_id": plan_id,
        }

        # Step 1: Provision tenant through superadmin route
        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 42}) as invite_mock, \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync") as sync_mock:
            r = client.post("/api/superadmin/tenants", json=payload, headers=sa_headers())

        assert r.status_code == 201, r.text
        resp_data = r.json()
        assert resp_data["success"] is True
        assert resp_data["provisioning_status"] == STEP_READY
        assert resp_data["slug"] == slug
        tenant_id = resp_data["tenant_id"]

        invite_mock.assert_called_once()
        assert sync_mock.call_count >= 1

        # Verify DB records
        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        assert tenant is not None
        assert tenant.status == "active"
        assert tenant.is_active is True
        assert tenant.provisioning_status == STEP_READY
        assert tenant.pending_admin_email is None

        # Verify subscription was created
        sub = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == tenant_id).first()
        assert sub is not None
        assert sub.plan_id == plan_id
        assert sub.status == "active"
        assert sub.duration_months == 12

        # Verify audit log recorded provisioning
        prov_audit = db.query(AuditLog).filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.action == "TENANT_PROVISIONED"
        ).first()
        assert prov_audit is not None

        # Step 2: Configure White-Label Branding
        patch_headers = sa_headers()
        patch_headers["X-Tenant-ID"] = str(tenant_id)

        branding_payload = {
            "primary_color": "#059669",
            "secondary_color": "#10b981",
            "logo_url": "https://assets.swiftcargo.com/logo.png",
            "favicon_url": "https://assets.swiftcargo.com/favicon.ico",
            "white_label_portal_name": "Swift Cargo Control Tower",
        }
        with patch("app.services.monolith_client.sync_tenant_branding") as branding_sync_mock:
            r_branding = client.patch(
                "/api/tenant/branding",
                json=branding_payload,
                headers=patch_headers,
            )
        assert r_branding.status_code == 200, r_branding.text
        b_data = r_branding.json()
        assert b_data["primary_color"] == "#059669"
        assert b_data["secondary_color"] == "#10b981"
        assert b_data["logo_url"] == "https://assets.swiftcargo.com/logo.png"

        # Step 3: Public Branding Resolution (unauthenticated white-label endpoint)
        r_public = client.get(f"/api/public/branding/{slug}")
        assert r_public.status_code == 200, r_public.text
        pub_data = r_public.json()
        assert pub_data["slug"] == slug
        assert pub_data["portal_name"] == "Swift Cargo Control Tower"
        assert pub_data["primary_color"] == "#059669"
        assert pub_data["secondary_color"] == "#10b981"
        assert pub_data["logo_url"] == "https://assets.swiftcargo.com/logo.png"

        # Verify public CSS generator
        r_css = client.get(f"/api/public/branding/{slug}/css")
        assert r_css.status_code == 200
        assert "--brand-primary: #059669" in r_css.text

        # Step 4: Quota verification for the newly provisioned tenant
        r_quota = client.get(f"/api/public/quota/{slug}")
        assert r_quota.status_code == 200
        quota_data = r_quota.json()
        assert quota_data["max_shipments_per_month"] == 5000
        assert quota_data["status"] == "active"


class TestShipperKYCComplianceReview:
    """Acceptance Scenario 2: Super Admin KYC Document Review & Audit Flow."""

    def test_kyc_list_and_approval_workflow(self, client, db):
        from app.models.tenant import Tenant
        from app.models.audit_log import AuditLog

        # Create dummy tenant
        tenant = Tenant(
            company_name="Acme Corp Shipper",
            slug=f"acme-shipper-{uuid.uuid4().hex[:6]}",
            email="ops@acmecorp.com",
            status="active",
            is_active=True,
            provisioning_status="ready",
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        doc_id = 901
        dummy_kyc_docs = [
            {
                "id": doc_id,
                "user_id": 105,
                "user_email": "shipper@acmecorp.com",
                "doc_type": "gstin",
                "status": "pending",
                "rejection_reason": None,
                "reviewed_at": None,
                "reviewed_by_email": None,
                "created_at": datetime.datetime.utcnow().isoformat(),
            }
        ]

        # 1. Fetch multi-tenant KYC review list
        with patch("app.services.monolith_client.list_tenant_kyc", return_value=dummy_kyc_docs):
            r_list = client.get(f"/api/superadmin/tenants/{tenant.id}/kyc", headers=sa_headers())
        assert r_list.status_code == 200, r_list.text
        items = r_list.json()
        assert len(items) == 1
        assert items[0]["id"] == doc_id
        assert items[0]["doc_type"] == "gstin"
        assert items[0]["status"] == "pending"

        # 2. Rejection without required reason must be rejected with 422
        r_reject_fail = client.post(
            f"/api/superadmin/kyc/{doc_id}/review",
            json={"status": "rejected", "rejection_reason": ""},
            headers=sa_headers(),
        )
        assert r_reject_fail.status_code == 422

        # 3. Valid Rejection with reason code
        rejection_reason = "GSTIN certificate registration name mismatch"
        with patch(
            "app.services.monolith_client.review_kyc_document",
            return_value={"success": True, "doc_id": doc_id, "status": "rejected"}
        ) as review_mock:
            r_reject = client.post(
                f"/api/superadmin/kyc/{doc_id}/review",
                json={"status": "rejected", "rejection_reason": rejection_reason},
                headers=sa_headers(),
            )
        assert r_reject.status_code == 200
        review_mock.assert_called_once()

        # Check audit log for rejection
        reject_audit = db.query(AuditLog).filter(
            AuditLog.entity_type == "kyc_document",
            AuditLog.entity_id == str(doc_id),
            AuditLog.action == "kyc_rejected",
        ).first()
        assert reject_audit is not None
        assert rejection_reason in reject_audit.new_value

        # 4. Approval workflow
        with patch(
            "app.services.monolith_client.review_kyc_document",
            return_value={"success": True, "doc_id": doc_id, "status": "approved"}
        ) as approve_mock:
            r_approve = client.post(
                f"/api/superadmin/kyc/{doc_id}/review",
                json={"status": "approved"},
                headers=sa_headers(),
            )
        assert r_approve.status_code == 200
        approve_mock.assert_called_once()

        # Check audit log for approval
        approve_audit = db.query(AuditLog).filter(
            AuditLog.entity_type == "kyc_document",
            AuditLog.entity_id == str(doc_id),
            AuditLog.action == "kyc_approved",
        ).first()
        assert approve_audit is not None


class TestSuperAdminDashboardAndTenantLifecycle:
    """Scenario 3: Super Admin Executive Dashboard & Tenant Lifecycle State Transitions."""

    def test_dashboard_metrics_and_tenant_suspension_cycle(self, client, db):
        from app.models.tenant import Tenant
        from app.models.audit_log import AuditLog
        from app.core.cache import dashboard_cache

        dashboard_cache.clear()

        # Create active and trial tenants for dashboard aggregation
        t_active = Tenant(
            company_name="Active Logistics Co",
            slug=f"active-logistics-{uuid.uuid4().hex[:6]}",
            email="contact@activelogistics.in",
            status="active",
            is_active=True,
            provisioning_status="ready",
        )
        t_trial = Tenant(
            company_name="Trial Cargo Ltd",
            slug=f"trial-cargo-{uuid.uuid4().hex[:6]}",
            email="trial@trialcargo.in",
            status="trial",
            is_active=True,
            provisioning_status="ready",
        )
        db.add_all([t_active, t_trial])
        db.commit()
        db.refresh(t_active)
        db.refresh(t_trial)

        # 1. Fetch Executive Dashboard stats
        with patch("app.services.monolith_client.get_global_stats", return_value={
            "total_users": 280,
            "total_customers": 195,
            "total_shipments": 4200,
            "today_shipments": 115,
            "monthly_shipments": 1340,
        }), patch("app.services.monolith_client.get_tenant_stats_batch", return_value={}):
            r_dash = client.get("/api/superadmin/dashboard", headers=sa_headers())
        assert r_dash.status_code == 200, r_dash.text
        dash_data = r_dash.json()

        assert dash_data["total_tenants"] >= 2
        assert dash_data["active_tenants"] >= 1
        assert dash_data["trial_tenants"] >= 1
        assert dash_data["total_users"] == 280
        assert dash_data["total_shipments"] == 4200

        # 2. Suspend Tenant
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"), \
             patch("app.services.monolith_client.revoke_tenant_sessions"):
            r_suspend = client.post(
                f"/api/superadmin/tenants/{t_active.id}/status",
                json={"status": "suspended"},
                headers=sa_headers(),
            )
        assert r_suspend.status_code == 200
        assert r_suspend.json()["status"] == "suspended"

        db.refresh(t_active)
        assert t_active.status == "suspended"
        assert t_active.is_active is False

        # Verify audit log for suspension
        suspend_audit = db.query(AuditLog).filter(
            AuditLog.tenant_id == t_active.id,
            AuditLog.action == "TENANT_STATUS_CHANGED",
            AuditLog.new_value == "suspended",
        ).first()
        assert suspend_audit is not None

        # Verify suspended tenant is NOT served on public branding
        r_pub_suspended = client.get(f"/api/public/branding/{t_active.slug}")
        assert r_pub_suspended.status_code == 404

        # 3. Reactivate Tenant (suspended -> active)
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"), \
             patch("app.services.monolith_client.revoke_tenant_sessions"):
            r_reactivate = client.post(
                f"/api/superadmin/tenants/{t_active.id}/status",
                json={"status": "active"},
                headers=sa_headers(),
            )
        assert r_reactivate.status_code == 200
        assert r_reactivate.json()["status"] == "active"

        db.refresh(t_active)
        assert t_active.status == "active"
        assert t_active.is_active is True

        # Public branding resolves again once tenant is reactivated
        r_pub_reactivated = client.get(f"/api/public/branding/{t_active.slug}")
        assert r_pub_reactivated.status_code == 200

        # 4. Attempting no-op transition (active -> active) should be rejected with 400
        r_noop = client.post(
            f"/api/superadmin/tenants/{t_active.id}/status",
            json={"status": "active"},
            headers=sa_headers(),
        )
        assert r_noop.status_code == 400
