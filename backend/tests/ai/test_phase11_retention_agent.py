import pytest
from app.ai.agents.retention_agent import RetentionAgent, RetentionAnalysisInput, RetentionAnalysisOutput


def test_retention_agent_negative_csat_escalation():
    """Test low CSAT score triggers high risk and VIP success call."""
    inp = RetentionAnalysisInput(
        customer_id=201,
        customer_name="Vikram Seth",
        customer_phone="+919876543210",
        customer_email="vikram@seth.com",
        rfm_data={"recency_days": 10, "frequency_count": 4, "monetary_total": 35000.0, "avg_order_interval_days": 15.0},
        csat_history=[
            {"booking_number": "ICMS-001", "rating": 1, "feedback_text": "Customs clearance took 5 days extra"}
        ],
    )
    out = RetentionAgent.evaluate_customer_retention(inp)

    assert isinstance(out, RetentionAnalysisOutput)
    assert out.churn_risk_level in ("medium", "high", "critical")
    assert out.action_recommendation == "vip_account_manager_call"
    assert "apologize" in out.retention_message_draft.lower()


def test_retention_agent_dormant_winback():
    """Test dormant shipper win-back campaign generation."""
    inp = RetentionAnalysisInput(
        customer_id=202,
        customer_name="Pooja Sharma",
        customer_phone="+919876543211",
        customer_email="pooja@sharma.com",
        rfm_data={"recency_days": 95, "frequency_count": 2, "monetary_total": 8000.0, "avg_order_interval_days": 20.0},
        csat_history=[],
        opt_out=False,
    )
    out = RetentionAgent.evaluate_customer_retention(inp)

    assert out.action_recommendation == "winback_campaign"
    assert out.winback_discount_code == "COMEBACK10"
    assert "COMEBACK10" in out.retention_message_draft
