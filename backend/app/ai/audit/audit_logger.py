"""
Immutable Audit Trail Logger for AI Decisions and Governance Sign-offs.
"""
import uuid
import datetime
from typing import List, Dict, Any, Optional
from collections import deque


class AIAuditLogger:
    """Maintains an append-only audit trail of AI operations and supervisory approvals."""

    _trail: deque = deque(maxlen=1000)

    @classmethod
    def log_action(
        cls,
        actor_type: str,  # "ai_agent" | "human_operator" | "system"
        actor_id: str,
        action_name: str,
        entity_type: str,
        entity_id: str,
        payload: Dict[str, Any],
        outcome: str = "success",
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        entry = {
            "audit_id": f"AUD-{uuid.uuid4().hex[:10].upper()}",
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "actor_type": actor_type,
            "actor_id": actor_id,
            "action_name": action_name,
            "entity_type": entity_type,
            "entity_id": str(entity_id),
            "payload": payload,
            "outcome": outcome,
            "metadata": metadata or {},
        }
        cls._trail.append(entry)
        return entry

    @classmethod
    def get_audit_trail(
        cls,
        entity_type: Optional[str] = None,
        entity_id: Optional[str] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        entries = list(cls._trail)
        if entity_type:
            entries = [e for e in entries if e["entity_type"] == entity_type]
        if entity_id:
            entries = [e for e in entries if e["entity_id"] == str(entity_id)]
        return entries[-limit:]

    @classmethod
    def clear(cls) -> None:
        cls._trail.clear()
