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
    def allowed_approver_roles(cls, action_type: Any) -> Tuple[str, ...]:
        val = action_type.value if hasattr(action_type, "value") else str(action_type)
        low = val.lower()
        if any(k in low for k in ("refund", "credit", "wallet", "price", "discount", "coupon")):
            return ("superadmin", "admin", "finance")
        if "cancel" in low:
            return ("superadmin", "admin", "operations", "hub_manager")
        return ("superadmin", "admin")

    @classmethod
    def requires_approval(cls, action_type: ActionType, parameters: Dict[str, Any]) -> Tuple[bool, str, AISeverityLevel]:
        """
        Returns: (requires_approval: bool, reason: str, severity: AISeverityLevel)
        """
        val = action_type.value if hasattr(action_type, "value") else str(action_type)
        low = val.lower()

        # 1. Refunds (>1,000 INR high severity; AI-initiated refunds always require human finance/admin approval)
        if "refund" in low:
            amount = float(parameters.get("amount", 0.0) or 0.0)
            if amount > cls.REFUND_THRESHOLD_INR:
                return True, f"Refund amount ₹{amount:,.2f} exceeds ₹{cls.REFUND_THRESHOLD_INR:,.2f} and requires finance/admin human approval.", AISeverityLevel.HIGH
            return True, "Refunds require human finance/admin sign-off.", AISeverityLevel.MEDIUM

        # 2. Wallet credits / adjustments (always require human finance/admin approval)
        if "credit" in low or "wallet" in low:
            amount = float(parameters.get("amount", 0.0) or 0.0)
            return True, f"Wallet credit of ₹{amount:,.2f} requires human finance/admin approval.", AISeverityLevel.HIGH

        # 3. Shipment cancellation (always requires human ops/admin approval)
        if "cancel" in low:
            return True, "Shipment cancellation requires operations/admin human confirmation.", AISeverityLevel.HIGH

        # 4. Discounts over 15% (coupon, quotation discount, or price override)
        discount_pct = float(parameters.get("discount_pct", parameters.get("discount_percent", 0.0)) or 0.0)
        if discount_pct > cls.MAX_UNSUPERVISED_DISCOUNT_PCT or (action_type == ActionType.PRICE_OVERRIDE and discount_pct > cls.MAX_UNSUPERVISED_DISCOUNT_PCT):
            return True, f"Discount {discount_pct:.1f}% exceeds policy ceiling {cls.MAX_UNSUPERVISED_DISCOUNT_PCT:.0f}% and requires finance/admin approval.", AISeverityLevel.HIGH

        # 5. Critical incident escalation
        if action_type == ActionType.ESCALATE_INCIDENT and parameters.get("severity") in ("critical", "P1"):
            return True, "P1 Critical incident dispatch requires tech lead / ops manager acknowledgment.", AISeverityLevel.CRITICAL

        return False, "Action is pre-authorized within standard autonomous operating boundaries.", AISeverityLevel.LOW


GovernancePolicyEngine = GovernancePolicy
