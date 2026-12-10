"""
Human-in-the-Loop Approval State Machine and Workflow Engine.
Ensures sensitive AI-initiated operations are reviewed and signed off by authorized personnel.
"""
import uuid
import datetime
from typing import Dict, Any, List, Optional

from app.schemas.ai import (
    GovernanceApprovalRequest,
    GovernanceApprovalStatus,
    ActionType,
    AISeverityLevel,
)


class ApprovalManager:
    """In-memory & ledger-backed state machine for governance approvals."""

    _requests: Dict[str, GovernanceApprovalRequest] = {}

    @classmethod
    def create_approval_request(
        cls,
        action_type: ActionType,
        proposed_payload: Dict[str, Any],
        reason: str,
        requester_agent: str,
        entity_id: str = "N/A",
        severity: AISeverityLevel = AISeverityLevel.MEDIUM,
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
        )
        cls._requests[req_id] = req
        return req

    @classmethod
    def approve_request(
        cls,
        request_id: str,
        approver_id: int,
        approver_role: str,
    ) -> GovernanceApprovalRequest:
        if request_id not in cls._requests:
            raise KeyError(f"Approval request {request_id} not found.")

        req = cls._requests[request_id]
        if req.status != GovernanceApprovalStatus.PENDING:
            raise ValueError(f"Cannot approve request in {req.status} status.")

        req.status = GovernanceApprovalStatus.APPROVED
        req.resolved_by = f"user_{approver_id}:{approver_role}"
        req.resolved_at = datetime.datetime.now(datetime.timezone.utc)
        return req

    @classmethod
    def reject_request(
        cls,
        request_id: str,
        approver_id: int,
        approver_role: str,
        rejection_reason: str,
    ) -> GovernanceApprovalRequest:
        if request_id not in cls._requests:
            raise KeyError(f"Approval request {request_id} not found.")

        req = cls._requests[request_id]
        if req.status != GovernanceApprovalStatus.PENDING:
            raise ValueError(f"Cannot reject request in {req.status} status.")

        req.status = GovernanceApprovalStatus.REJECTED
        req.resolved_by = f"user_{approver_id}:{approver_role}"
        req.resolved_at = datetime.datetime.now(datetime.timezone.utc)
        return req

    @classmethod
    def expire_request(cls, request_id: str) -> GovernanceApprovalRequest:
        """Mark a still-pending request as expired (nobody resolved it in time)."""
        if request_id not in cls._requests:
            raise KeyError(f"Approval request {request_id} not found.")

        req = cls._requests[request_id]
        if req.status != GovernanceApprovalStatus.PENDING:
            raise ValueError(f"Cannot expire request in {req.status} status.")

        req.status = GovernanceApprovalStatus.EXPIRED
        req.resolved_at = datetime.datetime.now(datetime.timezone.utc)
        return req

    @classmethod
    def get_request(cls, request_id: str) -> Optional[GovernanceApprovalRequest]:
        return cls._requests.get(request_id)

    @classmethod
    def list_pending_requests(cls) -> List[GovernanceApprovalRequest]:
        return [r for r in cls._requests.values() if r.status == GovernanceApprovalStatus.PENDING]

    @classmethod
    def clear(cls) -> None:
        cls._requests.clear()
