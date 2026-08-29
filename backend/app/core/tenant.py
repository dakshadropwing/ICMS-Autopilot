import datetime
from typing import Optional
from fastapi import Depends, HTTPException, Header, status
from sqlalchemy.orm import Session
from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.models.tenant import Tenant, TenantFeature


def get_current_tenant_id(
    current_user: User = Depends(get_current_user),
    x_tenant_id: Optional[str] = Header(default=None),
) -> int:
    """Resolve active tenant_id.
    
    For regular tenant staff/customers, returns user's tenant_id (or 1 as default).
    For superadmins (platform owner), allows explicit X-Tenant-ID header when impersonating/filtering,
    otherwise defaults to user's assigned tenant.
    """
    if current_user.role == "superadmin" and x_tenant_id:
        try:
            return int(x_tenant_id)
        except ValueError:
            pass
    return current_user.tenant_id or 1


def get_current_tenant(
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tenant organization not found",
        )
    
    # Check subscription expiration
    now = datetime.datetime.utcnow()
    if tenant.subscription_ends_at:
        grace_days = tenant.grace_period_days or 3
        deadline = tenant.subscription_ends_at + datetime.timedelta(days=grace_days)
        if now > deadline and tenant.status not in ("suspended", "cancelled"):
            tenant.status = "expired"
            tenant.is_active = False
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Subscription expired on {tenant.subscription_ends_at.strftime('%Y-%m-%d')}. Account access locked pending payment renewal.",
            )

    if tenant.status in ("suspended", "expired"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This tenant organization is currently locked due to expired subscription. Please contact support or renew payment.",
        )
    if tenant.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This tenant subscription has been cancelled.",
        )
    return tenant


def require_superadmin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "superadmin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Superadmin platform access required",
        )
    return current_user


def require_tenant_feature(feature_key: str):
    def checker(
        tenant: Tenant = Depends(get_current_tenant),
        db: Session = Depends(get_db),
    ) -> Tenant:
        feat = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == tenant.id,
            TenantFeature.feature_key == feature_key,
        ).first()
        # Default enabled if feature row doesn't explicitly disable it
        if feat and not feat.is_enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Module '{feature_key}' is not enabled for your organization plan.",
            )
        return tenant
    return checker
