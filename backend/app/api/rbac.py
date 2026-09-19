"""RBAC management API — roles, permissions, and role assignment.

Guarded by the `rbac.manage` permission (superadmin always passes). Lets an
administrator inspect the permission catalog, create/edit custom roles, adjust
which permissions a role grants, and assign a role to a user.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.rbac import (
    PERMISSION_CATALOG,
    ensure_rbac_seeded,
    get_role_permissions,
    require_permission,
    ALL_PERMISSION_CODES,
    can_grant_role,
    can_manage_user,
)
from app.models.rbac import Permission, Role
from app.models.user import User
from app.schemas.rbac import (
    AssignRoleRequest,
    PermissionOut,
    RoleCreate,
    RoleOut,
    RoleUpdate,
)

router = APIRouter(prefix="/rbac", tags=["rbac"])


def _role_to_out(role: Role) -> RoleOut:
    return RoleOut(
        id=role.id,
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        tenant_id=role.tenant_id,
        permissions=sorted(p.code for p in role.permissions),
    )


@router.get("/permissions", response_model=List[PermissionOut])
def list_permissions(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    return db.query(Permission).order_by(Permission.category, Permission.code).all()


@router.get("/roles", response_model=List[RoleOut])
def list_roles(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    q = db.query(Role)
    # Non-superadmins see the shared system roles plus their own tenant's custom
    # roles — never another tenant's custom roles.
    if current_user.role != "superadmin":
        q = q.filter(
            (Role.is_system.is_(True))
            | (Role.tenant_id == current_user.tenant_id)
            | (Role.tenant_id.is_(None))
        )
    roles = q.order_by(Role.is_system.desc(), Role.name).all()
    return [_role_to_out(r) for r in roles]


@router.post("/roles", response_model=RoleOut, status_code=201)
def create_role(
    body: RoleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    name = body.name.strip().lower().replace(" ", "_")
    if db.query(Role).filter(Role.name == name).first():
        raise HTTPException(status_code=409, detail=f"Role '{name}' already exists")

    invalid = [c for c in body.permissions if c not in ALL_PERMISSION_CODES]
    if invalid:
        raise HTTPException(status_code=422, detail=f"Unknown permission(s): {', '.join(invalid)}")

    # Custom roles are owned by the creator's tenant (superadmin creates
    # platform-wide roles with no tenant).
    owner_tenant = None if current_user.role == "superadmin" else current_user.tenant_id
    role = Role(name=name, description=body.description, is_system=False, tenant_id=owner_tenant)
    if body.permissions:
        perms = db.query(Permission).filter(Permission.code.in_(body.permissions)).all()
        role.permissions = perms
    db.add(role)
    db.commit()
    db.refresh(role)
    return _role_to_out(role)


@router.patch("/roles/{role_id}", response_model=RoleOut)
def update_role(
    role_id: int,
    body: RoleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("rbac.manage")),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found")

    # A tenant admin must not edit a shared system role (it would change that
    # role's meaning for every tenant) nor another tenant's custom role.
    if current_user.role != "superadmin":
        if role.is_system:
            raise HTTPException(status_code=403, detail="System roles can only be edited by a platform superadmin.")
        if role.tenant_id is not None and role.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=404, detail="Role not found")

    if body.description is not None:
        role.description = body.description

    if body.permissions is not None:
        invalid = [c for c in body.permissions if c not in ALL_PERMISSION_CODES]
        if invalid:
            raise HTTPException(status_code=422, detail=f"Unknown permission(s): {', '.join(invalid)}")
        perms = db.query(Permission).filter(Permission.code.in_(body.permissions)).all()
        role.permissions = perms

    db.commit()
    db.refresh(role)
    return _role_to_out(role)


@router.delete("/roles/{role_id}", status_code=204)
def delete_role(
    role_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("rbac.manage")),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system:
        raise HTTPException(status_code=400, detail="System roles cannot be deleted")
    # Only the owning tenant (or superadmin) may delete a custom role.
    if current_user.role != "superadmin" and role.tenant_id is not None and role.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="Role not found")
    in_use = db.query(User).filter(User.role == role.name).count()
    if in_use:
        raise HTTPException(
            status_code=409,
            detail=f"Role is assigned to {in_use} user(s); reassign them first",
        )
    db.delete(role)
    db.commit()
    return None


@router.post("/assign", response_model=RoleOut)
def assign_role(
    body: AssignRoleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    role = db.query(Role).filter(Role.name == body.role).first()
    if role is None:
        raise HTTPException(status_code=404, detail=f"Role '{body.role}' not found")

    # Scope the target user to the caller's tenant (superadmin is cross-tenant),
    # so a tenant admin cannot re-role users in other tenants.
    user_q = db.query(User).filter(User.id == body.user_id)
    if current_user.role != "superadmin":
        user_q = user_q.filter(User.tenant_id == current_user.tenant_id)
    user = user_q.first()
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")

    # Prevent privilege escalation: cannot grant a role above your own (or
    # superadmin), and cannot re-role a user who already outranks you.
    if not can_manage_user(current_user, user):
        raise HTTPException(status_code=403, detail="You are not permitted to modify this user.")
    if not can_grant_role(current_user, role.name):
        raise HTTPException(status_code=403, detail=f"You are not permitted to grant the role '{role.name}'.")

    user.role = role.name
    db.commit()
    # Invalidate the cached user so the new role takes effect immediately.
    try:
        from app.core.cache import user_cache
        user_cache.delete(f"user:{user.id}")
    except Exception:
        pass
    return _role_to_out(role)


@router.get("/my-permissions", response_model=List[str])
def my_permissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission()),
):
    """Return the effective permission codes for the calling user."""
    ensure_rbac_seeded(db)
    return sorted(get_role_permissions(db, current_user.role or "customer"))
