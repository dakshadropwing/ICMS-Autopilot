"""B6: per-tenant email uniqueness

Drops the global unique on ``users.email`` and replaces it with a composite
unique ``(tenant_id, email)`` so one person can hold an account with more than
one courier (tenant). All ``User.email ==`` lookups were made tenant-aware in
the same change so authentication stays unambiguous.

Note: platform superadmins have ``tenant_id`` NULL; SQL considers NULLs distinct
in a unique constraint, so their global email uniqueness is enforced at the
application layer (``internal.py``), not by this constraint.

Revision ID: z0036b6email0001
Revises: y0035b5pricing0001
Create Date: 2026-09-11 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = 'z0036b6email0001'
down_revision = 'y0035b5pricing0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('users') as batch:
        # Global unique index → plain (non-unique) index for fast lookups.
        batch.drop_index('ix_users_email')
        batch.create_index('ix_users_email', ['email'], unique=False)
        batch.create_unique_constraint('uq_users_tenant_email', ['tenant_id', 'email'])


def downgrade() -> None:
    with op.batch_alter_table('users') as batch:
        batch.drop_constraint('uq_users_tenant_email', type_='unique')
        batch.drop_index('ix_users_email')
        batch.create_index('ix_users_email', ['email'], unique=True)
