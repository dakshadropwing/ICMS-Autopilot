"""Opaque, hashed, single-use, atomically consumed confirmation store for Operations & Logistics Agent."""

import datetime
import hashlib
import json
import secrets
from typing import Any, Dict, Optional, Sequence, Tuple

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.ai.governance.confirmation import compute_payload_hash
from app.models.idempotency import IdempotencyRecord

DEFAULT_OPS_TOKEN_TTL_SECONDS = 600
_STATUS_PENDING = 0
_STATUS_CONSUMED = 200
_STATUS_INVALIDATED = 410


class OpsConfirmationError(Exception):
    """Confirmation rejection carrying an HTTP status code and user-safe detail."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256((raw_token or "").encode("utf-8")).hexdigest()


def _scoped_db_key(token_hash: str) -> str:
    return f"ops_tok:{token_hash}"


def issue_ops_confirmation(
    db: Session,
    *,
    tenant_id: int,
    user_id: int,
    session_id: str,
    operation: str,
    normalized_params: Dict[str, Any],
    execution_payload: Dict[str, Any],
    confirmation_record: Dict[str, Any],
    ttl_seconds: int = DEFAULT_OPS_TOKEN_TTL_SECONDS,
    quote_ttl_seconds: Optional[int] = None,
) -> Dict[str, str]:
    """Mint a cryptographically random opaque token; persist only its SHA-256 hash."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = _hash_token(raw_token)
    now = datetime.datetime.utcnow()
    expires_at = now + datetime.timedelta(seconds=int(ttl_seconds))
    quote_expires_at = (
        (now + datetime.timedelta(seconds=int(quote_ttl_seconds))).isoformat()
        if quote_ttl_seconds is not None
        else None
    )

    envelope = {
        "tenant_id": int(tenant_id),
        "user_id": int(user_id),
        "session_id": str(session_id),
        "operation": str(operation),
        "payload_hash": compute_payload_hash(normalized_params),
        "expires_at": expires_at.isoformat(),
        "quote_expires_at": quote_expires_at,
        "execution_payload": execution_payload,
        "confirmation_record": confirmation_record,
        "created_at": now.isoformat(),
    }

    rec = IdempotencyRecord(
        key=_scoped_db_key(token_hash),
        user_id=int(user_id),
        endpoint=f"ops_confirm:{operation}",
        request_hash=envelope["payload_hash"],
        response_status=_STATUS_PENDING,
        response_body=json.dumps(envelope, default=str),
    )
    db.add(rec)
    db.commit()

    return {
        "confirmation_token": raw_token,
        "expires_at": expires_at.isoformat(),
        "quote_expires_at": quote_expires_at or expires_at.isoformat(),
        "payload_hash": envelope["payload_hash"],
    }


def invalidate_ops_confirmation(db: Session, raw_token: Optional[str]) -> bool:
    """Invalidate an unconsumed confirmation token (e.g., when draft parameters change)."""
    if not raw_token or not isinstance(raw_token, str):
        return False
    db_key = _scoped_db_key(_hash_token(raw_token))
    res = db.execute(
        update(IdempotencyRecord)
        .where(
            IdempotencyRecord.key == db_key,
            IdempotencyRecord.response_status == _STATUS_PENDING,
        )
        .values(response_status=_STATUS_INVALIDATED)
    )
    db.commit()
    return bool(res.rowcount and res.rowcount > 0)


def validate_and_consume_ops_confirmation(
    db: Session,
    *,
    raw_token: str,
    tenant_id: int,
    user_id: int,
    expected_operation: Optional[str] = None,
    allowed_operations: Optional[Sequence[str]] = None,
    expected_params: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Verify tenant, user, operation domain, param hash, expiry, quote TTL and consume atomically."""
    if not raw_token or not isinstance(raw_token, str) or len(raw_token.strip()) < 16:
        raise OpsConfirmationError(400, "Invalid or malformed confirmation token.")

    db_key = _scoped_db_key(_hash_token(raw_token.strip()))
    rec = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == db_key).first()
    if not rec:
        raise OpsConfirmationError(404, "Confirmation token not found or expired.")

    try:
        envelope = json.loads(rec.response_body or "{}")
    except Exception:
        raise OpsConfirmationError(400, "Corrupt confirmation payload.")

    if envelope.get("tenant_id") != tenant_id:
        raise OpsConfirmationError(403, "Confirmation token tenant mismatch.")
    if envelope.get("user_id") != user_id:
        raise OpsConfirmationError(
            403, "Confirmation token must be submitted by the same authenticated user."
        )
    if expected_operation and envelope.get("operation") != expected_operation:
        raise OpsConfirmationError(
            400, "Confirmation token does not match the requested operation."
        )
    if allowed_operations is not None and envelope.get("operation") not in set(
        allowed_operations
    ):
        raise OpsConfirmationError(
            403, "Confirmation token is not valid for this agent endpoint."
        )
    if expected_params is not None and envelope.get(
        "payload_hash"
    ) != compute_payload_hash(expected_params):
        raise OpsConfirmationError(
            409,
            "Operation parameters changed after preview — please generate a new preview.",
        )

    if rec.response_status == _STATUS_INVALIDATED:
        raise OpsConfirmationError(
            409, "Confirmation token was invalidated because parameters changed."
        )
    if rec.response_status == _STATUS_CONSUMED:
        raise OpsConfirmationError(409, "Confirmation token has already been used.")
    if rec.response_status != _STATUS_PENDING:
        raise OpsConfirmationError(409, "Confirmation token is no longer active.")

    now = datetime.datetime.utcnow()
    try:
        expires_at = datetime.datetime.fromisoformat(str(envelope.get("expires_at")))
    except ValueError:
        raise OpsConfirmationError(
            400, "Confirmation token has invalid expiration metadata."
        )
    if now > expires_at:
        raise OpsConfirmationError(
            410, "Confirmation token has expired — please preview again."
        )

    quote_exp_raw = envelope.get("quote_expires_at")
    if quote_exp_raw:
        try:
            if now > datetime.datetime.fromisoformat(str(quote_exp_raw)):
                raise OpsConfirmationError(
                    410,
                    "Carrier quote has expired — please re-quote before confirming.",
                )
        except ValueError:
            raise OpsConfirmationError(400, "Confirmation quote timestamp is invalid.")

    # Atomic single-use transition: safe under concurrent /confirm calls
    upd = db.execute(
        update(IdempotencyRecord)
        .where(
            IdempotencyRecord.key == db_key,
            IdempotencyRecord.response_status == _STATUS_PENDING,
        )
        .values(response_status=_STATUS_CONSUMED)
    )
    db.commit()
    if not upd.rowcount or upd.rowcount != 1:
        raise OpsConfirmationError(
            409, "Confirmation token has already been consumed concurrently."
        )

    return envelope, {
        "operation": envelope.get("operation"),
        "execution_payload": envelope.get("execution_payload") or {},
        "confirmation_record": envelope.get("confirmation_record"),
        "session_id": envelope.get("session_id"),
    }
