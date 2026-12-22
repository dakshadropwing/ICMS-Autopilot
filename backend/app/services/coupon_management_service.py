"""Authoritative Promo Coupons Management, Lifecycle, Redemption & Analytics Service."""
import csv
import datetime
import io
import re
import secrets
from typing import Any, Dict, List, Optional

from sqlalchemy import func, or_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.coupon import Coupon, CouponRedemption
from app.models.shipment import Shipment
from app.models.user import User
from app.services import audit_service, coupon_service
from app.services.coupon_service import (
    APPROVAL_THRESHOLD_PCT,
    COUPON_APPROVER_ROLES,
    CouponValidationError,
)

COUPON_MANAGEMENT_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance")


class CouponMgmtError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _strip_tz(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=None) if dt.tzinfo is not None else dt


def _assert_coupon_role(actor: Optional[User], tenant_id: int) -> None:
    if not actor or not actor.is_active:
        raise CouponMgmtError(403, "Inactive or missing user cannot manage promo coupons.")
    role_low = (actor.role or "").lower()
    if role_low not in COUPON_MANAGEMENT_ROLES:
        raise CouponMgmtError(403, f"Role '{actor.role}' is not permitted to manage promo coupons.")
    if role_low != "superadmin" and actor.tenant_id != tenant_id:
        raise CouponMgmtError(403, "Cross-tenant promo coupon access is forbidden.")


def derive_coupon_status(coupon: Coupon) -> str:
    """Resolve effective campaign status from stored lifecycle + usage + dates + budget."""
    now = datetime.datetime.utcnow()
    stored = (coupon.lifecycle_status or "").strip().lower()
    if coupon.archived_at is not None or stored == "archived":
        return "archived"
    if stored == "draft":
        return "draft"
    if stored == "pending_approval":
        return "pending_approval"
    if not coupon.is_active or stored == "disabled":
        return "disabled"
    if coupon.max_uses is not None and (coupon.usage_count or 0) >= coupon.max_uses:
        return "exhausted"
    if coupon.campaign_budget is not None and (coupon.budget_spent or 0.0) >= coupon.campaign_budget:
        return "exhausted"
    if coupon.valid_until and _strip_tz(coupon.valid_until) < now:
        return "expired"
    if coupon.valid_from and _strip_tz(coupon.valid_from) > now:
        return "scheduled"
    return "active"


def generate_unique_coupon_code(db: Session, tenant_id: int, prefix: str = "PROMO") -> str:
    clean_prefix = re.sub(r"[^A-Z0-9]", "", (prefix or "PROMO").upper())[:12] or "PROMO"
    for _ in range(25):
        candidate = f"{clean_prefix}-{secrets.token_hex(3).upper()}"
        exists = (
            db.query(Coupon.id)
            .filter(Coupon.tenant_id == tenant_id, Coupon.code == candidate)
            .first()
        )
        if not exists:
            return candidate
    return f"PROMO-{int(datetime.datetime.utcnow().timestamp())}"


def _serialize_coupon(
    c: Coupon,
    *,
    user_map: Optional[Dict[int, User]] = None,
    redemption_totals: Optional[Dict[int, float]] = None,
) -> Dict[str, Any]:
    derived = derive_coupon_status(c)
    creator = user_map.get(c.created_by_id) if (user_map and c.created_by_id) else None
    approver = user_map.get(c.approved_by_id) if (user_map and c.approved_by_id) else None
    disc_total = float((redemption_totals or {}).get(c.id, c.budget_spent or 0.0))
    remaining_uses = (
        max(0, int(c.max_uses) - int(c.usage_count or 0)) if c.max_uses is not None else None
    )
    remaining_budget = (
        max(0.0, round(float(c.campaign_budget) - float(c.budget_spent or 0.0), 2))
        if c.campaign_budget is not None
        else None
    )
    return {
        "id": c.id,
        "tenant_id": c.tenant_id,
        "code": c.code,
        "campaign_name": c.campaign_name or c.code,
        "description": c.description,
        "discount_type": c.discount_type,
        "discount_value": float(c.discount_value),
        "max_discount_amount": c.max_discount_amount,
        "min_order_amount": float(c.min_order_amount or 0.0),
        "eligible_for": c.eligible_for,
        "customer_eligibility_type": c.customer_eligibility_type or "all",
        "applicable_service": c.applicable_service or "all",
        "applicable_shipment_type": c.applicable_shipment_type or "all",
        "origin_restriction": c.origin_restriction,
        "destination_restriction": c.destination_restriction,
        "valid_from": c.valid_from.isoformat() if c.valid_from else None,
        "valid_until": c.valid_until.isoformat() if c.valid_until else None,
        "max_uses": c.max_uses,
        "max_uses_per_user": c.max_uses_per_user,
        "usage_count": int(c.usage_count or 0),
        "remaining_uses": remaining_uses,
        "campaign_budget": c.campaign_budget,
        "budget_spent": round(float(c.budget_spent or 0.0), 2),
        "remaining_budget": remaining_budget,
        "total_discount_redeemed": round(disc_total, 2),
        "currency": c.currency or "INR",
        "is_active": bool(c.is_active),
        "lifecycle_status": c.lifecycle_status or derived,
        "status": derived,
        "created_by_id": c.created_by_id,
        "created_by_name": (creator.full_name or creator.email) if creator else "System",
        "approved_by_id": c.approved_by_id,
        "approved_by_name": (approver.full_name or approver.email) if approver else None,
        "approved_at": c.approved_at.isoformat() if c.approved_at else None,
        "archived_at": c.archived_at.isoformat() if c.archived_at else None,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def _load_coupon_maps(db: Session, tenant_id: int, coupons: List[Coupon]):
    uids = {c.created_by_id for c in coupons if c.created_by_id} | {
        c.approved_by_id for c in coupons if c.approved_by_id
    }
    user_map: Dict[int, User] = {}
    if uids:
        for u in db.query(User).filter(User.tenant_id == tenant_id, User.id.in_(uids)).all():
            user_map[u.id] = u

    cids = [c.id for c in coupons]
    red_totals: Dict[int, float] = {}
    if cids:
        rows = (
            db.query(CouponRedemption.coupon_id, func.sum(CouponRedemption.discount_amount))
            .filter(CouponRedemption.coupon_id.in_(cids))
            .group_by(CouponRedemption.coupon_id)
            .all()
        )
        for cid, s in rows:
            red_totals[int(cid)] = float(s or 0.0)
    return user_map, red_totals


def get_coupon_overview(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_coupon_role(actor, tenant_id)
    coupons = db.query(Coupon).filter(Coupon.tenant_id == tenant_id).all()
    counts = {
        "active": 0,
        "disabled": 0,
        "scheduled": 0,
        "expired": 0,
        "exhausted": 0,
        "pending_approval": 0,
        "draft": 0,
        "archived": 0,
    }
    for c in coupons:
        st = derive_coupon_status(c)
        counts[st] = counts.get(st, 0) + 1

    red_agg = (
        db.query(func.count(CouponRedemption.id), func.sum(CouponRedemption.discount_amount))
        .filter(CouponRedemption.tenant_id == tenant_id)
        .first()
    )
    total_redemptions = int((red_agg[0] or 0) if red_agg else 0)
    # Include historical usage_count from coupons if pre-ledger rows exist
    usage_sum = sum(int(c.usage_count or 0) for c in coupons)
    total_redemptions = max(total_redemptions, usage_sum)
    total_discount_redeemed = round(float((red_agg[1] or 0.0) if red_agg else 0.0), 2)

    return {
        "total_promo_codes": len(coupons),
        "active_promo_codes": counts["active"],
        "inactive_promo_codes": counts["disabled"] + counts["archived"],
        "scheduled_promo_codes": counts["scheduled"],
        "expired_promo_codes": counts["expired"],
        "exhausted_promo_codes": counts["exhausted"],
        "pending_coupon_campaigns": counts["pending_approval"] + counts["draft"],
        "total_redemptions": total_redemptions,
        "total_discount_redeemed": total_discount_redeemed,
    }


def list_coupons_directory(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    q: Optional[str] = None,
    status: Optional[str] = None,
    discount_type: Optional[str] = None,
    applicable_service: Optional[str] = None,
    sort_by: str = "created_at",
    sort_order: str = "desc",
    skip: int = 0,
    limit: int = 50,
) -> Dict[str, Any]:
    _assert_coupon_role(actor, tenant_id)
    query = db.query(Coupon).filter(Coupon.tenant_id == tenant_id)
    if discount_type and discount_type != "all":
        query = query.filter(Coupon.discount_type == discount_type)
    if applicable_service and applicable_service != "all":
        query = query.filter(Coupon.applicable_service == applicable_service)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Coupon.code.ilike(pat),
                Coupon.campaign_name.ilike(pat),
                Coupon.description.ilike(pat),
                Coupon.eligible_for.ilike(pat),
            )
        )

    rows = query.all()
    user_map, red_totals = _load_coupon_maps(db, tenant_id, rows)
    items = [_serialize_coupon(c, user_map=user_map, redemption_totals=red_totals) for c in rows]

    if status and status != "all":
        target = status.strip().lower()
        if target == "inactive":
            items = [it for it in items if it["status"] in ("disabled", "archived")]
        else:
            items = [it for it in items if it["status"] == target]

    reverse = (sort_order or "desc").lower() == "desc"
    sort_keys = {
        "created_at": lambda x: x.get("created_at") or "",
        "code": lambda x: (x.get("code") or "").lower(),
        "campaign_name": lambda x: (x.get("campaign_name") or "").lower(),
        "discount_value": lambda x: float(x.get("discount_value") or 0),
        "usage_count": lambda x: int(x.get("usage_count") or 0),
        "valid_until": lambda x: x.get("valid_until") or "9999",
        "status": lambda x: x.get("status") or "",
    }
    items.sort(key=sort_keys.get(sort_by, sort_keys["created_at"]), reverse=reverse)
    total = len(items)
    return {"items": items[skip : skip + limit], "total": total, "skip": skip, "limit": limit}


def _csv_safe(val: Any) -> str:
    s = "" if val is None else str(val)
    return "'" + s if s and s[0] in ("=", "+", "-", "@") else s


def export_coupons_csv(
    db: Session, *, tenant_id: int, actor: User, status: Optional[str] = None
) -> str:
    res = list_coupons_directory(db, tenant_id=tenant_id, actor=actor, status=status, skip=0, limit=1000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "Code",
        "Campaign Name",
        "Discount Type",
        "Discount Value",
        "Max Discount",
        "Min Order",
        "Eligibility",
        "Service",
        "Start Date",
        "Expiry Date",
        "Total Limit",
        "Per User Limit",
        "Redemptions",
        "Status",
        "Created By",
    ])
    for it in res["items"]:
        w.writerow([
            _csv_safe(it["code"]),
            _csv_safe(it["campaign_name"]),
            _csv_safe(it["discount_type"]),
            _csv_safe(it["discount_value"]),
            _csv_safe(it["max_discount_amount"]),
            _csv_safe(it["min_order_amount"]),
            _csv_safe(it["customer_eligibility_type"] + (f"/{it['eligible_for']}" if it["eligible_for"] else "")),
            _csv_safe(it["applicable_service"]),
            _csv_safe((it["valid_from"] or "")[:10]),
            _csv_safe((it["valid_until"] or "")[:10]),
            _csv_safe(it["max_uses"]),
            _csv_safe(it["max_uses_per_user"]),
            _csv_safe(it["usage_count"]),
            _csv_safe(it["status"]),
            _csv_safe(it["created_by_name"]),
        ])
    return buf.getvalue()


def _validate_campaign_rules(
    *,
    discount_type: str,
    discount_value: float,
    min_order_amount: float,
    max_discount_amount: Optional[float],
    max_uses: Optional[int],
    max_uses_per_user: Optional[int],
    campaign_budget: Optional[float],
    valid_from: Optional[datetime.datetime],
    valid_until: Optional[datetime.datetime],
) -> None:
    if valid_from and valid_until and _strip_tz(valid_until) <= _strip_tz(valid_from):
        raise CouponMgmtError(422, "Expiry date (valid_until) must be strictly after start date (valid_from).")
    if max_uses is not None and max_uses_per_user is not None and max_uses_per_user > max_uses:
        raise CouponMgmtError(422, "Per-customer usage limit cannot exceed total usage limit.")
    if discount_type == "fixed" and min_order_amount > 0 and discount_value > min_order_amount:
        raise CouponMgmtError(
            422,
            f"Conflicting discount rule: fixed discount ({discount_value}) exceeds minimum transaction value ({min_order_amount}).",
        )
    if campaign_budget is not None and discount_type == "fixed" and campaign_budget < discount_value:
        raise CouponMgmtError(
            422,
            "Campaign budget cannot be lower than a single fixed discount amount.",
        )


def create_promo_campaign(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    _assert_coupon_role(actor, tenant_id)
    now = datetime.datetime.utcnow()

    raw_code = (payload.get("code") or "").strip().upper()
    code = raw_code or generate_unique_coupon_code(db, tenant_id, prefix=payload.get("applicable_service") or "PROMO")

    dup = db.query(Coupon).filter(Coupon.tenant_id == tenant_id, Coupon.code == code).first()
    if dup:
        raise CouponMgmtError(409, f"Promo code '{code}' already exists for this tenant.")

    vf = _strip_tz(payload.get("valid_from")) or now
    vu = _strip_tz(payload.get("valid_until")) or (vf + datetime.timedelta(days=int(payload.get("valid_days") or 30)))

    try:
        cleaned = coupon_service.validate_coupon_definition(
            code=code,
            discount_type=payload.get("discount_type", "percentage"),
            discount_value=payload.get("discount_value"),
            min_order_amount=payload.get("min_order_amount", 0.0),
            max_discount_amount=payload.get("max_discount_amount"),
            max_uses=payload.get("max_uses"),
            valid_days=int(payload.get("valid_days") or 30),
            valid_from=vf,
            valid_until=vu,
        )
    except CouponValidationError as exc:
        raise CouponMgmtError(exc.status_code, exc.message)

    _validate_campaign_rules(
        discount_type=cleaned["discount_type"],
        discount_value=cleaned["discount_value"],
        min_order_amount=cleaned["min_order_amount"],
        max_discount_amount=cleaned["max_discount_amount"],
        max_uses=cleaned["max_uses"],
        max_uses_per_user=payload.get("max_uses_per_user"),
        campaign_budget=payload.get("campaign_budget"),
        valid_from=vf,
        valid_until=vu,
    )

    save_as_draft = bool(payload.get("save_as_draft"))
    wants_active = bool(payload.get("is_active", True)) and not save_as_draft
    is_approver = (actor.role or "").lower() in COUPON_APPROVER_ROLES
    needs_approval = (
        (cleaned["discount_type"] == "percentage" and cleaned["discount_value"] > APPROVAL_THRESHOLD_PCT)
        or cleaned["max_discount_amount"] is None
    )

    if save_as_draft:
        lifecycle = "draft"
        effective_active = False
    elif needs_approval and not is_approver and not payload.get("approval_code"):
        lifecycle = "pending_approval"
        effective_active = False
    elif not wants_active:
        lifecycle = "disabled"
        effective_active = False
    elif vf > now:
        lifecycle = "scheduled"
        effective_active = True
    else:
        lifecycle = "active"
        effective_active = True

    coupon = Coupon(
        tenant_id=tenant_id,
        code=cleaned["code"],
        campaign_name=(payload.get("campaign_name") or "").strip() or cleaned["code"],
        description=(payload.get("description") or "").strip() or None,
        discount_type=cleaned["discount_type"],
        discount_value=cleaned["discount_value"],
        min_order_amount=cleaned["min_order_amount"],
        max_discount_amount=cleaned["max_discount_amount"],
        is_active=effective_active,
        lifecycle_status=lifecycle,
        max_uses=cleaned["max_uses"],
        max_uses_per_user=payload.get("max_uses_per_user"),
        valid_from=vf,
        valid_until=cleaned["valid_until"],
        eligible_for=(payload.get("eligible_for") or "").strip() or None,
        customer_eligibility_type=payload.get("customer_eligibility_type") or "all",
        applicable_service=(payload.get("applicable_service") or "all").strip().lower(),
        applicable_shipment_type=(payload.get("applicable_shipment_type") or "all").strip().lower(),
        origin_restriction=(payload.get("origin_restriction") or "").strip() or None,
        destination_restriction=(payload.get("destination_restriction") or "").strip() or None,
        campaign_budget=payload.get("campaign_budget"),
        budget_spent=0.0,
        currency=(payload.get("currency") or "INR").upper(),
        created_by_id=actor.id,
        approved_by_id=actor.id if (is_approver and lifecycle in ("active", "scheduled")) else None,
        approved_at=now if (is_approver and lifecycle in ("active", "scheduled")) else None,
    )
    db.add(coupon)
    db.flush()

    audit_service.record(
        db,
        action="coupon.campaign_created",
        actor=actor,
        entity_type="coupon",
        entity_id=coupon.id,
        new_value={
            "code": coupon.code,
            "campaign_name": coupon.campaign_name,
            "lifecycle_status": lifecycle,
            "discount_type": coupon.discount_type,
            "discount_value": coupon.discount_value,
            "max_uses": coupon.max_uses,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(coupon)
    user_map, red_totals = _load_coupon_maps(db, tenant_id, [coupon])
    return _serialize_coupon(coupon, user_map=user_map, redemption_totals=red_totals)


def get_coupon_detail(db: Session, *, tenant_id: int, actor: User, coupon_id: int) -> Dict[str, Any]:
    _assert_coupon_role(actor, tenant_id)
    coupon = db.query(Coupon).filter(Coupon.id == coupon_id, Coupon.tenant_id == tenant_id).first()
    if not coupon:
        raise CouponMgmtError(404, "Promo coupon not found.")

    user_map, red_totals = _load_coupon_maps(db, tenant_id, [coupon])
    redemptions = (
        db.query(CouponRedemption)
        .filter(CouponRedemption.coupon_id == coupon.id)
        .order_by(CouponRedemption.created_at.desc())
        .limit(50)
        .all()
    )
    audits = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.entity_type == "coupon",
            AuditLog.entity_id == str(coupon.id),
        )
        .order_by(AuditLog.created_at.desc())
        .limit(30)
        .all()
    )
    return {
        "coupon": _serialize_coupon(coupon, user_map=user_map, redemption_totals=red_totals),
        "redemptions": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "shipment_id": r.shipment_id,
                "discount_amount": r.discount_amount,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in redemptions
        ],
        "audit_history": [
            {
                "id": a.id,
                "action": a.action,
                "actor_email": a.actor_email,
                "reason": a.reason,
                "old_value": a.old_value,
                "new_value": a.new_value,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in audits
        ],
    }


def transition_coupon_lifecycle(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    coupon_id: int,
    action: str,
    valid_until: Optional[datetime.datetime] = None,
    max_uses: Optional[int] = None,
    max_uses_per_user: Optional[int] = None,
    campaign_budget: Optional[float] = None,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_coupon_role(actor, tenant_id)
    coupon = db.query(Coupon).filter(Coupon.id == coupon_id, Coupon.tenant_id == tenant_id).first()
    if not coupon:
        raise CouponMgmtError(404, "Promo coupon not found.")

    act = (action or "").strip().lower()
    is_approver = (actor.role or "").lower() in COUPON_APPROVER_ROLES
    now = datetime.datetime.utcnow()
    old_state = {"lifecycle_status": coupon.lifecycle_status, "is_active": coupon.is_active, "max_uses": coupon.max_uses, "valid_until": coupon.valid_until}

    if act == "submit_for_approval":
        coupon.lifecycle_status = "pending_approval"
        coupon.is_active = False
    elif act == "approve":
        if not is_approver:
            raise CouponMgmtError(403, "Only finance, admin, or superadmin can approve promo campaigns.")
        coupon.approved_by_id = actor.id
        coupon.approved_at = now
        vf = _strip_tz(coupon.valid_from)
        coupon.lifecycle_status = "scheduled" if (vf and vf > now) else "active"
        coupon.is_active = True
    elif act == "activate":
        if (coupon.lifecycle_status or "") == "pending_approval" and not is_approver:
            raise CouponMgmtError(403, "Pending approval campaign must be approved before activation.")
        if coupon.valid_until and _strip_tz(coupon.valid_until) < now:
            raise CouponMgmtError(409, "Cannot activate an expired coupon; extend expiry first.")
        if coupon.max_uses and (coupon.usage_count or 0) >= coupon.max_uses:
            raise CouponMgmtError(409, "Cannot activate an exhausted coupon; increase usage limit first.")
        coupon.is_active = True
        vf = _strip_tz(coupon.valid_from)
        coupon.lifecycle_status = "scheduled" if (vf and vf > now) else "active"
    elif act == "deactivate":
        coupon.is_active = False
        coupon.lifecycle_status = "disabled"
    elif act == "extend_expiry":
        new_vu = _strip_tz(valid_until)
        if not new_vu or new_vu <= now:
            raise CouponMgmtError(422, "New expiry date must be in the future.")
        if coupon.valid_from and new_vu <= _strip_tz(coupon.valid_from):
            raise CouponMgmtError(422, "New expiry date must be after campaign start date.")
        coupon.valid_until = new_vu
        if coupon.is_active and derive_coupon_status(coupon) == "expired":
            coupon.lifecycle_status = "active"
    elif act == "update_limits":
        if not is_approver:
            raise CouponMgmtError(403, "Increasing or modifying campaign usage/budget limits requires finance/admin approval.")
        new_max = max_uses if max_uses is not None else coupon.max_uses
        new_per_user = max_uses_per_user if max_uses_per_user is not None else coupon.max_uses_per_user
        new_budget = campaign_budget if campaign_budget is not None else coupon.campaign_budget
        if new_max is not None and new_max < (coupon.usage_count or 0):
            raise CouponMgmtError(422, f"max_uses cannot be lower than current usage count ({coupon.usage_count}).")
        _validate_campaign_rules(
            discount_type=coupon.discount_type,
            discount_value=coupon.discount_value,
            min_order_amount=coupon.min_order_amount or 0.0,
            max_discount_amount=coupon.max_discount_amount,
            max_uses=new_max,
            max_uses_per_user=new_per_user,
            campaign_budget=new_budget,
            valid_from=coupon.valid_from,
            valid_until=coupon.valid_until,
        )
        coupon.max_uses = new_max
        coupon.max_uses_per_user = new_per_user
        coupon.campaign_budget = new_budget
    elif act == "archive":
        coupon.is_active = False
        coupon.lifecycle_status = "archived"
        coupon.archived_at = now
    else:
        raise CouponMgmtError(422, f"Unsupported lifecycle action '{action}'.")

    audit_service.record(
        db,
        action=f"coupon.{act}",
        actor=actor,
        entity_type="coupon",
        entity_id=coupon.id,
        old_value=old_state,
        new_value={
            "lifecycle_status": coupon.lifecycle_status,
            "is_active": coupon.is_active,
            "max_uses": coupon.max_uses,
            "valid_until": coupon.valid_until,
            "campaign_budget": coupon.campaign_budget,
        },
        reason=reason,
        tenant_id=tenant_id,
    )
    db.commit()
    return get_coupon_detail(db, tenant_id=tenant_id, actor=actor, coupon_id=coupon.id)


def validate_and_optionally_redeem(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    code: str,
    order_amount: float,
    customer_id: Optional[int] = None,
    shipment_id: Optional[int] = None,
    customer_category: Optional[str] = None,
    service_type: Optional[str] = None,
    shipment_type: Optional[str] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    commit_redemption: bool = False,
) -> Dict[str, Any]:
    """Deterministic server-side redemption validation + optional atomic concurrency-safe redemption."""
    code_clean = (code or "").strip().upper()
    coupon = (
        db.query(Coupon)
        .filter(Coupon.tenant_id == tenant_id, Coupon.code == code_clean)
        .first()
    )
    if not coupon:
        return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Promo code not found."}

    eff_status = derive_coupon_status(coupon)
    if eff_status != "active":
        return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Promo code cannot be redeemed (status: {eff_status})."}

    if order_amount < float(coupon.min_order_amount or 0.0):
        return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Minimum order value {coupon.min_order_amount} required."}

    if coupon.applicable_service and coupon.applicable_service != "all":
        if not service_type or service_type.strip().lower() != coupon.applicable_service.lower():
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Restricted to '{coupon.applicable_service}' service."}

    if coupon.applicable_shipment_type and coupon.applicable_shipment_type != "all":
        if not shipment_type or shipment_type.strip().lower() != coupon.applicable_shipment_type.lower():
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Restricted to '{coupon.applicable_shipment_type}' shipments."}

    if coupon.origin_restriction and (not origin or coupon.origin_restriction.lower() not in origin.lower()):
        return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Origin must match '{coupon.origin_restriction}'."}

    if coupon.destination_restriction and (not destination or coupon.destination_restriction.lower() not in destination.lower()):
        return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Destination must match '{coupon.destination_restriction}'."}

    cust_elig = (coupon.customer_eligibility_type or "all").lower()
    if cust_elig != "all" and customer_id:
        prior_shipments = (
            db.query(func.count(Shipment.id))
            .filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == customer_id)
            .scalar()
            or 0
        )
        if cust_elig == "new_customer" and prior_shipments > 0:
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Promo code is restricted to new customers only."}
        if cust_elig == "existing_customer" and prior_shipments == 0:
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Promo code is restricted to existing customers."}

    if coupon.eligible_for:
        allowed = {x.strip().lower() for x in coupon.eligible_for.split(",") if x.strip()}
        if allowed and (customer_category or "").strip().lower() not in allowed:
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": f"Eligible categories only: {', '.join(sorted(allowed))}."}

    if coupon.max_uses_per_user and customer_id:
        used_by_user = (
            db.query(func.count(CouponRedemption.id))
            .filter(CouponRedemption.coupon_id == coupon.id, CouponRedemption.user_id == customer_id)
            .scalar()
            or 0
        )
        if used_by_user >= coupon.max_uses_per_user:
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Per-customer redemption limit reached."}

    if shipment_id:
        already_for_ship = (
            db.query(CouponRedemption.id)
            .filter(CouponRedemption.coupon_id == coupon.id, CouponRedemption.shipment_id == shipment_id)
            .first()
        )
        if already_for_ship:
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Duplicate redemption for the same shipment is blocked."}

    ok, disc, msg = coupon_service.compute_safe_coupon_discount(coupon, order_amount)
    if not ok:
        return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": msg}

    if coupon.campaign_budget is not None:
        rem = float(coupon.campaign_budget) - float(coupon.budget_spent or 0.0)
        if rem <= 0.0:
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Campaign budget exhausted."}
        disc = min(disc, round(rem, 2))

    final_amt = round(max(0.0, order_amount - disc), 2)

    if commit_redemption:
        # Atomic SQL guard prevents concurrent over-redemption beyond max_uses or budget
        stmt = (
            update(Coupon)
            .where(Coupon.id == coupon.id, Coupon.is_active.is_(True))
        )
        if coupon.max_uses is not None:
            stmt = stmt.where(func.coalesce(Coupon.usage_count, 0) < coupon.max_uses)
        if coupon.campaign_budget is not None:
            stmt = stmt.where(func.coalesce(Coupon.budget_spent, 0.0) + disc <= coupon.campaign_budget + 0.001)

        res = db.execute(
            stmt.values(
                usage_count=func.coalesce(Coupon.usage_count, 0) + 1,
                budget_spent=func.coalesce(Coupon.budget_spent, 0.0) + disc,
            )
        )
        if not res.rowcount or res.rowcount != 1:
            db.rollback()
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Usage limit or campaign budget reached concurrently."}

        red = CouponRedemption(
            coupon_id=coupon.id,
            user_id=customer_id,
            shipment_id=shipment_id,
            tenant_id=tenant_id,
            discount_amount=disc,
        )
        db.add(red)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            return {"valid": False, "code": code_clean, "discount_amount": 0.0, "final_amount": order_amount, "reason": "Duplicate shipment redemption blocked."}

        audit_service.record(
            db,
            action="coupon.redeemed",
            actor=actor,
            entity_type="coupon",
            entity_id=coupon.id,
            new_value={"customer_id": customer_id, "shipment_id": shipment_id, "discount_amount": disc},
            tenant_id=tenant_id,
        )
        db.commit()

    return {
        "valid": True,
        "redeemed": commit_redemption,
        "code": coupon.code,
        "discount_type": coupon.discount_type,
        "discount_value": coupon.discount_value,
        "discount_amount": disc,
        "final_amount": final_amt,
        "reason": f"Valid promo code {coupon.code}: saves {disc:.2f}.",
    }


def get_coupon_analytics(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_coupon_role(actor, tenant_id)
    coupons = db.query(Coupon).filter(Coupon.tenant_id == tenant_id).all()
    user_map, red_totals = _load_coupon_maps(db, tenant_id, coupons)
    serialized = [_serialize_coupon(c, user_map=user_map, redemption_totals=red_totals) for c in coupons]

    top_codes = sorted(serialized, key=lambda x: (-x["usage_count"], -x["total_discount_redeemed"]))[:10]
    status_breakdown: Dict[str, int] = {}
    for it in serialized:
        status_breakdown[it["status"]] = status_breakdown.get(it["status"], 0) + 1

    red_rows = (
        db.query(CouponRedemption)
        .filter(CouponRedemption.tenant_id == tenant_id)
        .order_by(CouponRedemption.created_at.asc())
        .all()
    )
    trend_map: Dict[str, Dict[str, Any]] = {}
    for r in red_rows:
        day = r.created_at.date().isoformat() if r.created_at else datetime.date.today().isoformat()
        bucket = trend_map.setdefault(day, {"date": day, "redemptions": 0, "discount_amount": 0.0})
        bucket["redemptions"] += 1
        bucket["discount_amount"] = round(bucket["discount_amount"] + float(r.discount_amount or 0.0), 2)

    return {
        "most_used": top_codes,
        "status_breakdown": status_breakdown,
        "redemption_trend": list(trend_map.values())[-30:],
        "total_redemptions": sum(it["usage_count"] for it in serialized),
        "total_discount_redeemed": round(sum(it["total_discount_redeemed"] for it in serialized), 2),
    }
