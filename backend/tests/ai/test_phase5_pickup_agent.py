import pytest
from app.ai.agents.pickup_agent import PickupAgent, PickupAgentInput, PickupAgentOutput


def test_pickup_agent_classification_taxonomy():
    """Verify failure taxonomy classification precision."""
    assert PickupAgent.classify_failure_reason("Customer phone is switched off") == "customer_unreachable"
    assert PickupAgent.classify_failure_reason("Premises was locked and door closed") == "premises_closed"
    assert PickupAgent.classify_failure_reason("Customer is still packing items") == "package_unready"
    assert PickupAgent.classify_failure_reason("Cannot find building number in wrong address") == "wrong_address"
    assert PickupAgent.classify_failure_reason("Package is too heavy, bike capacity exceeded") == "capacity_exceeded"
    assert PickupAgent.classify_failure_reason("Executive delayed due to traffic breakdown") == "executive_delay"
    assert PickupAgent.classify_failure_reason(None) == "unknown"


def test_pickup_agent_first_attempt_reschedule():
    """Test standard 1st failure auto-reschedule recommendation."""
    inp = PickupAgentInput(
        shipment_id=1,
        booking_number="ICMS-20260829-0001",
        customer_id=10,
        customer_name="Rajesh Kumar",
        customer_phone="+919876543210",
        pickup_address="123 MG Road",
        pickup_pincode="560038",
        latest_remarks="Customer was not answering the phone",
        failure_history=[],
    )
    out = PickupAgent.analyze_pickup_failure(inp)

    assert isinstance(out, PickupAgentOutput)
    assert out.failure_classification == "customer_unreachable"
    assert out.action_required == "auto_reschedule"
    assert out.escalation_priority == "low"
    assert out.recommended_slot == "10:00 - 13:00"
    assert "Rajesh Kumar" in out.customer_message_draft


def test_pickup_agent_second_attempt_escalation():
    """Test 2nd failure escalating to ops with high priority."""
    inp = PickupAgentInput(
        shipment_id=1,
        booking_number="ICMS-20260829-0001",
        customer_id=10,
        customer_name="Rajesh Kumar",
        customer_phone="+919876543210",
        pickup_address="123 MG Road",
        pickup_pincode="560038",
        latest_remarks="Door locked again",
        failure_history=[{"attempt": 1, "reason": "phone busy"}],
    )
    out = PickupAgent.analyze_pickup_failure(inp)

    assert out.failure_classification == "premises_closed"
    assert out.action_required == "escalate_to_ops"
    assert out.escalation_priority == "high"


def test_pickup_agent_chronic_failure():
    """Test chronic (3+ failures) critical escalation."""
    inp = PickupAgentInput(
        shipment_id=1,
        booking_number="ICMS-20260829-0001",
        customer_id=10,
        customer_name="Rajesh Kumar",
        customer_phone="+919876543210",
        pickup_address="123 MG Road",
        pickup_pincode="560038",
        latest_remarks="Customer premises closed for the 3rd time",
        failure_history=[
            {"attempt": 1, "reason": "unreachable"},
            {"attempt": 2, "reason": "unreachable"},
        ],
    )
    out = PickupAgent.analyze_pickup_failure(inp)

    assert out.action_required == "escalate_to_ops"
    assert out.escalation_priority == "critical"
    assert "CRITICAL" in out.internal_ops_note


def test_pickup_agent_wrong_address_flow():
    """Test wrong address requests customer update."""
    inp = PickupAgentInput(
        shipment_id=1,
        booking_number="ICMS-20260829-0001",
        customer_id=10,
        customer_name="Rajesh Kumar",
        customer_phone="+919876543210",
        pickup_address="Plot Unknown",
        pickup_pincode="560038",
        latest_remarks="Address untraceable, wrong pincode",
        failure_history=[],
    )
    out = PickupAgent.analyze_pickup_failure(inp)

    assert out.failure_classification == "wrong_address"
    assert out.action_required == "request_customer_info"
    assert "verify-address" in out.customer_message_draft
