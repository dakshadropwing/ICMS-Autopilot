"""RBAC for the platform (super-admin) service — catalog, seeding, enforcement.

This service has NO local User table: identity comes from the monolith-issued
JWT (`role`, `sub`, `email` claims). RBAC here therefore works like this:

  * `roles`, `permissions`, `role_permissions` tables (app/models/rbac.py) hold
    the editable mapping for PLATFORM roles (superadmin, support_agent,
    billing_admin, …). This is what the super-admin console's RBAC screen edits.
  * Effective permissions for a request are resolved from the JWT's `role`
    claim against those tables (falling back to the built-in seed).
  * `require_permission(*codes)` is a dependency layered on top of
    `get_current_superadmin_claims`: the caller must already be a superadmin
    (the existing coarse gate), AND hold every requested permission code.

Because `superadmin` is granted every permission by seed, existing behaviour is
preserved while finer-grained platform operator roles become expressible.
"""
from __future__ import annotations

from typing import Dict, List, Set

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_superadmin_claims, get_db


# ---------------------------------------------------------------------------
# Permission catalog — (code, description, category)
# ---------------------------------------------------------------------------
PERMISSION_CATALOG: List[tuple[str, str, str]] = [
    # Tenants
    ("tenants.view", "View tenants", "Tenants"),
    ("tenants.create", "Provision new tenants", "Tenants"),
    ("tenants.update", "Edit tenant details & branding", "Tenants"),
    ("tenants.suspend", "Suspend / activate / cancel tenants", "Tenants"),
    ("tenants.impersonate", "Impersonate a tenant admin", "Tenants"),
    # Plans & billing
    ("plans.view", "View SaaS plans", "Commercial"),
    ("plans.manage", "Create / edit SaaS plans", "Commercial"),
    ("billing.view", "View billing & revenue", "Commercial"),
    ("billing.invoice", "Issue tax invoices and edit the seller profile", "Commercial"),
    ("subscriptions.manage", "Extend / change / cancel subscriptions", "Commercial"),
    ("leads.view", "View website enquiries (marketing leads)", "Commercial"),
    ("leads.manage", "Triage website enquiries", "Commercial"),
    # Features & integrations
    ("features.manage", "Toggle tenant feature flags", "Platform"),
    ("integrations.view", "View platform integrations", "Platform"),
    ("integrations.manage", "Configure carrier/payment integrations", "Platform"),
    ("masterdata.manage", "Manage global master data", "Platform"),
    # Users / KYC / operators (proxied to the monolith)
    ("users.manage", "Manage tenant users", "Users"),
    ("kyc.review", "Review tenant KYC documents", "Compliance"),
    ("operators.manage", "Invite / manage platform operators", "Administration"),
    ("sessions.manage", "View / revoke super-admin sessions", "Security"),
    # Support
    ("support.view", "View platform support conversations", "Support"),
    ("support.respond", "Respond to platform support chat", "Support"),
    # Audit & maintenance
    ("audit.view", "View audit logs", "Security"),
    ("maintenance.run", "Run maintenance jobs & reminders", "Operations"),
    # Administration
    ("rbac.manage", "Manage platform roles & permissions", "Administration"),
]

ALL_PERMISSION_CODES: List[str] = [c for c, _d, _cat in PERMISSION_CATALOG]

# Built-in platform roles (name -> description).
SYSTEM_ROLES: Dict[str, str] = {
    "superadmin": "Platform owner — unrestricted platform access",
    "support_agent": "Platform support agent — live chat & tenant support",
    "billing_admin": "Billing administrator — plans, billing, subscriptions",
    "onboarding_manager": "Onboarding manager — tenant provisioning & features",
    "auditor": "Read-only auditor — dashboards, audit logs, billing",
}

DEFAULT_ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "superadmin": list(ALL_PERMISSION_CODES),
    "support_agent": [
        "tenants.view", "support.view", "support.respond",
        "users.manage", "audit.view",
    ],
    "billing_admin": [
        "tenants.view", "plans.view", "plans.manage",
        "billing.view", "billing.invoice", "subscriptions.manage", "audit.view",
    ],
    "onboarding_manager": [
        "tenants.view", "tenants.create", "tenants.update",
        "features.manage", "integrations.view", "masterdata.manage",
        "users.manage", "kyc.review",
    ],
    "auditor": [
        "tenants.view", "plans.view", "billing.view", "audit.view",
        "integrations.view", "support.view",
    ],
}


# ---------------------------------------------------------------------------
# Seeding (idempotent, runtime)
# ---------------------------------------------------------------------------
def ensure_rbac_seeded(db: Session) -> None:
    from app.models.rbac import Permission, Role

    existing_perms = {p.code: p for p in db.query(Permission).all()}
    changed = False
    for code, desc, category in PERMISSION_CATALOG:
        if code not in existing_perms:
            p = Permission(code=code, description=desc, category=category)
            db.add(p)
            existing_perms[code] = p
            changed = True
    if changed:
        db.flush()

    existing_roles = {r.name: r for r in db.query(Role).all()}
    for name, desc in SYSTEM_ROLES.items():
        if name not in existing_roles:
            role = Role(name=name, description=desc, is_system=True)
            db.add(role)
            db.flush()
            existing_roles[name] = role
            for code in DEFAULT_ROLE_PERMISSIONS.get(name, []):
                perm = existing_perms.get(code)
                if perm is not None:
                    role.permissions.append(perm)
            changed = True

    if changed:
        db.commit()


def get_role_permissions(db: Session, role_name: str) -> Set[str]:
    if role_name == "superadmin":
        return set(ALL_PERMISSION_CODES)
    from app.models.rbac import Role

    role = db.query(Role).filter(Role.name == role_name).first()
    if role is not None:
        return {p.code for p in role.permissions}
    return set(DEFAULT_ROLE_PERMISSIONS.get(role_name, []))


# ---------------------------------------------------------------------------
# Enforcement dependency
# ---------------------------------------------------------------------------
def require_permission(*required_codes: str):
    """Dependency: superadmin gate + hold every requested permission code.

    NOTE: `get_current_superadmin_claims` already 403s anything whose `role`
    claim isn't `superadmin`. That means, today, every caller is a superadmin
    and passes all permission checks. The role/permission tables and this
    dependency exist so that finer platform-operator roles can be introduced
    (and enforced here) without touching call sites — the monolith simply needs
    to start minting those role names into the JWT.
    """

    def checker(
        claims: dict = Depends(get_current_superadmin_claims),
        db: Session = Depends(get_db),
    ) -> dict:
        role = claims.get("role") or ""
        if role == "superadmin":
            return claims
        ensure_rbac_seeded(db)
        held = get_role_permissions(db, role)
        missing = [c for c in required_codes if c not in held]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission(s): {', '.join(missing)}",
            )
        return claims

    return checker
