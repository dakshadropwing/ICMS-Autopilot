"""Release gate evaluation (project-details.pdf 7.1).

Evaluates the six release conditions against a shipment's current state and
persists the result, so that "why is this shipment held?" is answerable from
the record rather than recomputed guesswork.
"""
import datetime
import logging
from typing import List, Tuple

from sqlalchemy.orm import Session

from app.models.cash import Exception_
from app.models.release_gate import ReleaseGate
from app.models.shipment import Shipment
from app.models.shipment_document import ShipmentDocument
from app.services.pricing_service import resolve_lane

logger = logging.getLogger("icms.release")

PAID_STATUSES = {"paid", "cash_collected"}


def _evaluate(db: Session, shipment: Shipment) -> Tuple[dict, List[str]]:
    notes: List[str] = []

    # 1. Payment
    payment_ok = (shipment.payment_status or "").lower() in PAID_STATUSES
    if not payment_ok:
        notes.append("Payment not settled (status: {0}).".format(
            shipment.payment_status or "pending"))

    # 2. Weight — a chargeable weight must have been established
    weight_ok = bool(shipment.chargeable_weight and shipment.chargeable_weight > 0)
    if not weight_ok:
        notes.append("Chargeable weight not verified.")

    # 3. Destination — must resolve to a serviceable lane and have complete address
    destination_ok = resolve_lane(db, shipment.receiver_country) is not None
    if not destination_ok:
        notes.append("Destination '{0}' is not a serviceable lane.".format(
            shipment.receiver_country))
    from app.services.status_guard import is_shipment_address_pending
    addr_pending, addr_reason = is_shipment_address_pending(shipment)
    if addr_pending:
        destination_ok = False
        notes.append(f"Address incomplete: {addr_reason}.")

    # 4. Carrier — courier chosen and AWB allocated
    carrier_assignment_pending = (
        shipment.courier_name == "Pending Admin Assignment"
        or getattr(shipment, "carrier_assignment_status", None) == "pending_admin_approval"
    )
    carrier_ok = bool(shipment.courier_name) and bool(shipment.awb_number) and not carrier_assignment_pending
    if not carrier_ok:
        missing = []
        if carrier_assignment_pending:
            missing.append("carrier assignment approval")
        elif not shipment.courier_name:
            missing.append("courier")
        if not shipment.awb_number:
            missing.append("AWB")
        notes.append("Carrier not assigned ({0} missing).".format(
            " and ".join(missing)))

    # 5. Documents — customer KYC approved, every mandatory document verified, none rejected
    from app.services.kyc_helper import is_shipment_kyc_completed
    kyc_ok = is_shipment_kyc_completed(db, shipment)
    if not kyc_ok:
        notes.append("Customer KYC verification is pending or not approved.")

    docs = (
        db.query(ShipmentDocument)
        .filter(ShipmentDocument.shipment_id == shipment.id)
        .all()
    )
    pending_mandatory = [d for d in docs
                         if d.is_mandatory and d.status != "verified"]
    rejected = [d for d in docs if d.status == "rejected"]
    documents_ok = kyc_ok and not pending_mandatory and not rejected
    if pending_mandatory:
        notes.append("{0} mandatory document(s) not verified.".format(
            len(pending_mandatory)))
    if rejected:
        notes.append("{0} document(s) rejected.".format(len(rejected)))

    # 6. No exception hold
    open_exceptions = (
        db.query(Exception_)
        .filter(Exception_.shipment_id == shipment.id,
                Exception_.status == "open")
        .count()
    )
    on_hold = (shipment.status or "").lower() == "on_hold"
    no_exception = open_exceptions == 0 and not on_hold
    if open_exceptions:
        notes.append("{0} open exception(s).".format(open_exceptions))
    if on_hold:
        notes.append("Shipment is on hold.")

    return {
        "is_payment_verified": payment_ok,
        "is_weight_verified": weight_ok,
        "is_destination_valid": destination_ok,
        "is_carrier_assigned": carrier_ok,
        "is_documents_verified": documents_ok,
        "is_no_exception_hold": no_exception,
    }, notes


def evaluate_release_gate(db: Session, shipment: Shipment,
                          commit: bool = True) -> ReleaseGate:
    """Recompute and persist the release gate for a shipment."""
    flags, notes = _evaluate(db, shipment)

    gate = (
        db.query(ReleaseGate)
        .filter(ReleaseGate.shipment_id == shipment.id)
        .first()
    )
    if gate is None:
        gate = ReleaseGate(shipment_id=shipment.id)
        db.add(gate)

    for name, value in flags.items():
        setattr(gate, name, value)
    gate.failure_notes = " ".join(notes) if notes else None
    gate.evaluated_at = datetime.datetime.utcnow()

    if gate.is_ready_for_release and gate.released_at is None:
        gate.released_at = gate.evaluated_at

    if commit:
        db.commit()
        db.refresh(gate)
    return gate


def override_release_gate(db: Session, shipment: Shipment, reason: str,
                          user) -> ReleaseGate:
    """Authorised override. Spec 7.1 requires reason, user, date and time."""
    gate = evaluate_release_gate(db, shipment, commit=False)
    gate.is_overridden = True
    gate.override_reason = reason
    gate.overridden_by_id = getattr(user, "id", None)
    gate.overridden_at = datetime.datetime.utcnow()
    if gate.released_at is None:
        gate.released_at = gate.overridden_at

    logger.warning(
        "RELEASE_GATE_OVERRIDE shipment=%s by=%s reason=%s",
        shipment.booking_number, getattr(user, "email", None), reason,
    )
    db.commit()
    db.refresh(gate)
    return gate
