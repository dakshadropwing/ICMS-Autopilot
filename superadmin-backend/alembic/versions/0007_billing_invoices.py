"""Platform tax invoices: seller profile, numbering sequence, issued invoices.

Rollback: `alembic downgrade 0006_system_announcements_and_rate_limits` drops
all three tables. Issued invoices are lost on rollback, so export them first.
"""
from alembic import op
import sqlalchemy as sa

revision = "0007_billing_invoices"
down_revision = "0006_system_announcements_and_rate_limits"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "billing_seller_profile",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("legal_name", sa.String(), nullable=True),
        sa.Column("gstin", sa.String(length=15), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("state", sa.String(), nullable=True),
        sa.Column("pincode", sa.String(), nullable=True),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column("phone", sa.String(), nullable=True),
        sa.Column("invoice_prefix", sa.String(), nullable=False),
        sa.Column("default_gst_rate", sa.Numeric(5, 2), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "invoice_sequences",
        sa.Column("financial_year", sa.String(), primary_key=True),
        sa.Column("last_number", sa.Integer(), nullable=False),
    )
    op.create_table(
        "billing_invoices",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("invoice_number", sa.String(), nullable=False),
        sa.Column("financial_year", sa.String(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("subscription_id", sa.Integer(), sa.ForeignKey("tenant_subscriptions.id"), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("seller_snapshot", sa.Text(), nullable=False),
        sa.Column("buyer_snapshot", sa.Text(), nullable=False),
        sa.Column("line_items", sa.Text(), nullable=False),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False),
        sa.Column("tax_rate", sa.Numeric(5, 2), nullable=False),
        sa.Column("tax_treatment", sa.String(), nullable=False),
        sa.Column("cgst_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("sgst_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("igst_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("total", sa.Numeric(14, 2), nullable=False),
        sa.Column("payment_status", sa.String(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by_email", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("invoice_number", name="uq_billing_invoices_number"),
    )
    op.create_index("ix_billing_invoices_invoice_number", "billing_invoices", ["invoice_number"])
    op.create_index("ix_billing_invoices_tenant_id", "billing_invoices", ["tenant_id"])
    op.create_index("ix_billing_invoices_subscription_id", "billing_invoices", ["subscription_id"])


def downgrade():
    op.drop_table("billing_invoices")
    op.drop_table("invoice_sequences")
    op.drop_table("billing_seller_profile")
