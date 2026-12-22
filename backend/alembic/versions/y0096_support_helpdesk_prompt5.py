"""Administration Prompt 5: Support Helpdesk extensions & configurable SLA policies.

Revision ID: y0096_support_helpdesk_prompt5
Revises: y0095_coupons_management_prompt4
Create Date: 2026-12-22 20:35:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "y0096_support_helpdesk_prompt5"
down_revision = "y0095_coupons_management_prompt4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if "support_sla_policies" not in tables:
        op.create_table(
            "support_sla_policies",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("category", sa.String(length=64), nullable=False, server_default="general"),
            sa.Column("priority", sa.String(length=32), nullable=False, server_default="normal"),
            sa.Column("first_response_hours", sa.Float(), nullable=False, server_default="4.0"),
            sa.Column("resolution_hours", sa.Float(), nullable=False, server_default="24.0"),
            sa.Column("default_department", sa.String(length=80), nullable=False, server_default="Customer Support"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_support_sla_policies_tenant_id", "support_sla_policies", ["tenant_id"])

    t_cols = {c["name"] for c in inspector.get_columns("support_tickets")}
    for cname, ctype in [
        ("closed_at", sa.DateTime()),
        ("subcategory", sa.String(length=80)),
        ("invoice_id", sa.Integer()),
        ("payment_id", sa.Integer()),
        ("preferred_contact_method", sa.String(length=32)),
        ("assigned_department", sa.String(length=80)),
        ("is_escalated", sa.Boolean()),
        ("escalated_at", sa.DateTime()),
        ("escalated_by_id", sa.Integer()),
        ("escalation_reason", sa.Text()),
        ("escalation_level", sa.Integer()),
        ("reopened_count", sa.Integer()),
    ]:
        if cname not in t_cols:
            op.add_column("support_tickets", sa.Column(cname, ctype, nullable=True))

    r_cols = {c["name"] for c in inspector.get_columns("support_ticket_replies")}
    for cname, ctype in [
        ("is_internal_note", sa.Boolean()),
        ("attachment_url", sa.String(length=500)),
        ("attachment_name", sa.String(length=255)),
        ("attachment_mime", sa.String(length=120)),
        ("attachment_size", sa.Integer()),
    ]:
        if cname not in r_cols:
            op.add_column("support_ticket_replies", sa.Column(cname, ctype, nullable=True))


def downgrade() -> None:
    for cname in ("attachment_size", "attachment_mime", "attachment_name", "attachment_url", "is_internal_note"):
        op.drop_column("support_ticket_replies", cname)
    for cname in (
        "reopened_count", "escalation_level", "escalation_reason", "escalated_by_id",
        "escalated_at", "is_escalated", "assigned_department", "preferred_contact_method",
        "payment_id", "invoice_id", "subcategory", "closed_at",
    ):
        op.drop_column("support_tickets", cname)
    op.drop_table("support_sla_policies")
