"""Maintenance: planned window and IP bypass list stored with the maintenance flag.

Rollback: `alembic downgrade y0070_settings_store` drops the four columns; the
manual on/off flag and message are untouched.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0071_maintenance_schedule_bypass"
down_revision = "y0070_settings_store"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("maintenance_state", sa.Column("scheduled_start", sa.DateTime(), nullable=True))
    op.add_column("maintenance_state", sa.Column("scheduled_end", sa.DateTime(), nullable=True))
    op.add_column("maintenance_state", sa.Column("schedule_note", sa.Text(), nullable=True))
    op.add_column("maintenance_state", sa.Column("bypass_ips", sa.Text(), nullable=False, server_default="[]"))


def downgrade():
    op.drop_column("maintenance_state", "bypass_ips")
    op.drop_column("maintenance_state", "schedule_note")
    op.drop_column("maintenance_state", "scheduled_end")
    op.drop_column("maintenance_state", "scheduled_start")
