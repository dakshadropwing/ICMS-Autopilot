"""Helper for writing durable audit entries.

Deliberately never raises: an audit write must not be able to fail the business
operation it is recording. Failures are logged instead.
"""
import json
import logging
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.core import request_context
from app.models.audit_log import AuditLog

logger = logging.getLogger("icms.audit.trail")


def _encode(value: Any) -> Optional[str]:
    if value is None:
        return None
    try:
        return json.dumps(value, default=str, sort_keys=True)
    except (TypeError, ValueError):
        return str(value)


def record(
    db: Session,
    action: str,
    actor=None,
    entity_type: Optional[str] = None,
    entity_id: Optional[Any] = None,
    old_value: Any = None,
    new_value: Any = None,
    reason: Optional[str] = None,
    approved_by_id: Optional[int] = None,
    ip_address: Optional[str] = None,
    commit: bool = False,
    tenant_id: Optional[int] = None,
) -> None:
    """Append an audit entry.

    By default the row is added to the caller's session but not committed, so
    it lands atomically with the change it describes.

    `tenant_id` is the explicit tenant when the caller knows it; otherwise the actor's own tenant,
    otherwise the request's server-resolved tenant. It is never taken from client input.
    """
    try:
        if tenant_id is None:
            tenant_id = getattr(actor, "tenant_id", None) or request_context.current_tenant_id()
        entry = AuditLog(
            tenant_id=tenant_id,
            actor_id=getattr(actor, "id", None),
            actor_email=getattr(actor, "email", None),
            actor_role=getattr(actor, "role", None),
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            old_value=_encode(old_value),
            new_value=_encode(new_value),
            reason=reason,
            approved_by_id=approved_by_id,
            ip_address=ip_address,
        )
        db.add(entry)
        if commit:
            db.commit()
    except Exception:
        logger.exception("Failed to write audit entry for action=%s", action)


def snapshot(obj, fields) -> dict:
    """Capture named attributes of a model instance for before/after diffing."""
    return {name: getattr(obj, name, None) for name in fields}
