"""AI Tools for coupon management — backing the Ops Concierge's `coupon` intent.

All validation, persisted manager-approval verification, atomic creation, and
auditing live in `app.services.coupon_service`. Arbitrary strings provided in
chat NEVER bypass the high-discount (>20%) or unlimited-use (`max_uses=None`)
manager approval gate.
"""
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.coupon import Coupon
from app.services import coupon_service
from app.services.coupon_service import CouponValidationError

APPROVAL_THRESHOLD_PCT = coupon_service.APPROVAL_THRESHOLD_PCT


@tool_registry.register(
    name="list_active_coupons",
    description="List real, currently-active coupons for this tenant — code, discount, usage count vs cap, and expiry. Read-only.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "limit": {"type": "integer", "description": "Max rows to return, default 25."},
        },
        "required": ["tenant_id"],
    },
    category="coupon_agent",
)
def list_active_coupons(tenant_id: int, limit: int = 25) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        rows = (
            db.query(Coupon)
            .filter(Coupon.tenant_id == tenant_id, Coupon.is_active.is_(True))
            .order_by(Coupon.created_at.desc())
            .limit(max(1, min(int(limit or 25), 100)))
            .all()
        )
        items = []
        for c in rows:
            items.append({
                "coupon_id": c.id,
                "code": c.code,
                "discount_type": c.discount_type,
                "discount_value": c.discount_value,
                "min_order_amount": c.min_order_amount,
                "usage_count": c.usage_count,
                "max_uses": c.max_uses,
                "valid_until": c.valid_until.isoformat() if c.valid_until else None,
            })
        return {"success": True, "count": len(items), "coupons": items}
    finally:
        db.close()


@tool_registry.register(
    name="create_coupon",
    description=(
        "Create a real, persisted coupon code after strict bounds validation. A percentage discount "
        "above 20% (including 100%), or a coupon with no max_uses cap, requires a genuine persisted "
        "manager approval_code bound to the caller and exact payload — never arbitrary text."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "code": {"type": "string"},
            "discount_type": {"type": "string", "enum": ["percentage", "fixed"]},
            "discount_value": {"type": "number"},
            "min_order_amount": {"type": "number"},
            "max_uses": {"type": "integer", "description": "Global usage cap (>= 1). Omit only with manager approval."},
            "valid_days": {"type": "integer", "description": "Days from now until expiry (1–365), default 30."},
            "description": {"type": "string"},
            "approval_code": {"type": "string"},
        },
        "required": ["tenant_id", "actor_user_id", "code", "discount_type", "discount_value"],
    },
    category="coupon_agent",
)
def create_coupon(
    tenant_id: int,
    code: str,
    discount_type: str,
    discount_value: float,
    min_order_amount: float = 0.0,
    max_uses: Optional[int] = None,
    valid_days: int = 30,
    description: Optional[str] = None,
    approval_code: Optional[str] = None,
    actor_user_id: Optional[int] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        coupon = coupon_service.create_coupon_checked(
            db,
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
            code=code,
            discount_type=discount_type,
            discount_value=discount_value,
            min_order_amount=min_order_amount,
            max_uses=max_uses,
            valid_days=valid_days,
            description=description,
            approval_code=approval_code,
            enforce_approval_gate=True,
        )
        return {
            "success": True,
            "coupon_id": coupon.id,
            "code": coupon.code,
            "discount_type": coupon.discount_type,
            "discount_value": coupon.discount_value,
            "max_uses": coupon.max_uses,
            "valid_until": coupon.valid_until.isoformat() if coupon.valid_until else None,
        }
    except CouponValidationError as e:
        return {"success": False, "error": e.message}
    finally:
        db.close()
