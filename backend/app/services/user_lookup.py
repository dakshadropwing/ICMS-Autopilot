"""Tenant-aware user lookup (B6).

After B6 a user's email is unique per ``(tenant_id, email)`` rather than
globally, so a bare ``User.email == x`` match is ambiguous once two tenants
share an address. Every email-based lookup in the auth surface routes through
:func:`find_user_by_email` so the tenant scope is applied consistently.
"""
from typing import Optional

from sqlalchemy.orm import Session

from app.models.user import User


def find_user_by_email(db: Session, email: str, tenant_id: Optional[int] = None) -> Optional[User]:
    """Return the user with ``email``, scoped to ``tenant_id`` when known.

    - ``tenant_id`` given → unambiguous single-tenant lookup.
    - ``tenant_id`` is None (header-less client, or a platform superadmin with
      no tenant) → first-match global lookup, i.e. the pre-B6 behaviour, which
      remains correct as long as the address is not duplicated across tenants.
    """
    query = db.query(User).filter(User.email == email)
    if tenant_id is not None:
        query = query.filter(User.tenant_id == tenant_id)
    return query.first()
