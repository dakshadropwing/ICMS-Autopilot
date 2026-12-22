import datetime
from sqlalchemy import Boolean, Column, Integer, String, Float, DateTime, ForeignKey, Text, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class IncentivePolicy(Base):
    __tablename__ = "incentive_policies"
    __table_args__ = (
        Index("ix_incentive_policies_tenant_active", "tenant_id", "is_active"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(150), nullable=False, default="Standard Field Performance Policy")
    version = Column(Integer, nullable=False, default=1)

    pickup_bonus_amount = Column(Float, nullable=False, default=50.0)
    delivery_bonus_amount = Column(Float, nullable=False, default=75.0)
    ontime_bonus_amount = Column(Float, nullable=False, default=25.0)
    monthly_pickup_target = Column(Integer, nullable=False, default=50)
    monthly_delivery_target = Column(Integer, nullable=False, default=50)
    target_bonus_amount = Column(Float, nullable=False, default=1000.0)
    max_monthly_cap = Column(Float, nullable=True)

    slabs_json = Column(Text, nullable=True)  # e.g. [{"min_completed": 20, "bonus": 300}]
    extra_categories_json = Column(Text, nullable=True)
    eligibility_roles_json = Column(Text, nullable=True)  # ["pickup_executive", "driver", "rider"]

    effective_from = Column(DateTime, nullable=True)
    effective_to = Column(DateTime, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)


class StaffIncentive(Base):
    __tablename__ = "staff_incentives"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True, index=True)
    policy_id = Column(Integer, ForeignKey("incentive_policies.id", ondelete="SET NULL"), nullable=True, index=True)
    policy_version = Column(Integer, nullable=True)
    period_month = Column(String(10), nullable=True, index=True)  # YYYY-MM

    role = Column(String, default="pickup_executive")  # pickup_executive, driver, rider, operations, sales
    event_type = Column(String, nullable=False)  # 'pickup_completed', 'delivery_completed', 'ontime_bonus', 'monthly_target_bonus', 'slab_bonus', 'lead_converted'
    amount = Column(Float, nullable=False, default=0.0)
    deduction_amount = Column(Float, nullable=False, default=0.0)
    status = Column(String, default="accrued", index=True)
    # calculated | accrued | pending_approval | approved | scheduled_for_payment | paid | rejected

    snapshot_json = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    approved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    scheduled_payment_date = Column(DateTime, nullable=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="SET NULL"), nullable=True)
    rejected_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    rejected_at = Column(DateTime, nullable=True)
    rejection_reason = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    paid_at = Column(DateTime, nullable=True)

    user = relationship("User", foreign_keys=[user_id])
    shipment = relationship("Shipment", foreign_keys=[shipment_id])
    policy = relationship("IncentivePolicy", foreign_keys=[policy_id])
