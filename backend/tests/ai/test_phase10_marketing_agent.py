import pytest
from app.ai.agents.marketing_agent import MarketingAgent, MarketingLeadInput, MarketingAgentOutput


def test_marketing_agent_commercial_hot_lead():
    """Test commercial high-weight inquiry receiving hot lead status and discount code."""
    inp = MarketingLeadInput(
        customer_name="Suresh Enterprises",
        customer_phone="+919876543210",
        customer_email="suresh@enterprises.com",
        inquiry_destination="United States",
        estimated_weight_kg=60.0,
        is_commercial=True,
        historical_shipments_count=6,
        total_spend_inr=50000.0,
    )
    out = MarketingAgent.qualify_and_segment_lead(inp)

    assert isinstance(out, MarketingAgentOutput)
    assert out.lead_score >= 75
    assert out.lead_qualification == "hot"
    assert out.rfm_segment == "VIP Champion"
    assert out.suggested_discount_code == "SAVE10"


def test_marketing_agent_opt_out_compliance():
    """Test that opted-out users are strictly blocked from promotional copy dispatch."""
    inp = MarketingLeadInput(
        customer_name="Anita Roy",
        customer_phone="+919876543211",
        customer_email="anita@roy.com",
        inquiry_destination="Germany",
        estimated_weight_kg=5.0,
        opt_out=True,
    )
    out = MarketingAgent.qualify_and_segment_lead(inp)

    assert out.promotional_eligible is False
    assert out.whatsapp_copy_draft is None
    assert out.email_copy_draft is None
    assert any("opted out" in note.lower() for note in out.compliance_notes)
