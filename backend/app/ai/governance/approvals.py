"""
Human-in-the-Loop Approval State Machine and Workflow Engine.
Ensures sensitive AI-initiated operations are reviewed and signed off by authorized personnel.
"""
import uuid
import datetime
from typing import Dict, Any, List, Optional

from sqlalchemy.orm import Session

from app.ai.governance.policy import GovernancePolicy
from app.core import redis_state
from app.schemas.ai import (
    GovernanceApprovalRequest,
    GovernanceApprovalStatus,
    ActionType,
    AISeverityLevel,
)
from app.services import audit_service


_NON_HUMAN_APPROVER_ROLES = frozenset({"", "ai", "agent", "ai_agent", "system", "bot", "customer"})


class ApprovalManager:
    """Human-in-the-loop governance state machine with role check, non-self-approval, and audit logging."""

    _REDIS_HASH = "ai:governance:approvals"
    _requests: Dict[str, GovernanceApprovalRequest] = {}

    @classmethod
    def _save_request(cls, req: GovernanceApprovalRequest) -> None:
        cls._requests[req.request_id] = req
        redis_state.hset_json(cls._REDIS_HASH, req.request_id, req.model_dump(mode="json"))

    @classmethod
    def _load_request(cls, request_id: str) -> Optional[GovernanceApprovalRequest]:
        raw = redis_state.hget_json(cls._REDIS_HASH, request_id)
        if isinstance(raw, dict):
            req = GovernanceApprovalRequest(**raw)
            cls._requests[request_id] = req
            return req
        return cls._requests.get(request_id)

    @classmethod
    def create_approval_request(
        cls,
        action_type: ActionType,
        proposed_payload: Dict[str, Any],
        reason: str,
        requester_agent: str,
        entity_id: str = "N/A",
        severity: AISeverityLevel = AISeverityLevel.MEDIUM,
        requester_user_id: Optional[int] = None,
        tenant_id: Optional[int] = None,
    ) -> GovernanceApprovalRequest:
        req_id = f"APP-{uuid.uuid4().hex[:8].upper()}"
        req = GovernanceApprovalRequest(
            request_id=req_id,
            agent_name=requester_agent,
            action_type=action_type.value if hasattr(action_type, "value") else str(action_type),
            entity_id=entity_id,
            proposed_payload=proposed_payload,
            reasoning=reason,
            priority=severity,
            status=GovernanceApprovalStatus.PENDING,
            created_at=datetime.datetime.now(datetime.timezone.utc),
            requester_user_id=requester_user_id,
            tenant_id=tenant_id,
        )
        cls._save_request(req)
        return req

    @classmethod
    def approve_request(
        cls,
        request_id: str,
        approver_id: int,
        approver_role: str,
        *,
        db: Optional[Session] = None,
        actor: Optional[Any] = None,
        ip_address: Optional[str] = None,
    ) -> GovernanceApprovalRequest:
        req = cls._load_request(request_id)
        if req is None:
            raise KeyError(f"Approval request {request_id} not found.")
        if req.status != GovernanceApprovalStatus.PENDING:
            raise ValueError(f"Cannot approve request in {req.status} status.")

        role_clean = (approver_role or "").strip().lower()
        if not approver_id or role_clean in _NON_HUMAN_APPROVER_ROLES:
            raise PermissionError("Human supervisor approval is required; AI agents and non-human actors cannot approve.")

        allowed_roles = GovernancePolicy.allowed_approver_roles(req.action_type)
        if role_clean not in allowed_roles:
            raise PermissionError(
                f"Role '{role_clean}' is not authorized to approve '{req.action_type}' (requires {', '.join(allowed_roles)})."
            )

        if req.requester_user_id is not None and int(approver_id) == int(req.requester_user_id):
            raise PermissionError("Self-approval is prohibited: a different authorized human reviewer must approve this request.")

        if req.tenant_id is not None and actor is not None and getattr(actor, "role", None) != "superadmin":
            if getattr(actor, "tenant_id", None) != req.tenant_id:
                raise PermissionError("Cannot approve a governance request from another tenant.")

        req.status = GovernanceApprovalStatus.APPROVED
        req.resolved_by_user_id = int(approver_id)
        req.resolved_by = f"user_{approver_id}:{role_clean}"
        req.resolved_at = datetime.datetime.now(datetime.timezone.utc)
        cls._save_request(req)

        if db is not None:
            audit_service.record(
                db,
                action="ai.governance_approved",
                actor=actor,
                entity_type="governance_approval",
                entity_id=req.request_id,
                new_value={
                    "action_type": req.action_type,
                    "entity_id": req.entity_id,
                    "agent_name": req.agent_name,
                    "requester_user_id": req.requester_user_id,
                    "approver_id": approver_id,
                    "approver_role": role_clean,
                    "proposed_payload": req.proposed_payload,
                },
                reason=req.reasoning,
                tenant_id=req.tenant_id or (getattr(actor, "tenant_id", None) if actor else None),
                ip_address=ip_address,
            )

        return req

    @classmethod
    def reject_request(
        cls,
        request_id: str,
        approver_id: int,
        approver_role: str,
        rejection_reason: str,
        *,
        db: Optional[Session] = None,
        actor: Optional[Any] = None,
        ip_address: Optional[str] = None,
    ) -> GovernanceApprovalRequest:
        req = cls._load_request(request_id)
        if req is None:
            raise KeyError(f"Approval request {request_id} not found.")
        if req.status != GovernanceApprovalStatus.PENDING:
            raise ValueError(f"Cannot reject request in {req.status} status.")

        role_clean = (approver_role or "").strip().lower()
        if not approver_id or role_clean in _NON_HUMAN_APPROVER_ROLES:
            raise PermissionError("Human supervisor rejection is required.")

        allowed_roles = GovernancePolicy.allowed_approver_roles(req.action_type)
        if role_clean not in allowed_roles:
            raise PermissionError(
                f"Role '{role_clean}' is not authorized to reject '{req.action_type}'."
            )

        if req.tenant_id is not None and actor is not None and getattr(actor, "role", None) != "superadmin":
            if getattr(actor, "tenant_id", None) != req.tenant_id:
                raise PermissionError("Cannot reject a governance request from another tenant.")

        req.status = GovernanceApprovalStatus.REJECTED
        req.resolved_by_user_id = int(approver_id)
        req.resolved_by = f"user_{approver_id}:{role_clean}"
        req.resolved_at = datetime.datetime.now(datetime.timezone.utc)
        cls._save_request(req)

        if db is not None:
            audit_service.record(
                db,
                action="ai.governance_rejected",
                actor=actor,
                entity_type="governance_approval",
                entity_id=req.request_id,
                new_value={
                    "action_type": req.action_type,
                    "entity_id": req.entity_id,
                    "approver_id": approver_id,
                    "approver_role": role_clean,
                    "rejection_reason": rejection_reason,
                },
                reason=rejection_reason,
                tenant_id=req.tenant_id or (getattr(actor, "tenant_id", None) if actor else None),
                ip_address=ip_address,
            )

        return req

    @classmethod
    def consume_approved_request(
        cls,
        request_id: str,
        *,
        expected_action_type: Optional[str] = None,
        tenant_id: Optional[int] = None,
        actor_user_id: Optional[int] = None,
    ) -> GovernanceApprovalRequest:
        """Verify request was approved by an authorized distinct human, and atomically mark consumed."""
        req = cls._load_request(request_id)
        if req is None:
            raise KeyError(f"Approval request {request_id} not found.")
        if req.status != GovernanceApprovalStatus.APPROVED:
            raise PermissionError(f"Approval request {request_id} is '{req.status}', not approved.")
        if req.consumed:
            raise PermissionError(f"Approval request {request_id} has already been consumed.")
        if expected_action_type and req.action_type != expected_action_type:
            raise PermissionError(
                f"Approval request {request_id} is for '{req.action_type}', not '{expected_action_type}'."
            )
        if tenant_id is not None and req.tenant_id is not None and req.tenant_id != tenant_id:
            raise PermissionError("Approval request belongs to a different tenant.")
        if actor_user_id is not None and req.resolved_by_user_id is not None and int(actor_user_id) == int(req.resolved_by_user_id) and req.requester_user_id is not None and int(req.requester_user_id) == int(actor_user_id):
            raise PermissionError("Self-approval is prohibited.")
        allowed_roles = GovernancePolicy.allowed_approver_roles(req.action_type)
        resolved_role = (req.resolved_by or "").split(":")[-1].strip().lower()
        if resolved_role not in allowed_roles:
            raise PermissionError(f"Approval role '{resolved_role}' is insufficient for '{req.action_type}'.")

        req.consumed = True
        req.consumed_at = datetime.datetime.now(datetime.timezone.utc)
        cls._save_request(req)
        return req

    @classmethod
    def expire_request(cls, request_id: str) -> GovernanceApprovalRequest:
        """Mark a still-pending request as expired (nobody resolved it in time)."""
        req = cls._load_request(request_id)
        if req is None:
            raise KeyError(f"Approval request {request_id} not found.")
        if req.status != GovernanceApprovalStatus.PENDING:
            raise ValueError(f"Cannot expire request in {req.status} status.")

        req.status = GovernanceApprovalStatus.EXPIRED
        req.resolved_at = datetime.datetime.now(datetime.timezone.utc)
        cls._save_request(req)
        return req

    @classmethod
    def get_request(cls, request_id: str) -> Optional[GovernanceApprovalRequest]:
        return cls._load_request(request_id)

    @classmethod
    def list_pending_requests(cls, tenant_id: Optional[int] = None) -> List[GovernanceApprovalRequest]:
        raw_all = redis_state.hgetall_json(cls._REDIS_HASH)
        items = (
            [GovernanceApprovalRequest(**v) for v in raw_all.values() if isinstance(v, dict)]
            if raw_all else list(cls._requests.values())
        )
        return [
            r
            for r in items
            if r.status == GovernanceApprovalStatus.PENDING
            and (tenant_id is None or r.tenant_id is None or r.tenant_id == tenant_id)
        ]

    @classmethod
    def clear(cls) -> None:
        cls._requests.clear()
        redis_state.delete_key(cls._REDIS_HASH)
