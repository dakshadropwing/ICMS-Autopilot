"""
Pickup OTP service — Cryptographically secure customer authorization for physical parcel handover.

Purpose Separation:
  - Pickup OTP ONLY authorizes parcel handover to the pickup executive.
  - Pickup OTP CANNOT be used to confirm cash collection.
  - Cash OTP CANNOT be used to authorize pickup handover.

Security Guarantees:
  - Cryptographically secure generation (`secrets`).
  - Keyed HMAC-SHA256 server-side hashing.
  - Plaintext code is NEVER returned in API responses.
  - Plaintext code is NEVER stored in database.
  - Verification attempts are capped (max 5 attempts -> locked).
  - Single-use: hash & expiry are deleted upon successful verification.
  - Resend cooldown and maximum resend rate limiting.
  - Transactional and idempotent for network failure recovery.
"""
import datetime
import hashlib
import hmac
import logging
import secrets
from typing import Any, Dict, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service, notification_service

logger = logging.getLogger("icms.otp")


def _hash_code(code: str) -> str:
    """Keyed HMAC-SHA256 hash using the secret key."""
    return hmac.new(
        settings.JWT_SECRET.encode("utf-8"),
        (code or "").strip().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _generate_code(length: int) -> str:
    """Generate cryptographically secure zero-padded numeric string."""
    upper = 10 ** length
    return str(secrets.randbelow(upper)).zfill(length)


def issue_pickup_otp(db: Session, shipment: Shipment, requester: Optional[User] = None) -> Dict[str, Any]:
    """Issues a distinct Pickup Authorization OTP sent to customer via WhatsApp/SMS.

    Enforces resend cooldowns and maximum resends.
    NEVER returns the OTP code in the returned dictionary.
    """
    now = datetime.datetime.utcnow()

    # 1. State check
    if shipment.status not in ("booked", "pickup_assigned", "pending", "confirmed"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot issue pickup OTP for shipment in '{shipment.status}' status.",
        )

    # 2. Resend Cooldown Check
    if shipment.pickup_otp_last_sent_at:
        elapsed = (now - shipment.pickup_otp_last_sent_at).total_seconds()
        cooldown = getattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 30)
        if elapsed < cooldown:
            wait_sec = int(cooldown - elapsed)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait_sec} seconds before requesting a new Pickup OTP.",
            )

    # 3. Max Resends Check
    max_resends = getattr(settings, "OTP_MAX_RESENDS", 3)
    if (shipment.pickup_otp_resend_count or 0) >= max_resends:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum Pickup OTP resend limit reached. Please contact operations support.",
        )

    # 4. Generate code and hash
    length = getattr(settings, "PICKUP_OTP_LENGTH", 6)
    code = _generate_code(length)
    ttl_minutes = getattr(settings, "PICKUP_OTP_TTL_MINUTES", 15)

    shipment.pickup_otp_hash = _hash_code(code)
    shipment.pickup_otp_expires_at = now + datetime.timedelta(minutes=ttl_minutes)
    shipment.pickup_otp_attempts = 0
    shipment.pickup_otp_last_sent_at = now
    shipment.pickup_otp_resend_count = (shipment.pickup_otp_resend_count or 0) + 1

    # Dev debug log (disabled in production)
    if getattr(settings, "OTP_DEBUG_LOG", False) and not settings.is_production:
        logger.warning("OTP_DEV [PICKUP] booking=%s code=%s (DEBUG LOG ON)", shipment.booking_number, code)

    # 5. Dispatch WhatsApp / SMS Notification to Customer
    recipient_phone = shipment.sender_phone or getattr(shipment.customer, "phone", None)
    recipient_email = shipment.sender_email or getattr(shipment.customer, "email", None)
    notif_res = notification_service.send_pickup_otp_notification(
        phone=recipient_phone,
        otp_code=code,
        booking_number=shipment.booking_number,
        fallback_email=recipient_email,
        tenant_id=shipment.tenant_id,
    )

    # 6. Record Audit Log (NEVER store code)
    audit_service.record(
        db,
        action="PICKUP_OTP_REQUESTED",
        actor=requester,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={
            "booking_number": shipment.booking_number,
            "resend_count": shipment.pickup_otp_resend_count,
            "notification_status": notif_res.get("status"),
            "channel": notif_res.get("channel"),
        },
        commit=True,
    )

    return {
        "booking_number": shipment.booking_number,
        "status": notif_res.get("status"),
        "channel": notif_res.get("channel"),
        "expires_in_seconds": ttl_minutes * 60,
        "resends_remaining": max(0, max_resends - shipment.pickup_otp_resend_count),
    }


def verify_pickup_otp(db: Session, shipment: Shipment, code: str, actor: Optional[User] = None) -> Dict[str, Any]:
    """Verifies the customer's Pickup Authorization OTP.

    Guarantees:
      - Idempotent: returns success if already verified.
      - Enforces expiry.
      - Enforces maximum attempt limits (lockout after 5 attempts).
      - Single-use: clears hash upon successful verification.
      - Purpose separation: does NOT touch cash collection.
    """
    now = datetime.datetime.utcnow()

    # 1. Idempotency check for network retries
    if shipment.is_pickup_otp_verified:
        return {
            "booking_number": shipment.booking_number,
            "is_pickup_otp_verified": True,
            "verified_at": shipment.pickup_verified_at,
            "message": "Pickup authorization already verified.",
        }

    # 2. Check if OTP is active
    if not shipment.pickup_otp_hash:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No Pickup OTP has been issued for this shipment. Please request an OTP first.",
        )

    # 3. Check Expiry
    if shipment.pickup_otp_expires_at and shipment.pickup_otp_expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pickup OTP has expired. Please request a new OTP.",
        )

    # 4. Check Attempt Limits
    max_attempts = getattr(settings, "OTP_MAX_ATTEMPTS", 5)
    if (shipment.pickup_otp_attempts or 0) >= max_attempts:
        audit_service.record(
            db,
            action="PICKUP_OTP_LOCKED",
            actor=actor,
            entity_type="shipment",
            entity_id=shipment.id,
            new_value={"booking_number": shipment.booking_number, "attempts": shipment.pickup_otp_attempts},
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect attempts. Pickup OTP is locked. Please request a new OTP.",
        )

    # Count attempt before verification
    shipment.pickup_otp_attempts = (shipment.pickup_otp_attempts or 0) + 1
    db.commit()

    # 5. Constant-time hash comparison
    input_hash = _hash_code(code)
    if not hmac.compare_digest(shipment.pickup_otp_hash, input_hash):
        audit_service.record(
            db,
            action="PICKUP_OTP_FAILED",
            actor=actor,
            entity_type="shipment",
            entity_id=shipment.id,
            new_value={"booking_number": shipment.booking_number, "attempt": shipment.pickup_otp_attempts},
            commit=True,
        )
        remaining = max_attempts - shipment.pickup_otp_attempts
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incorrect Pickup OTP. {remaining} attempt(s) remaining.",
        )

    # 6. Success: Transition to verified & destroy code (single-use)
    shipment.is_pickup_otp_verified = True
    shipment.pickup_verified_at = now
    shipment.pickup_otp_hash = None
    shipment.pickup_otp_expires_at = None

    # Rich tracking event
    db.add(
        TrackingEvent(
            shipment_id=shipment.id,
            status=shipment.status,
            title="Pickup Handover Authorized",
            source="Rider App",
            description="Sender handover authorized via secure Pickup OTP verification.",
            timestamp=now,
        )
    )

    audit_service.record(
        db,
        action="PICKUP_OTP_VERIFIED",
        actor=actor,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={"booking_number": shipment.booking_number, "verified_at": now.isoformat()},
        commit=True,
    )

    return {
        "booking_number": shipment.booking_number,
        "is_pickup_otp_verified": True,
        "verified_at": now,
        "message": "Pickup handover authorized successfully.",
    }
