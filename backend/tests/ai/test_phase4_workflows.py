import pytest
from app.ai.automation.engine import AutomationEngine
from app.ai.automation.idempotency import IdempotencyManager, InMemoryLockStore
from app.ai.automation.workflows import get_standard_workflows, register_all_standard_workflows
from app.ai.automation.triggers import (
    create_shipment_created_event,
    create_pickup_failed_event,
    create_tracking_event,
    create_ndr_event,
    create_cron_event,
    normalize_event,
)
from app.schemas.ai import AutomationEventType


@pytest.fixture
def workflow_engine():
    """Engine loaded with all 16 standard workflows using isolated lock store."""
    store = InMemoryLockStore()
    engine = AutomationEngine(idempotency_manager=IdempotencyManager(custom_store=store))
    register_all_standard_workflows(engine)
    return engine


def test_standard_workflows_registration(workflow_engine):
    """Verify that all 16 rules are loaded."""
    rules = get_standard_workflows()
    assert len(rules) == 16
    assert len(workflow_engine.rules) == 16


@pytest.mark.asyncio
async def test_workflow_03_booking_confirmation(workflow_engine):
    event = create_shipment_created_event({
        "booking_number": "ICMS-20260829-1003",
        "status": "booked",
        "customer_phone": "+919876543210",
        "customer_email": "rajesh@example.com",
        "receiver_country": "United States",
        "pickup_date": "2026-08-30",
        "pickup_slot": "10:00 - 13:00",
    })
    res = await workflow_engine.process_event_async(event)
    assert res["status"] == "success"
    assert res["executed_rules_count"] >= 1
    report = res["reports"][0]
    assert report["rule_id"] == "WF-03-BOOKING-CONFIRMATION"
    assert len(report["action_results"]) == 2  # WhatsApp + Email


@pytest.mark.asyncio
async def test_workflow_06_pickup_failed_reschedule(workflow_engine, db_session, sample_shipment):
    event = create_pickup_failed_event(
        shipment_id=sample_shipment.id,
        booking_number=sample_shipment.booking_number,
        reason="Premises was locked",
        attempt=1,
        extra_payload={"customer_phone": "+919876543210"},
    )
    res = await workflow_engine.process_event_async(event, db=db_session)
    assert res["status"] == "success"
    assert res["executed_rules_count"] >= 1
    report = res["reports"][0]
    assert report["rule_id"] == "WF-06-PICKUP-FAILED-RESCHEDULE"


@pytest.mark.asyncio
async def test_workflow_07_status_update(workflow_engine):
    event = create_tracking_event(
        shipment_id=1,
        booking_number="ICMS-20260829-1007",
        status="in_transit",
        location="Frankfurt Airport Hub",
    )
    event.payload["customer_phone"] = "+919876543210"

    res = await workflow_engine.process_event_async(event)
    assert res["status"] == "success"
    assert res["executed_rules_count"] == 1
    assert res["reports"][0]["rule_id"] == "WF-07-STATUS-UPDATE"


@pytest.mark.asyncio
async def test_workflow_08_ndr_recovery(workflow_engine):
    event = create_ndr_event(
        shipment_id=1,
        booking_number="ICMS-20260829-1008",
        awb_number="AWB-987654",
        reason="Customer phone unreachable",
        customer_phone="+919876543210",
    )
    res = await workflow_engine.process_event_async(event)
    assert res["status"] == "success"
    assert res["executed_rules_count"] == 1
    report = res["reports"][0]
    assert report["rule_id"] == "WF-08-NDR-RECOVERY"
    assert len(report["action_results"]) == 2  # Voice Call + WhatsApp


@pytest.mark.asyncio
async def test_workflow_14_qa_anomaly_alert(workflow_engine):
    event = normalize_event(
        event_type=AutomationEventType.QA_ANOMALY_DETECTED.value,
        entity_id="cluster_err_404",
        payload={
            "severity": "critical",
            "anomaly_description": "Repeated payment mismatch on 5 consecutive bookings",
        },
    )
    res = await workflow_engine.process_event_async(event)
    assert res["status"] == "success"
    assert res["executed_rules_count"] == 1
    assert res["reports"][0]["rule_id"] == "WF-14-QA-ANOMALY-ALERT"


@pytest.mark.asyncio
async def test_workflow_15_ceo_brief(workflow_engine):
    event = create_cron_event(AutomationEventType.CRON_DAILY_CEO_BRIEF.value)
    res = await workflow_engine.process_event_async(event)
    assert res["status"] == "success"
    assert res["executed_rules_count"] == 1
    assert res["reports"][0]["rule_id"] == "WF-15-CEO-BRIEF"
