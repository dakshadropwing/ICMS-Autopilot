"""
Specialized AI Marketing Agent.
RFM customer segmentation, predictive lead scoring (0-100), personalized copy generation,
and strict anti-spam / DND compliance guards.
"""
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field

from app.ai.tools.communication_tools import verify_communication_consent


class MarketingLeadInput(BaseModel):
    tenant_id: Optional[int] = None
    lead_id: Optional[int] = None
    customer_name: str
    customer_phone: str
    customer_email: str
    inquiry_destination: str
    estimated_weight_kg: float = 1.0
    is_commercial: bool = False
    inquiry_channel: str = "website"
    historical_shipments_count: int = 0
    total_spend_inr: float = 0.0
    last_booking_days_ago: int = 999
    opt_out: bool = False


class MarketingAgentOutput(BaseModel):
    lead_score: int
    lead_qualification: Literal["hot", "warm", "cold"]
    rfm_segment: str
    promotional_eligible: bool
    compliance_notes: List[str] = Field(default_factory=list)
    whatsapp_copy_draft: Optional[str] = None
    email_copy_draft: Optional[str] = None
    suggested_discount_code: Optional[str] = None


class MarketingAgent:
    """Intelligent marketing segmentation and compliance-enforced copy generator."""

    @classmethod
    def qualify_and_segment_lead(cls, input_data: MarketingLeadInput) -> MarketingAgentOutput:
        """
        Calculates predictive lead score, RFM segment, and generates compliance-checked drafts.
        """
        # 1. Lead Scoring Formula (0 to 100)
        score = 20  # Base score

        # Weight factor (heavier shipments = higher commercial value)
        if input_data.estimated_weight_kg >= 50.0:
            score += 30
        elif input_data.estimated_weight_kg >= 10.0:
            score += 20
        elif input_data.estimated_weight_kg >= 3.0:
            score += 10

        # Commercial shipper factor
        if input_data.is_commercial:
            score += 25

        # Destination tier (High value trade lanes USA, UK, Europe, UAE, Australia)
        high_value_lanes = ["usa", "united states", "uk", "united kingdom", "uae", "dubai", "germany", "australia", "canada"]
        if any(lane in input_data.inquiry_destination.lower() for lane in high_value_lanes):
            score += 15

        # Historical repeat shipper boost
        if input_data.historical_shipments_count >= 3:
            score += 10

        score = min(100, max(0, score))

        if score >= 75:
            qualification = "hot"
            discount_code = "SAVE10"
        elif score >= 50:
            qualification = "warm"
            discount_code = "SAVE5"
        else:
            qualification = "cold"
            discount_code = None

        # 2. RFM Segmentation
        freq = input_data.historical_shipments_count
        monetary = input_data.total_spend_inr
        recency = input_data.last_booking_days_ago

        if freq >= 5 and monetary >= 25000:
            rfm_segment = "VIP Champion"
        elif freq >= 2 and recency <= 60:
            rfm_segment = "Loyal Repeater"
        elif freq >= 1 and recency > 90:
            rfm_segment = "Lapsed Shipper"
        else:
            rfm_segment = "Prospective Lead"

        # 3. Compliance & Consent Check
        compliance_notes: List[str] = []
        if input_data.opt_out:
            promotional_eligible = False
            compliance_notes.append("BLOCKED: Customer has opted out of promotional communications.")
        else:
            consent = verify_communication_consent(input_data.customer_phone, is_promotional=True)
            promotional_eligible = consent["allowed"]
            if not promotional_eligible:
                compliance_notes.append(f"BLOCKED: {consent['reason']}")
            else:
                compliance_notes.append("ALLOWED: Consent and DND window verified.")

        # 4. Copy Generation (only if eligible or for internal draft queue)
        dest = input_data.inquiry_destination
        name = input_data.customer_name

        if discount_code:
            wa_copy = (
                f"Hello {name}! Planning to ship your {input_data.estimated_weight_kg}kg package to {dest}? "
                f"UniEx offers express 3-5 day delivery with live tracking. Book now using code *{discount_code}* for exclusive savings: "
                f"https://uniex.in/book?dest={dest}"
            )
            email_copy = (
                f"Dear {name},\n\n"
                f"Thank you for your interest in shipping to {dest} with UniEx International Courier.\n\n"
                f"We provide door-to-door express delivery with DHL, FedEx, and Atlantic options. "
                f"Apply coupon code {discount_code} during checkout for exclusive savings.\n\n"
                f"Calculate your real-time rate here: https://uniex.in/quote\n\n"
                f"Best regards,\nUniEx Sales Team"
            )
        else:
            wa_copy = f"Hello {name}, check out UniEx international express rates to {dest}: https://uniex.in/quote"
            email_copy = f"Dear {name},\n\nView our international shipping options to {dest} at https://uniex.in/quote."

        return MarketingAgentOutput(
            lead_score=score,
            lead_qualification=qualification,
            rfm_segment=rfm_segment,
            promotional_eligible=promotional_eligible,
            compliance_notes=compliance_notes,
            whatsapp_copy_draft=wa_copy if promotional_eligible else None,
            email_copy_draft=email_copy if promotional_eligible else None,
            suggested_discount_code=discount_code,
        )
