"""add maintenance_state singleton table

Revision ID: v0032abc00002
Revises: u0031abc00001
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'v0032abc00002'
down_revision = 'u0031abc00001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS maintenance_state (
            id INTEGER PRIMARY KEY,
            enabled BOOLEAN NOT NULL DEFAULT FALSE,
            message TEXT NOT NULL DEFAULT 'System is currently undergoing scheduled maintenance. Please check back shortly.',
            updated_at TIMESTAMP,
            updated_by VARCHAR
        );
        """
    )
    op.execute(
        """
        INSERT INTO maintenance_state (id, enabled, message)
        VALUES (1, FALSE, 'System is currently undergoing scheduled maintenance. Please check back shortly.')
        ON CONFLICT (id) DO NOTHING;
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS maintenance_state;")
