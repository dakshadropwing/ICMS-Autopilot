import pytest
from app.ai.agents.qa_exception_agent import QAExceptionAgent, QAIncidentInput, QAIncidentOutput


def test_qa_exception_agent_triage():
    inp = QAIncidentInput(
        stuck_shipments=[
            {
                "booking_number": "ICMS-001",
                "issue": "Booked > 48h ago without tracking update",
                "hours_stuck": 52.0,
                "status": "in_transit",
            },
            {
                "booking_number": "ICMS-002",
                "issue": "Picked up > 24h ago without carrier AWB",
                "hours_stuck": 26.0,
                "status": "picked_up",
            },
        ],
        system_errors=[
            {"endpoint": "/api/pricing/calculate", "message": "500 Internal Server Error"}
            for _ in range(6)
        ],
        failed_automations=[
            {"rule_id": "WF-03-BOOKING-CONFIRMATION", "error": "SMTP connection refused"}
        ],
    )
    out = QAExceptionAgent.analyze_operational_exceptions(inp)

    assert isinstance(out, QAIncidentOutput)
    assert out.total_anomalies_detected == 4
    assert out.highest_severity == "critical"

    severities = [i.severity for i in out.incidents]
    priority_levels = [i.priority_level for i in out.incidents]

    assert "P1" in priority_levels  # The 52h stuck shipment and the 6x pricing error
    assert "P2" in priority_levels  # The 26h stuck shipment and the failed automation
    assert "DEGRADED" in out.executive_summary
