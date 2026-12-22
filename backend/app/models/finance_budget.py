"""Finance budget allocations, utilization tracking, threshold alerts, and change requests."""
import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class FinanceBudget(Base):
    __tablename__ = "finance_budgets"
    __table_args__ = (
        UniqueConstraint("tenant_id", "hub_id", "category", "fiscal_period", name="uq_finance_budget_scope"),
        Index("ix_finance_budgets_tenant_period", "tenant_id", "fiscal_period"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id", ondelete="SET NULL"), nullable=True, index=True)
    budget_name = Column(String(160), nullable=True)
    category = Column(String(64), nullable=False, default="general")  # general | carrier_payouts | incentives | operations | marketing
    department = Column(String(80), nullable=True)
    employee_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    vendor_code = Column(String(50), nullable=True)
    fiscal_period = Column(String(16), nullable=False)  # YYYY-MM or YYYY-QQ
    currency = Column(String(10), nullable=False, default="INR")
    allocated_amount = Column(Float, nullable=False, default=0.0)
    spent_amount = Column(Float, nullable=False, default=0.0)
    committed_amount = Column(Float, nullable=False, default=0.0)
    warning_threshold_pct = Column(Float, nullable=False, default=80.0)
    effective_from = Column(DateTime, nullable=True)
    effective_to = Column(DateTime, nullable=True)
    status = Column(String(24), nullable=False, default="active")  # active | frozen | closed | expired
    notes = Column(Text, nullable=True)
    owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)

    allocations = relationship(
        "FinanceBudgetAllocation",
        back_populates="budget",
        cascade="all, delete-orphan",
        order_by="desc(FinanceBudgetAllocation.created_at)",
    )


class FinanceBudgetAllocation(Base):
    __tablename__ = "finance_budget_allocations"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    budget_id = Column(Integer, ForeignKey("finance_budgets.id", ondelete="CASCADE"), nullable=False, index=True)
    action_type = Column(String(32), nullable=False)  # allocate | topup | spend | commit | release | transfer_in | transfer_out
    amount = Column(Float, nullable=False, default=0.0)
    reference = Column(String(150), nullable=True)
    notes = Column(Text, nullable=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)

    budget = relationship("FinanceBudget", back_populates="allocations")


class BudgetChangeRequest(Base):
    __tablename__ = "budget_change_requests"
    __table_args__ = (
        Index("ix_budget_requests_tenant_status", "tenant_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    budget_id = Column(Integer, ForeignKey("finance_budgets.id", ondelete="CASCADE"), nullable=False, index=True)
    target_budget_id = Column(Integer, ForeignKey("finance_budgets.id", ondelete="SET NULL"), nullable=True)
    request_type = Column(String(32), nullable=False, default="increase")  # increase | transfer
    amount = Column(Float, nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="pending")  # pending | approved | rejected
    requested_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    review_notes = Column(Text, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class BudgetAutomationAlert(Base):
    __tablename__ = "budget_automation_alerts"
    __table_args__ = (
        Index("ix_budget_alerts_tenant_resolved", "tenant_id", "is_resolved"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    budget_id = Column(Integer, ForeignKey("finance_budgets.id", ondelete="CASCADE"), nullable=False, index=True)
    alert_type = Column(String(48), nullable=False)
    # nearing_limit | exhausted | exceeded | unusual_expenditure | pending_approval | budget_expiry | budget_renewal
    severity = Column(String(16), nullable=False, default="medium")
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    is_resolved = Column(Boolean, nullable=False, default=False)
    resolved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
