"""
Specialized AI Customer Retention Agent.
Predicts churn risk probabilities (0.0 - 1.0), classifies CSAT feedback, and triggers personalized win-back workflows.
"""
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field

from app.ai.tools.communication_tools import verify_communication_consent


class RetentionAnalysisInput(BaseModel):
    tenant_id: Optional[int] = None
    customer_id: int
    customer_name: str
    customer_phone: str
    customer_email: str
    rfm_data: Dict[str, Any] = Field(default_factory=dict)
    csat_history: List[Dict[str, Any]] = Field(default_factory=list)
    opt_out: bool = False


class RetentionAnalysisOutput(BaseModel):
    customer_id: int
    churn_probability: float
    churn_risk_level: Literal["low", "medium", "high", "critical"]
    action_recommendation: Literal["no_action", "winback_campaign", "csat_escalation", "vip_account_manager_call"]
    winback_discount_code: Optional[str] = None
    retention_message_draft: Optional[str] = None
    reasoning: str


class RetentionAgent:
    """Evaluates customer attrition risks and constructs automated win-back strategies."""

    @classmethod
    def evaluate_customer_retention(cls, input_data: RetentionAnalysisInput) -> RetentionAnalysisOutput:
        rfm = input_data.rfm_data
        recency = int(rfm.get("recency_days", 30))
        freq = int(rfm.get("frequency_count", 1))
        monetary = float(rfm.get("monetary_total", 0.0))
        avg_interval = float(rfm.get("avg_order_interval_days", 30.0))

        # 1. Base Churn Probability Model
        # If recency is significantly higher than historical order interval
        if avg_interval > 0 and recency > (avg_interval * 2.0):
            base_churn = 0.75
        elif recency > 90:
            base_churn = 0.65
        elif recency > 45:
            base_churn = 0.35
        else:
            base_churn = 0.10

        # 2. Factor in CSAT sentiment / negative ratings
        has_negative_csat = False
        latest_csat_comment = ""
        for csat in input_data.csat_history:
            rating = int(csat.get("rating", 5))
            if rating <= 2:
                has_negative_csat = True
                latest_csat_comment = csat.get("feedback_text", "Poor shipping experience")
                base_churn += 0.25

        churn_prob = round(min(0.99, max(0.01, base_churn)), 2)

        # 3. Churn Risk Level
        if churn_prob >= 0.80:
            risk_level = "critical"
        elif churn_prob >= 0.50:
            risk_level = "high"
        elif churn_prob >= 0.25:
            risk_level = "medium"
        else:
            risk_level = "low"

        # 4. Action Recommendation
        discount_code = None
        message_draft = None

        if has_negative_csat:
            action = "vip_account_manager_call" if monetary >= 20000 else "csat_escalation"
            reasoning = f"Customer rated experience <= 2 stars ('{latest_csat_comment}'). Escalating for service recovery."
            message_draft = (
                f"Hi {input_data.customer_name}, we sincerely apologize that your recent UniEx delivery did not meet expectations. "
                f"Our head of customer success would like to connect with you directly: +91 80 4567 8900."
            )
        elif risk_level in ("high", "critical") and not input_data.opt_out:
            action = "winback_campaign"
            discount_code = "WELCOMEBACK" if monetary >= 10000 else "COMEBACK10"
            reasoning = f"Dormant customer (Recency: {recency}d vs Avg Interval: {avg_interval}d). Win-back coupon {discount_code} generated."
            message_draft = (
                f"We miss you at UniEx, {input_data.customer_name}! Book your next international shipment this week with code *{discount_code}* for exclusive savings: https://uniex.in/book"
            )
        else:
            action = "no_action"
            reasoning = f"Customer health is stable (Churn Risk: {risk_level}, Recency: {recency}d)."

        # Ensure opt-out is respected for outgoing copy
        if input_data.opt_out and action == "winback_campaign":
            message_draft = None
            reasoning += " (Message draft suppressed due to customer opt-out)."

        return RetentionAnalysisOutput(
            customer_id=input_data.customer_id,
            churn_probability=churn_prob,
            churn_risk_level=risk_level,
            action_recommendation=action,
            winback_discount_code=discount_code,
            retention_message_draft=message_draft,
            reasoning=reasoning,
        )
