from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core import auth_cookies
from app.core.config import settings
from app.core.deps import get_db, require_role, get_tenant_id, get_current_user_optional, resolve_tenant_from_request
from app.models.package_category import PackageCategory
from app.schemas.package_category import PackageCategoryCreate, PackageCategoryUpdate, PackageCategoryOut
from app.api.admin import ADMIN_ROLES

router = APIRouter(prefix="/package-categories", tags=["package_categories"])

@router.get("", response_model=List[PackageCategoryOut])
def list_categories(
    request: Request,
    active_only: bool = False,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user_optional),
):
    """List all package categories for the current tenant.
    Publicly accessible to logged-in users (like customers) or guests via tenant domain resolution.
    """
    # A request that presents credentials but fails authentication (expired or
    # revoked token) must 401 so clients refresh their session. Falling through
    # to the guest path would silently return another tenant's categories.
    if current_user is None and (request.headers.get("authorization") or auth_cookies.read_access_cookie(request)):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    tenant_id = None
    if current_user and getattr(current_user, "tenant_id", None):
        tenant_id = current_user.tenant_id
    else:
        tenant_id = resolve_tenant_from_request(request, db) or settings.DEFAULT_TENANT_ID

    q = db.query(PackageCategory).filter(
        (PackageCategory.tenant_id == tenant_id) | (PackageCategory.tenant_id.is_(None))
    )
    if active_only:
        q = q.filter(PackageCategory.is_active.is_(True))

    return q.order_by(PackageCategory.label.asc()).all()

@router.post("", response_model=PackageCategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    req: PackageCategoryCreate,
    db: Session = Depends(get_db),
    current_user = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id)
):
    """Admin only: create a new category"""
    cat = PackageCategory(**req.model_dump(), tenant_id=tenant_id)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat

@router.put("/{cat_id}", response_model=PackageCategoryOut)
def update_category(
    cat_id: int,
    req: PackageCategoryUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id)
):
    """Admin only: update an existing category"""
    cat = db.query(PackageCategory).filter(
        PackageCategory.id == cat_id,
        PackageCategory.tenant_id == tenant_id
    ).first()
    if not cat:
        raise HTTPException(404, "Category not found")
    
    for k, v in req.model_dump(exclude_unset=True).items():
        setattr(cat, k, v)
    
    db.commit()
    db.refresh(cat)
    return cat

@router.delete("/{cat_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    cat_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id)
):
    """Admin only: Delete a category (or maybe just deactivate it)"""
    cat = db.query(PackageCategory).filter(
        PackageCategory.id == cat_id,
        PackageCategory.tenant_id == tenant_id
    ).first()
    if not cat:
        raise HTTPException(404, "Category not found")
    
    db.delete(cat)
    db.commit()
    return None
