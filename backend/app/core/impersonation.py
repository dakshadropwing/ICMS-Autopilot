"""
Secure impersonation exchange code store — PostgreSQL-backed.

Exchange codes are single-use, 5-minute TTL tokens that let the super admin
open a tenant admin session without ever exposing the underlying JWT in a URL
or via localStorage token-swapping.

Flow:
  1. POST /api/superadmin/impersonate/{tenant_id}
       → backend generates JWT internally, wraps it behind a random exchange code
       → returns { exchange_code, tenant_id, tenant_name, expires_in }
  2. Super admin frontend opens admin.{domain}?imp={exchange_code}
  3. Admin app: on mount, calls POST /api/auth/impersonation/redeem with the code
       → backend looks up code atomically (UPDATE...RETURNING), returns { access_token, ... }
  4. Admin app stores the JWT, shows impersonation banner, removes ?imp from URL

The code in the URL is safe: it is a random hex UUID (not decodable), expires
in 5 minutes, is single-use, and resolves to a tenant-scoped JWT only.
"""
import datetime
import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import update

from app.models.impersonation import ImpersonationCode

_TTL_MINUTES = 5


def create_exchange_code(
    db: Session,
    access_token: str,
    tenant_id: int,
    tenant_name: str,
    superadmin_email: str,
) -> ImpersonationCode:
    code = uuid.uuid4().hex + uuid.uuid4().hex  # 64 hex chars
    audit_ref = uuid.uuid4().hex[:16]
    expires_at = datetime.datetime.utcnow() + datetime.timedelta(minutes=_TTL_MINUTES)

    obj = ImpersonationCode(
        code=code,
        access_token=access_token,
        tenant_id=tenant_id,
        tenant_name=tenant_name,
        superadmin_email=superadmin_email,
        audit_ref=audit_ref,
        expires_at=expires_at,
    )
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


def redeem_exchange_code(db: Session, code: str) -> ImpersonationCode:
    """Atomic single-use redemption via UPDATE...RETURNING.

    Raises HTTPException 400 if the code is invalid, already used, or expired.
    """
    result = db.execute(
        update(ImpersonationCode)
        .where(
            ImpersonationCode.code == code,
            ImpersonationCode.redeemed_at.is_(None),
            ImpersonationCode.expires_at > datetime.datetime.utcnow(),
        )
        .values(redeemed_at=datetime.datetime.utcnow())
        .returning(ImpersonationCode)
    )
    row = result.first()
    if row is None:
        raise HTTPException(400, "Code is invalid, expired, or already used")
    db.commit()
    return row[0]


def purge_expired_codes(db: Session) -> None:
    """Delete rows that expired more than 1 day ago."""
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(days=1)
    db.query(ImpersonationCode).filter(ImpersonationCode.expires_at < cutoff).delete()
    db.commit()
