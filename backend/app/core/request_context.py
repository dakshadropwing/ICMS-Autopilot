"""Per-request tenant context for the logging and audit layers.

The tenant recorded here only ever comes from server-side sources:
  * "user"   - the authenticated user's own `tenant_id` (set by `get_current_user` once the token
               has been verified and the user row loaded), or
  * "domain" - the request's Origin/Host looked up in the registered `tenant_domains`.
Client-supplied tenant identifiers (X-Tenant-ID / X-Tenant-Slug headers, `domain` query parameter,
request bodies) are never used here. When neither source resolves, the tenant is reported as
`None` / source "unresolved"; nothing falls back to client input and nothing about why is logged.

The context is a mutable holder created by `AuditLogMiddleware` for each request, so values set while
the route runs (in a worker thread) are visible to the middleware when it writes the log line.
"""
import contextvars
import re
import urllib.parse
from typing import Dict, Optional

UNRESOLVED = "unresolved"

_holder: contextvars.ContextVar[Optional[Dict]] = contextvars.ContextVar("request_tenant_context", default=None)

# Query-string parameters whose values must not reach the logs.
_SENSITIVE_QUERY_KEY = re.compile(
    r"token|secret|password|passwd|pwd|otp|code|signature|sig|key|auth|credential|email|phone|mobile|session",
    re.IGNORECASE,
)


def begin_request(request_id: Optional[str] = None) -> Dict:
    holder = {"tenant_id": None, "tenant_source": UNRESOLVED, "request_id": request_id}
    _holder.set(holder)
    return holder


def current_request_id() -> Optional[str]:
    holder = _holder.get()
    return holder.get("request_id") if holder else None


def set_tenant(tenant_id: Optional[int], source: str) -> None:
    holder = _holder.get()
    if holder is not None and tenant_id is not None:
        holder["tenant_id"] = int(tenant_id)
        holder["tenant_source"] = source


def set_tenant_from_user(user) -> None:
    """Called after authentication succeeded: the user's own tenant, never a header."""
    tenant_id = getattr(user, "tenant_id", None)
    if tenant_id:
        set_tenant(tenant_id, "user")


def current_tenant_id() -> Optional[int]:
    holder = _holder.get()
    return holder["tenant_id"] if holder else None


def resolve_domain_tenant(origin: Optional[str], host: Optional[str]) -> Optional[int]:
    """Tenant for a registered domain (Origin first, then Host), or None. Same mapping the app uses
    for tenant domains, minus the client-supplied tenant headers and `domain` query parameter."""
    domain = None
    if origin:
        parsed = urllib.parse.urlparse(origin)
        domain = parsed.netloc or parsed.path
    elif host:
        domain = host
    if not domain:
        return None
    domain = domain.split(":")[0].strip().lower()
    if not domain or domain in ("localhost", "127.0.0.1", "testclient", "testserver"):
        return None

    from app.core.cache import tenant_cache
    cache_key = f"domain:{domain}"
    cached = tenant_cache.get(cache_key)
    if cached is not None:
        return cached

    from app.database import SessionLocal
    from app.models.tenant import TenantDomain
    db = SessionLocal()
    try:
        row = db.query(TenantDomain).filter(TenantDomain.domain == domain).first()
        if row:
            tenant_cache.set(cache_key, row.tenant_id, ttl_seconds=300)
            return row.tenant_id
    except Exception:
        return None
    finally:
        db.close()
    return None


def redact_query(query: str) -> Optional[str]:
    """Keep parameter names, drop values of anything that looks like a secret or personal data."""
    if not query:
        return None
    parts = []
    for pair in query.split("&"):
        name, sep, _value = pair.partition("=")
        parts.append(f"{name}=[redacted]" if sep and _SENSITIVE_QUERY_KEY.search(urllib.parse.unquote(name)) else pair)
    return "&".join(parts)
