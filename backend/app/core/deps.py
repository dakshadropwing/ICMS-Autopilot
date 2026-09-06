from typing import Optional
from fastapi import Depends, HTTPException, Query, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.core.security import decode_access_token
from app.core.config import settings
from app.models.user import User

security = HTTPBearer(auto_error=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> User:
    raw_token = None
    if credentials:
        raw_token = credentials.credentials
    elif token:
        raw_token = token

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(raw_token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if payload.get("mfa_pending"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA verification required. Complete /auth/mfa/complete-login first.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user_id: int = payload.get("sub")
    if user_id is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")

    from app.core.cache import user_cache
    cache_key = f"user:{user_id}"
    cached_user = user_cache.get(cache_key)
    if cached_user is not None:
        # Re-attach to the active db session
        user = db.merge(cached_user, load=False)
    else:
        user = db.query(User).filter(User.id == int(user_id)).first()
        if user is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
        if user.is_active:
            user_cache.set(cache_key, user, ttl_seconds=120)

    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Inactive user")
    return user


def require_role(*roles: str):
    def checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user
    return checker


def get_tenant_id(current_user: User = Depends(get_current_user)) -> int:
    """Resolve tenant_id for the authenticated user.

    Superadmins have no enforced tenant boundary here — they use the
    X-Tenant-ID header mechanism in core/tenant.py for cross-tenant work.
    For all other users, tenant_id must be set; a missing tenant_id is
    treated as a misconfiguration, NOT silently promoted to tenant 1.
    """
    if current_user.role == "superadmin":
        # Superadmin acts within their own assigned tenant unless X-Tenant-ID
        # is used (handled by core/tenant.py). If the superadmin account itself
        # has no tenant set, raise 400 — do NOT fall back to tenant 1.
        if not current_user.tenant_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Superadmin account has no tenant_id set. "
                       "Supply X-Tenant-ID header or contact the platform administrator.",
            )
        return current_user.tenant_id
    if not current_user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account is not associated with a tenant organisation. "
                   "Contact your administrator.",
        )
    return current_user.tenant_id


def require_tenant_user(current_user: User = Depends(get_current_user)) -> User:
    """Dependency that ensures the current user belongs to a valid tenant.

    Raises 400 if a non-superadmin user has no tenant_id set, preventing
    unauthenticated or misconfigured accounts from accessing tenant data.
    """
    if current_user.role != "superadmin" and not current_user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account is not associated with a tenant organisation.",
        )
    return current_user


def resolve_tenant_from_request(request, db: Session) -> Optional[int]:
    """Identify the tenant based on the incoming request domain/host.

    CRITICAL: Does NOT default to tenant 1. Unknown domains return None.
    This prevents accidental cross-tenant data leaks if an unmapped domain
    receives a request.
    """
    from app.models.tenant import TenantDomain
    import urllib.parse

    origin = request.headers.get("origin")
    host_header = request.headers.get("host")

    domain = None
    if origin:
        parsed = urllib.parse.urlparse(origin)
        domain = parsed.netloc or parsed.path
    elif host_header:
        domain = host_header

    if domain:
        # Strip port if present
        domain = domain.split(":")[0]

        from app.core.cache import tenant_cache
        cache_key = f"domain:{domain}"
        cached_id = tenant_cache.get(cache_key)
        if cached_id is not None:
            return cached_id

        tenant_domain = db.query(TenantDomain).filter(TenantDomain.domain == domain).first()
        if tenant_domain:
            tenant_cache.set(cache_key, tenant_domain.tenant_id, ttl_seconds=300)
            return tenant_domain.tenant_id

    # In development mode, fall back to DEFAULT_TENANT_ID so localhost
    # requests can resolve tenant branding without DB domain entries.
    if settings.ENV in ("development", "dev"):
        default_id = getattr(settings, "DEFAULT_TENANT_ID", None)
        if default_id:
            return int(default_id)

    # Do NOT silently default to tenant 1 in production. Return None so caller can decide behavior.
    return None

