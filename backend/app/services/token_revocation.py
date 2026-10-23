import datetime
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.revoked_token import RevokedToken


def utcnow() -> datetime.datetime:
    return datetime.datetime.utcnow()


def expiry_from_claims(claims: dict) -> datetime.datetime:
    exp = claims.get("exp")
    if exp:
        return datetime.datetime.utcfromtimestamp(int(exp))
    return utcnow() + datetime.timedelta(minutes=settings.JWT_EXPIRE_MINUTES)


def max_token_expiry() -> datetime.datetime:
    return utcnow() + datetime.timedelta(minutes=settings.JWT_EXPIRE_MINUTES)


def revoke(db: Session, jti: Optional[str], expires_at: datetime.datetime,
           user_id: Optional[int] = None, commit: bool = True) -> None:
    if not jti:
        return
    if db.get(RevokedToken, jti) is None:
        db.add(RevokedToken(jti=jti, user_id=user_id, expires_at=expires_at, revoked_at=utcnow()))
    db.query(RevokedToken).filter(RevokedToken.expires_at < utcnow()).delete(synchronize_session=False)
    if commit:
        db.commit()


def is_revoked(db: Session, jti: Optional[str]) -> bool:
    if not jti:
        return False
    return db.query(RevokedToken.jti).filter(RevokedToken.jti == jti).first() is not None
