"""Add address_validation_cache table (fingerprint-keyed Google results)

Revision ID: x0052_addr_val_cache
Revises: x0051_pincode_cache
Create Date: 2026-09-21 00:00:01.000000

Backs app/services/google_address_validation_service.py. The same address
(by normalized fingerprint) is validated by Google at most once.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0052_addr_val_cache'
down_revision = 'x0051_pincode_cache'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'address_validation_cache',
        sa.Column('fingerprint', sa.String(), primary_key=True, index=True),
        sa.Column('status', sa.String(), nullable=False),
        sa.Column('result', sa.JSON(), nullable=True),
        sa.Column('source', sa.String(), nullable=True, server_default='google_address_validation'),
        sa.Column('validated_at', sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table('address_validation_cache')
