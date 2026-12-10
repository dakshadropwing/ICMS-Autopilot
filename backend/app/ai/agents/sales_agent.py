"""
Sales agent facade: delegates qualified leads into tenant-scoped commercial quotations.
"""
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.agents.lead_agent import LeadQualificationAgent
from app.ai.tools.quotation_tools import generate_quotation


class SalesAgent:
    """Bridges conversational lead qualification and quotation creation cleanly."""

    @staticmethod
    async def handle_lead_turn(
        *,
        message: str,
        session_id: str,
        tenant_id: Optional[int],
        db: Optional[Session] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        agent = LeadQualificationAgent()
        return await agent.chat(
            message=message,
            session_id=session_id,
            tenant_id=tenant_id,
            user_metadata=metadata,
        )

    @staticmethod
    def create_quote_from_lead(
        *,
        customer_name: str,
        destination_country: str,
        actual_weight: float,
        customer_email: Optional[str] = None,
        customer_phone: Optional[str] = None,
        tenant_id: int = 1,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        return generate_quotation(
            customer_name=customer_name,
            destination_country=destination_country,
            actual_weight=actual_weight,
            customer_email=customer_email,
            customer_phone=customer_phone,
            tenant_id=tenant_id,
            db=db,
        )


sales_agent = SalesAgent()

__all__ = ["SalesAgent", "sales_agent"]
