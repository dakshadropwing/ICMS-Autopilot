import datetime
import pytest
from app.core.config import settings
from app.schemas.ai import (
    AutomationEvent,
    AutomationEventType,
    ActionDefinition,
    ActionType,
    ActionResult,
    ConditionRule,
    ConditionOperator,
    ToolCallResult,
    DocumentType,
    ExtractedCommercialInvoice,
    ExtractedKYCDocument,
    DocumentValidationResult,
    GovernanceApprovalRequest,
    GovernanceApprovalStatus,
    AISeverityLevel,
)


def test_ai_package_imports():
    """Verify clean importability of all AI packages."""
    import app.ai
    import app.ai.automation
    import app.ai.channels
    import app.ai.document_ai
    import app.ai.reporting
    import app.ai.tools
    import app.ai.agents
    import app.ai.governance
    import app.ai.monitoring
    import app.ai.audit

    assert app.ai is not None
    assert app.ai.automation is not None
    assert app.ai.channels is not None
    assert app.ai.document_ai is not None
    assert app.ai.reporting is not None


def test_ai_settings_configured():
    """Verify AI configuration fields in settings."""
    assert hasattr(settings, "AI_CONFIDENCE_THRESHOLD")
    assert hasattr(settings, "AI_DAILY_BUDGET_INR")
    assert hasattr(settings, "AI_TIMEOUT_SECONDS")
    assert settings.AI_CONFIDENCE_THRESHOLD == 0.85
    assert settings.AI_DAILY_BUDGET_INR == 5000.0
    assert settings.AI_TIMEOUT_SECONDS == 15


def test_ai_schemas_serialization():
    """Verify validation and serialization of core AI schemas."""
    event = AutomationEvent(
        event_id="evt_001",
        event_type=AutomationEventType.SHIPMENT_CREATED.value,
        entity_id="ICMS-20260829-0001",
        timestamp=datetime.datetime(2026, 8, 29, 10, 0, 0),
        payload={"status": "booked", "customer_name": "Rajesh Kumar"},
    )
    assert event.event_id == "evt_001"
    assert event.event_type == "shipment_created"

    action = ActionDefinition(
        action_type=ActionType.SEND_WHATSAPP,
        parameters={"phone": "+919876543210", "message": "Booking confirmed"},
    )
    assert action.action_type == ActionType.SEND_WHATSAPP

    cond = ConditionRule(
        field="status",
        operator=ConditionOperator.EQUALS,
        value="booked",
    )
    assert cond.field == "status"
    assert cond.operator == ConditionOperator.EQUALS

    gov = GovernanceApprovalRequest(
        request_id="gov_001",
        agent_name="accounts_agent",
        action_type="refund",
        entity_id="ICMS-20260829-0001",
        proposed_payload={"amount": 500.0},
        reasoning="Customer overcharged due to weight discrepancy",
        priority=AISeverityLevel.HIGH,
        status=GovernanceApprovalStatus.PENDING,
        created_at=datetime.datetime(2026, 8, 29, 10, 0, 0),
    )
    assert gov.status == GovernanceApprovalStatus.PENDING
    assert gov.resolved_by is None


def test_db_session_fixture(db_session, sample_customer, sample_shipment):
    """Verify test fixtures with isolated SQLite DB."""
    assert sample_customer.id is not None
    assert sample_customer.email == "customer@example.com"
    assert sample_shipment.id is not None
    assert sample_shipment.booking_number == "ICMS-20260829-0001"
    assert sample_shipment.customer_id == sample_customer.id
