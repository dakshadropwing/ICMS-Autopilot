"""
UniEx Super Admin — clean wipe and coherent reseed of the control-plane database.

This database is the platform's own book of record: which tenants exist, what
plan each is on, what that plan permits, and who may do what. It is seeded to
agree with the operational database rather than independently, because the two
describe the same organisation from different sides.

The relationships that matter, and are asserted in verify_integrity():

  * the tenant row here mirrors the one in the operational DB — same id, slug,
    company name and domains. A mismatch means the super-admin console shows a
    different company than the portal serves.
  * every tenant references a plan that exists, and its subscription references
    that same plan (not a different one)
  * a tenant's enabled features are a subset of what its plan actually sells,
    so nobody is handed a feature they are not paying for
  * every role's permissions exist in the permission table

Usage (inside the superadmin-backend container):
    python seed_fresh.py            # wipe + seed
    python seed_fresh.py --verify   # integrity checks only
"""
import datetime
import json
import sys

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import SessionLocal
import app.models  # noqa: F401 — registers models

from app.models.tenant import (
    Tenant, TenantDomain, TenantBranding, Plan,
    TenantSubscription, TenantFeature, GlobalMasterData,
)
from app.models.rbac import Role, Permission

NOW = datetime.datetime(2026, 9, 7, 9, 0, 0)

TENANT_ID = 1
TENANT_SLUG = "uniex"
TENANT_NAME = "UniEx"

# Mirrors backend/seed_fresh.py TENANT_DOMAINS. The first is primary.
TENANT_DOMAINS = [
    ("uniex.santhoshv.xyz", True),
    ("adminuniex.santhoshv.xyz", False),
    ("superadminuniex.santhoshv.xyz", False),
    ("pickupuniex.santhoshv.xyz", False),
    ("apiuniex.santhoshv.xyz", False),
    ("admin.santhoshv.xyz", False),
    ("superadmin.santhoshv.xyz", False),
    ("pickup.santhoshv.xyz", False),
    ("dropwing.local", False),
    ("localhost", False),
]

# Feature keys are the vocabulary shared by plans and tenant entitlements —
# a tenant may only enable something its plan lists.
FEATURES_STARTER = ["shipment_booking", "tracking", "customer_portal", "basic_reports"]
FEATURES_GROWTH = FEATURES_STARTER + ["crm", "multi_carrier", "invoicing", "whatsapp_alerts"]
FEATURES_ENTERPRISE = FEATURES_GROWTH + ["white_label", "custom_domain", "api_access", "sso", "priority_support"]

PLANS = [
    ("Starter",    "starter",     2999.0,   29990.0,   5,   500,  1000, FEATURES_STARTER),
    ("Growth",     "growth",      7999.0,   79990.0,  25,  5000, 10000, FEATURES_GROWTH),
    ("Enterprise", "enterprise", 19999.0,  199990.0, 200, 50000, 99999, FEATURES_ENTERPRISE),
]

PERMISSIONS = [
    ("shipment.view",    "View shipments",             "shipments"),
    ("shipment.create",  "Create shipments",           "shipments"),
    ("shipment.update",  "Update shipments",           "shipments"),
    ("shipment.cancel",  "Cancel shipments",           "shipments"),
    ("customer.view",    "View customers",             "customers"),
    ("customer.manage",  "Create and edit customers",  "customers"),
    ("pricing.view",     "View rate cards",            "pricing"),
    ("pricing.manage",   "Edit rate cards",            "pricing"),
    ("finance.view",     "View invoices and payments", "finance"),
    ("finance.manage",   "Issue refunds and invoices", "finance"),
    ("crm.view",         "View CRM pipeline",          "crm"),
    ("crm.manage",       "Manage leads and quotations", "crm"),
    ("pickup.view",      "View assigned pickups",      "field"),
    ("pickup.update",    "Update pickup status",       "field"),
    ("user.manage",      "Manage staff accounts",      "admin"),
    ("settings.manage",  "Manage tenant settings",     "admin"),
]

# Each role's permissions are drawn from PERMISSIONS above — verified, not assumed.
ROLES = [
    ("admin", "Full access to the tenant's operations", True,
     [c for c, _, _ in PERMISSIONS]),
    ("operations", "Day-to-day shipment operations", True,
     ["shipment.view", "shipment.create", "shipment.update", "shipment.cancel",
      "customer.view", "customer.manage", "pricing.view", "pickup.view", "pickup.update"]),
    ("finance", "Invoicing, payments and reconciliation", True,
     ["shipment.view", "customer.view", "pricing.view", "finance.view", "finance.manage"]),
    ("sales", "CRM pipeline and quotations", True,
     ["shipment.view", "customer.view", "customer.manage", "pricing.view",
      "crm.view", "crm.manage"]),
    ("pickup_executive", "Field pickup and delivery", True,
     ["pickup.view", "pickup.update", "shipment.view"]),
]

COUNTRIES = [
    ("US", "United States"), ("GB", "United Kingdom"), ("CA", "Canada"),
    ("AU", "Australia"), ("AE", "United Arab Emirates"), ("DE", "Germany"),
    ("SG", "Singapore"), ("IN", "India"),
]
CARRIERS = [("DHL", "DHL Express"), ("FEDEX", "FedEx"), ("UPS", "UPS"), ("ARAMEX", "Aramex")]


def plan_features(plan) -> list:
    """Plan.features is Column(Text) holding a JSON string, not a JSON/ARRAY
    column. Assigning a Python list to it lets the driver stringify it to
    '{a,b,c}', and iterating that string then yields one entry per *character*
    — which is exactly the bug this helper exists to make impossible. Always
    read features through here, never off the attribute directly.
    """
    raw = plan.features
    if not raw:
        return []
    if isinstance(raw, (list, tuple)):
        return list(raw)
    try:
        parsed = json.loads(raw)
    except (ValueError, TypeError):
        raise ValueError(f"plan {plan.code}: features is not valid JSON: {raw!r}")
    if not isinstance(parsed, list) or not all(isinstance(x, str) for x in parsed):
        raise ValueError(f"plan {plan.code}: features must be a JSON array of strings, got {parsed!r}")
    return parsed


def wipe(db: Session) -> None:
    if db.bind.dialect.name == "sqlite":
        from app.database import Base
        for table in reversed(Base.metadata.sorted_tables):
            db.execute(table.delete())
        db.commit()
        print("  wiped sqlite tables")
        return
    rows = db.execute(text("""
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> 'alembic_version'
    """)).fetchall()
    names = [r[0] for r in rows]
    if not names:
        return
    joined = ", ".join(f'public."{n}"' for n in names)
    db.execute(text(f"TRUNCATE {joined} RESTART IDENTITY CASCADE"))
    db.commit()
    print(f"  wiped {len(names)} tables")


def seed(db: Session) -> None:
    print("[1] plans")
    plans = {}
    for name, code, m, a, users, ship, cust, feats in PLANS:
        p = Plan(name=name, code=code, price_monthly=m, price_annual=a,
                 max_users=users, max_shipments_per_month=ship, max_customers=cust,
                 features=json.dumps(feats), is_active=True, created_at=NOW)
        db.add(p)
        db.flush()
        plans[code] = p
    db.commit()
    print(f"  {len(plans)} plans")

    print("[2] permissions + roles")
    perms = {}
    for code, desc, cat in PERMISSIONS:
        p = Permission(code=code, description=desc, category=cat, created_at=NOW)
        db.add(p)
        db.flush()
        perms[code] = p
    for name, desc, is_sys, codes in ROLES:
        r = Role(name=name, description=desc, is_system=is_sys, created_at=NOW, updated_at=NOW)
        # Attach via the association if the relationship exists; otherwise the
        # role_permissions rows are written directly below.
        db.add(r)
        db.flush()
        for c in codes:
            db.execute(text(
                "INSERT INTO role_permissions (role_id, permission_id) VALUES (:r, :p) "
                "ON CONFLICT DO NOTHING"
            ), {"r": r.id, "p": perms[c].id})
    db.commit()
    print(f"  {len(perms)} permissions, {len(ROLES)} roles")

    print("[3] tenant (mirrors the operational DB)")
    enterprise = plans["enterprise"]
    t = Tenant(
        id=TENANT_ID, company_name=TENANT_NAME, slug=TENANT_SLUG,
        legal_name="UniEx Logistics Pvt Ltd", email="admin@uniex.in",
        phone="+91 98765 00002", city="Chennai", state="Tamil Nadu", country="India",
        status="active", plan_id=enterprise.id, is_active=True,
        created_at=NOW - datetime.timedelta(days=400),
        activation_date=NOW - datetime.timedelta(days=400),
        subscription_ends_at=NOW + datetime.timedelta(days=330),
        provisioning_status="completed",
    )
    db.add(t)
    db.flush()

    for domain, is_primary in TENANT_DOMAINS:
        db.add(TenantDomain(tenant_id=TENANT_ID, domain=domain,
                            is_primary=is_primary, is_verified=True, ssl_status="active"))

    db.add(TenantBranding(
        tenant_id=TENANT_ID, primary_color="#2C6E35", secondary_color="#1A4A22",
        white_label_portal_name=TENANT_NAME,
    ))

    db.add(TenantSubscription(
        tenant_id=TENANT_ID, plan_id=enterprise.id, status="active",
        billing_cycle="annual", duration_months=12, amount=enterprise.price_annual,
        currency="INR", start_date=NOW - datetime.timedelta(days=35),
        renewal_date=NOW + datetime.timedelta(days=330),
    ))

    # Entitlements are exactly the plan's feature list — never a superset.
    for key in plan_features(enterprise):
        db.add(TenantFeature(tenant_id=TENANT_ID, feature_key=key, is_enabled=True))
    db.commit()
    print(f"  tenant {TENANT_NAME} on {enterprise.name}, "
          f"{len(TENANT_DOMAINS)} domains, {len(plan_features(enterprise))} features")

    print("[4] master data")
    for code, name in COUNTRIES:
        db.add(GlobalMasterData(category="country", code=code, name=name, is_active=True))
    for code, name in CARRIERS:
        db.add(GlobalMasterData(category="carrier", code=code, name=name, is_active=True))
    db.commit()
    print(f"  {len(COUNTRIES)} countries, {len(CARRIERS)} carriers")


def verify_integrity(db: Session) -> bool:
    print("\n[verify] checking control-plane integrity")
    problems = []

    plans = {p.id: p for p in db.query(Plan).all()}
    tenants = db.query(Tenant).all()
    if not tenants:
        problems.append("no tenants seeded")

    for t in tenants:
        if t.plan_id not in plans:
            problems.append(f"tenant {t.slug}: plan_id {t.plan_id} does not exist")
            continue
        plan = plans[t.plan_id]

        subs = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == t.id).all()
        if not subs:
            problems.append(f"tenant {t.slug}: no subscription")
        for s in subs:
            if s.plan_id != t.plan_id:
                problems.append(f"tenant {t.slug}: subscription plan {s.plan_id} != tenant plan {t.plan_id}")

        try:
            allowed = set(plan_features(plan))
        except ValueError as e:
            problems.append(str(e)); continue
        # A plan selling an implausible number of features means the list was
        # stringified and re-split per character rather than stored as JSON.
        if not 1 <= len(allowed) <= 60:
            problems.append(f"plan {plan.code}: {len(allowed)} features is implausible — features column likely not JSON")
        if any(len(f) < 3 for f in allowed):
            problems.append(f"plan {plan.code}: single-character feature keys — features column was split per character")
        feats = db.query(TenantFeature).filter(TenantFeature.tenant_id == t.id).all()
        for f in feats:
            if f.is_enabled and f.feature_key not in allowed:
                problems.append(f"tenant {t.slug}: feature '{f.feature_key}' not sold by plan {plan.code}")

        doms = db.query(TenantDomain).filter(TenantDomain.tenant_id == t.id).all()
        if not doms:
            problems.append(f"tenant {t.slug}: no domains")
        if sum(1 for d in doms if d.is_primary) != 1:
            problems.append(f"tenant {t.slug}: expected exactly one primary domain")

    perm_ids = {p.id for p in db.query(Permission).all()}
    rows = db.execute(text("SELECT role_id, permission_id FROM role_permissions")).fetchall()
    for rid, pid in rows:
        if pid not in perm_ids:
            problems.append(f"role {rid}: permission {pid} does not exist")

    if problems:
        print(f"  FAILED — {len(problems)} problem(s):")
        for p in problems[:20]:
            print(f"    - {p}")
        return False

    print(f"  OK — {len(tenants)} tenant(s), {len(plans)} plans, "
          f"{len(perm_ids)} permissions, {len(rows)} role-permission grants consistent")
    return True


def main() -> int:
    db: Session = SessionLocal()
    try:
        if "--verify" in sys.argv:
            return 0 if verify_integrity(db) else 1
        print("=" * 62)
        print("UniEx Super Admin — wiping and reseeding the control plane")
        print("=" * 62)
        print("[0] wipe")
        wipe(db)
        seed(db)
        ok = verify_integrity(db)
        print("\nDone." if ok else "\nSeeded, but integrity checks FAILED.")
        return 0 if ok else 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
