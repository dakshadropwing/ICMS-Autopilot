import pytest
from app.ai.agents.vendor_agent import VendorAgent, VendorAuditInput, VendorAuditOutput


def test_vendor_agent_sla_calculation_superadmin():
    """Test vendor audit with SLA breaches and tariff overcharges for superadmin."""
    inp = VendorAuditInput(
        courier_name="DHL",
        requester_role="superadmin",
        shipment_records=[
            {
                "awb_number": "AWB-1001",
                "actual_days": 3,
                "estimated_days": 3,
                "actual_weight": 2.0,
                "billed_weight": 2.0,
                "expected_cost": 3000.0,
                "billed_cost": 3000.0,
            },
            {
                "awb_number": "AWB-1002",
                "actual_days": 6,  # Breach
                "estimated_days": 4,
                "actual_weight": 5.0,
                "billed_weight": 6.0,  # Weight discrepancy (+1.0kg)
                "expected_cost": 5500.0,
                "billed_cost": 6200.0,  # Tariff overcharge (+700)
            },
        ],
    )
    out = VendorAgent.audit_vendor_performance(inp)

    assert isinstance(out, VendorAuditOutput)
    assert out.total_shipments_audited == 2
    assert out.sla_on_time_rate == 50.0
    assert out.sla_breaches_count == 1
    assert out.weight_anomalies_count == 1
    assert out.tariff_discrepancies_count == 1
    assert out.total_overbilled_inr == 700.0
    assert out.margin_data_masked is False
    assert out.scorecard_grade == "F"


def test_vendor_agent_rbac_margin_masking():
    """Test that operations role gets masked financial data."""
    inp = VendorAuditInput(
        courier_name="FedEx",
        requester_role="operations",
        shipment_records=[
            {
                "awb_number": "AWB-2001",
                "actual_days": 3,
                "estimated_days": 3,
                "actual_weight": 2.0,
                "billed_weight": 2.0,
                "expected_cost": 2500.0,
                "billed_cost": 3100.0,  # Overcharge
            },
        ],
    )
    out = VendorAgent.audit_vendor_performance(inp)

    assert out.sla_on_time_rate == 100.0
    assert out.margin_data_masked is True
    assert out.total_overbilled_inr == 0.0
    assert "pricing data restricted" in out.executive_summary
