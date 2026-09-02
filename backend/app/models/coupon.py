"""
Coupon / Promo code model for discounts & promotional campaigns.
Supports percentage discounts or fixed amount off with min order & max cap constraints.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey
from app.base_class import Base


class Coupon(Base):
    __tablename__ = "coupons"

    id = Column(Integer, primary_key=True, index=True)
    # Tenant that owns this coupon (multi-tenant scoping). Nullable so legacy
    # rows keep working; new coupons are created under the admin's tenant.
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    code = Column(String, unique=True, index=True, nullable=False)
    description = Column(String, nullable=True)
    discount_type = Column(String, default="percentage")  # percentage | fixed
    discount_value = Column(Float, nullable=False)        # e.g., 10 for 10% or 500 for Rs.500
    min_order_amount = Column(Float, default=0.0)
    max_discount_amount = Column(Float, nullable=True)     # Cap for percentage discounts
    is_active = Column(Boolean, default=True)
    usage_count = Column(Integer, default=0)
    max_uses = Column(Integer, nullable=True)
    valid_until = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
