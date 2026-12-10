"""
Specialized AI Accounts Agent.
Payment reconciliation analysis, ledger audit, anomaly detection, aging categorization,
and calibrated dunning generation.
STRICT READ-ONLY GUARANTEE: Zero financial mutations performed without human finance staff approval.
"""
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field

from app.ai.tools.payment_tools import calculate_aging_bucket


class AccountsAnalysisInput(BaseModel):
    tenant_id: Optional[int] = None
    customer_id: int
    customer_name: str
    customer_email: str
    customer_phone: Optional[str] = None
    ledger_entries: List[Dict[str, Any]] = Field(default_factory=list)


class AccountsAnalysisOutput(BaseModel):
    customer_id: int
    total_billed: float
    total_paid: float
    total_outstanding: float
    aging_summary: Dict[str, float]
    anomalies: List[Dict[str, Any]] = Field(default_factory=list)
    dunning_stage: Literal["none", "stage_1_gentle", "stage_2_urgent", "stage_3_service_hold"]
    dunning_letter_draft: str
    escalation_priority: Literal["low", "medium", "high", "critical"]
    zero_mutation_verified: bool = True


class AccountsAgent:
    """Intelligent payment reconciliation and collection prioritization agent."""

    @staticmethod
    def audit_customer_ledger(input_data: AccountsAnalysisInput) -> AccountsAnalysisOutput:
        """
        Audits customer ledger entries for discrepancies and generates dunning drafts.
        """
        total_billed = 0.0
        total_paid = 0.0
        aging: Dict[str, float] = {
            "0-7_days": 0.0,
            "8-15_days": 0.0,
            "16-30_days": 0.0,
            "30+_days": 0.0,
        }
        anomalies: List[Dict[str, Any]] = []
        max_days_overdue = 0

        for entry in input_data.ledger_entries:
            expected = round(float(entry.get("expected_amount", 0.0)), 2)
            paid = round(float(entry.get("paid_amount", 0.0)), 2)
            days_overdue = int(entry.get("days_overdue", 0))
            booking_num = entry.get("booking_number", "Unknown")

            total_billed += expected
            total_paid += paid

            outstanding = round(expected - paid, 2)
            if outstanding > 0:
                bucket = calculate_aging_bucket(days_overdue)
                aging[bucket] += outstanding
                if days_overdue > max_days_overdue:
                    max_days_overdue = days_overdue

            # Check for anomalies
            captures = entry.get("capture_count", 1 if paid > 0 else 0)
            if captures > 1:
                anomalies.append({
                    "booking_number": booking_num,
                    "anomaly_type": "duplicate_payment",
                    "note": f"Multiple payment captures detected ({captures} captures).",
                    "amount": paid,
                })
            elif abs(outstanding) > 0.01:
                if outstanding > 0 and paid > 0:
                    anomalies.append({
                        "booking_number": booking_num,
                        "anomaly_type": "short_payment",
                        "note": f"Short payment of ₹{outstanding} (Billed: ₹{expected}, Paid: ₹{paid}).",
                        "difference": outstanding,
                    })
                elif outstanding < 0:
                    anomalies.append({
                        "booking_number": booking_num,
                        "anomaly_type": "over_payment",
                        "note": f"Overpayment of ₹{abs(outstanding)} requiring refund review.",
                        "difference": abs(outstanding),
                    })

        total_outstanding = round(total_billed - total_paid, 2)

        # Determine dunning stage and escalation priority
        if total_outstanding <= 0:
            dunning_stage = "none"
            priority = "low"
            dunning_draft = f"Dear {input_data.customer_name},\n\nYour account is fully reconciled with zero outstanding balance. Thank you for shipping with UniEx!"
        elif max_days_overdue > 30 or total_outstanding > 50000.0:
            dunning_stage = "stage_3_service_hold"
            priority = "critical"
            dunning_draft = (
                f"FINAL NOTICE — SERVICE SUSPENSION WARNING\n\n"
                f"Dear {input_data.customer_name},\n\n"
                f"Your account has an overdue balance of ₹{total_outstanding:,.2f} exceeding {max_days_overdue} days.\n"
                f"Unless settled immediately, active courier pickups and deliveries will be placed on operational hold.\n"
                f"Pay immediately via: https://pay.uniex.in/account/{input_data.customer_id}\n\n"
                f"UniEx Finance & Accounts Team"
            )
        elif max_days_overdue >= 16:
            dunning_stage = "stage_2_urgent"
            priority = "high"
            dunning_draft = (
                f"URGENT PAYMENT REMINDER\n\n"
                f"Dear {input_data.customer_name},\n\n"
                f"This is a reminder that your invoice balance of ₹{total_outstanding:,.2f} is {max_days_overdue} days overdue.\n"
                f"Please remit payment today to avoid service interruption: https://pay.uniex.in/account/{input_data.customer_id}\n\n"
                f"UniEx Finance Team"
            )
        elif max_days_overdue >= 8:
            dunning_stage = "stage_1_gentle"
            priority = "medium"
            dunning_draft = (
                f"Payment Follow-up — UniEx Shipping\n\n"
                f"Dear {input_data.customer_name},\n\n"
                f"We hope your shipments are proceeding smoothly. We noticed a pending balance of ₹{total_outstanding:,.2f}.\n"
                f"You can view and settle your invoices online: https://pay.uniex.in/account/{input_data.customer_id}\n\n"
                f"Warm regards,\nUniEx Accounts"
            )
        else:
            dunning_stage = "stage_1_gentle"
            priority = "low"
            dunning_draft = f"Friendly reminder: ₹{total_outstanding:,.2f} pending for recent bookings."

        return AccountsAnalysisOutput(
            customer_id=input_data.customer_id,
            total_billed=round(total_billed, 2),
            total_paid=round(total_paid, 2),
            total_outstanding=round(total_outstanding, 2),
            aging_summary={k: round(v, 2) for k, v in aging.items()},
            anomalies=anomalies,
            dunning_stage=dunning_stage,
            dunning_letter_draft=dunning_draft,
            escalation_priority=priority,
            zero_mutation_verified=True,
        )
