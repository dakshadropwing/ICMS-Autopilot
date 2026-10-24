"""Tenant lock: a suspended, expired or cancelled organisation is locked out of *every* authenticated
endpoint, not only those that happen to resolve the tenant explicitly.

The decision is cached for a few seconds per tenant so the check costs no database round trip on most
requests; the super-admin sync endpoint invalidates it so a status change takes effect immediately.
"""
import datetime
from typing import Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.cache import TTLCache

_cache = TTLCache(default_ttl_seconds=5)
_OPEN = ("ok", "")

_MESSAGES = {
    "suspended": "Your organisation's account has been suspended. Please contact your platform administrator.",
    "expired": "Your organisation's subscription has expired. Please renew to restore access.",
    "cancelled": "Your organisation's subscription has been cancelled.",
}


def invalidate(tenant_id: Optional[int] = None) -> None:
    if tenant_id is None:
        _cache._store.clear()
    else:
        _cache.delete(f"tenant_lock:{tenant_id}")


def lock_state(db: Session, tenant_id: int) -> Tuple[str, str]:
    """Return ("ok", "") or (locked_status, message)."""
    key = f"tenant_lock:{tenant_id}"
    cached = _cache.get(key)
    if cached is not None:
        return cached

    from app.models.tenant import Tenant
    row = (
        db.query(Tenant.status, Tenant.subscription_ends_at, Tenant.grace_period_days)
        .filter(Tenant.id == tenant_id).first()
    )
    result = _OPEN
    if row is not None:
        state, ends_at, grace = row
        if state in ("suspended", "cancelled", "expired"):
            result = (state, _MESSAGES[state])
        elif ends_at is not None:
            deadline = ends_at + datetime.timedelta(days=grace if grace is not None else 3)
            if datetime.datetime.utcnow() > deadline:
                result = ("expired", _MESSAGES["expired"])
    _cache.set(key, result)
    return result


def enforce(db: Session, user, path: Optional[str] = None) -> None:
    """Raise 403 for users of a locked tenant. Platform superadmins are never locked out."""
    if getattr(user, "role", None) == "superadmin" or not getattr(user, "tenant_id", None):
        return
    if path in ("/api/auth/logout", "/api/auth/logout-all"):
        return  # a locked user must still be able to sign out
    state, message = lock_state(db, user.tenant_id)
    if state != "ok":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=message,
            headers={"X-Tenant-Locked": state},
        )
