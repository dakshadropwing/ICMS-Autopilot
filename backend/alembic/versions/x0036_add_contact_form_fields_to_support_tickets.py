"""Add contact form fields to support_tickets

Revision ID: x0036_support_fields
Revises: x0035_kyc_updates
Create Date: 2026-09-11 17:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'x0036_support_fields'
down_revision = 'x0035_kyc_updates'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column('support_tickets', 'user_id', nullable=True)
    # add columns if not exists
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = [c['name'] for c in insp.get_columns('support_tickets')]
    if 'guest_name' not in cols:
        op.add_column('support_tickets', sa.Column('guest_name', sa.String(), nullable=True))
    if 'guest_email' not in cols:
        op.add_column('support_tickets', sa.Column('guest_email', sa.String(), nullable=True))
    if 'guest_phone' not in cols:
        op.add_column('support_tickets', sa.Column('guest_phone', sa.String(), nullable=True))
    if 'source' not in cols:
        op.add_column('support_tickets', sa.Column('source', sa.String(), nullable=True, server_default='contact_form'))


def downgrade() -> None:
    op.drop_column('support_tickets', 'source')
    op.drop_column('support_tickets', 'guest_phone')
    op.drop_column('support_tickets', 'guest_email')
    op.drop_column('support_tickets', 'guest_name')
