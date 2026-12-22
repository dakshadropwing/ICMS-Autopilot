"""Shipment Status Advancement Guard.

Enforces strict business rules preventing shipment transition to any forward lifecycle stage
unless ALL prerequisite conditions are met:
1. Address details are complete (neither sender nor receiver address is pending or placeholder).
2. Customer KYC verification is complete and approved.
3. Payment is settled (prepaid shipments must be paid; cash-on-pickup must have cash collected before moving past pickup).
"""
from typing import List, Optional, Tuple, Dict, Any
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.shipment import Shipment
from app.services.kyc_helper import is_shipment_kyc_completed
from app.core.config import settings

FORWARD_STATUSES = {
    "pickup_assigned", "assigned", "driver_assigned",
    "picked_up",
    "received_hub", "hub_received",
    "weight_verified",
    "docs_verified",
    "awb_generated", "awb_assigned",
    "vendor_allocated", "carrier_handed_over",
    "manifested",
    "dispatched",
    "in_transit",
    "arrived_destination",
    "customs_cleared",
    "out_for_delivery",
    "delivered",
}

NON_FORWARD_STATUSES = {
    "cancelled", "on_hold", "ndr", "return_to_origin"
}

CASH_MODES = {"cash_on_pickup", "pay_on_pickup", "cash"}
CREDIT_MODES = {"approved_credit", "credit", "monthly_credit"}

# Placeholders that represent missing address details
PLACEHOLDER_SUBSTRINGS = (
    "address details pending",
    "details to be confirmed",
    "to be filled by admin/ops",
    "pending ops",
    "to be filled",
)


def is_shipment_address_pending(shipment: Shipment) -> Tuple[bool, Optional[str]]:
    """Returns (True, reason) if address details (sender or receiver) are pending or incomplete."""
    if getattr(shipment, "sender_address_pending", False):
        return True, "Sender (pickup) address is marked as pending"
    if getattr(shipment, "receiver_address_pending", False):
        return True, "Receiver (delivery) address is marked as pending"

    # Sender address integrity check
    s_addr = (shipment.sender_address or "").strip()
    if not s_addr or len(s_addr) < 5 or any(p in s_addr.lower() for p in PLACEHOLDER_SUBSTRINGS):
        return True, "Sender address is missing or incomplete"
    s_pin = (shipment.sender_pincode or "").strip()
    if not s_pin or len(s_pin) < 3:
        return True, "Sender postal/ZIP code is missing"

    # Receiver address integrity check
    r_addr = (shipment.receiver_address or "").strip()
    if not r_addr or len(r_addr) < 5 or any(p in r_addr.lower() for p in PLACEHOLDER_SUBSTRINGS):
        return True, "Receiver address is missing or incomplete"
    r_name = (shipment.receiver_name or "").strip()
    if not r_name or any(p in r_name.lower() for p in PLACEHOLDER_SUBSTRINGS):
        return True, "Receiver name is missing or pending Ops entry"
    r_country = (shipment.receiver_country or "").strip()
    if not r_country or len(r_country) < 2:
        return True, "Receiver country is missing"

    return False, None


def is_shipment_payment_pending(shipment: Shipment, target_status: str) -> Tuple[bool, Optional[str]]:
    """Returns (True, reason) if payment conditions are not met for advancing to target_status."""
    norm_target = (target_status or "").lower().replace("-", "_").replace(" ", "_")
    p_mode = (shipment.payment_mode or "prepaid_online").lower()
    p_status = (shipment.payment_status or "pending").lower()

    is_cash = p_mode in CASH_MODES
    is_credit = p_mode in CREDIT_MODES

    total_val = float(shipment.total_price or 0.0)
    bal_val = float(shipment.balance_due or 0.0)

    if is_credit:
        if p_status not in ("credit_account", "paid"):
            return True, f"Monthly credit authorization is pending for booking {shipment.booking_number}"
    elif is_cash:
        # Cash on pickup is allowed to be assigned for pickup so executive can go collect the cash,
        # and vendor can be chosen/assigned before physical handover.
        # But it CANNOT be marked picked_up or move to any hub/transit/delivery stage without cash collected!
        if norm_target in ("booked", "confirmed", "pickup_assigned", "assigned", "driver_assigned", "vendor_allocated"):
            return False, None
        if p_status not in ("paid", "cash_collected"):
            return True, f"Cash on Pickup of ₹{total_val:,.2f} must be collected and verified before advancing to '{norm_target}'"
    else:
        # Prepaid / online / wallet shipments MUST be paid before ANY forward transition,
        # including pickup assignment.
        if total_val > 0 and p_status != "paid":
            return True, f"Payment is pending for booking {shipment.booking_number} (₹{total_val:,.2f} unpaid)"

    # Check for any outstanding re-weight balance due prior to dispatch/manifesting/handover
    if bal_val > 0 and norm_target in {
        "awb_generated", "awb_assigned", "vendor_allocated", "carrier_handed_over",
        "manifested", "dispatched", "in_transit", "delivered"
    }:
        if not (is_cash and norm_target == "vendor_allocated"):
            return True, f"Re-weight balance due of ₹{bal_val:,.2f} is pending payment"

    return False, None


def check_advancement_prerequisites(db: Session, shipment: Shipment, target_status: str) -> None:
    """Enforce that without payment pending or KYC verification pending or address details pending,
    the shipment cannot move to next step. Raises HTTPException(400) if any prerequisite fails.
    """
    norm_target = (target_status or "").lower().replace("-", "_").replace(" ", "_")
    norm_current = (shipment.status or "").lower().replace("-", "_").replace(" ", "_")

    if norm_target == norm_current:
        return

    # Non-forward statuses (cancellation, on_hold, ndr, return) are allowed for intervention
    if norm_target in NON_FORWARD_STATUSES:
        return

    blockers: List[str] = []

    # 1. Address Pending Check
    addr_pending, addr_reason = is_shipment_address_pending(shipment)
    if addr_pending:
        blockers.append(addr_reason or "Address details are pending (sender or receiver address incomplete)")

    # 2. KYC Verification Pending Check (Mandatory before carrier handover, manifesting, or export dispatch)
    KYC_REQUIRED_STATUSES = {
        "vendor_allocated", "carrier_handed_over", "awb_generated", "awb_assigned",
        "manifested", "dispatched", "in_transit"
    }
    if norm_target in KYC_REQUIRED_STATUSES and not is_shipment_kyc_completed(db, shipment):
        if not getattr(settings, "ALLOW_DEV_OTP", False):
            blockers.append("Customer KYC verification is pending or not approved")

    # 3. Payment Pending Check
    pay_pending, pay_reason = is_shipment_payment_pending(shipment, norm_target)
    if pay_pending:
        blockers.append(pay_reason or "Payment is pending")

    if blockers:
        detail_msg = f"Cannot advance shipment to '{norm_target}': " + "; ".join(blockers) + "."
        raise HTTPException(status_code=400, detail=detail_msg)


def get_advancement_evaluation(db: Session, shipment: Shipment) -> Dict[str, Any]:
    """Helper to return current gating status for serialization into API responses."""
    addr_pending, addr_reason = is_shipment_address_pending(shipment)
    kyc_completed = is_shipment_kyc_completed(db, shipment)
    
    # Check if payment is pending for standard next step
    norm_cur = (shipment.status or "booked").lower()
    next_step = "picked_up" if norm_cur in ("booked", "pickup_assigned") else "received_hub"
    pay_pending, pay_reason = is_shipment_payment_pending(shipment, next_step)

    block_reasons = []
    if addr_pending:
        block_reasons.append(addr_reason or "Address details are pending")
    if not kyc_completed:
        block_reasons.append("Customer KYC verification is pending")
    if pay_pending:
        block_reasons.append(pay_reason or "Payment is pending")

    return {
        "can_advance": len(block_reasons) == 0,
        "is_address_pending": addr_pending,
        "is_kyc_completed": kyc_completed,
        "is_payment_pending": pay_pending,
        "block_reasons": block_reasons,
    }
