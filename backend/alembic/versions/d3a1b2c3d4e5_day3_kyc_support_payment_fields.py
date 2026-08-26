"""day3_kyc_support_payment_fields

Revision ID: d3a1b2c3d4e5
Revises: b2f10d6a9250
Create Date: 2026-08-26

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd3a1b2c3d4e5'
down_revision: Union[str, None] = 'b2f10d6a9250'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # --- Shipment: add new columns ---
    op.add_column('shipments', sa.Column('description', sa.String(), nullable=True))
    op.add_column('shipments', sa.Column('special_instructions', sa.Text(), nullable=True))
    op.add_column('shipments', sa.Column('insurance', sa.Boolean(), nullable=True, server_default='false'))
    op.add_column('shipments', sa.Column('insurance_value', sa.Float(), nullable=True))
    op.add_column('shipments', sa.Column('payment_status', sa.String(), nullable=True, server_default='pending'))
    op.add_column('shipments', sa.Column('payment_id', sa.String(), nullable=True))
    op.add_column('shipments', sa.Column('razorpay_order_id', sa.String(), nullable=True))

    # --- KYC Documents table ---
    op.create_table(
        'kyc_documents',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('doc_type', sa.String(), nullable=False),
        sa.Column('file_url', sa.String(), nullable=False),
        sa.Column('file_name', sa.String(), nullable=True),
        sa.Column('status', sa.String(), nullable=True, server_default='pending'),
        sa.Column('rejection_reason', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
    )
    op.create_index('ix_kyc_documents_id', 'kyc_documents', ['id'])

    # --- Support Tickets table ---
    op.create_table(
        'support_tickets',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ticket_number', sa.String(), unique=True, nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id'), nullable=True),
        sa.Column('subject', sa.String(), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('status', sa.String(), nullable=True, server_default='open'),
        sa.Column('priority', sa.String(), nullable=True, server_default='normal'),
        sa.Column('category', sa.String(), nullable=True, server_default='general'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
    )
    op.create_index('ix_support_tickets_id', 'support_tickets', ['id'])
    op.create_index('ix_support_tickets_ticket_number', 'support_tickets', ['ticket_number'])

    # --- Support Ticket Replies table ---
    op.create_table(
        'support_ticket_replies',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('ticket_id', sa.Integer(), sa.ForeignKey('support_tickets.id'), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('is_staff_reply', sa.Integer(), nullable=True, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )
    op.create_index('ix_support_ticket_replies_id', 'support_ticket_replies', ['id'])


def downgrade() -> None:
    op.drop_index('ix_support_ticket_replies_id', 'support_ticket_replies')
    op.drop_table('support_ticket_replies')
    op.drop_index('ix_support_tickets_ticket_number', 'support_tickets')
    op.drop_index('ix_support_tickets_id', 'support_tickets')
    op.drop_table('support_tickets')
    op.drop_index('ix_kyc_documents_id', 'kyc_documents')
    op.drop_table('kyc_documents')
    op.drop_column('shipments', 'razorpay_order_id')
    op.drop_column('shipments', 'payment_id')
    op.drop_column('shipments', 'payment_status')
    op.drop_column('shipments', 'insurance_value')
    op.drop_column('shipments', 'insurance')
    op.drop_column('shipments', 'special_instructions')
    op.drop_column('shipments', 'description')
