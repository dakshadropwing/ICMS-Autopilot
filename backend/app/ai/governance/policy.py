"""
Governance Policies for Human-in-the-Loop Safeguards.
Determines whether high-impact or sensitive AI actions require mandatory human supervisor approval.
"""
from typing import Dict, Any, Tuple
from app.schemas.ai import ActionType, AISeverityLevel


class GovernancePolicy:
    """Evaluates proposed actions against enterprise risk boundaries."""

    REFUND_THRESHOLD_INR = 1000.0
    MAX_UNSUPERVISED_DISCOUNT_PCT = 15.0

    @classmethod
    def requires_approval(cls, action_type: ActionType, parameters: Dict[str, Any]) -> Tuple[bool, str, AISeverityLevel]:
        """
        Returns: (requires_approval: bool, reason: str, severity: AISeverityLevel)
        """
        # 1. Financial refund / credit adjustment
        if "refund" in action_type.value.lower() or "credit" in action_type.value.lower():
            amount = float(parameters.get("amount", 0.0))
            if amount > cls.REFUND_THRESHOLD_INR:
                return True, f"Refund amount ₹{amount:,.2f} exceeds unsupervised limit ₹{cls.REFUND_THRESHOLD_INR:,.2f}.", AISeverityLevel.HIGH
            return True, "All automated refunds require human finance sign-off.", AISeverityLevel.MEDIUM

        # 2. Shipment cancellation
        if "cancel" in action_type.value.lower():
            return True, "Automated shipment cancellation requires operations manager confirmation.", AISeverityLevel.HIGH

        # 3. Large promotional discount
        if parameters.get("is_promotional", False) and float(parameters.get("discount_pct", 0.0)) > cls.MAX_UNSUPERVISED_DISCOUNT_PCT:
            pct = parameters.get("discount_pct")
            return True, f"Discount {pct}% exceeds policy ceiling {cls.MAX_UNSUPERVISED_DISCOUNT_PCT}%.", AISeverityLevel.MEDIUM

        # 4. Critical incident escalation
        if action_type == ActionType.ESCALATE_INCIDENT and parameters.get("severity") in ("critical", "P1"):
            return True, "P1 Critical incident dispatch requires tech lead / ops manager acknowledgment.", AISeverityLevel.CRITICAL

        return False, "Action is pre-authorized within standard autonomous operating boundaries.", AISeverityLevel.LOW


GovernancePolicyEngine = GovernancePolicy
