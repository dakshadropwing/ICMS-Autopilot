"""Drop rate_quotes — the rate-lock mechanism was reverted

Revision ID: x0049_drop_rate_quotes
Revises: x0045_rate_quotes
Create Date: 2026-09-20 00:00:00.000000

The rate lock (x0045_rate_quotes) was removed in favour of re-pricing the
booking server-side, so the table has no remaining reader or writer.

This is a drop rather than a deletion of x0045 because that revision was
already published: removing the file would leave any database that had run
it pointing at a revision alembic can no longer locate. Running both is a
no-op for a database that never applied the create.
"""
import sqlalchemy as sa
from alembic import op


revision = 'x0049_drop_rate_quotes'
down_revision = 'x0045_rate_quotes'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table('rate_quotes')


def downgrade() -> None:
    # Recreate the shape x0045 built, so a downgrade past this point is valid.
    op.create_table(
        'rate_quotes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('quote_ref', sa.String(), nullable=False),
        sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id'), nullable=True),
        sa.Column('customer_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
        sa.Column('inputs_hash', sa.String(), nullable=False),
        sa.Column('request_snapshot', sa.Text(), nullable=False),
        sa.Column('courier_name', sa.String(), nullable=True),
        sa.Column('service_name', sa.String(), nullable=True),
        sa.Column('estimated_days', sa.String(), nullable=True),
        sa.Column('actual_weight', sa.Float(), nullable=True),
        sa.Column('volumetric_weight', sa.Float(), nullable=True),
        sa.Column('chargeable_weight', sa.Float(), nullable=True),
        sa.Column('total', sa.Float(), nullable=False),
        sa.Column('currency', sa.String(), nullable=False, server_default='INR'),
        sa.Column('freight_amount', sa.Float(), nullable=True),
        sa.Column('surcharge_amount', sa.Float(), nullable=True),
        sa.Column('insurance_amount', sa.Float(), nullable=True),
        sa.Column('discount_amount', sa.Float(), nullable=True),
        sa.Column('tax_amount', sa.Float(), nullable=True),
        sa.Column('status', sa.String(), nullable=False, server_default='active'),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('consumed_shipment_id', sa.Integer(), sa.ForeignKey('shipments.id'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )
    op.create_index('ix_rate_quotes_quote_ref', 'rate_quotes', ['quote_ref'], unique=True)
