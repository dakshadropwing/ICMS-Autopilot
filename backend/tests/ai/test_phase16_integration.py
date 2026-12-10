"""
End-to-End System Integration Test Suite.
Tests full multi-agent lifecycles connecting triggers, tools, agents, governance, telemetry, and reporting.
"""
import pytest
from app.ai.automation.engine import AutomationEngine
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.workflows import register_all_standard_workflows
from app.ai.automation.triggers import (
    create_shipment_created_event,
    create_pickup_failed_event,
    create_tracking_event,
    create_cron_event,
)
from app.schemas.ai import (
    AutomationEventType,
    ActionType,
    AISeverityLevel,
    GovernanceApprovalStatus,
)
from app.ai.agents.pickup_agent import PickupAgent, PickupAgentInput
from app.ai.agents.accounts_agent import AccountsAgent, AccountsAnalysisInput
from app.ai.agents.vendor_agent import VendorAgent, VendorAuditInput
from app.ai.agents.marketing_agent import MarketingAgent, MarketingLeadInput
from app.ai.agents.retention_agent import RetentionAgent, RetentionAnalysisInput
from app.ai.document_ai.pipeline import DocumentAIPipeline
from app.ai.governance.policy import GovernancePolicy
from app.ai.governance.approvals import ApprovalManager
from app.ai.audit.audit_logger import AIAuditLogger
from app.ai.monitoring.telemetry import AITelemetryManager
from app.ai.reporting.daily_brief import DailyCEOReportGenerator


@pytest.fixture
def integrated_engine():
    store = InMemoryLockStore()
    engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=store))
    register_all_standard_workflows(engine)
    return engine


@pytest.mark.asyncio
async def test_full_shipment_lifecycle_automation(integrated_engine, db_session, sample_shipment):
    """
    Simulates complete shipment lifecycle from booking to pickup failure to delivery to reporting.
    """
    AIAuditLogger.clear()
    AITelemetryManager.clear()

    # 1. Booking Confirmation Event (Workflow #3)
    event_booking = create_shipment_created_event({
        "booking_number": sample_shipment.booking_number,
        "status": "booked",
        "customer_phone": "+919876543210",
        "customer_email": "shipper@example.com",
        "receiver_country": "United States",
        "pickup_date": "2026-08-30",
        "pickup_slot": "10:00 - 13:00",
    })
    res1 = await integrated_engine.process_event_async(event_booking, db=db_session)
    assert res1["status"] == "success"
    assert res1["executed_rules_count"] >= 1

    # 2. Pickup Failed -> AI Pickup Agent Reasoning (Workflow #6)
    event_pickup_fail = create_pickup_failed_event(
        shipment_id=sample_shipment.id,
        booking_number=sample_shipment.booking_number,
        reason="Premises locked",
        attempt=1,
        extra_payload={"customer_phone": "+919876543210"},
    )
    res2 = await integrated_engine.process_event_async(event_pickup_fail, db=db_session)
    assert res2["status"] == "success"

    pickup_input = PickupAgentInput(
        shipment_id=sample_shipment.id,
        booking_number=sample_shipment.booking_number,
        customer_id=sample_shipment.customer_id,
        customer_name="Sample Shipper",
        customer_phone="+919876543210",
        pickup_address="123 Export Lane",
        pickup_pincode="560001",
        latest_remarks="Premises locked",
        failure_history=[],
    )
    pickup_decision = PickupAgent.analyze_pickup_failure(pickup_input)
    assert pickup_decision.action_required == "auto_reschedule"
    assert pickup_decision.failure_classification == "premises_closed"

    # 3. Milestone In-Transit Event (Workflow #7)
    event_tracking = create_tracking_event(
        shipment_id=sample_shipment.id,
        booking_number=sample_shipment.booking_number,
        status="in_transit",
        location="Dubai International Airport Hub",
    )
    event_tracking.payload["customer_phone"] = "+919876543210"
    res3 = await integrated_engine.process_event_async(event_tracking, db=db_session)
    assert res3["status"] == "success"

    # 4. Daily Executive Report Compilation
    report = DailyCEOReportGenerator.generate_report(db=db_session)
    assert report.kpis.total_bookings_24h >= 1
    assert "UniEx Executive Briefing" in report.executive_narrative


def test_document_ai_to_governance_integration():
    """
    Tests end-to-end document OCR -> extraction -> ERP cross-validation -> governance approval request.
    """
    ApprovalManager.clear()
    AIAuditLogger.clear()

    # 1. Invoice Document Binary Upload
    invoice_payload = (
        b"COMMERCIAL INVOICE\n"
        b"Invoice No: INV-INT-9000\n"
        b"Exporter: UniEx Indian Exporter\n"
        b"Importer: Global Tech Import LLC\n"
        b"Country of Destination: United States\n"
        b"Total Invoice Value: 45000.00\n"
    )
    val_res = DocumentAIPipeline.process_document(
        file_bytes=invoice_payload,
        filename="invoice_int_9000.txt",
        shipment_context={"sender_name": "UniEx Indian Exporter", "receiver_country": "United States"},
    )
    assert val_res.is_valid is True

    # 2. Check Governance Policy for High Value Refund Action
    req_needed, reason, sev = GovernancePolicy.requires_approval(
        ActionType.FLAG_DISCREPANCY,
        {"amount": 5000.0, "is_promotional": True, "discount_pct": 20.0},
    )
    assert req_needed is True

    # 3. Create Approval Request & Authorize
    req = ApprovalManager.create_approval_request(
        action_type=ActionType.FLAG_DISCREPANCY,
        proposed_payload={"invoice_no": "INV-INT-9000", "refund_amount": 5000.0},
        reason=reason,
        requester_agent="AccountsAgent",
        severity=sev,
    )
    assert req.status == GovernanceApprovalStatus.PENDING

    # 4. Human Sign-off
    approved = ApprovalManager.approve_request(
        request_id=req.request_id,
        approver_id=99,
        approver_role="finance_director",
    )
    assert approved.status == GovernanceApprovalStatus.APPROVED

    # 5. Record in Audit Log
    AIAuditLogger.log_action(
        actor_type="human_operator",
        actor_id="user_99",
        action_name="approve_refund",
        entity_type="invoice",
        entity_id="INV-INT-9000",
        payload={"amount": 5000.0},
        outcome="approved",
    )
    trail = AIAuditLogger.get_audit_trail(entity_type="invoice", entity_id="INV-INT-9000")
    assert len(trail) == 1
