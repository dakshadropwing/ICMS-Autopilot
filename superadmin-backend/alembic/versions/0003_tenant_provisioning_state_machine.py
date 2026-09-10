"""tenant provisioning state machine

Adds Tenant.provisioning_status / provisioning_error and the
tenant_provisioning_events audit trail table -- see
app/services/provisioning.py for the state machine this backs.

Revision ID: 0003_tenant_provisioning
Revises: 0002_rbac_and_live_support
Create Date: 2026-09-06 00:00:00.000000
"""
from typing import Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_tenant_provisioning"
down_revision: Union[str, None] = "0002_rbac_and_live_support"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        with op.batch_alter_table("tenants") as batch_op:
            batch_op.add_column(sa.Column("provisioning_status", sa.String(), nullable=False, server_default="ready"))
            batch_op.add_column(sa.Column("provisioning_error", sa.Text(), nullable=True))
            batch_op.add_column(sa.Column("pending_admin_name", sa.String(), nullable=True))
            batch_op.add_column(sa.Column("pending_admin_email", sa.String(), nullable=True))
            batch_op.add_column(sa.Column("pending_admin_phone", sa.String(), nullable=True))
    else:
        op.execute(
            """
            ALTER TABLE tenants ADD COLUMN IF NOT EXISTS provisioning_status VARCHAR NOT NULL DEFAULT 'ready';
            ALTER TABLE tenants ADD COLUMN IF NOT EXISTS provisioning_error TEXT;
            ALTER TABLE tenants ADD COLUMN IF NOT EXISTS pending_admin_name VARCHAR;
            ALTER TABLE tenants ADD COLUMN IF NOT EXISTS pending_admin_email VARCHAR;
            ALTER TABLE tenants ADD COLUMN IF NOT EXISTS pending_admin_phone VARCHAR;
            """
        )
    op.create_index(
        op.f("ix_tenants_provisioning_status"), "tenants", ["provisioning_status"], unique=False,
    )

    op.create_table(
        "tenant_provisioning_events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=False),
        sa.Column("step", sa.String(), nullable=False),
        sa.Column("outcome", sa.String(), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_tenant_provisioning_events_id"), "tenant_provisioning_events", ["id"], unique=False,
    )
    op.create_index(
        op.f("ix_tenant_provisioning_events_tenant_id"), "tenant_provisioning_events", ["tenant_id"], unique=False,
    )
    op.create_index(
        op.f("ix_tenant_provisioning_events_step"), "tenant_provisioning_events", ["step"], unique=False,
    )
    op.create_index(
        op.f("ix_tenant_provisioning_events_created_at"), "tenant_provisioning_events", ["created_at"], unique=False,
    )


def downgrade() -> None:
    op.drop_table("tenant_provisioning_events")
    op.drop_index(op.f("ix_tenants_provisioning_status"), table_name="tenants")
    op.execute(
        """
        ALTER TABLE tenants DROP COLUMN IF EXISTS pending_admin_phone;
        ALTER TABLE tenants DROP COLUMN IF EXISTS pending_admin_email;
        ALTER TABLE tenants DROP COLUMN IF EXISTS pending_admin_name;
        ALTER TABLE tenants DROP COLUMN IF EXISTS provisioning_error;
        ALTER TABLE tenants DROP COLUMN IF EXISTS provisioning_status;
        """
    )
