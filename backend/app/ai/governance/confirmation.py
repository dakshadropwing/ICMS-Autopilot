"""Reusable server-side confirmation token & binding helpers for mutating AI agents.

Every sensitive mutation must follow:
  REQUEST -> AUTHORIZATION -> VALIDATION -> PENDING CONFIRMATION
  -> EXPLICIT CONFIRMATION -> RE-AUTHORIZATION -> RE-VALIDATION
  -> ATOMIC EXECUTION -> AUDIT LOG -> SUCCESS RESPONSE

A confirmation record is bound to:
  - user_id (authenticated principal)
  - tenant_id
  - session_id
  - agent_type
  - action
  - payload_hash (canonical SHA-256 of the exact action payload)
  - expires_at (UTC ISO timestamp)
  - consumed (single-use guard)
"""
import base64
import datetime
import hashlib
import hmac
import json
import time
import uuid
from typing import Any, Dict, Optional, Set, Tuple

from app.core.config import settings
from app.core import redis_state

DEFAULT_CONFIRMATION_TTL_SECONDS = 600
_CONSUMED_JTIS_KEY = "ai:booking:jti:consumed"
_REVOKED_JTIS_KEY = "ai:booking:jti:revoked"
_CONSUMED_BOOKING_JTIS: Set[str] = set()
_REVOKED_BOOKING_JTIS: Set[str] = set()


def compute_payload_hash(payload: Dict[str, Any]) -> str:
    """Deterministic SHA-256 hash of a normalized JSON payload."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _booking_signing_secret() -> bytes:
    secret = (getattr(settings, "INTERNAL_SERVICE_SECRET", "") or getattr(settings, "JWT_SECRET", "") or "uniex-dev-booking-key")
    return secret.encode("utf-8")


def _b64u_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64u_decode(val: str) -> bytes:
    pad = "=" * ((4 - len(val) % 4) % 4)
    return base64.urlsafe_b64decode(val + pad)


def compute_quoted_snapshot_hash(quoted_snapshot: Dict[str, Any]) -> str:
    """Canonical hash of booking fields + quoted pricing snapshot."""
    return compute_payload_hash(quoted_snapshot)


def issue_booking_approval_token(
    *,
    user_id: Optional[int],
    tenant_id: Optional[int],
    session_id: str,
    quoted_snapshot: Dict[str, Any],
    ttl_seconds: int = DEFAULT_CONFIRMATION_TTL_SECONDS,
) -> str:
    """Issue a one-time HMAC-SHA256 signed approval token bound to user, tenant, session, and quoted snapshot."""
    now = int(time.time())
    claims = {
        "jti": uuid.uuid4().hex,
        "uid": user_id,
        "tid": tenant_id,
        "sid": session_id,
        "qh": compute_quoted_snapshot_hash(quoted_snapshot),
        "iat": now,
        "exp": now + max(60, int(ttl_seconds)),
    }
    payload_b64 = _b64u_encode(json.dumps(claims, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    sig_b64 = _b64u_encode(hmac.new(_booking_signing_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest())
    return f"{payload_b64}.{sig_b64}"


def revoke_booking_approval_token(token: Optional[str]) -> None:
    """Invalidate a pending booking approval token if the draft changed before confirmation."""
    if not token or "." not in token:
        return
    try:
        payload_b64, _ = token.split(".", 1)
        claims = json.loads(_b64u_decode(payload_b64).decode("utf-8"))
        jti = claims.get("jti")
        if jti:
            _REVOKED_BOOKING_JTIS.add(str(jti))
            redis_state.sadd_member(_REVOKED_JTIS_KEY, str(jti), ttl_seconds=86400)
    except Exception:
        pass


def verify_and_consume_booking_approval_token(
    token: Optional[str],
    *,
    user_id: Optional[int],
    tenant_id: Optional[int],
    session_id: Optional[str] = None,
    quoted_snapshot: Optional[Dict[str, Any]] = None,
    consume: bool = True,
) -> Tuple[bool, Optional[str]]:
    """Verify HMAC signature, expiry, principal/tenant/session, quoted snapshot hash, and single-use."""
    if not token or not isinstance(token, str) or "." not in token:
        return False, "Missing or malformed booking approval token."
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = _b64u_encode(
            hmac.new(_booking_signing_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
        )
        if not hmac.compare_digest(sig_b64, expected_sig):
            return False, "Invalid booking approval token signature."
        claims = json.loads(_b64u_decode(payload_b64).decode("utf-8"))
    except Exception:
        return False, "Unreadable booking approval token."

    jti = claims.get("jti")
    if not jti:
        return False, "Booking approval token missing nonce."
    if jti in _CONSUMED_BOOKING_JTIS or redis_state.sismember(_CONSUMED_JTIS_KEY, str(jti)):
        return False, "Booking approval token has already been used."
    if jti in _REVOKED_BOOKING_JTIS or redis_state.sismember(_REVOKED_JTIS_KEY, str(jti)):
        return False, "Booking approval token was invalidated because details changed."
    if claims.get("uid") != user_id:
        return False, "Booking approval token user mismatch."
    if claims.get("tid") != tenant_id:
        return False, "Booking approval token tenant mismatch."
    if session_id is not None and claims.get("sid") != session_id:
        return False, "Booking approval token session mismatch."
    if quoted_snapshot is not None and claims.get("qh") != compute_quoted_snapshot_hash(quoted_snapshot):
        return False, "Quoted snapshot changed after approval token was issued."
    if int(time.time()) > int(claims.get("exp") or 0):
        return False, "Booking approval token has expired."

    if consume:
        _CONSUMED_BOOKING_JTIS.add(str(jti))
        redis_state.sadd_member(_CONSUMED_JTIS_KEY, str(jti), ttl_seconds=86400)
    return True, None


def issue_pending_confirmation(
    *,
    user_id: Optional[int],
    tenant_id: Optional[int],
    session_id: str,
    agent_type: str,
    action: str,
    payload: Dict[str, Any],
    ttl_seconds: int = DEFAULT_CONFIRMATION_TTL_SECONDS,
) -> Dict[str, Any]:
    """Build a serializable, bound, expiring, single-use confirmation record."""
    now = datetime.datetime.utcnow()
    expires = now + datetime.timedelta(seconds=max(60, ttl_seconds))
    return {
        "confirmation_id": uuid.uuid4().hex,
        "user_id": user_id,
        "tenant_id": tenant_id,
        "session_id": session_id,
        "agent_type": agent_type,
        "action": action,
        "payload_hash": compute_payload_hash(payload),
        "created_at": now.isoformat(),
        "expires_at": expires.isoformat(),
        "consumed": False,
    }


def validate_pending_confirmation(
    record: Optional[Dict[str, Any]],
    *,
    user_id: Optional[int],
    tenant_id: Optional[int],
    session_id: str,
    agent_type: str,
    action: str,
    payload: Dict[str, Any],
) -> Tuple[bool, Optional[str]]:
    """Verify user, tenant, session, agent, action, exact payload, expiry, and single-use."""
    if not isinstance(record, dict):
        return False, "No pending confirmation found — please restate your request."
    if record.get("consumed") is True:
        return False, "This pending confirmation has already been executed."
    if record.get("user_id") != user_id:
        return False, "Confirmation must come from the same authenticated user who initiated it."
    if record.get("tenant_id") != tenant_id:
        return False, "Confirmation tenant mismatch."
    if record.get("session_id") != session_id:
        return False, "Confirmation session mismatch."
    if record.get("agent_type") != agent_type:
        return False, "Confirmation agent mismatch."
    if record.get("action") != action:
        return False, "Pending action changed — please review and confirm the updated request."
    if record.get("payload_hash") != compute_payload_hash(payload):
        return False, "Request details changed after summary — please review and confirm again."
    expires_raw = record.get("expires_at")
    if not expires_raw:
        return False, "Pending confirmation is invalid — please start again."
    try:
        expires_at = datetime.datetime.fromisoformat(str(expires_raw))
    except ValueError:
        return False, "Pending confirmation timestamp is invalid — please start again."
    if datetime.datetime.utcnow() > expires_at:
        return False, "This pending confirmation has expired — please submit your request again."
    return True, None


def mark_confirmation_consumed(record: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Return an updated record marked consumed to block duplicate execution."""
    if not isinstance(record, dict):
        return None
    updated = dict(record)
    updated["consumed"] = True
    updated["consumed_at"] = datetime.datetime.utcnow().isoformat()
    return updated
