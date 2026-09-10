import os
import sys
import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import SessionLocal
from app.models.tenant import Plan, Tenant, TenantSubscription, TenantDomain, TenantBranding

def seed():
    db = SessionLocal()
    try:
        # 1. Plans
        plans_data = [
            {
                "name": "Starter Plan",
                "code": "starter",
                "price_monthly": 2999.0,
                "price_annual": 29990.0,
                "max_users": 5,
                "max_shipments_per_month": 500,
                "max_customers": 1000,
                "features": '{"crm": true, "tracking": true, "invoices": true}'
            },
            {
                "name": "Professional Plan",
                "code": "professional",
                "price_monthly": 7999.0,
                "price_annual": 79990.0,
                "max_users": 25,
                "max_shipments_per_month": 5000,
                "max_customers": 10000,
                "features": '{"crm": true, "tracking": true, "invoices": true, "ai_agent": true, "whatsapp_api": true}'
            },
            {
                "name": "Enterprise Plan",
                "code": "enterprise",
                "price_monthly": 19999.0,
                "price_annual": 199990.0,
                "max_users": 100,
                "max_shipments_per_month": 50000,
                "max_customers": 100000,
                "features": '{"crm": true, "tracking": true, "invoices": true, "ai_agent": true, "whatsapp_api": true, "developer_webhooks": true}'
            }
        ]

        created_plans = {}
        for pdata in plans_data:
            plan = db.query(Plan).filter(Plan.code == pdata["code"]).first()
            if not plan:
                plan = Plan(**pdata)
                db.add(plan)
                db.commit()
                db.refresh(plan)
            created_plans[pdata["code"]] = plan

        # 2. Default Tenant (UniEx)
        tenant = db.query(Tenant).filter(Tenant.slug == "uniex").first()
        if not tenant:
            pro_plan = created_plans.get("professional")
            tenant = Tenant(
                company_name="UniEx Express Logistics",
                slug="uniex",
                legal_name="UniEx Express Pvt Ltd",
                email="admin@uniex.in",
                phone="+91 9876543210",
                address="123 Logistics Hub, Cargo Terminal",
                city="Chennai",
                state="Tamil Nadu",
                country="India",
                gst_number="33AABCU9603R1ZM",
                status="active",
                plan_id=pro_plan.id if pro_plan else None,
                activation_date=datetime.datetime.utcnow(),
                subscription_ends_at=datetime.datetime.utcnow() + datetime.timedelta(days=365),
                is_active=True
            )
            db.add(tenant)
            db.commit()
            db.refresh(tenant)

            domain = TenantDomain(
                tenant_id=tenant.id,
                domain="uniex.santhoshv.xyz",
                is_primary=True,
                is_verified=True,
                ssl_status="active"
            )
            db.add(domain)

            branding = TenantBranding(
                tenant_id=tenant.id,
                primary_color="#2C6E35",
                secondary_color="#FFFFFF",
                white_label_portal_name="UniEx Logistics"
            )
            db.add(branding)

            if pro_plan:
                sub = TenantSubscription(
                    tenant_id=tenant.id,
                    plan_id=pro_plan.id,
                    status="active",
                    billing_cycle="annual",
                    amount=79990.0,
                    currency="INR",
                    start_date=datetime.datetime.utcnow(),
                    renewal_date=datetime.datetime.utcnow() + datetime.timedelta(days=365)
                )
                db.add(sub)

            db.commit()
            print("[OK] Seeded default superadmin plans and UniEx tenant.")
        else:
            print("[OK] Superadmin seed data already present.")
    finally:
        db.close()

if __name__ == "__main__":
    seed()
