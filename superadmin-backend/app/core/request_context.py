"""Per-request tenant context for the request log (mirrors backend/app/core/request_context.py).

The tenant comes only from the verified JWT's `tenant_id` claim (signature-checked in `deps`); the
`X-Tenant-ID` header and other client-supplied identifiers are never used. When the token has no
tenant (platform superadmins) or the request is unauthenticated, the tenant is `None` with source
"unresolved". Health and docs paths are never resolved.
"""
import contextvars
import re
import urllib.parse
from typing import Dict, Optional

UNRESOLVED = "unresolved"

_holder: contextvars.ContextVar[Optional[Dict]] = contextvars.ContextVar("request_tenant_context", default=None)

_SENSITIVE_QUERY_KEY = re.compile(
    r"token|secret|password|passwd|pwd|otp|code|signature|sig|key|auth|credential|email|phone|mobile|session",
    re.IGNORECASE,
)


def begin_request() -> Dict:
    holder = {"tenant_id": None, "tenant_source": UNRESOLVED}
    _holder.set(holder)
    return holder


def set_tenant_from_claims(claims: Optional[dict]) -> None:
    holder = _holder.get()
    tenant_id = (claims or {}).get("tenant_id")
    if holder is None or tenant_id in (None, ""):
        return
    try:
        holder["tenant_id"] = int(tenant_id)
        holder["tenant_source"] = "user"
    except (TypeError, ValueError):
        pass  # malformed claim: stays unresolved


def current_tenant_id() -> Optional[int]:
    holder = _holder.get()
    return holder["tenant_id"] if holder else None


def redact_query(query: str) -> Optional[str]:
    if not query:
        return None
    parts = []
    for pair in query.split("&"):
        name, sep, _value = pair.partition("=")
        parts.append(f"{name}=[redacted]" if sep and _SENSITIVE_QUERY_KEY.search(urllib.parse.unquote(name)) else pair)
    return "&".join(parts)
