"""
UniEx ICMS — Production Domain Mapping Seeder

Maps the live production hostnames to the primary tenant (id=1) via the
TenantDomain table. This is required for `resolve_tenant_from_request()`
(app/core/deps.py) to identify a tenant from the request's Origin/Host
header — in production it intentionally does NOT fall back to a default
tenant id, so unmapped domains 404 on /api/tenant/public/config and any
other domain-resolved endpoint.

Idempotent — safe to run multiple times; skips domains that already exist.

Usage (inside the backend container):
    python seed_tenant_domains.py
"""
from sqlalchemy.orm import Session

from app.database import SessionLocal
import app.models  # noqa: F401 — load all SQLAlchemy models
from app.models.tenant import Tenant, TenantDomain

PRIMARY_TENANT_ID = 1

# All hostnames the frontend apps are served from in production.
# Both naming schemes are live in DNS (short form and "*uniex" form point at
# the same Cloudflare-proxied host) — map both so resolve_tenant_from_request
# (which checks the browser's Origin header first) matches whichever one is
# actually being used to reach the app.
PRODUCTION_DOMAINS = [
    "uniex.santhoshv.xyz",        # unified-portal (customer-facing)
    "uniexcourierandcargo.com",   # unified-portal static hosting (custom domain)
    "adminuniex.santhoshv.xyz",   # tenant admin panel (long form)
    "admin.santhoshv.xyz",        # tenant admin panel (short form, actually in use)
    "superadminuniex.santhoshv.xyz",  # platform / super-admin console (long form)
    "superadmin.santhoshv.xyz",   # platform / super-admin console (short form)
    "pickupuniex.santhoshv.xyz",  # field/delivery portal (long form)
    "pickup.santhoshv.xyz",       # field/delivery portal (short form)
    "apiuniex.santhoshv.xyz",     # backend API host itself (Host header fallback)
    "44.211.160.191",             # direct public IP access
]


def run(db: Session) -> None:
    tenant = db.query(Tenant).filter(Tenant.id == PRIMARY_TENANT_ID).first()
    if not tenant:
        print(f"ERROR: tenant id={PRIMARY_TENANT_ID} does not exist. Run seed_demo_data.py first.")
        return

    created, skipped = [], []
    for domain in PRODUCTION_DOMAINS:
        existing = db.query(TenantDomain).filter(TenantDomain.domain == domain).first()
        if existing:
            skipped.append(domain)
            continue
        db.add(TenantDomain(
            tenant_id=PRIMARY_TENANT_ID,
            domain=domain,
            is_primary=(domain == "uniex.santhoshv.xyz"),
            is_verified=True,
            ssl_status="active",
        ))
        created.append(domain)

    db.commit()

    print("=" * 60)
    print("TENANT DOMAIN MAPPING SEED COMPLETE")
    print("=" * 60)
    for d in created:
        print(f"   + Mapped {d} -> tenant_id={PRIMARY_TENANT_ID}")
    for d in skipped:
        print(f"   = Already mapped: {d}")
    print("=" * 60)


if __name__ == "__main__":
    session = SessionLocal()
    try:
        run(session)
    finally:
        session.close()
