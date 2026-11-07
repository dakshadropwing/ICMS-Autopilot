from typing import Optional
from fastapi import Depends, HTTPException, Header, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.core.security import decode_access_token
from app.core.config import settings
from app.core import auth_cookies, request_context, tenant_rate_limit
from app.models.user import User

security = HTTPBearer(auto_error=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    x_api_key: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    raw_token = None
    from_cookie = False
    if credentials:
        raw_token = credentials.credentials
    # Browser apps (X-UniEx-App) authenticate with their httpOnly cookie; it wins over a stray Authorization header.
    cookie_token = auth_cookies.read_access_cookie(request) if request is not None else None
    if cookie_token:
        raw_token, from_cookie = cookie_token, True

    # Check for external developer API Key
    api_key_str = x_api_key if isinstance(x_api_key, str) else None
    if not api_key_str and raw_token and isinstance(raw_token, str) and raw_token.startswith("unx_"):
        api_key_str = raw_token
    if api_key_str:
        from app.services.api_key_service import verify_api_key
        api_key_obj = verify_api_key(api_key_str, db)
        if not api_key_obj:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired API Key",
            )
        user = db.query(User).filter(User.id == api_key_obj.user_id).first()
        if not user:
            user = db.query(User).filter(User.tenant_id == api_key_obj.tenant_id, User.role == "admin").first()
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User associated with API key not found")
        user.tenant_id = api_key_obj.tenant_id
        from app.core import tenant_gate
        tenant_gate.enforce(db, user)
        from app.core import tenant_context
        tenant_context.set_db_tenant_context(db, tenant_id=user.tenant_id, is_superadmin=False)
        request.state.authenticated_tenant_id = user.tenant_id
        request_context.set_tenant_from_user(user)
        tenant_rate_limit.enforce(request, user.tenant_id, user.role)
        return user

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

    from app.services import token_revocation, session_service
    jti = payload.get("jti")
    if token_revocation.is_revoked(db, jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Inactive user")
    if from_cookie:
        auth_cookies.enforce_csrf(request, user.id)
    sid = payload.get("sid")
    if sid:
        session_service.touch_or_reject(db, sid, user)
    from app.core import tenant_gate
    tenant_gate.enforce(db, user, session_service.request_path.get())
    from app.services import settings_store
    settings_store.enforce_ip_allowlist(db, user)
    from app.core import tenant_context
    tenant_context.set_db_tenant_context(
        db,
        tenant_id=user.tenant_id,
        is_superadmin=(user.role == "superadmin"),
    )
    request.state.authenticated_tenant_id = user.tenant_id
    request_context.set_tenant_from_user(user)
    tenant_rate_limit.enforce(request, user.tenant_id, user.role)
    return user


def get_current_user_optional(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    x_api_key: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Optional user dependency: returns User if a valid Bearer token or session cookie is provided, else None."""
    try:
        return get_current_user(request=request, credentials=credentials, x_api_key=x_api_key, db=db)
    except HTTPException as exc:
        if exc.status_code == 403 and (exc.headers or {}).get("X-Tenant-Locked"):
            raise  # a locked organisation is not "anonymous"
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


def get_tenant_id(
    current_user: User = Depends(get_current_user),
    x_tenant_id: Optional[str] = Header(default=None),
    x_tenant_slug: Optional[str] = Header(default=None),
) -> int:
    """Resolve tenant_id for the authenticated user.

    Only superadmins may override via X-Tenant-ID (for cross-tenant operations
    and impersonation). All other roles are strictly scoped to their own
    tenant_id and cannot supply a header override.
    """
    if x_tenant_id and current_user.role == "superadmin":
        try:
            return int(x_tenant_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="X-Tenant-ID header must be a valid integer.",
            )

    if current_user.tenant_id:
        return current_user.tenant_id

    if current_user.role == "superadmin":
        return 1

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="User account is not associated with a tenant organisation. "
               "Contact your administrator.",
    )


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

    # 1. Tenant ID / slug headers — DB-validated, ensuring the tenant exists and is active
    x_tenant_id = request.headers.get("x-tenant-id")
    if x_tenant_id and str(x_tenant_id).strip().isdigit():
        t = db.query(Tenant).filter(Tenant.id == int(str(x_tenant_id).strip())).first()
        if t and t.is_active:
            return t.id

    x_slug = request.headers.get("x-tenant-slug")
    if x_slug:
        t = db.query(Tenant).filter(Tenant.slug == x_slug).first()
        if t and t.is_active:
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


def resolve_tenant_for_authentication(request, db: Session) -> Optional[int]:
    """Resolve login tenant context only from a mapped request host.

    Tenant ID/slug and Origin headers are caller-controlled and remain useful
    for public tenant bootstrap endpoints, but they must not override a
    branded host when deciding whether credentials belong to that domain.
    Unmapped hosts retain the generic/direct API login behavior (no domain
    constraint).
    """
    from app.models.tenant import Tenant, TenantDomain

    host = (request.headers.get("host") or "").split(":")[0].strip().lower()
    if not host or host in ("localhost", "127.0.0.1", "testclient", "testserver"):
        return None

    domain = db.query(TenantDomain).filter(TenantDomain.domain == host).first()
    if not domain:
        return None
    tenant = db.query(Tenant).filter(
        Tenant.id == domain.tenant_id,
        Tenant.is_active.is_(True),
    ).first()
    return tenant.id if tenant else None

