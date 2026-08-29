"""idempotency_and_rider_assignment

Revision ID: e9017fba0f54
Revises: c8017fba0f53
Create Date: 2026-08-29 04:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'e9017fba0f54'
down_revision: Union[str, Sequence[str], None] = 'c8017fba0f53'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'idempotency_records',
        sa.Column('key', sa.String(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('endpoint', sa.String(), nullable=False),
        sa.Column('request_hash', sa.String(), nullable=False),
        sa.Column('response_status', sa.Integer(), nullable=False),
        sa.Column('response_body', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('key')
    )
    op.create_index(op.f('ix_idempotency_records_key'), 'idempotency_records', ['key'], unique=False)
    op.create_index(op.f('ix_idempotency_records_user_id'), 'idempotency_records', ['user_id'], unique=False)
    op.create_index(op.f('ix_idempotency_records_created_at'), 'idempotency_records', ['created_at'], unique=False)

    op.add_column('shipments', sa.Column('assigned_rider_id', sa.Integer(), nullable=True))
    op.add_column('shipments', sa.Column('assigned_at', sa.DateTime(), nullable=True))
    op.add_column('shipments', sa.Column('delivery_otp_hash', sa.String(), nullable=True))
    op.add_column('shipments', sa.Column('delivery_otp_expires_at', sa.DateTime(), nullable=True))
    op.add_column('shipments', sa.Column('delivery_otp_attempts', sa.Integer(), server_default='0', nullable=True))
    op.create_index(op.f('ix_shipments_assigned_rider_id'), 'shipments', ['assigned_rider_id'], unique=False)

    with op.batch_alter_table('shipments') as batch:
        batch.create_foreign_key('fk_shipments_assigned_rider', 'users', ['assigned_rider_id'], ['id'])


def downgrade() -> None:
    with op.batch_alter_table('shipments') as batch:
        batch.drop_constraint('fk_shipments_assigned_rider', type_='foreignkey')
    op.drop_index(op.f('ix_shipments_assigned_rider_id'), table_name='shipments')
    op.drop_column('shipments', 'delivery_otp_attempts')
    op.drop_column('shipments', 'delivery_otp_expires_at')
    op.drop_column('shipments', 'delivery_otp_hash')
    op.drop_column('shipments', 'assigned_at')
    op.drop_column('shipments', 'assigned_rider_id')

    op.drop_index(op.f('ix_idempotency_records_created_at'), table_name='idempotency_records')
    op.drop_index(op.f('ix_idempotency_records_user_id'), table_name='idempotency_records')
    op.drop_index(op.f('ix_idempotency_records_key'), table_name='idempotency_records')
    op.drop_table('idempotency_records')
