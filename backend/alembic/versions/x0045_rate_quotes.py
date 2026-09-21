"""Rate lock: persisted quote a booking can be priced from

Revision ID: x0045_rate_quotes
Revises: x0048_sender_addr_pending
Create Date: 2026-09-20 00:00:00.000000

Stores the exact price the customer was shown and committed to, plus a
fingerprint of the pricing inputs that produced it, so Rate -> Booking ->
Payment -> Shipment all carry one number instead of re-pricing three times.
"""
import sqlalchemy as sa
from alembic import op


revision = 'x0045_rate_quotes'
down_revision = 'x0048_sender_addr_pending'
branch_labels = None
depends_on = None


def upgrade() -> None:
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
    op.create_index('ix_rate_quotes_tenant_id', 'rate_quotes', ['tenant_id'])
    op.create_index('ix_rate_quotes_customer_id', 'rate_quotes', ['customer_id'])
    op.create_index('ix_rate_quotes_inputs_hash', 'rate_quotes', ['inputs_hash'])
    op.create_index('ix_rate_quotes_status', 'rate_quotes', ['status'])
    op.create_index('ix_rate_quotes_expires_at', 'rate_quotes', ['expires_at'])
    op.create_index('ix_rate_quotes_created_at', 'rate_quotes', ['created_at'])
    op.create_index('ix_rate_quotes_ref_status', 'rate_quotes', ['quote_ref', 'status'])


def downgrade() -> None:
    for name in (
        'ix_rate_quotes_ref_status', 'ix_rate_quotes_created_at', 'ix_rate_quotes_expires_at',
        'ix_rate_quotes_status', 'ix_rate_quotes_inputs_hash', 'ix_rate_quotes_customer_id',
        'ix_rate_quotes_tenant_id', 'ix_rate_quotes_quote_ref',
    ):
        op.drop_index(name, table_name='rate_quotes')
    op.drop_table('rate_quotes')
