"""
Human Escalation, Incident Triage, and Approval Governance for UniEx AI Agents.
Monitors conversation sentiment, detects critical triggers, generates structured handover tickets,
and manages supervisor escalation & approval gateways.
"""

import json
import logging
import re
import datetime
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

from app.ai.config import ai_settings
from app.ai.llm_client import llm_client
from app.ai.governance.approvals import ApprovalManager
from app.schemas.ai import GovernanceApprovalRequest, ApprovalStatus

logger = logging.getLogger("icms.ai.governance.escalation")

ANGRY_KEYWORDS = [
    r"angry", r"terrible", r"worst", r"horrible", r"useless", r"fraud", r"scam",
    r"lawyer", r"police", r"sue", r"complaint", r"cheated", r"stolen", r"lost my",
    r"talk to human", r"real person", r"supervisor", r"manager", r"idiot", r"pathetic",
    r"unacceptable", r"never use again", r"disaster"
]


class EscalationTicket(BaseModel):
    ticket_id: str = Field(default_factory=lambda: f"ESC-{int(datetime.datetime.now().timestamp()) % 100000:05d}")
    category: str = "GENERAL_COMPLAINT"
    severity: str = "MEDIUM"  # LOW, MEDIUM, HIGH, URGENT
    customer_sentiment: str = "NEUTRAL"
    sentiment_score: float = 0.0  # -1.0 (most negative) to 1.0 (most positive)
    customer_name: Optional[str] = "Customer"
    customer_phone: Optional[str] = None
    tracking_or_booking_id: Optional[str] = None
    issue_summary: str = ""
    attempted_ai_actions: List[str] = Field(default_factory=list)
    recommended_human_action: str = ""
    transcript: List[Dict[str, str]] = Field(default_factory=list)
    status: str = "OPEN"  # OPEN, ASSIGNED, RESOLVED
    created_at: str = Field(default_factory=lambda: datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"))


class EscalationManager:
    def __init__(self):
        self._tickets: Dict[str, EscalationTicket] = {}

    def analyze_sentiment_and_triggers(
        self,
        messages: List[Dict[str, str]],
        unresolved_turns: int = 0,
    ) -> Dict[str, Any]:
        """Analyze message history for frustration, negative sentiment, and explicit escalation requests."""
        if not messages:
            return {"should_escalate": False, "sentiment_score": 0.0, "reason": None}

        user_texts = [m["content"] for m in messages if m["role"] == "user"]
        full_user_text = " ".join(user_texts).lower()
        last_user_text = user_texts[-1].lower() if user_texts else ""

        # Check keyword matches
        matches = [kw for kw in ANGRY_KEYWORDS if re.search(r"\b" + kw, full_user_text)]
        recent_matches = [kw for kw in ANGRY_KEYWORDS if re.search(r"\b" + kw, last_user_text)]

        # Calculate sentiment score
        negative_score = min(len(matches) * 0.25 + len(recent_matches) * 0.3, 1.0)
        sentiment_score = -negative_score if negative_score > 0 else 0.1

        explicit_request = bool(re.search(
            r"\b(?:human|agent|representative|supervisor|manager|escalate|real person|live person|speak to a person|talk to a person)\b",
            last_user_text,
        ))
        critical_issue = any(c in full_user_text for c in ["lost", "damage", "stolen", "fraud", "court", "police"])
        repeated_failure = unresolved_turns >= 2

        should_escalate = (
            sentiment_score <= ai_settings.SENTIMENT_ESCALATION_THRESHOLD or
            explicit_request or
            critical_issue or
            repeated_failure
        )

        reason = None
        if explicit_request:
            reason = "Customer explicitly requested human assistance"
        elif critical_issue:
            reason = "Critical shipment issue detected (Lost/Damaged/Legal)"
        elif sentiment_score <= -0.5:
            reason = f"High customer frustration detected ({', '.join(matches[:3])})"
        elif repeated_failure:
            reason = "AI Assistant unable to resolve after multiple turns"

        return {
            "should_escalate": should_escalate,
            "sentiment_score": round(sentiment_score, 2),
            "customer_sentiment": "ANGRY" if sentiment_score < -0.6 else "FRUSTRATED" if sentiment_score < -0.2 else "NEUTRAL",
            "reason": reason,
            "matched_keywords": matches,
        }

    async def create_escalation_ticket(
        self,
        messages: List[Dict[str, str]],
        customer_name: Optional[str] = None,
        tracking_id: Optional[str] = None,
        category: Optional[str] = None,
        custom_reason: Optional[str] = None,
    ) -> EscalationTicket:
        """Generate and queue a structured escalation ticket for human support."""
        analysis = self.analyze_sentiment_and_triggers(messages)

        # Extract tracking ID from text if not provided
        if not tracking_id:
            for m in messages:
                match = re.search(r"\b(UNX-[A-Z0-9]+|BK-[A-Z0-9]+|\d{10,12})\b", m.get("content", ""), re.IGNORECASE)
                if match:
                    tracking_id = match.group(1).upper()
                    break

        severity = "HIGH" if analysis["sentiment_score"] < -0.5 or "damaged" in analysis.get("matched_keywords", []) else "MEDIUM"
        if "stolen" in analysis.get("matched_keywords", []) or "police" in analysis.get("matched_keywords", []):
            severity = "URGENT"

        ticket = EscalationTicket(
            category=category or ("DELIVERY_DELAY" if "delay" in str(analysis.get("reason")).lower() else "HUMAN_HANDOFF"),
            severity=severity,
            customer_sentiment=analysis["customer_sentiment"],
            sentiment_score=analysis["sentiment_score"],
            customer_name=customer_name or "Valued Customer",
            tracking_or_booking_id=tracking_id,
            issue_summary=custom_reason or analysis.get("reason") or "Customer requested supervisor handoff.",
            attempted_ai_actions=[
                "Checked knowledge base",
                "Queried tracking & pricing tools",
                "Calculated sentiment score",
            ],
            recommended_human_action=f"Review tracking {tracking_id or 'N/A'}, address customer pain points, and provide immediate personalized resolution.",
            transcript=messages[-10:],
        )

        self._tickets[ticket.ticket_id] = ticket
        logger.info(f"Created escalation ticket {ticket.ticket_id} with severity {ticket.severity}")
        return ticket

    def get_ticket(self, ticket_id: str) -> Optional[EscalationTicket]:
        return self._tickets.get(ticket_id)

    def list_tickets(self, status_filter: Optional[str] = None) -> List[EscalationTicket]:
        if status_filter:
            return [t for t in self._tickets.values() if t.status == status_filter]
        return list(self._tickets.values())

    def update_ticket_status(self, ticket_id: str, status: str) -> bool:
        if ticket_id in self._tickets:
            self._tickets[ticket_id].status = status
            return True
        return False


escalation_manager = EscalationManager()

__all__ = [
    "EscalationTicket",
    "EscalationManager",
    "escalation_manager",
    "ANGRY_KEYWORDS",
    "ApprovalManager",
    "GovernanceApprovalRequest",
    "ApprovalStatus",
]
