"""add mfa_secret and mfa_enabled to users table

Revision ID: u0031abc00001
Revises: t0030fba0f68
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'u0031abc00001'
down_revision = 't0030fba0f68'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret VARCHAR(64);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE users DROP COLUMN IF EXISTS mfa_enabled;
        ALTER TABLE users DROP COLUMN IF EXISTS mfa_secret;
        """
    )
