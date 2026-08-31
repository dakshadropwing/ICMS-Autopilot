"""pickup_otp_and_whatsapp_status

Revision ID: g0017fba0f56
Revises: f0017fba0f55
Create Date: 2026-08-30 20:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'g0017fba0f56'
down_revision: Union[str, Sequence[str], None] = 'f0017fba0f55'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add Pickup OTP columns
    op.add_column('shipments', sa.Column('pickup_otp_hash', sa.String(), nullable=True))
    op.add_column('shipments', sa.Column('pickup_otp_expires_at', sa.DateTime(), nullable=True))
    op.add_column('shipments', sa.Column('pickup_otp_attempts', sa.Integer(), nullable=True, server_default='0'))
    op.add_column('shipments', sa.Column('is_pickup_otp_verified', sa.Boolean(), nullable=True, server_default='0'))
    op.add_column('shipments', sa.Column('pickup_verified_at', sa.DateTime(), nullable=True))
    op.add_column('shipments', sa.Column('pickup_otp_resend_count', sa.Integer(), nullable=True, server_default='0'))
    op.add_column('shipments', sa.Column('pickup_otp_last_sent_at', sa.DateTime(), nullable=True))

    # Add Cash OTP resend columns
    op.add_column('shipments', sa.Column('cash_otp_resend_count', sa.Integer(), nullable=True, server_default='0'))
    op.add_column('shipments', sa.Column('cash_otp_last_sent_at', sa.DateTime(), nullable=True))

    # Add WhatsApp / Notification Tracking columns
    op.add_column('shipments', sa.Column('whatsapp_pickup_status', sa.String(), nullable=True, server_default='NOT_CONFIGURED'))
    op.add_column('shipments', sa.Column('whatsapp_pickup_msg_id', sa.String(), nullable=True))
    op.add_column('shipments', sa.Column('whatsapp_pickup_error', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('shipments', 'whatsapp_pickup_error')
    op.drop_column('shipments', 'whatsapp_pickup_msg_id')
    op.drop_column('shipments', 'whatsapp_pickup_status')
    op.drop_column('shipments', 'cash_otp_last_sent_at')
    op.drop_column('shipments', 'cash_otp_resend_count')
    op.drop_column('shipments', 'pickup_otp_last_sent_at')
    op.drop_column('shipments', 'pickup_otp_resend_count')
    op.drop_column('shipments', 'pickup_verified_at')
    op.drop_column('shipments', 'is_pickup_otp_verified')
    op.drop_column('shipments', 'pickup_otp_attempts')
    op.drop_column('shipments', 'pickup_otp_expires_at')
    op.drop_column('shipments', 'pickup_otp_hash')
