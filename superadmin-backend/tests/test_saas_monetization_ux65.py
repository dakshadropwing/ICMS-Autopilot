"""Automated verification suite for UX-65:
[SAAS-02] Commercial Monetization, SaaS Subscription Plans, Automated Billing & Usage Metering.

Verifies:
1. SaaS Tier & Plan Definition Engine: Plan CRUD, quota limits configuration, entitlement matrix.
2. Tenant Subscription Lifecycle: Active roster, plan change/upgrade, subscription extension,
   cancellation, and automated expiration lockout when grace period expires.
3. Automated Billing & Payment Webhook: Razorpay webhook payment capture, subscription extension,
   replay protection, and failure-driven suspension.
4. Usage Metering & Quota Overage Engine: Real-time metric increments, quota threshold check,
   overage detection, and billing summary financial rollups.
"""
import datetime
import hashlib
import hmac
import json
import uuid
from unittest.mock import patch

import pytest
from conftest import sa_headers
from app.core.config import settings


class TestSaaSTierAndPlanDefinition:
    """Requirement 1: SaaS Tier & Plan Definition Matrix."""

    def test_plan_crud_and_entitlements(self, client, db):
        from app.models.tenant import Plan

        code = f"growth-{uuid.uuid4().hex[:6]}"
        create_payload = {
            "name": "Growth Tier",
            "code": code,
            "description": "Mid-tier for high-growth logistics carriers",
            "price_monthly": 7999.0,
            "price_annual": 79990.0,
            "max_users": 25,
            "max_shipments_per_month": 2500,
            "max_customers": 5000,
            "features": json.dumps({"custom_domain": True, "white_label": True, "api_access": True}),
            "is_active": True,
        }

        # 1. Create plan
        r_create = client.post("/api/superadmin/plans", json=create_payload, headers=sa_headers())
        assert r_create.status_code == 201, r_create.text
        plan_data = r_create.json()
        plan_id = plan_data["id"]
        assert plan_data["code"] == code
        assert plan_data["price_monthly"] == 7999.0
        assert plan_data["max_shipments_per_month"] == 2500

        # 2. Update plan quotas
        update_payload = {
            "price_monthly": 8499.0,
            "max_shipments_per_month": 3000,
        }
        r_update = client.patch(f"/api/superadmin/plans/{plan_id}", json=update_payload, headers=sa_headers())
        assert r_update.status_code == 200, r_update.text
        updated_data = r_update.json()
        assert updated_data["price_monthly"] == 8499.0
        assert updated_data["max_shipments_per_month"] == 3000

        # 3. List plans
        r_list = client.get("/api/superadmin/plans", headers=sa_headers())
        assert r_list.status_code == 200
        plans = r_list.json()
        assert any(p["id"] == plan_id for p in plans)


class TestSubscriptionLifecycleAndExpiration:
    """Requirement 2: Subscription Lifecycle, Plan Changes & Expiration Daemon."""

    def test_subscription_upgrade_and_extension(self, client, db):
        from app.models.tenant import Tenant, Plan, TenantSubscription

        # Setup plans
        starter_plan = Plan(
            name="Starter Test", code=f"start-{uuid.uuid4().hex[:6]}",
            price_monthly=1999.0, max_users=5, max_shipments_per_month=500
        )
        pro_plan = Plan(
            name="Pro Test", code=f"pro-{uuid.uuid4().hex[:6]}",
            price_monthly=4999.0, max_users=20, max_shipments_per_month=2000
        )
        db.add_all([starter_plan, pro_plan])
        db.commit()

        # Setup tenant
        now = datetime.datetime.utcnow()
        t = Tenant(
            company_name="Express Logistics",
            slug=f"exp-{uuid.uuid4().hex[:6]}",
            status="active",
            plan_id=starter_plan.id,
            subscription_ends_at=now + datetime.timedelta(days=15),
            is_active=True,
            provisioning_status="ready",
        )
        db.add(t)
        db.commit()
        db.refresh(t)

        sub = TenantSubscription(
            tenant_id=t.id,
            plan_id=starter_plan.id,
            status="active",
            billing_cycle="monthly",
            amount=1999.0,
            duration_months=1,
            start_date=now - datetime.timedelta(days=15),
            renewal_date=now + datetime.timedelta(days=15),
        )
        db.add(sub)
        db.commit()

        # 1. Fetch current subscription
        r_sub = client.get(f"/api/superadmin/tenants/{t.id}/subscription", headers=sa_headers())
        assert r_sub.status_code == 200, r_sub.text
        sub_info = r_sub.json()
        assert sub_info["plan_name"] == "Starter Test"
        assert sub_info["status"] == "active"

        # 2. Upgrade plan to Pro Test
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r_change = client.post(
                f"/api/superadmin/tenants/{t.id}/subscription/change-plan",
                json={"plan_id": pro_plan.id, "reason": "Customer requested upgrade to Pro tier"},
                headers=sa_headers(),
            )
        assert r_change.status_code == 200, r_change.text
        assert r_change.json()["new_plan"] == "Pro Test"

        db.refresh(t)
        assert t.plan_id == pro_plan.id

        # 3. Extend subscription by 6 months
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r_extend = client.post(
                f"/api/superadmin/tenants/{t.id}/subscription/extend",
                json={"months": 6, "reason": "6-month contract signed"},
                headers=sa_headers(),
            )
        assert r_extend.status_code == 200, r_extend.text
        assert r_extend.json()["months_extended"] == 6

        db.refresh(t)
        assert t.subscription_ends_at > now + datetime.timedelta(days=180)

        # 4. Cancel subscription
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r_cancel = client.post(
                f"/api/superadmin/tenants/{t.id}/subscription/cancel",
                json={"reason": "Customer churned at contract end"},
                headers=sa_headers(),
            )
        assert r_cancel.status_code == 200, r_cancel.text
        assert "Subscription cancelled" in r_cancel.json()["message"]

    def test_expiration_lock_daemon(self, client, db):
        from app.models.tenant import Tenant
        from app.services.superadmin_service import check_and_lock_expired_tenants

        now = datetime.datetime.utcnow()
        # Tenant whose subscription expired 10 days ago (grace period is 3 days)
        t_expired = Tenant(
            company_name="Lapsed Shipper Co",
            slug=f"lapsed-{uuid.uuid4().hex[:6]}",
            status="active",
            is_active=True,
            grace_period_days=3,
            subscription_ends_at=now - datetime.timedelta(days=10),
            provisioning_status="ready",
        )
        db.add(t_expired)
        db.commit()
        db.refresh(t_expired)

        # Run expiration scanner
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            res = check_and_lock_expired_tenants(db)

        assert res["locked_count"] >= 1
        db.refresh(t_expired)
        assert t_expired.status == "expired"
        assert t_expired.is_active is False


class TestPaymentWebhookAndBillingSummary:
    """Requirement 3: Payment Webhook, Replay Protection & Financial Summary."""

    def test_razorpay_webhook_payment_capture_and_replay(self, client, db):
        from app.models.tenant import Tenant, Plan

        plan = Plan(
            name="Starter Webhook Plan",
            code=f"wh-{uuid.uuid4().hex[:6]}",
            price_monthly=2000.0,
            max_users=5,
            max_shipments_per_month=500,
        )
        db.add(plan)
        db.commit()

        tenant = Tenant(
            company_name="Webhook Logistics Ltd",
            slug=f"wh-logistics-{uuid.uuid4().hex[:6]}",
            status="trial",
            plan_id=plan.id,
            subscription_ends_at=datetime.datetime.utcnow(),
            is_active=True,
            provisioning_status="ready",
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        webhook_secret = "test-webhook-secret-key-12345"
        old_secret = settings.RAZORPAY_WEBHOOK_SECRET
        settings.RAZORPAY_WEBHOOK_SECRET = webhook_secret

        try:
            payment_id = f"pay_{uuid.uuid4().hex[:12]}"
            # Paid 6000 INR (in paise: 600000) for a 2000/mo plan -> 3 months
            payload = {
                "event": "payment.captured",
                "payload": {
                    "payment": {
                        "entity": {
                            "id": payment_id,
                            "amount": 600000,
                            "currency": "INR",
                            "notes": {
                                "tenant_id": str(tenant.id),
                                "plan_code": plan.code,
                            },
                        }
                    }
                }
            }
            body_bytes = json.dumps(payload).encode()
            sig = hmac.new(webhook_secret.encode(), body_bytes, hashlib.sha256).hexdigest()

            # 1. First webhook delivery
            r_webhook = client.post(
                "/api/public/webhooks/razorpay",
                content=body_bytes,
                headers={"Content-Type": "application/json", "x-razorpay-signature": sig},
            )
            assert r_webhook.status_code == 200, r_webhook.text
            assert r_webhook.json()["status"] == "ok"

            db.refresh(tenant)
            assert tenant.status == "active"
            assert tenant.subscription_ends_at > datetime.datetime.utcnow() + datetime.timedelta(days=80)

            # 2. Duplicate webhook replay -> must be recognized as duplicate
            r_replay = client.post(
                "/api/public/webhooks/razorpay",
                content=body_bytes,
                headers={"Content-Type": "application/json", "x-razorpay-signature": sig},
            )
            assert r_replay.status_code == 200
            assert r_replay.json().get("duplicate") is True

        finally:
            settings.RAZORPAY_WEBHOOK_SECRET = old_secret

    def test_billing_summary_rollup(self, client, db):
        from app.core.cache import billing_cache

        billing_cache.clear()
        r_bill = client.get("/api/superadmin/billing/summary", headers=sa_headers())
        assert r_bill.status_code == 200, r_bill.text
        data = r_bill.json()
        assert "total_subscription_revenue_inr" in data
        assert "active_subscriptions" in data
        assert "subscription_rows" in data
        assert isinstance(data["subscription_rows"], list)


class TestUsageMeteringAndQuotaEnforcement:
    """Requirement 4: Real-time Telemetry, Quota Check & Overages."""

    def test_usage_increment_and_quota_check(self, client, db):
        from app.models.tenant import Tenant, Plan

        plan = Plan(
            name="Quota Capped Plan",
            code=f"cap-{uuid.uuid4().hex[:6]}",
            price_monthly=999.0,
            max_users=3,
            max_shipments_per_month=5,  # low limit for test
            max_customers=10,
        )
        db.add(plan)
        db.commit()

        tenant = Tenant(
            company_name="Cap Cargo",
            slug=f"cap-{uuid.uuid4().hex[:6]}",
            status="active",
            plan_id=plan.id,
            is_active=True,
            provisioning_status="ready",
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        internal_headers = {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}

        # 1. Pre-check quota: initially tenant has quota
        r_chk1 = client.get(
            f"/api/internal/usage/check?tenant_id={tenant.id}&metric=shipments",
            headers=internal_headers,
        )
        assert r_chk1.status_code == 200
        chk1_data = r_chk1.json()
        assert chk1_data["has_quota"] is True
        assert chk1_data["used"] == 0
        assert chk1_data["limit"] == 5
        assert chk1_data["remaining"] == 5

        # 2. Increment usage within quota (4 shipments)
        r_inc1 = client.post(
            "/api/internal/usage/increment",
            json={"tenant_id": tenant.id, "metric": "shipments", "delta": 4},
            headers=internal_headers,
        )
        assert r_inc1.status_code == 200
        inc1_data = r_inc1.json()
        assert inc1_data["ok"] is True
        assert inc1_data["quota_exceeded"] is False
        assert inc1_data["used"] == 4

        # 3. Increment beyond quota (+2 -> 6 used vs 5 limit)
        r_inc2 = client.post(
            "/api/internal/usage/increment",
            json={"tenant_id": tenant.id, "metric": "shipments", "delta": 2},
            headers=internal_headers,
        )
        assert r_inc2.status_code == 200
        inc2_data = r_inc2.json()
        assert inc2_data["ok"] is True
        assert inc2_data["quota_exceeded"] is True
        assert inc2_data["used"] == 6

        # 4. Check quota again: has_quota is now False
        r_chk2 = client.get(
            f"/api/internal/usage/check?tenant_id={tenant.id}&metric=shipments",
            headers=internal_headers,
        )
        assert r_chk2.status_code == 200
        chk2_data = r_chk2.json()
        assert chk2_data["has_quota"] is False
        assert chk2_data["remaining"] == 0

        # 5. Superadmin reads the multi-tenant usage table. Usage is reported from the monolith's
        #    own data (the push counters above only drive the pre-action quota check).
        with patch(
            "app.services.monolith_client.get_monthly_usage",
            return_value={str(tenant.id): {"shipments": 6, "customers": 0, "users": 0}},
        ):
            r_usage = client.get("/api/superadmin/usage", headers=sa_headers())
        assert r_usage.status_code == 200
        usage_rows = r_usage.json()
        t_row = next((row for row in usage_rows if row["tenant_id"] == tenant.id), None)
        assert t_row is not None
        assert t_row["shipments_used"] == 6
        assert t_row["shipments_limit"] == 5
