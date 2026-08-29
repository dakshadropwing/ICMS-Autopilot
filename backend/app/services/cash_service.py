"""Cash-on-pickup OTP and daily reconciliation (project-details.pdf 7.3)."""
import datetime
import hashlib
import hmac
import logging
import secrets
import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.cash import CashTransaction, Exception_
from app.models.shipment import Shipment

logger = logging.getLogger("icms.cash")

MAX_OTP_ATTEMPTS = 5
CASH_MODES = {"cash_on_pickup", "cash"}


def _hash(code: str) -> str:
    return hmac.new(settings.JWT_SECRET.encode("utf-8"),
                    code.encode("utf-8"), hashlib.sha256).hexdigest()


def _generate(length: int) -> str:
    return str(secrets.randbelow(10 ** length)).zfill(length)


def issue_cash_otp(db: Session, shipment: Shipment) -> str:
    """Issue the customer confirmation code for a cash pickup.

    Returned to the caller so it can be delivered to the CUSTOMER out of band
    (the customer reads it back to the rider). It is stored only as a hash.
    """
    length = int(settings.CASH_OTP_LENGTH)
    code = _generate(length)

    shipment.cash_otp_hash = _hash(code)
    shipment.cash_otp_expires_at = (
        datetime.datetime.utcnow()
        + datetime.timedelta(hours=settings.CASH_OTP_TTL_HOURS)
    )
    shipment.cash_otp_attempts = 0
    db.commit()

    logger.info("CASH_OTP_ISSUED booking=%s", shipment.booking_number)
    return code


def verify_cash_otp(db: Session, shipment: Shipment, code: str, collector,
                    amount: float = None, branch: str = None,
                    receipt_number: str = None,
                    remarks: str = None) -> CashTransaction:
    """Verify the customer's code and record the cash collection."""
    if (shipment.payment_mode or "").lower() not in CASH_MODES:
        raise HTTPException(
            status_code=400,
            detail="Shipment {0} is not a cash-on-pickup booking.".format(
                shipment.booking_number),
        )
    if (shipment.payment_status or "").lower() in ("paid", "cash_collected"):
        raise HTTPException(status_code=400, detail="Shipment is already settled.")
    if not shipment.cash_otp_hash:
        raise HTTPException(
            status_code=400,
            detail="No cash OTP has been issued for this shipment.")

    now = datetime.datetime.utcnow()
    if shipment.cash_otp_expires_at and shipment.cash_otp_expires_at < now:
        raise HTTPException(status_code=400,
                            detail="Cash OTP has expired. Issue a new one.")

    if (shipment.cash_otp_attempts or 0) >= MAX_OTP_ATTEMPTS:
        raise HTTPException(
            status_code=429,
            detail="Too many incorrect attempts. Issue a new code.")

    # Count the attempt before comparing, so a crash cannot grant a free retry.
    shipment.cash_otp_attempts = (shipment.cash_otp_attempts or 0) + 1
    db.commit()

    if not hmac.compare_digest(shipment.cash_otp_hash, _hash((code or "").strip())):
        logger.warning("CASH_OTP_FAIL booking=%s attempt=%d",
                       shipment.booking_number, shipment.cash_otp_attempts)
        raise HTTPException(status_code=400, detail="Incorrect OTP.")

    collected = amount if amount is not None else (shipment.total_price or 0.0)

    txn = CashTransaction(
        transaction_ref="CSH-{0}".format(uuid.uuid4().hex[:12].upper()),
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        awb_number=shipment.awb_number,
        customer_id=shipment.customer_id,
        collector_id=getattr(collector, "id", None),
        amount=collected,
        branch=branch,
        receipt_number=receipt_number,
        remarks=remarks,
        is_otp_verified=True,
        collected_at=now,
    )
    db.add(txn)

    shipment.payment_status = "cash_collected"
    shipment.payment_reference = txn.transaction_ref
    # Single use.
    shipment.cash_otp_hash = None
    shipment.cash_otp_expires_at = None

    db.commit()
    db.refresh(txn)

    logger.info("CASH_COLLECTED booking=%s ref=%s amount=%.2f",
                shipment.booking_number, txn.transaction_ref, collected)
    return txn


def reconcile(db: Session, transaction_ids, user,
              note: str = None) -> int:
    """Mark cash transactions reconciled. Returns how many were updated."""
    now = datetime.datetime.utcnow()
    rows = (
        db.query(CashTransaction)
        .filter(CashTransaction.id.in_(list(transaction_ids)),
                CashTransaction.is_reconciled.is_(False))
        .all()
    )
    for txn in rows:
        txn.is_reconciled = True
        txn.reconciled_at = now
        txn.reconciled_by_id = getattr(user, "id", None)
        txn.reconciliation_date = now.date()
        if note:
            txn.remarks = ((txn.remarks or "") + " | " + note).strip(" |")
    db.commit()
    return len(rows)


def raise_exceptions_for_unreconciled(db: Session, older_than_hours: int = 24) -> int:
    """Spec 7.3: "Unreconciled cash automatically creates an Exception."

    Intended to run as a daily job. Returns the number of exceptions created.
    """
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(hours=older_than_hours)
    stale = (
        db.query(CashTransaction)
        .filter(CashTransaction.is_reconciled.is_(False),
                CashTransaction.collected_at < cutoff)
        .all()
    )

    created = 0
    for txn in stale:
        already = (
            db.query(Exception_)
            .filter(Exception_.cash_transaction_id == txn.id,
                    Exception_.status == "open")
            .first()
        )
        if already:
            continue
        db.add(Exception_(
            exception_type="cash_unreconciled",
            severity="high",
            shipment_id=txn.shipment_id,
            cash_transaction_id=txn.id,
            title="Unreconciled cash: {0}".format(txn.transaction_ref),
            detail=("INR {0:.2f} collected on {1} for booking {2} has not been "
                    "reconciled within {3} hours.".format(
                        txn.amount, txn.collected_at, txn.booking_number,
                        older_than_hours)),
        ))
        created += 1

    if created:
        db.commit()
        logger.warning("CASH_UNRECONCILED_EXCEPTIONS created=%d", created)
    return created


def get_rider_cash_transactions(
    db: Session,
    collector_id: int,
    collected_on: datetime.date = None,
    reconciled: bool = None,
):
    """Retrieve cash transactions collected by a specific rider/collector."""
    query = db.query(CashTransaction).filter(CashTransaction.collector_id == collector_id)
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    if collected_on is not None:
        start = datetime.datetime.combine(collected_on, datetime.time.min)
        end = datetime.datetime.combine(collected_on, datetime.time.max)
        query = query.filter(CashTransaction.collected_at >= start, CashTransaction.collected_at <= end)
    return query.order_by(CashTransaction.collected_at.desc()).all()


def handover_rider_cash(
    db: Session,
    collector_id: int,
    transaction_ids: list,
    hub_manager_name: str,
    note: str = None,
) -> dict:
    """Record rider shift cash handover to hub manager."""
    txns = (
        db.query(CashTransaction)
        .filter(
            CashTransaction.collector_id == collector_id,
            CashTransaction.id.in_(transaction_ids),
        )
        .all()
    )
    handover_note = f"Handover to {hub_manager_name}" + (f": {note}" if note else "")
    for t in txns:
        t.remarks = ((t.remarks or "") + " | " + handover_note).strip(" |")
    db.commit()

    pending = (
        db.query(CashTransaction)
        .filter(
            CashTransaction.collector_id == collector_id,
            CashTransaction.is_reconciled.is_(False),
        )
        .count()
    )
    return {"handed_over": len(txns), "pending_reconciliation": pending}

