"""
Secure impersonation exchange code store.

Exchange codes are single-use, 5-minute TTL tokens that let the super admin
open a tenant admin session without ever exposing the underlying JWT in a URL
or via localStorage token-swapping.

Flow:
  1. POST /api/superadmin/impersonate/{tenant_id}
       → backend generates JWT internally, wraps it behind a random exchange code
       → returns { exchange_code, tenant_id, tenant_name, expires_in }
  2. Super admin frontend opens admin.{domain}?imp={exchange_code}
  3. Admin app: on mount, calls POST /api/auth/impersonation/redeem with the code
       → backend looks up code, deletes it (single-use), returns { access_token, ... }
  4. Admin app stores the JWT, shows impersonation banner, removes ?imp from URL

The code in the URL is safe: it is a random hex UUID (not decodable), expires
in 5 minutes, is single-use, and resolves to a tenant-scoped JWT only.

Production note: This store is in-process and is lost on process restart.
For multi-instance deployments, replace with Redis (SETEX + DEL).
"""
import datetime
import uuid
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ImpersonationSession:
    exchange_code: str
    access_token: str
    tenant_id: int
    tenant_name: str
    superadmin_email: str
    audit_ref: str
    expires_at: datetime.datetime = field(
        default_factory=lambda: datetime.datetime.utcnow() + datetime.timedelta(minutes=5)
    )


_store: dict[str, ImpersonationSession] = {}

_TTL_MINUTES = 5


def create_exchange_code(
    access_token: str,
    tenant_id: int,
    tenant_name: str,
    superadmin_email: str,
) -> ImpersonationSession:
    _purge_expired()
    code = uuid.uuid4().hex + uuid.uuid4().hex  # 64 hex chars
    audit_ref = uuid.uuid4().hex[:16]
    session = ImpersonationSession(
        exchange_code=code,
        access_token=access_token,
        tenant_id=tenant_id,
        tenant_name=tenant_name,
        superadmin_email=superadmin_email,
        audit_ref=audit_ref,
    )
    _store[code] = session
    return session


def redeem_exchange_code(code: str) -> Optional[ImpersonationSession]:
    """Validate and consume a code. Returns None if invalid, expired, or already used."""
    _purge_expired()
    session = _store.pop(code, None)
    if session is None:
        return None
    if datetime.datetime.utcnow() > session.expires_at:
        return None
    return session


def _purge_expired() -> None:
    now = datetime.datetime.utcnow()
    expired = [k for k, v in _store.items() if now > v.expires_at]
    for k in expired:
        del _store[k]
