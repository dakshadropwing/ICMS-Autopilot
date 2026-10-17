import datetime
import hashlib
import secrets
from typing import Optional, List, Tuple
from sqlalchemy.orm import Session
from app.models.api_key import ApiKey

ALL_SCOPES = [
    "shipments:read",
    "shipments:write",
    "rates:read",
    "tracking:read",
    "claims:write",
    "webhooks:manage",
]


def create_api_key(
    tenant_id: int,
    user_id: int,
    name: str,
    scopes: List[str],
    expires_in_days: Optional[int],
    db: Session,
) -> Tuple[ApiKey, str]:
    """Generate a high-entropy secret API key and store its SHA-256 hash."""
    token = secrets.token_hex(24)
    raw_key = f"unx_live_{token}"
    prefix = raw_key[:16]
    hashed = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

    expires_at = None
    if expires_in_days and expires_in_days > 0:
        expires_at = datetime.datetime.utcnow() + datetime.timedelta(days=expires_in_days)

    filtered_scopes = [s for s in scopes if s in ALL_SCOPES] or ["shipments:read", "rates:read"]

    api_key_record = ApiKey(
        tenant_id=tenant_id,
        user_id=user_id,
        name=name.strip(),
        key_prefix=prefix,
        hashed_key=hashed,
        scopes=filtered_scopes,
        is_active=True,
        expires_at=expires_at,
    )
    db.add(api_key_record)
    db.commit()
    db.refresh(api_key_record)

    return api_key_record, raw_key


def verify_api_key(raw_key: str, db: Session) -> Optional[ApiKey]:
    """Verify an incoming API key string against stored SHA-256 hashes."""
    if not raw_key or not raw_key.startswith("unx_"):
        return None

    hashed = hashlib.sha256(raw_key.strip().encode("utf-8")).hexdigest()
    api_key = db.query(ApiKey).filter(
        ApiKey.hashed_key == hashed,
        ApiKey.is_active.is_(True),
    ).first()

    if not api_key:
        return None

    now = datetime.datetime.utcnow()
    if api_key.expires_at and api_key.expires_at < now:
        return None

    # Update last_used timestamp
    api_key.last_used_at = now
    db.commit()
    return api_key
