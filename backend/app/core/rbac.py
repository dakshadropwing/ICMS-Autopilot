"""Role-Based Access Control (RBAC) — permission catalog, seeding, enforcement.

The platform historically authorised requests with coarse role-name checks
(`require_role("admin", ...)`). This module adds a proper, database-backed
roles-and-permissions layer on top of that, WITHOUT breaking the existing
string `User.role` column:

  * `roles`, `permissions`, `role_permissions` tables (see app/models/rbac.py)
    hold the editable mapping.
  * `User.role` (a string) still identifies which Role a user has, by name.
  * `PERMISSION_CATALOG` is the canonical list of permission codes the code
    knows how to check. `DEFAULT_ROLE_PERMISSIONS` is the seed granted to the
    built-in system roles the first time the tables are populated.
  * `require_permission(*codes)` is a FastAPI dependency that resolves the
    caller's effective permissions (from the DB, falling back to the seed) and
    enforces that they hold every requested code. `superadmin` always passes.

Enforcement is additive: existing endpoints keep their `require_role` guards;
new endpoints (live support, RBAC management) use `require_permission`.
"""
from __future__ import annotations

from typing import Dict, List, Optional, Set

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.models.user import User


# ---------------------------------------------------------------------------
# Role hierarchy — used to prevent privilege escalation on role assignment.
# Higher rank = more privileged. A user may never create/grant a role that
# outranks their own, and only a superadmin may grant `superadmin`.
# ---------------------------------------------------------------------------
ROLE_RANK: Dict[str, int] = {
    "customer": 0,
    "driver": 10,
    "pickup_executive": 10,
    "crm": 20,
    "marketing": 20,
    "finance": 20,
    "operations": 30,
    "hub_manager": 40,
    "admin": 90,
    "superadmin": 100,
}


def role_rank(role_name: Optional[str]) -> int:
    return ROLE_RANK.get(role_name or "customer", 0)


def can_grant_role(actor: User, target_role: str) -> bool:
    """Whether `actor` may create a user with, or assign, `target_role`.

    - superadmin may grant anything;
    - nobody else may grant `superadmin`;
    - otherwise the target role must not outrank the actor.
    """
    if actor.role == "superadmin":
        return True
    if target_role == "superadmin":
        return False
    return role_rank(target_role) <= role_rank(actor.role)


def can_manage_user(actor: User, target: User) -> bool:
    """Whether `actor` may modify `target` (deactivate / rename / re-role).

    A non-superadmin may never act on a user who *outranks* them (e.g. an admin
    cannot deactivate or demote a superadmin). Peers of equal rank (admin↔admin
    within a tenant) and lower-ranked users are manageable, so routine tenant
    administration does not require platform-superadmin involvement.
    """
    if actor.role == "superadmin":
        return True
    if actor.id == target.id:
        return True
    return role_rank(target.role) <= role_rank(actor.role)


# ---------------------------------------------------------------------------
# Permission catalog — (code, description, category)
# ---------------------------------------------------------------------------
PERMISSION_CATALOG: List[tuple[str, str, str]] = [
    # Shipments
    ("shipments.view", "View shipments", "Shipments"),
    ("shipments.create", "Create shipments", "Shipments"),
    ("shipments.update", "Update shipments", "Shipments"),
    ("shipments.delete", "Delete / cancel shipments", "Shipments"),
    # Tracking & fulfilment
    ("tracking.view", "View tracking events", "Operations"),
    ("tracking.update", "Add tracking / delivery updates", "Operations"),
    ("fulfilment.manage", "Manage pickups, PODs, NDRs, cash", "Operations"),
    # Customers & users
    ("users.view", "View users / customers", "Users"),
    ("users.manage", "Create / update / deactivate users", "Users"),
    # KYC & compliance
    ("kyc.view", "View KYC documents", "Compliance"),
    ("kyc.review", "Approve / reject KYC documents", "Compliance"),
    # Pricing
    ("pricing.view", "View pricing configuration", "Commercial"),
    ("pricing.manage", "Edit pricing rules & rate cards", "Commercial"),
    ("coupons.manage", "Manage discount coupons", "Commercial"),
    # Finance
    ("finance.view", "View payments & settlements", "Finance"),
    ("finance.manage", "Manage payments, refunds, wallet, incentives", "Finance"),
    # CRM
    ("crm.view", "View CRM leads & accounts", "CRM"),
    ("crm.manage", "Manage CRM leads & accounts", "CRM"),
    # Support
    ("support.view", "View support tickets & conversations", "Support"),
    ("support.respond", "Reply to support tickets & live chat", "Support"),
    # Carriers
    ("carriers.manage", "Configure carrier integrations", "Operations"),
    # Reporting
    ("reports.view", "View analytics & reports", "Reporting"),
    # Administration
    ("tenant.manage", "Manage tenant settings & branding", "Administration"),
    ("rbac.manage", "Manage roles & permissions", "Administration"),
    # Hubs
    ("hubs.manage", "Create, edit, delete hubs", "Hubs"),
    ("hubs.view", "View hub list and details", "Hubs"),
    ("hub.staff.manage", "Assign/create staff within own hub", "Hubs"),
    ("hub.staff.view", "View staff roster and shipments for own hub", "Hubs"),
]

ALL_PERMISSION_CODES: List[str] = [c for c, _d, _cat in PERMISSION_CATALOG]

# Built-in system roles (name -> description). These are created/updated on
# seed and cannot be deleted through the API.
SYSTEM_ROLES: Dict[str, str] = {
    "superadmin": "Platform owner — unrestricted access",
    "admin": "Tenant administrator — full access within the organisation",
    "operations": "Operations staff — shipments, tracking, fulfilment, support",
    "finance": "Finance staff — payments, wallet, settlements",
    "crm": "CRM staff — leads, accounts, support",
    "marketing": "Marketing & CRM staff — leads, marketing campaigns, content, coupons",
    "driver": "Delivery / pickup executive — field operations",
    "pickup_executive": "Pickup executive — field operations",
    "hub_manager": "Hub manager — manages staff and shipments for their assigned hub",
    "customer": "End customer — own shipments and support only",
}

# Seed grants for each system role. `superadmin` is handled specially (all).
DEFAULT_ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "superadmin": list(ALL_PERMISSION_CODES),
    "admin": list(ALL_PERMISSION_CODES),
    "operations": [
        "shipments.view", "shipments.create", "shipments.update",
        "tracking.view", "tracking.update", "fulfilment.manage",
        "users.view", "kyc.view", "kyc.review",
        "support.view", "support.respond", "reports.view",
        "hubs.view", "hub.staff.view",
    ],
    "finance": [
        "finance.view", "finance.manage", "reports.view",
        "shipments.view", "pricing.view",
    ],
    "crm": [
        "crm.view", "crm.manage", "users.view",
        "support.view", "support.respond", "reports.view",
    ],
    "marketing": [
        "crm.view", "crm.manage", "users.view",
        "coupons.manage", "support.view", "support.respond", "reports.view",
    ],
    "driver": [
        "shipments.view", "tracking.view", "tracking.update", "fulfilment.manage",
    ],
    "pickup_executive": [
        "shipments.view", "tracking.view", "tracking.update", "fulfilment.manage",
    ],
    "hub_manager": [
        "hubs.view", "hub.staff.manage", "hub.staff.view",
        "shipments.view", "tracking.view",
    ],
    "customer": [
        "shipments.view", "support.view",
    ],
}


# ---------------------------------------------------------------------------
# Seeding (idempotent, runtime)
# ---------------------------------------------------------------------------
def ensure_rbac_seeded(db: Session) -> None:
    """Create any missing catalog permissions and system roles + grants.

    Idempotent: safe to call on every RBAC request. Only inserts what's
    missing; never removes an operator's custom edits.
    """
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
        role = existing_roles.get(name)
        if role is None:
            role = Role(name=name, description=desc, is_system=True)
            db.add(role)
            db.flush()
            existing_roles[name] = role
            # grant seed permissions
            for code in DEFAULT_ROLE_PERMISSIONS.get(name, []):
                perm = existing_perms.get(code)
                if perm is not None:
                    role.permissions.append(perm)
            changed = True

    if changed:
        db.commit()


def get_role_permissions(db: Session, role_name: str) -> Set[str]:
    """Return the set of permission codes effective for `role_name`.

    Prefers the editable DB mapping; falls back to the built-in seed if the
    role has no row yet. `superadmin` always resolves to every permission.
    """
    if role_name == "superadmin":
        return set(ALL_PERMISSION_CODES)

    from app.models.rbac import Role

    role = db.query(Role).filter(Role.name == role_name).first()
    if role is not None:
        return {p.code for p in role.permissions}
    # Unseeded role — fall back to the default grant if we know it.
    return set(DEFAULT_ROLE_PERMISSIONS.get(role_name, []))


# ---------------------------------------------------------------------------
# Enforcement dependency
# ---------------------------------------------------------------------------
def require_permission(*required_codes: str):
    """FastAPI dependency enforcing that the caller holds every given code."""

    def checker(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        if current_user.role == "superadmin":
            return current_user
        ensure_rbac_seeded(db)
        held = get_role_permissions(db, current_user.role or "customer")
        missing = [c for c in required_codes if c not in held]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission(s): {', '.join(missing)}",
            )
        return current_user

    return checker


def user_has_permission(db: Session, user: User, code: str) -> bool:
    """Imperative check for use inside handlers (not a dependency)."""
    if user.role == "superadmin":
        return True
    return code in get_role_permissions(db, user.role or "customer")


def require_hub_access(current_user: User, hub_id: int, *, manage: bool = False) -> None:
    """Raise 403 unless `current_user` may act on the hub identified by `hub_id`.

    Called imperatively inside a handler (after `require_permission` has
    already confirmed the caller holds the relevant capability in general) to
    additionally confirm this is *their* hub. Mirrors the existing
    `can_manage_user` pattern of layering an imperative resource-ownership
    check on top of a coarse role/permission gate.

    - superadmin / admin: unrestricted.
    - operations: read-only across every hub in their tenant (`manage=True`
      always denied).
    - hub_manager: only their own hub (`current_user.hub_id == hub_id`), for
      both viewing and managing.
    - anyone else: denied.
    """
    if current_user.role in ("superadmin", "admin"):
        return
    if current_user.role == "operations" and not manage:
        return
    if current_user.role == "hub_manager" and current_user.hub_id == hub_id:
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this hub.")
