import datetime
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


def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Optional user dependency: returns User if valid Bearer token provided, else None."""
    try:
        return get_current_user(credentials=credentials, token=token, db=db)
    except HTTPException:
        return None


def require_role(*roles: str):
    def checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user
    return checker


def _assert_tenant_active(db: Session, tenant_id: int) -> None:
    """B3 — subscription enforcement on tenant-scoped data routes.

    Blocks requests from a tenant whose subscription is inactive
    (suspended / cancelled, or expired past its grace period). Active / trial /
    pending tenants pass. Superadmin is exempt (checked by the caller). This is
    the single request-time gate that stops an already-issued JWT from working
    after a tenant is locked — enforcement previously only ran at login/CRM.
    """
    from app.models.tenant import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant is None:
        return
    now = datetime.datetime.utcnow()
    # Lazily flip an over-grace subscription to expired (mirrors get_current_tenant).
    if tenant.subscription_ends_at and tenant.status not in ("suspended", "cancelled", "expired"):
        grace = tenant.grace_period_days or 3
        if now > tenant.subscription_ends_at + datetime.timedelta(days=grace):
            tenant.status = "expired"
            tenant.is_active = False
            db.commit()
    if tenant.status in ("suspended", "expired", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your organisation's subscription is inactive. "
                   "Please contact your administrator to restore access.",
        )


def get_tenant_id(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> int:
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
    _assert_tenant_active(db, current_user.tenant_id)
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
    from app.models.tenant import Tenant, TenantDomain
    import urllib.parse

    # 1. Check explicit tenant headers if passed by frontend portal or API clients
    x_tid = request.headers.get("x-tenant-id")
    if x_tid:
        try:
            return int(x_tid)
        except ValueError:
            pass

    x_slug = request.headers.get("x-tenant-slug")
    if x_slug:
        t = db.query(Tenant).filter(Tenant.slug == x_slug).first()
        if t:
            return t.id

    # 2. Check Origin, Host header, or Query param domain
    query_param_domain = request.query_params.get("domain") if hasattr(request, "query_params") else None
    origin = request.headers.get("origin")
    host_header = request.headers.get("host")

    domain = None
    if query_param_domain:
        domain = query_param_domain
    elif origin:
        parsed = urllib.parse.urlparse(origin)
        domain = parsed.netloc or parsed.path
    elif host_header:
        domain = host_header

    if domain:
        # Strip port if present
        domain = domain.split(":")[0].strip().lower()

        if domain not in ("localhost", "127.0.0.1", "testclient", "testserver"):
            from app.core.cache import tenant_cache
            cache_key = f"domain:{domain}"
            cached_id = tenant_cache.get(cache_key)
            if cached_id is not None:
                return cached_id

            tenant_domain = db.query(TenantDomain).filter(TenantDomain.domain == domain).first()
            if tenant_domain:
                tenant_cache.set(cache_key, tenant_domain.tenant_id, ttl_seconds=300)
                return tenant_domain.tenant_id

    # Do not force tenant 1 on unmapped localhost/direct logins so multi-tenant accounts can authenticate.
    return None

