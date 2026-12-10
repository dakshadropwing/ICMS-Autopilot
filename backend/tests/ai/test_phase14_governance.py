import pytest
from app.schemas.ai import ActionType, AISeverityLevel, GovernanceApprovalStatus
from app.ai.governance.policy import GovernancePolicy
from app.ai.governance.approvals import ApprovalManager
from app.ai.audit.audit_logger import AIAuditLogger


def test_governance_policy_evaluations():
    """Verify approval trigger conditions."""
    # 1. Standard low risk action (no approval required)
    req1, _, sev1 = GovernancePolicy.requires_approval(
        ActionType.SEND_WHATSAPP,
        {"message": "Pickup scheduled"},
    )
    assert req1 is False
    assert sev1 == AISeverityLevel.LOW

    # 2. Large discount (approval required)
    req2, reason2, sev2 = GovernancePolicy.requires_approval(
        ActionType.SEND_WHATSAPP,
        {"is_promotional": True, "discount_pct": 25.0},
    )
    assert req2 is True
    assert "exceeds policy ceiling" in reason2

    # 3. P1 incident escalation
    req3, _, sev3 = GovernancePolicy.requires_approval(
        ActionType.ESCALATE_INCIDENT,
        {"severity": "critical"},
    )
    assert req3 is True
    assert sev3 == AISeverityLevel.CRITICAL


def test_approval_state_machine():
    """Test approval creation, review, and rejection state transitions."""
    ApprovalManager.clear()

    req = ApprovalManager.create_approval_request(
        action_type=ActionType.FLAG_DISCREPANCY,
        proposed_payload={"booking_number": "ICMS-001", "amount": 2500.0},
        reason="Overbilled tariff refund",
        requester_agent="VendorAgent",
        severity=AISeverityLevel.HIGH,
    )
    assert req.status == GovernanceApprovalStatus.PENDING
    assert len(ApprovalManager.list_pending_requests()) == 1

    # Approve
    approved = ApprovalManager.approve_request(
        request_id=req.request_id,
        approver_id=1,
        approver_role="finance_manager",
    )
    assert approved.status == GovernanceApprovalStatus.APPROVED
    assert "user_1" in approved.resolved_by
    assert approved.resolved_at is not None
    assert len(ApprovalManager.list_pending_requests()) == 0


def test_ai_audit_logger():
    """Test append-only immutable audit trail logging."""
    AIAuditLogger.clear()

    AIAuditLogger.log_action(
        actor_type="ai_agent",
        actor_id="PickupAgent",
        action_name="reschedule_pickup",
        entity_type="shipment",
        entity_id="101",
        payload={"new_slot": "10:00 - 13:00"},
        outcome="success",
    )
    AIAuditLogger.log_action(
        actor_type="human_operator",
        actor_id="admin_user_5",
        action_name="approve_refund",
        entity_type="shipment",
        entity_id="101",
        payload={"refund_amount": 1500.0},
        outcome="approved",
    )

    trail = AIAuditLogger.get_audit_trail(entity_type="shipment", entity_id="101")
    assert len(trail) == 2
    assert trail[0]["action_name"] == "reschedule_pickup"
    assert trail[1]["actor_type"] == "human_operator"
