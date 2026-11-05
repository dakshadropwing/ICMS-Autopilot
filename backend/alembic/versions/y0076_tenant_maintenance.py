"""Add per-tenant maintenance settings with automatic expiry."""
from alembic import op
import sqlalchemy as sa

revision = "y0076_tenant_maintenance"
down_revision = "y0075_saas_billing_invoices"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "tenant_maintenance_state",
        sa.Column("tenant_id", sa.Integer(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.Column("updated_by", sa.String(), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("tenant_id"),
    )


def downgrade():
    op.drop_table("tenant_maintenance_state")
