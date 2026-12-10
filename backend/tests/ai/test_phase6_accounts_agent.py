import pytest
from app.ai.agents.accounts_agent import AccountsAgent, AccountsAnalysisInput, AccountsAnalysisOutput


def test_accounts_agent_zero_balance():
    """Test fully reconciled ledger with zero outstanding."""
    inp = AccountsAnalysisInput(
        customer_id=101,
        customer_name="Tech Corp",
        customer_email="accounts@techcorp.in",
        ledger_entries=[
            {"booking_number": "ICMS-001", "expected_amount": 5000.0, "paid_amount": 5000.0, "days_overdue": 0},
            {"booking_number": "ICMS-002", "expected_amount": 3500.0, "paid_amount": 3500.0, "days_overdue": 0},
        ],
    )
    out = AccountsAgent.audit_customer_ledger(inp)

    assert isinstance(out, AccountsAnalysisOutput)
    assert out.total_billed == 8500.0
    assert out.total_paid == 8500.0
    assert out.total_outstanding == 0.0
    assert out.dunning_stage == "none"
    assert out.zero_mutation_verified is True
    assert len(out.anomalies) == 0


def test_accounts_agent_anomalies_and_aging():
    """Test short payment, duplicate payment, and overpayment anomaly detection."""
    inp = AccountsAnalysisInput(
        customer_id=102,
        customer_name="Global Traders",
        customer_email="finance@globaltraders.com",
        ledger_entries=[
            # Short payment
            {"booking_number": "ICMS-003", "expected_amount": 10000.0, "paid_amount": 7500.0, "days_overdue": 10},
            # Over payment
            {"booking_number": "ICMS-004", "expected_amount": 4000.0, "paid_amount": 4500.0, "days_overdue": 0},
            # Duplicate payment
            {"booking_number": "ICMS-005", "expected_amount": 2000.0, "paid_amount": 2000.0, "capture_count": 2, "days_overdue": 0},
        ],
    )
    out = AccountsAgent.audit_customer_ledger(inp)

    assert len(out.anomalies) == 3
    types = [a["anomaly_type"] for a in out.anomalies]
    assert "short_payment" in types
    assert "over_payment" in types
    assert "duplicate_payment" in types

    assert out.aging_summary["8-15_days"] == 2500.0
    assert out.dunning_stage == "stage_1_gentle"


def test_accounts_agent_severe_dunning_service_hold():
    """Test chronic overdue triggering service suspension warning and critical priority."""
    inp = AccountsAnalysisInput(
        customer_id=103,
        customer_name="Defaulter LLC",
        customer_email="admin@defaulter.com",
        ledger_entries=[
            {"booking_number": "ICMS-006", "expected_amount": 65000.0, "paid_amount": 0.0, "days_overdue": 45},
        ],
    )
    out = AccountsAgent.audit_customer_ledger(inp)

    assert out.total_outstanding == 65000.0
    assert out.dunning_stage == "stage_3_service_hold"
    assert out.escalation_priority == "critical"
    assert "SERVICE SUSPENSION" in out.dunning_letter_draft
    assert out.zero_mutation_verified is True
