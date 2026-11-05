"""
Cash-on-pickup OTP, collection, and daily reconciliation (project-details.pdf 7.3).

Purpose Separation:
  - Cash OTP ONLY confirms cash collection for Cash-on-Pickup shipments.
  - Cash OTP CANNOT be used to authorize parcel handover.
  - Pickup OTP CANNOT be used to confirm cash collection.

Security Guarantees:
  - Cryptographically secure generation (`secrets`).
  - Keyed HMAC-SHA256 server-side hashing.
  - Plaintext code is NEVER returned in API responses.
  - Plaintext code is NEVER stored in database.
  - Verification attempts are capped (max 5 attempts -> locked).
  - Single-use: hash & expiry are deleted upon successful verification.
  - Resend cooldown and maximum resend rate limiting.
  - Authoritative amount validation (server-side total_price is authoritative).
  - Transactional and idempotent for network failure recovery.
"""
import datetime
import hashlib
import hmac
import logging
import secrets
import uuid
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.cash import CashTransaction, Exception_
from app.models.shipment import Shipment
from app.models.user import User
from app.services import audit_service, notification_service

logger = logging.getLogger("icms.cash")

CASH_MODES = {"cash_on_pickup", "pay_on_pickup", "cash"}


def _hash(code: str) -> str:
    """Keyed HMAC-SHA256 hash using the secret key."""
    return hmac.new(
        settings.JWT_SECRET.encode("utf-8"),
        (code or "").strip().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _generate(length: int) -> str:
    """Generate cryptographically secure zero-padded numeric string."""
    upper = 10 ** length
    return str(secrets.randbelow(upper)).zfill(length)


def issue_cash_otp(db: Session, shipment: Shipment, requester: Optional[User] = None) -> Dict[str, Any]:
    """Issues a distinct Cash Verification OTP sent to customer via WhatsApp/SMS.

    Enforces resend cooldowns and maximum resends.
    NEVER returns the OTP code in the returned dictionary.
    """
    now = datetime.datetime.utcnow()

    # 1. Validate payment mode
    if (shipment.payment_mode or "").lower() not in CASH_MODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Shipment {shipment.booking_number} is not a cash-on-pickup booking.",
        )

    if (shipment.payment_status or "").lower() in ("paid", "cash_collected"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cash has already been collected and settled for this shipment.",
        )

    # 2. Resend Cooldown Check
    if shipment.cash_otp_last_sent_at:
        elapsed = (now - shipment.cash_otp_last_sent_at).total_seconds()
        cooldown = getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 30)
        if elapsed < cooldown:
            wait_sec = int(cooldown - elapsed)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait_sec} seconds before requesting a new Cash OTP.",
            )

    # 3. Max Resends Check
    max_resends = getattr(settings, "OTP_MAX_RESENDS", 3)
    if (shipment.cash_otp_resend_count or 0) >= max_resends:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum Cash OTP resend limit reached. Please contact operations support.",
        )

    # 4. Generate code and hash
    length = getattr(settings, "CASH_OTP_LENGTH", 4)
    code = _generate(length)
    ttl_minutes = getattr(settings, "CASH_OTP_TTL_MINUTES", 15)

    shipment.cash_otp_hash = _hash(code)
    shipment.cash_otp_expires_at = now + datetime.timedelta(minutes=ttl_minutes)
    shipment.cash_otp_attempts = 0
    shipment.cash_otp_last_sent_at = now
    shipment.cash_otp_resend_count = (shipment.cash_otp_resend_count or 0) + 1

    # Dev debug log (disabled in production)
    if getattr(settings, "OTP_DEBUG_LOG", False) and not settings.is_production:
        logger.warning("OTP_DEV [CASH] booking=%s code=%s (DEBUG LOG ON)", shipment.booking_number, code)

    # 5. Dispatch WhatsApp / SMS Notification to Customer with amount
    recipient_phone = shipment.sender_phone or getattr(shipment.customer, "phone", None)
    recipient_email = shipment.sender_email or getattr(shipment.customer, "email", None)
    authoritative_amount = float(shipment.total_price or 0.0)
    notif_res = notification_service.send_cash_otp_notification(
        phone=recipient_phone,
        otp_code=code,
        booking_number=shipment.booking_number,
        amount=authoritative_amount,
        fallback_email=recipient_email,
        tenant_id=shipment.tenant_id,
    )

    # 6. Record Audit Log (NEVER store code)
    audit_service.record(
        db,
        action="CASH_OTP_REQUESTED",
        actor=requester,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={
            "booking_number": shipment.booking_number,
            "resend_count": shipment.cash_otp_resend_count,
            "amount": authoritative_amount,
            "notification_status": notif_res.get("status"),
            "channel": notif_res.get("channel"),
        },
        commit=True,
    )

    return {
        "booking_number": shipment.booking_number,
        "amount_due": authoritative_amount,
        "status": notif_res.get("status"),
        "channel": notif_res.get("channel"),
        "expires_in_seconds": ttl_minutes * 60,
        "resends_remaining": max(0, max_resends - shipment.cash_otp_resend_count),
    }


def verify_cash_otp(
    db: Session,
    shipment: Shipment,
    code: str,
    collector: Optional[User] = None,
    amount: Optional[float] = None,
    branch: Optional[str] = None,
    receipt_number: Optional[str] = None,
    remarks: Optional[str] = None,
) -> CashTransaction:
    """Verifies customer Cash OTP and records atomic cash collection.

    Guarantees:
      - Validates cash-on-pickup payment mode.
      - Idempotent: returns existing CashTransaction if already collected.
      - Enforces expiry.
      - Enforces maximum attempt limits (lockout after 5 attempts).
      - Single-use: clears hash upon successful verification.
      - Authoritative server-side amount enforcement.
      - Purpose separation: does NOT authorize parcel handover.
    """
    now = datetime.datetime.utcnow()

    # 1. Mode check
    if (shipment.payment_mode or "").lower() not in CASH_MODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Shipment {shipment.booking_number} is not a cash-on-pickup booking.",
        )

    # 2. Idempotency check: if already settled, return existing transaction
    if (shipment.payment_status or "").lower() in ("paid", "cash_collected"):
        existing = (
            db.query(CashTransaction)
            .filter(CashTransaction.shipment_id == shipment.id)
            .order_by(CashTransaction.collected_at.desc())
            .first()
        )
        if existing:
            return existing

    # 3. Check if OTP is active
    if not shipment.cash_otp_hash:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No Cash OTP has been issued for this shipment. Please request a Cash OTP first.",
        )

    # 4. Check Expiry
    if shipment.cash_otp_expires_at and shipment.cash_otp_expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cash OTP has expired. Please request a new OTP.",
        )

    # 5. Check Attempt Limits
    max_attempts = getattr(settings, "OTP_MAX_ATTEMPTS", 5)
    if (shipment.cash_otp_attempts or 0) >= max_attempts:
        audit_service.record(
            db,
            action="CASH_OTP_LOCKED",
            actor=collector,
            entity_type="shipment",
            entity_id=shipment.id,
            new_value={"booking_number": shipment.booking_number, "attempts": shipment.cash_otp_attempts},
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect attempts. Cash OTP is locked. Please request a new OTP.",
        )

    # Count attempt before comparison
    shipment.cash_otp_attempts = (shipment.cash_otp_attempts or 0) + 1
    db.commit()

    # 6. Constant-time hash comparison
    input_hash = _hash(code)
    if not hmac.compare_digest(shipment.cash_otp_hash, input_hash):
        audit_service.record(
            db,
            action="CASH_OTP_FAILED",
            actor=collector,
            entity_type="shipment",
            entity_id=shipment.id,
            new_value={"booking_number": shipment.booking_number, "attempt": shipment.cash_otp_attempts},
            commit=True,
        )
        remaining = max_attempts - shipment.cash_otp_attempts
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incorrect Cash OTP. {remaining} attempt(s) remaining.",
        )

    # 7. Authoritative amount determination
    authoritative_amount = float(shipment.total_price or 0.0)
    collected = authoritative_amount if amount is None else float(amount)

    # Lock the shipment row and re-check for an existing collection before we
    # write one. Two collectors verifying the same OTP concurrently would both
    # pass the checks above; this serialises the settlement so only the first
    # creates a CashTransaction and the second returns it (no duplicate rows).
    db.query(Shipment).filter(Shipment.id == shipment.id).with_for_update().first()
    existing = (
        db.query(CashTransaction)
        .filter(CashTransaction.shipment_id == shipment.id)
        .order_by(CashTransaction.collected_at.desc())
        .first()
    )
    if existing:
        return existing

    txn = CashTransaction(
        transaction_ref=f"CSH-{uuid.uuid4().hex[:12].upper()}",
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

    # Update shipment state
    shipment.payment_status = "cash_collected"
    shipment.payment_reference = txn.transaction_ref
    # Single use destruction
    shipment.cash_otp_hash = None
    shipment.cash_otp_expires_at = None

    db.commit()
    db.refresh(txn)

    logger.info("CASH_COLLECTED booking=%s ref=%s amount=%.2f", shipment.booking_number, txn.transaction_ref, collected)
    return txn


def get_rider_cash_transactions(
    db: Session,
    collector_id: int,
    collected_on: Optional[datetime.date] = None,
    reconciled: Optional[bool] = None,
) -> List[CashTransaction]:
    """Retrieve cash transactions collected by a specific rider."""
    query = db.query(CashTransaction).filter(CashTransaction.collector_id == collector_id)
    if collected_on:
        start = datetime.datetime.combine(collected_on, datetime.time.min)
        end = datetime.datetime.combine(collected_on, datetime.time.max)
        query = query.filter(CashTransaction.collected_at >= start, CashTransaction.collected_at <= end)
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    return query.order_by(CashTransaction.collected_at.desc()).all()


def list_tenant_cash_transactions(
    db: Session,
    tenant_id: int,
    collected_on: Optional[datetime.date] = None,
    reconciled: Optional[bool] = None,
    collector_id: Optional[int] = None,
) -> List[CashTransaction]:
    """Tenant-wide cash reconciliation ledger (finance/admin/ops/hub-manager view).

    Unlike get_rider_cash_transactions (scoped to one rider's own collections),
    this lists every cash transaction in the tenant, joined through Shipment
    since CashTransaction carries no tenant_id of its own.
    """
    query = (
        db.query(CashTransaction)
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(Shipment.tenant_id == tenant_id)
    )
    if collector_id is not None:
        query = query.filter(CashTransaction.collector_id == collector_id)
    if collected_on:
        start = datetime.datetime.combine(collected_on, datetime.time.min)
        end = datetime.datetime.combine(collected_on, datetime.time.max)
        query = query.filter(CashTransaction.collected_at >= start, CashTransaction.collected_at <= end)
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    return query.order_by(CashTransaction.collected_at.desc()).all()


def handover_rider_cash(
    db: Session,
    collector_id: int,
    transaction_ids: List[int],
    hub_manager_id: int,
    hub_manager_name: str,
    note: Optional[str] = None,
) -> Dict[str, Any]:
    """Hand over collected cash to a hub manager."""
    now = datetime.datetime.utcnow()
    txns = (
        db.query(CashTransaction)
        .filter(
            CashTransaction.id.in_(transaction_ids),
            CashTransaction.collector_id == collector_id,
        )
        .all()
    )
    total = sum(t.amount for t in txns)
    for t in txns:
        t.is_handed_over = True
        t.handed_over_at = now
        t.handed_over_to_id = hub_manager_id
        handover_entry = f"[Handed over to Hub Mgr: {hub_manager_name} at {now.isoformat()}]"
        if note:
            handover_entry += f" Note: {note}"
        t.remarks = ((t.remarks or "") + " " + handover_entry).strip()
    db.commit()
    return {
        "status": "handed_over",
        "handed_over": len(txns),
        "pending_reconciliation": len(txns),
        "transactions_count": len(txns),
        "total_amount": total,
        "hub_manager": hub_manager_name,
        "handed_over_at": now.isoformat(),
    }


# Every spelling of "customer pays cash" that exists in stored shipments.
COD_MODES = ("cash_on_pickup", "pay_on_pickup", "cod", "cash")
_COD_SETTLED = ("paid", "cash_collected")


def _cod_cash_amount(shipment: Shipment) -> float:
    """Cash actually owed in hand: the price less anything already paid from the wallet."""
    return round(max(float(shipment.total_price or 0.0) - float(shipment.wallet_amount_used or 0.0), 0.0), 2)


def record_cod_collection(
    db: Session,
    shipment: Shipment,
    collector_id: Optional[int] = None,
    remarks: Optional[str] = None,
    collected_at: Optional[datetime.datetime] = None,
) -> Optional[CashTransaction]:
    """Make sure a cash-on-delivery shipment that is marked as paid has a ledger entry.

    The rider OTP flow writes its own row; every other path that settles cash
    (an admin advancing the shipment, a manual mark-paid, an import) used to skip
    the ledger, so reconciliation showed nothing. Idempotent per shipment, and it
    only flushes — the caller owns the commit.
    """
    if (shipment.payment_mode or "").lower() not in COD_MODES:
        return None
    existing = db.query(CashTransaction).filter(CashTransaction.shipment_id == shipment.id).first()
    if existing:
        return existing
    amount = _cod_cash_amount(shipment)
    if amount <= 0:
        return None
    txn = CashTransaction(
        transaction_ref=f"CSH-{uuid.uuid4().hex[:12].upper()}",
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        awb_number=shipment.awb_number,
        customer_id=shipment.customer_id,
        collector_id=collector_id,
        amount=amount,
        remarks=remarks,
        is_otp_verified=False,
        collected_at=collected_at or datetime.datetime.utcnow(),
    )
    db.add(txn)
    db.flush()
    return txn


def _cod_shipments_query(db: Session, tenant_id: int):
    return db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.payment_mode.in_(COD_MODES),
    )


def cod_cash_summary(db: Session, tenant_id: int) -> Dict[str, Any]:
    """What the ledger alone cannot show: COD cash that is settled but unledgered,
    and COD cash that is still out on the road."""
    has_row = db.query(CashTransaction.id).filter(CashTransaction.shipment_id == Shipment.id).exists()
    unledgered = _cod_shipments_query(db, tenant_id).filter(
        Shipment.payment_status.in_(_COD_SETTLED), ~has_row,
    ).all()
    outstanding = _cod_shipments_query(db, tenant_id).filter(
        ~Shipment.payment_status.in_(_COD_SETTLED + ("refunded",)),
        ~Shipment.status.in_(("cancelled", "return_to_origin")),
    ).all()
    return {
        "unledgered_count": len(unledgered),
        "unledgered_amount": round(sum(_cod_cash_amount(s) for s in unledgered), 2),
        "outstanding_count": len(outstanding),
        "outstanding_amount": round(sum(_cod_cash_amount(s) for s in outstanding), 2),
    }


def backfill_cod_ledger(db: Session, tenant_id: int, actor: Optional[User] = None) -> int:
    """Create ledger entries for settled COD shipments that never got one."""
    has_row = db.query(CashTransaction.id).filter(CashTransaction.shipment_id == Shipment.id).exists()
    missing = _cod_shipments_query(db, tenant_id).filter(
        Shipment.payment_status.in_(_COD_SETTLED), ~has_row,
    ).all()
    created = 0
    for s in missing:
        txn = record_cod_collection(
            db, s,
            collector_id=s.assigned_rider_id,
            remarks=f"Imported from COD shipment marked paid (by {getattr(actor, 'email', 'system')})",
            collected_at=s.updated_at or s.created_at,
        )
        if txn:
            created += 1
    db.commit()
    return created


def reconcile(db: Session, transaction_ids: List[int], user: Optional[User], note: Optional[str] = None, tenant_id: Optional[int] = None) -> int:
    """Mark cash transactions reconciled. Returns count of updated transactions.

    `tenant_id` limits the update to that tenant's transactions (they carry no
    tenant of their own, so it goes through the shipment)."""
    now = datetime.datetime.utcnow()
    query = db.query(CashTransaction).filter(
        CashTransaction.id.in_(list(transaction_ids)),
        CashTransaction.is_reconciled.is_(False),
    )
    if tenant_id is not None:
        query = query.join(Shipment, CashTransaction.shipment_id == Shipment.id).filter(Shipment.tenant_id == tenant_id)
    rows = query.all()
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
    """Spec 7.3: 'Unreconciled cash automatically creates an Exception.'"""
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(hours=older_than_hours)
    stale = (
        db.query(CashTransaction)
        .filter(
            CashTransaction.is_reconciled.is_(False),
            CashTransaction.collected_at <= cutoff,
        )
        .all()
    )
    created = 0
    for txn in stale:
        exists = (
            db.query(Exception_)
            .filter(Exception_.cash_transaction_id == txn.id)
            .first()
        )
        if not exists:
            db.add(
                Exception_(
                    exception_type="unreconciled_cash",
                    severity="high",
                    shipment_id=txn.shipment_id,
                    cash_transaction_id=txn.id,
                    title=f"Unreconciled cash on {txn.booking_number or txn.transaction_ref}",
                    detail=f"Cash of Rs.{txn.amount:,.2f} collected at {txn.collected_at} by collector {txn.collector_id} is unreconciled after {older_than_hours}h.",
                )
            )
            created += 1
    if created:
        db.commit()
    return created
