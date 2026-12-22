"""
Coupon / Promo code model for discounts & promotional campaigns.
Supports percentage discounts or fixed amount off with min order & max cap constraints.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, UniqueConstraint
from app.base_class import Base


class Coupon(Base):
    __tablename__ = "coupons"
    # Uniqueness is per tenant, not global — two tenants may share a code.
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_coupons_tenant_code"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # Tenant that owns this coupon (multi-tenant scoping). Nullable so legacy
    # rows keep working; new coupons are created under the admin's tenant.
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    # Indexed for lookup, but NOT globally unique (see __table_args__).
    code = Column(String, index=True, nullable=False)
    description = Column(String, nullable=True)
    discount_type = Column(String, default="percentage")  # percentage | fixed
    discount_value = Column(Float, nullable=False)        # e.g., 10 for 10% or 500 for Rs.500
    min_order_amount = Column(Float, default=0.0)
    max_discount_amount = Column(Float, nullable=True)     # Cap for percentage discounts
    is_active = Column(Boolean, default=True)
    usage_count = Column(Integer, default=0)
    max_uses = Column(Integer, nullable=True)              # global cap across all customers
    # Per-customer cap: how many times a single customer may use this code
    # (null = unlimited per customer, subject to the global max_uses).
    max_uses_per_user = Column(Integer, nullable=True)
    valid_from = Column(DateTime, nullable=True)
    valid_until = Column(DateTime, nullable=True)
    # Comma-separated eligibility categories (e.g. "student,new_customer").
    # Null / empty string means all customers are eligible.
    eligible_for = Column(String, nullable=True)

    # Prompt 4 Campaign & Restriction Extensions
    campaign_name = Column(String(160), nullable=True)
    lifecycle_status = Column(String(32), nullable=True, default="active", index=True)
    # draft | pending_approval | scheduled | active | expired | exhausted | disabled | archived
    applicable_service = Column(String(80), nullable=True)       # all | domestic | international | express | standard | freight
    applicable_shipment_type = Column(String(80), nullable=True)  # all | parcel | document | pallet | multi_box
    customer_eligibility_type = Column(String(32), nullable=True, default="all")  # all | new_customer | existing_customer
    origin_restriction = Column(String(160), nullable=True)
    destination_restriction = Column(String(160), nullable=True)
    campaign_budget = Column(Float, nullable=True)
    budget_spent = Column(Float, nullable=True, default=0.0)
    currency = Column(String(10), nullable=True, default="INR")
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    archived_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class CouponRedemption(Base):
    """One row per coupon use, giving an auditable ledger and enabling both the
    global and per-customer usage caps. Released (row deleted, usage_count
    decremented) when the associated booking is cancelled."""
    __tablename__ = "coupon_redemptions"
    __table_args__ = (
        UniqueConstraint("coupon_id", "shipment_id", name="uq_coupon_redemption_shipment"),
    )

    id = Column(Integer, primary_key=True, index=True)
    coupon_id = Column(Integer, ForeignKey("coupons.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    discount_amount = Column(Float, default=0.0)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class CouponApproval(Base):
    """Persisted, single-use, payload-bound manager approval for high-impact coupons."""
    __tablename__ = "coupon_approvals"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    approval_code = Column(String, unique=True, index=True, nullable=False)
    requested_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    approved_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    coupon_code = Column(String, nullable=False, index=True)
    discount_type = Column(String, nullable=False)
    discount_value = Column(Float, nullable=False)
    min_order_amount = Column(Float, default=0.0, nullable=False)
    max_uses = Column(Integer, nullable=True)
    valid_days = Column(Integer, default=30, nullable=False)
    payload_hash = Column(String, nullable=False, index=True)
    status = Column(String, default="approved", nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    consumed_at = Column(DateTime, nullable=True)
    consumed_coupon_id = Column(Integer, ForeignKey("coupons.id"), nullable=True)
    reason = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
