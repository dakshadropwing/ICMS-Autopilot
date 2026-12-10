"""Authoritative Coupon Validation, Manager Approval & Creation Service.

Centralizes every rule for coupon numeric validation, persisted payload-bound
manager approvals, atomic coupon creation, and safe checkout discount clamping
across both conversational AI tools (`coupon_tools.py`) and REST endpoints
(`app/api/coupons.py` and `app/services/shipment_service.py`).
"""
import datetime
import hashlib
import json
import math
import re
import secrets
from typing import Any, Dict, Optional, Tuple

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.coupon import Coupon, CouponApproval
from app.models.user import User
from app.services import audit_service

APPROVAL_THRESHOLD_PCT = 15.0
MIN_VALID_DAYS = 1
MAX_VALID_DAYS = 365
COUPON_APPROVER_ROLES = ("superadmin", "admin", "finance")
_CODE_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9_-]{1,39}$")


class CouponValidationError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _require_finite_number(value: Any, field_name: str) -> float:
    if value is None or isinstance(value, bool):
        raise CouponValidationError(f"{field_name} must be a valid finite number.")
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise CouponValidationError(f"{field_name} must be a valid finite number.")
    if not math.isfinite(num):
        raise CouponValidationError(f"{field_name} must be finite (NaN/Infinity is not allowed).")
    return num


def _require_optional_finite_number(value: Any, field_name: str) -> Optional[float]:
    if value is None:
        return None
    return _require_finite_number(value, field_name)


def validate_coupon_definition(
    *,
    code: str,
    discount_type: str,
    discount_value: Any,
    min_order_amount: Any = 0.0,
    max_discount_amount: Any = None,
    max_uses: Any = None,
    valid_days: Any = 30,
    valid_from: Optional[datetime.datetime] = None,
    valid_until: Optional[datetime.datetime] = None,
) -> Dict[str, Any]:
    """Strictly validate coupon inputs. Never relies solely on Pydantic schemas."""
    clean_code = (code or "").strip().upper()
    if not clean_code or not _CODE_PATTERN.match(clean_code):
        raise CouponValidationError(
            "Coupon code must be 2–40 characters using only A-Z, 0-9, '-' or '_'."
        )

    clean_type = (discount_type or "").strip().lower()
    if clean_type not in ("percentage", "fixed"):
        raise CouponValidationError("discount_type must be 'percentage' or 'fixed'.")

    val = _require_finite_number(discount_value, "discount_value")
    if clean_type == "percentage":
        if val <= 0.0 or val > 100.0:
            raise CouponValidationError("Percentage discount_value must be > 0 and <= 100.")
    else:
        if val <= 0.0:
            raise CouponValidationError("Fixed discount_value must be greater than 0.")

    min_order = _require_finite_number(
        0.0 if min_order_amount is None else min_order_amount,
        "min_order_amount",
    )
    if min_order < 0.0:
        raise CouponValidationError("min_order_amount cannot be negative.")

    max_disc = _require_optional_finite_number(max_discount_amount, "max_discount_amount")
    if max_disc is not None and max_disc <= 0.0:
        raise CouponValidationError("max_discount_amount must be greater than 0 when provided.")

    parsed_max_uses: Optional[int] = None
    if max_uses is not None:
        if isinstance(max_uses, bool):
            raise CouponValidationError("max_uses must be an integer >= 1.")
        try:
            num_uses = float(max_uses)
        except (TypeError, ValueError):
            raise CouponValidationError("max_uses must be an integer >= 1.")
        if not math.isfinite(num_uses) or int(num_uses) != num_uses or int(num_uses) < 1:
            raise CouponValidationError("max_uses must be an integer >= 1.")
        parsed_max_uses = int(num_uses)

    if isinstance(valid_days, bool):
        raise CouponValidationError(f"valid_days must be between {MIN_VALID_DAYS} and {MAX_VALID_DAYS}.")
    try:
        days_float = float(valid_days)
    except (TypeError, ValueError):
        raise CouponValidationError(f"valid_days must be between {MIN_VALID_DAYS} and {MAX_VALID_DAYS}.")
    if not math.isfinite(days_float) or int(days_float) != days_float:
        raise CouponValidationError(f"valid_days must be an integer between {MIN_VALID_DAYS} and {MAX_VALID_DAYS}.")
    parsed_valid_days = int(days_float)
    if parsed_valid_days < MIN_VALID_DAYS or parsed_valid_days > MAX_VALID_DAYS:
        raise CouponValidationError(f"valid_days must be between {MIN_VALID_DAYS} and {MAX_VALID_DAYS}.")

    now = datetime.datetime.utcnow()
    activation_at = valid_from or now
    if valid_until is not None:
        if valid_until <= now:
            raise CouponValidationError("valid_until must be in the future.")
        if valid_until <= activation_at:
            raise CouponValidationError("valid_until cannot be before activation time.")
        if (valid_until - activation_at).days > MAX_VALID_DAYS:
            raise CouponValidationError(f"Coupon validity cannot exceed {MAX_VALID_DAYS} days.")
        resolved_valid_until = valid_until
    else:
        resolved_valid_until = activation_at + datetime.timedelta(days=parsed_valid_days)

    return {
        "code": clean_code,
        "discount_type": clean_type,
        "discount_value": round(val, 2),
        "min_order_amount": round(min_order, 2),
        "max_discount_amount": round(max_disc, 2) if max_disc is not None else None,
        "max_uses": parsed_max_uses,
        "valid_days": parsed_valid_days,
        "valid_until": resolved_valid_until,
    }


def requires_manager_approval(*, discount_type: str, discount_value: float, max_uses: Optional[int]) -> bool:
    """Any percentage > 15% (including 100%) or uncapped usage requires manager approval."""
    return (
        (discount_type == "percentage" and discount_value > APPROVAL_THRESHOLD_PCT)
        or max_uses is None
    )


def compute_coupon_payload_hash(
    *,
    tenant_id: int,
    code: str,
    discount_type: str,
    discount_value: float,
    min_order_amount: float,
    max_uses: Optional[int],
    valid_days: int,
) -> str:
    canonical = json.dumps(
        {
            "tenant_id": int(tenant_id),
            "code": (code or "").strip().upper(),
            "discount_type": (discount_type or "").strip().lower(),
            "discount_value": round(float(discount_value), 2),
            "min_order_amount": round(float(min_order_amount or 0.0), 2),
            "max_uses": int(max_uses) if max_uses is not None else None,
            "valid_days": int(valid_days),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def issue_coupon_approval(
    db: Session,
    *,
    tenant_id: int,
    approver: User,
    requested_by_user_id: int,
    code: str,
    discount_type: str,
    discount_value: float,
    min_order_amount: float = 0.0,
    max_uses: Optional[int] = None,
    valid_days: int = 30,
    ttl_hours: int = 24,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> CouponApproval:
    """Create a persisted, payload-bound, expiring, single-use coupon approval."""
    if not approver or not approver.is_active or approver.role not in COUPON_APPROVER_ROLES:
        raise CouponValidationError(
            "Only an active superadmin, admin, or finance manager may approve high-impact coupons.",
            status_code=403,
        )
    if approver.role != "superadmin" and approver.tenant_id != tenant_id:
        raise CouponValidationError("Cannot issue coupon approvals for another tenant.", status_code=403)

    requester = (
        db.query(User)
        .filter(User.id == requested_by_user_id, User.tenant_id == tenant_id, User.is_active.is_(True))
        .first()
    )
    if not requester:
        raise CouponValidationError("Target requesting employee not found in this tenant.", status_code=404)

    if approver.id == requester.id and approver.role != "superadmin":
        raise CouponValidationError(
            "Segregation of duties: another authorized manager or superadmin must approve this coupon.",
            status_code=403,
        )

    cleaned = validate_coupon_definition(
        code=code,
        discount_type=discount_type,
        discount_value=discount_value,
        min_order_amount=min_order_amount,
        max_uses=max_uses,
        valid_days=valid_days,
    )
    payload_hash = compute_coupon_payload_hash(
        tenant_id=tenant_id,
        code=cleaned["code"],
        discount_type=cleaned["discount_type"],
        discount_value=cleaned["discount_value"],
        min_order_amount=cleaned["min_order_amount"],
        max_uses=cleaned["max_uses"],
        valid_days=cleaned["valid_days"],
    )

    now = datetime.datetime.utcnow()
    ttl = max(1, min(int(ttl_hours), 168))
    approval = CouponApproval(
        tenant_id=tenant_id,
        approval_code=f"CAP-{secrets.token_hex(6).upper()}",
        requested_by_user_id=requester.id,
        approved_by_user_id=approver.id,
        coupon_code=cleaned["code"],
        discount_type=cleaned["discount_type"],
        discount_value=cleaned["discount_value"],
        min_order_amount=cleaned["min_order_amount"],
        max_uses=cleaned["max_uses"],
        valid_days=cleaned["valid_days"],
        payload_hash=payload_hash,
        status="approved",
        expires_at=now + datetime.timedelta(hours=ttl),
        reason=reason,
    )
    db.add(approval)
    db.flush()

    audit_service.record(
        db,
        action="coupon.approval_issued",
        actor=approver,
        entity_type="coupon_approval",
        entity_id=approval.id,
        new_value={
            "coupon_code": approval.coupon_code,
            "requested_by_user_id": requester.id,
            "discount_type": approval.discount_type,
            "discount_value": approval.discount_value,
            "max_uses": approval.max_uses,
            "expires_at": approval.expires_at.isoformat(),
        },
        reason=reason or "Manager coupon approval issued",
        tenant_id=tenant_id,
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(approval)
    return approval


def _verify_and_consume_approval(
    db: Session,
    *,
    tenant_id: int,
    approval_code: Optional[str],
    actor_user_id: Optional[int],
    payload_hash: str,
) -> CouponApproval:
    clean_approval = (approval_code or "").strip().upper()
    if not clean_approval or not actor_user_id:
        raise CouponValidationError(
            "A percentage discount above 15% (including 100%) or an unlimited-use coupon requires "
            "a persisted manager approval code from an authorized finance/admin/superadmin manager "
            "for your account and exact coupon parameters.",
            status_code=403,
        )

    approval = (
        db.query(CouponApproval)
        .filter(
            CouponApproval.tenant_id == tenant_id,
            CouponApproval.approval_code == clean_approval,
        )
        .first()
    )
    if approval is None:
        raise CouponValidationError(
            "Invalid approval_code — high-discount and uncapped coupons require a genuine persisted manager approval record.",
            status_code=403,
        )
    if approval.requested_by_user_id != actor_user_id:
        raise CouponValidationError(
            "This approval_code is bound to a different requesting employee.",
            status_code=403,
        )
    if approval.payload_hash != payload_hash:
        raise CouponValidationError(
            "Coupon parameters do not match the approved payload — create a new approval for these exact values.",
            status_code=403,
        )
    if approval.status != "approved":
        raise CouponValidationError(
            f"Approval code has already been {approval.status} and cannot be reused.",
            status_code=403,
        )

    now = datetime.datetime.utcnow()
    if approval.expires_at <= now:
        raise CouponValidationError("This approval_code has expired.", status_code=403)

    approver = db.query(User).filter(User.id == approval.approved_by_user_id).first()
    if not approver or not approver.is_active or approver.role not in COUPON_APPROVER_ROLES:
        raise CouponValidationError("Issuing manager is no longer authorized.", status_code=403)

    # Atomic single-use claim in DB so concurrent replays cannot both succeed.
    res = db.execute(
        update(CouponApproval)
        .where(
            CouponApproval.id == approval.id,
            CouponApproval.status == "approved",
            CouponApproval.expires_at > now,
        )
        .values(status="consumed", consumed_at=now)
    )
    if res.rowcount != 1:
        raise CouponValidationError("Approval code was already consumed.", status_code=409)
    return approval


def create_coupon_checked(
    db: Session,
    *,
    tenant_id: int,
    actor_user_id: Optional[int],
    code: str,
    discount_type: str,
    discount_value: Any,
    min_order_amount: Any = 0.0,
    max_discount_amount: Any = None,
    max_uses: Any = None,
    max_uses_per_user: Optional[int] = None,
    valid_days: Any = 30,
    valid_from: Optional[datetime.datetime] = None,
    valid_until: Optional[datetime.datetime] = None,
    eligible_for: Optional[str] = None,
    is_active: bool = True,
    description: Optional[str] = None,
    approval_code: Optional[str] = None,
    enforce_approval_gate: bool = True,
    audit_actor: Optional[User] = None,
    ip_address: Optional[str] = None,
) -> Coupon:
    """Validate, verify persisted approval if needed, insert coupon, and audit atomically."""
    cleaned = validate_coupon_definition(
        code=code,
        discount_type=discount_type,
        discount_value=discount_value,
        min_order_amount=min_order_amount,
        max_discount_amount=max_discount_amount,
        max_uses=max_uses,
        valid_days=valid_days,
        valid_from=valid_from,
        valid_until=valid_until,
    )

    existing = (
        db.query(Coupon)
        .filter(Coupon.tenant_id == tenant_id, Coupon.code == cleaned["code"])
        .first()
    )
    if existing:
        raise CouponValidationError(
            f"Coupon code '{cleaned['code']}' already exists for this tenant.",
            status_code=400,
        )

    approval_record: Optional[CouponApproval] = None
    needs_approval = enforce_approval_gate and requires_manager_approval(
        discount_type=cleaned["discount_type"],
        discount_value=cleaned["discount_value"],
        max_uses=cleaned["max_uses"],
    )
    if needs_approval or (approval_code is not None and str(approval_code).strip() != ""):
        payload_hash = compute_coupon_payload_hash(
            tenant_id=tenant_id,
            code=cleaned["code"],
            discount_type=cleaned["discount_type"],
            discount_value=cleaned["discount_value"],
            min_order_amount=cleaned["min_order_amount"],
            max_uses=cleaned["max_uses"],
            valid_days=cleaned["valid_days"],
        )
        approval_record = _verify_and_consume_approval(
            db,
            tenant_id=tenant_id,
            approval_code=approval_code,
            actor_user_id=actor_user_id,
            payload_hash=payload_hash,
        )

    coupon = Coupon(
        tenant_id=tenant_id,
        code=cleaned["code"],
        description=description,
        discount_type=cleaned["discount_type"],
        discount_value=cleaned["discount_value"],
        min_order_amount=cleaned["min_order_amount"],
        max_discount_amount=cleaned["max_discount_amount"],
        is_active=bool(is_active),
        max_uses=cleaned["max_uses"],
        max_uses_per_user=max_uses_per_user,
        valid_from=valid_from,
        valid_until=cleaned["valid_until"],
        eligible_for=eligible_for,
    )
    db.add(coupon)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise CouponValidationError(
            f"Coupon code '{cleaned['code']}' already exists for this tenant.",
            status_code=409,
        )

    if approval_record is not None:
        approval_record.consumed_coupon_id = coupon.id

    actor_obj = audit_actor
    if actor_obj is None and actor_user_id is not None:
        actor_obj = db.query(User).filter(User.id == actor_user_id).first()

    audit_service.record(
        db,
        action="coupon.created",
        actor=actor_obj,
        entity_type="coupon",
        entity_id=coupon.id,
        new_value={
            "code": coupon.code,
            "discount_type": coupon.discount_type,
            "discount_value": coupon.discount_value,
            "max_uses": coupon.max_uses,
            "approval_id": approval_record.id if approval_record else None,
        },
        approved_by_id=approval_record.approved_by_user_id if approval_record else None,
        reason="Coupon created with server-side validation",
        tenant_id=tenant_id,
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(coupon)
    return coupon


def compute_safe_coupon_discount(coupon: Coupon, order_amount: float) -> Tuple[bool, float, str]:
    """Defensive checkout calculation protecting totals against invalid or negative coupons."""
    try:
        amount = _require_finite_number(order_amount, "order_amount")
    except CouponValidationError as e:
        return False, 0.0, e.message
    if amount <= 0.0:
        return False, 0.0, "Order amount must be greater than zero."

    try:
        val = _require_finite_number(coupon.discount_value, "discount_value")
    except CouponValidationError:
        return False, 0.0, "Coupon configuration is invalid."

    ctype = (coupon.discount_type or "").strip().lower()
    if ctype == "percentage":
        if val <= 0.0 or val > 100.0:
            return False, 0.0, "Coupon configuration is invalid."
        discount = (amount * val) / 100.0
        if coupon.max_discount_amount is not None:
            if not math.isfinite(coupon.max_discount_amount) or coupon.max_discount_amount <= 0:
                return False, 0.0, "Coupon configuration is invalid."
            discount = min(discount, coupon.max_discount_amount)
    elif ctype == "fixed":
        if val <= 0.0:
            return False, 0.0, "Coupon configuration is invalid."
        discount = val
    else:
        return False, 0.0, "Coupon configuration is invalid."

    discount = round(max(0.0, min(discount, amount)), 2)
    return True, discount, ""
