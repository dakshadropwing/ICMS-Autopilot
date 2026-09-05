"""Platform RBAC management API — roles & permissions.

Mounted at /api/superadmin/rbac. Guarded by the `rbac.manage` permission
(superadmin always passes). Powers the super-admin console's RBAC screen.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.rbac import (
    ALL_PERMISSION_CODES,
    ensure_rbac_seeded,
    require_permission,
)
from app.models.rbac import Permission, Role
from app.schemas.rbac import PermissionOut, RoleCreate, RoleOut, RoleUpdate

router = APIRouter(prefix="/superadmin/rbac", tags=["RBAC"])


def _role_to_out(role: Role) -> RoleOut:
    return RoleOut(
        id=role.id,
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        permissions=sorted(p.code for p in role.permissions),
    )


@router.get("/permissions", response_model=List[PermissionOut])
def list_permissions(
    db: Session = Depends(get_db),
    _: dict = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    return db.query(Permission).order_by(Permission.category, Permission.code).all()


@router.get("/roles", response_model=List[RoleOut])
def list_roles(
    db: Session = Depends(get_db),
    _: dict = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    roles = db.query(Role).order_by(Role.is_system.desc(), Role.name).all()
    return [_role_to_out(r) for r in roles]


@router.post("/roles", response_model=RoleOut, status_code=201)
def create_role(
    body: RoleCreate,
    db: Session = Depends(get_db),
    _: dict = Depends(require_permission("rbac.manage")),
):
    ensure_rbac_seeded(db)
    name = body.name.strip().lower().replace(" ", "_")
    if db.query(Role).filter(Role.name == name).first():
        raise HTTPException(status_code=409, detail=f"Role '{name}' already exists")
    invalid = [c for c in body.permissions if c not in ALL_PERMISSION_CODES]
    if invalid:
        raise HTTPException(status_code=422, detail=f"Unknown permission(s): {', '.join(invalid)}")
    role = Role(name=name, description=body.description, is_system=False)
    if body.permissions:
        role.permissions = db.query(Permission).filter(Permission.code.in_(body.permissions)).all()
    db.add(role)
    db.commit()
    db.refresh(role)
    return _role_to_out(role)


@router.patch("/roles/{role_id}", response_model=RoleOut)
def update_role(
    role_id: int,
    body: RoleUpdate,
    db: Session = Depends(get_db),
    _: dict = Depends(require_permission("rbac.manage")),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found")
    if body.description is not None:
        role.description = body.description
    if body.permissions is not None:
        invalid = [c for c in body.permissions if c not in ALL_PERMISSION_CODES]
        if invalid:
            raise HTTPException(status_code=422, detail=f"Unknown permission(s): {', '.join(invalid)}")
        role.permissions = db.query(Permission).filter(Permission.code.in_(body.permissions)).all()
    db.commit()
    db.refresh(role)
    return _role_to_out(role)


@router.delete("/roles/{role_id}", status_code=204)
def delete_role(
    role_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_permission("rbac.manage")),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system:
        raise HTTPException(status_code=400, detail="System roles cannot be deleted")
    db.delete(role)
    db.commit()
    return None
