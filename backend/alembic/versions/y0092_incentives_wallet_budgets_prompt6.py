"""Prompt 6: Incentive policies & snapshots, wallet reserved/status/invoice refs,
and budget governance change requests & alerts.

Revision ID: y0092_incentives_wallet_budgets_prompt6
Revises: y0091_pricing_console_prompt5
Create Date: 2026-12-22 13:50:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0092_incentives_wallet_budgets_prompt6"
down_revision: Union[str, None] = "y0091_pricing_console_prompt5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_col_if_missing(inspector, table_name: str, col: sa.Column) -> None:
    cols = {c["name"] for c in inspector.get_columns(table_name)}
    if col.name not in cols:
        op.add_column(table_name, col)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "incentive_policies" not in existing:
        op.create_table(
            "incentive_policies",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(length=150), nullable=False, server_default="Standard Field Performance Policy"),
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("pickup_bonus_amount", sa.Float(), nullable=False, server_default="50"),
            sa.Column("delivery_bonus_amount", sa.Float(), nullable=False, server_default="75"),
            sa.Column("ontime_bonus_amount", sa.Float(), nullable=False, server_default="25"),
            sa.Column("monthly_pickup_target", sa.Integer(), nullable=False, server_default="50"),
            sa.Column("monthly_delivery_target", sa.Integer(), nullable=False, server_default="50"),
            sa.Column("target_bonus_amount", sa.Float(), nullable=False, server_default="1000"),
            sa.Column("max_monthly_cap", sa.Float(), nullable=True),
            sa.Column("slabs_json", sa.Text(), nullable=True),
            sa.Column("extra_categories_json", sa.Text(), nullable=True),
            sa.Column("eligibility_roles_json", sa.Text(), nullable=True),
            sa.Column("effective_from", sa.DateTime(), nullable=True),
            sa.Column("effective_to", sa.DateTime(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_by_user_id", sa.Integer(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_incentive_policies_tenant_id", "incentive_policies", ["tenant_id"])
        op.create_index("ix_incentive_policies_tenant_active", "incentive_policies", ["tenant_id", "is_active"])

    if "staff_incentives" in existing:
        for col in [
            sa.Column("tenant_id", sa.Integer(), nullable=True),
            sa.Column("policy_id", sa.Integer(), nullable=True),
            sa.Column("policy_version", sa.Integer(), nullable=True),
            sa.Column("period_month", sa.String(length=10), nullable=True),
            sa.Column("deduction_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("snapshot_json", sa.Text(), nullable=True),
            sa.Column("approved_by_user_id", sa.Integer(), nullable=True),
            sa.Column("approved_at", sa.DateTime(), nullable=True),
            sa.Column("scheduled_payment_date", sa.DateTime(), nullable=True),
            sa.Column("payment_id", sa.Integer(), nullable=True),
            sa.Column("rejected_by_user_id", sa.Integer(), nullable=True),
            sa.Column("rejected_at", sa.DateTime(), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
        ]:
            _add_col_if_missing(inspector, "staff_incentives", col)

    if "wallet_accounts" in existing:
        for col in [
            sa.Column("tenant_id", sa.Integer(), nullable=True),
            sa.Column("wallet_type", sa.String(length=32), nullable=False, server_default="customer"),
            sa.Column("reserved_balance", sa.Float(), nullable=False, server_default="0"),
            sa.Column("last_transaction_at", sa.DateTime(), nullable=True),
        ]:
            _add_col_if_missing(inspector, "wallet_accounts", col)

    if "wallet_transactions" in existing:
        for col in [
            sa.Column("tenant_id", sa.Integer(), nullable=True),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="completed"),
            sa.Column("related_payment_id", sa.Integer(), nullable=True),
            sa.Column("related_invoice_id", sa.Integer(), nullable=True),
        ]:
            _add_col_if_missing(inspector, "wallet_transactions", col)

    if "finance_budgets" in existing:
        for col in [
            sa.Column("budget_name", sa.String(length=160), nullable=True),
            sa.Column("department", sa.String(length=80), nullable=True),
            sa.Column("employee_id", sa.Integer(), nullable=True),
            sa.Column("vendor_code", sa.String(length=50), nullable=True),
            sa.Column("currency", sa.String(length=10), nullable=False, server_default="INR"),
            sa.Column("effective_from", sa.DateTime(), nullable=True),
            sa.Column("effective_to", sa.DateTime(), nullable=True),
        ]:
            _add_col_if_missing(inspector, "finance_budgets", col)

    if "budget_change_requests" not in existing:
        op.create_table(
            "budget_change_requests",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("budget_id", sa.Integer(), sa.ForeignKey("finance_budgets.id", ondelete="CASCADE"), nullable=False),
            sa.Column("target_budget_id", sa.Integer(), sa.ForeignKey("finance_budgets.id", ondelete="SET NULL"), nullable=True),
            sa.Column("request_type", sa.String(length=32), nullable=False, server_default="increase"),
            sa.Column("amount", sa.Float(), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
            sa.Column("requested_by_user_id", sa.Integer(), nullable=True),
            sa.Column("reviewed_by_user_id", sa.Integer(), nullable=True),
            sa.Column("review_notes", sa.Text(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_budget_requests_tenant_status", "budget_change_requests", ["tenant_id", "status"])

    if "budget_automation_alerts" not in existing:
        op.create_table(
            "budget_automation_alerts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("budget_id", sa.Integer(), sa.ForeignKey("finance_budgets.id", ondelete="CASCADE"), nullable=False),
            sa.Column("alert_type", sa.String(length=48), nullable=False),
            sa.Column("severity", sa.String(length=16), nullable=False, server_default="medium"),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("is_resolved", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("resolved_by_user_id", sa.Integer(), nullable=True),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_budget_alerts_tenant_resolved", "budget_automation_alerts", ["tenant_id", "is_resolved"])


def downgrade() -> None:
    op.drop_table("budget_automation_alerts")
    op.drop_table("budget_change_requests")
    op.drop_table("incentive_policies")
