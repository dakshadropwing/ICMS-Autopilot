"""
Coupon & Promo Code management endpoints.

POST   /api/coupons/validate    — Public/Customer endpoint to validate promo code
GET    /api/coupons/admin       — Admin: list all coupons
POST   /api/coupons/admin       — Admin: create a new promo code
PATCH  /api/coupons/admin/{id}  — Admin: update coupon status / details
DELETE /api/coupons/admin/{id}  — Admin: delete coupon
"""
import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, require_role, get_tenant_id, resolve_tenant_from_request
from app.models.coupon import Coupon
from app.models.user import User

router = APIRouter(prefix="/coupons", tags=["coupons"])


# --- Schemas ---

class CouponValidateRequest(BaseModel):
    code: str
    order_amount: float = Field(..., gt=0)
    # Optional: customer-declared category for eligibility check.
    customer_category: Optional[str] = None


class CouponValidateResponse(BaseModel):
    valid: bool
    code: str
    discount_type: str
    discount_value: float
    discount_amount: float
    final_amount: float
    message: str
    # Non-empty when the coupon is restricted to specific customer categories.
    eligible_for: Optional[str] = None


class CouponCreate(BaseModel):
    code: str
    description: Optional[str] = None
    discount_type: str = "percentage"  # percentage | fixed
    discount_value: float = Field(..., gt=0)
    min_order_amount: float = Field(0.0, ge=0)
    max_discount_amount: Optional[float] = Field(None, ge=0)
    is_active: bool = True
    max_uses: Optional[int] = Field(None, ge=1)
    max_uses_per_user: Optional[int] = Field(None, ge=1)
    valid_until: Optional[datetime.datetime] = None
    eligible_for: Optional[str] = None


class CouponUpdate(BaseModel):
    description: Optional[str] = None
    discount_type: Optional[str] = None
    discount_value: Optional[float] = Field(None, gt=0)
    min_order_amount: Optional[float] = Field(None, ge=0)
    max_discount_amount: Optional[float] = Field(None, ge=0)
    is_active: Optional[bool] = None
    max_uses: Optional[int] = Field(None, ge=1)
    max_uses_per_user: Optional[int] = Field(None, ge=1)
    valid_until: Optional[datetime.datetime] = None
    eligible_for: Optional[str] = None


class CouponOut(BaseModel):
    id: int
    code: str
    description: Optional[str] = None
    discount_type: str
    discount_value: float
    min_order_amount: float
    max_discount_amount: Optional[float] = None
    is_active: bool
    usage_count: int
    max_uses: Optional[int] = None
    max_uses_per_user: Optional[int] = None
    valid_until: Optional[datetime.datetime] = None
    eligible_for: Optional[str] = None
    created_at: datetime.datetime
    model_config = {"from_attributes": True}


# --- Endpoints ---

@router.post("/validate", response_model=CouponValidateResponse)
def validate_coupon(req: CouponValidateRequest, request: Request, db: Session = Depends(get_db)):
    """Validate a coupon code and calculate discount amount.

    Public endpoint (the customer app calls it unauthenticated), so the tenant
    is resolved from the request domain, falling back to the default tenant for
    the mobile app / direct-API where no tenant domain is present.
    """
    code_clean = req.code.strip().upper()
    tenant_id = resolve_tenant_from_request(request, db) or settings.DEFAULT_TENANT_ID
    coupon = db.query(Coupon).filter(
        Coupon.code == code_clean,
        Coupon.is_active == True,  # noqa: E712
        # Only this tenant's own coupons or global (null-tenant) coupons — the
        # previous `| tenant_id == 1` fallback leaked tenant-1's coupons to every
        # tenant, and must match the redemption scope in _redeem_coupon.
        (Coupon.tenant_id == tenant_id) | (Coupon.tenant_id == None),  # noqa: E711
    ).first()

    if not coupon:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type="none",
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="Invalid or expired promo code."
        )

    if coupon.valid_until and coupon.valid_until < datetime.datetime.utcnow():
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo code has expired."
        )

    if coupon.max_uses and coupon.usage_count >= coupon.max_uses:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo code usage limit has been reached."
        )

    if req.order_amount < coupon.min_order_amount:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message=f"Minimum order amount of ₹{coupon.min_order_amount:,.2f} required for this code."
        )

    # Eligibility check: if the coupon restricts to specific customer categories,
    # verify the customer has declared they belong to one of those categories.
    eligible_for = getattr(coupon, 'eligible_for', None) or ''
    if eligible_for:
        allowed = [c.strip().lower() for c in eligible_for.split(',') if c.strip()]
        declared = (req.customer_category or '').strip().lower()
        if declared not in allowed:
            readable = ' or '.join(c.replace('_', ' ').title() for c in allowed)
            return CouponValidateResponse(
                valid=False, code=code_clean, discount_type=coupon.discount_type,
                discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
                eligible_for=eligible_for,
                message=f"This promo code is available only for {readable} customers. Please confirm your eligibility."
            )

    # Calculate discount
    if coupon.discount_type == "percentage":
        discount = (req.order_amount * coupon.discount_value) / 100.0
        if coupon.max_discount_amount and discount > coupon.max_discount_amount:
            discount = coupon.max_discount_amount
    else:  # fixed
        discount = coupon.discount_value

    discount = min(discount, req.order_amount)
    final_amt = max(0.0, req.order_amount - discount)

    return CouponValidateResponse(
        valid=True,
        code=coupon.code,
        discount_type=coupon.discount_type,
        discount_value=coupon.discount_value,
        discount_amount=round(discount, 2),
        final_amount=round(final_amt, 2),
        eligible_for=getattr(coupon, 'eligible_for', None) or None,
        message=f"Promo code {coupon.code} applied! Saved ₹{discount:,.2f}."
    )


_COUPON_ADMIN_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance")

@router.get("/admin", response_model=List[CouponOut])
def list_coupons_admin(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list all promo codes for the current tenant."""
    return (
        db.query(Coupon)
        .filter(Coupon.tenant_id == tenant_id)
        .order_by(Coupon.created_at.desc())
        .all()
    )


# 210 is not a real HTTP status code; created resources return 201.
@router.post("/admin", response_model=CouponOut, status_code=201)
def create_coupon_admin(
    req: CouponCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: create a new promo code (tenant-scoped)."""
    code_clean = req.code.strip().upper()
    existing = db.query(Coupon).filter(
        Coupon.code == code_clean,
        Coupon.tenant_id == tenant_id,
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Coupon code '{code_clean}' already exists.")

    coupon = Coupon(
        code=code_clean,
        tenant_id=tenant_id,
        description=req.description,
        discount_type=req.discount_type,
        discount_value=req.discount_value,
        min_order_amount=req.min_order_amount,
        max_discount_amount=req.max_discount_amount,
        is_active=req.is_active,
        max_uses=req.max_uses,
        max_uses_per_user=req.max_uses_per_user,
        valid_until=req.valid_until,
    )
    db.add(coupon)
    db.commit()
    db.refresh(coupon)
    return coupon


@router.patch("/admin/{coupon_id}", response_model=CouponOut)
def update_coupon_admin(
    coupon_id: int,
    req: CouponUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: update coupon details or active status (tenant-scoped)."""
    coupon = db.query(Coupon).filter(
        Coupon.id == coupon_id,
        Coupon.tenant_id == tenant_id,
    ).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found.")

    for field, val in req.model_dump(exclude_unset=True).items():
        setattr(coupon, field, val)

    db.commit()
    db.refresh(coupon)
    return coupon


@router.delete("/admin/{coupon_id}", status_code=204)
def delete_coupon_admin(
    coupon_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: delete coupon (tenant-scoped)."""
    coupon = db.query(Coupon).filter(
        Coupon.id == coupon_id,
        Coupon.tenant_id == tenant_id,
    ).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found.")

    db.delete(coupon)
    db.commit()
