"""Issue, rotate and revoke refresh tokens."""
import datetime
import hashlib
import logging
import secrets

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.refresh_token import RefreshToken
from app.models.user import User

logger = logging.getLogger("icms.refresh")


def _hash(token: str) -> str:
    """Plain SHA-256 is right here: the token is already 256 bits of entropy,
    so there is nothing to brute-force and no need for a slow KDF."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def issue(db: Session, user, user_agent: str = None,
          ip_address: str = None, session_id: str = None) -> str:
    user_id = user.id if hasattr(user, "id") else int(user)
    token = secrets.token_urlsafe(48)
    db.add(RefreshToken(
        user_id=user_id,
        token_hash=_hash(token),
        expires_at=(datetime.datetime.utcnow()
                    + datetime.timedelta(days=settings.REFRESH_TOKEN_DAYS)),
        user_agent=(user_agent or "")[:255] or None,
        ip_address=ip_address,
        session_id=session_id,
    ))
    db.commit()
    return token


def rotate(db: Session, token: str, user_agent: str = None,
           ip_address: str = None):
    """Exchange a refresh token for a new one. Returns (user, new_token)."""
    token_hash = _hash(token or "")
    record = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == token_hash)
        .first()
    )

    if record is None:
        raise HTTPException(status_code=401, detail="Invalid refresh token.")

    if record.revoked_at is not None:
        # A revoked token being presented means it was captured and replayed
        # (or the client raced). Revoke the whole family - we cannot tell the
        # attacker's session from the victim's, so end both.
        logger.warning("REFRESH_REUSE_DETECTED user_id=%s", record.user_id)
        revoke_all_for_user(db, record.user_id)
        raise HTTPException(
            status_code=401,
            detail="Refresh token has already been used. Please sign in again.",
        )

    if record.expires_at <= datetime.datetime.utcnow():
        raise HTTPException(status_code=401, detail="Refresh token has expired.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive.")

    session = None
    if record.session_id:
        from app.models.user_session import UserSession
        session = db.get(UserSession, record.session_id)
        if session is None or session.revoked_at is not None:
            raise HTTPException(status_code=401, detail="Session has ended. Please sign in again.")
        session.last_seen_at = datetime.datetime.utcnow()

    new_token = secrets.token_urlsafe(48)
    new_hash = _hash(new_token)

    record.revoked_at = datetime.datetime.utcnow()
    record.replaced_by_hash = new_hash

    db.add(RefreshToken(
        user_id=user.id,
        token_hash=new_hash,
        expires_at=(datetime.datetime.utcnow()
                    + datetime.timedelta(days=settings.REFRESH_TOKEN_DAYS)),
        user_agent=(user_agent or "")[:255] or None,
        ip_address=ip_address,
        session_id=record.session_id,
    ))
    db.commit()
    return user, new_token, (session.id if session else None)


def revoke(db: Session, token: str) -> bool:
    record = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == _hash(token or ""),
                RefreshToken.revoked_at.is_(None))
        .first()
    )
    if not record:
        return False
    record.revoked_at = datetime.datetime.utcnow()
    db.commit()
    return True


def revoke_all_for_user(db: Session, user_id: int) -> int:
    now = datetime.datetime.utcnow()
    count = (
        db.query(RefreshToken)
        .filter(RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None))
        .update({RefreshToken.revoked_at: now}, synchronize_session=False)
    )
    db.commit()
    return count
