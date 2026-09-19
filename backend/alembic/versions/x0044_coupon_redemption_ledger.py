"""Coupon redemption ledger + per-customer usage cap

Revision ID: x0044_coupon_redemptions
Revises: x0043_chat_read_pointers
Create Date: 2026-09-19 00:00:00.000000

Adds coupons.max_uses_per_user and a coupon_redemptions ledger (one row per use,
unique per (coupon_id, shipment_id)). This makes coupon usage auditable, enforces
a per-customer cap, and lets a cancelled booking release its coupon use.
"""
import sqlalchemy as sa
from alembic import op


revision = 'x0044_coupon_redemptions'
down_revision = 'x0043_chat_read_pointers'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('coupons', sa.Column('max_uses_per_user', sa.Integer(), nullable=True))
    op.create_table(
        'coupon_redemptions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('coupon_id', sa.Integer(), sa.ForeignKey('coupons.id'), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
        sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id'), nullable=True),
        sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id'), nullable=True),
        sa.Column('discount_amount', sa.Float(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.UniqueConstraint('coupon_id', 'shipment_id', name='uq_coupon_redemption_shipment'),
    )
    op.create_index('ix_coupon_redemptions_coupon_id', 'coupon_redemptions', ['coupon_id'])
    op.create_index('ix_coupon_redemptions_user_id', 'coupon_redemptions', ['user_id'])
    op.create_index('ix_coupon_redemptions_shipment_id', 'coupon_redemptions', ['shipment_id'])
    op.create_index('ix_coupon_redemptions_tenant_id', 'coupon_redemptions', ['tenant_id'])


def downgrade() -> None:
    op.drop_index('ix_coupon_redemptions_tenant_id', table_name='coupon_redemptions')
    op.drop_index('ix_coupon_redemptions_shipment_id', table_name='coupon_redemptions')
    op.drop_index('ix_coupon_redemptions_user_id', table_name='coupon_redemptions')
    op.drop_index('ix_coupon_redemptions_coupon_id', table_name='coupon_redemptions')
    op.drop_table('coupon_redemptions')
    op.drop_column('coupons', 'max_uses_per_user')
