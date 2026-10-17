"""Per-participant read pointers on support_conversations

Revision ID: x0043_chat_read_pointers
Revises: x0042_coupon_tenant_uniq
Create Date: 2026-09-19 00:00:00.000000

Adds customer_last_read_at / staff_last_read_at so the customer's and staff's
unread counts are tracked separately, instead of a single message-level read_at
that whichever party opened first would clear for everyone.
"""
import sqlalchemy as sa
from alembic import op


revision = 'x0043_chat_read_pointers'
down_revision = 'x0042_coupon_tenant_uniq'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table('support_conversations'):
        cols = {c['name'] for c in insp.get_columns('support_conversations')}
        if 'customer_last_read_at' not in cols:
            op.add_column('support_conversations', sa.Column('customer_last_read_at', sa.DateTime(), nullable=True))
        if 'staff_last_read_at' not in cols:
            op.add_column('support_conversations', sa.Column('staff_last_read_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table('support_conversations'):
        cols = {c['name'] for c in insp.get_columns('support_conversations')}
        if 'staff_last_read_at' in cols:
            op.drop_column('support_conversations', 'staff_last_read_at')
        if 'customer_last_read_at' in cols:
            op.drop_column('support_conversations', 'customer_last_read_at')
