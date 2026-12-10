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
import datetime
import hashlib
import json
import uuid
from typing import Any, Dict, Optional, Tuple


DEFAULT_CONFIRMATION_TTL_SECONDS = 600


def compute_payload_hash(payload: Dict[str, Any]) -> str:
    """Deterministic SHA-256 hash of a normalized JSON payload."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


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
