"""carrier tracking automation and telemetry

Revision ID: i0019fba0f57
Revises: h0018fba0f56
Create Date: 2026-08-30 22:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'i0019fba0f57'
down_revision: Union[str, None] = 'h0018fba0f56'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    existing_cols = {c['name'] for c in insp.get_columns('carrier_shipments')}

    cols_to_add = [
        ('carrier_raw_status', sa.Column('carrier_raw_status', sa.String(length=200), nullable=True)),
        ('carrier_event_code', sa.Column('carrier_event_code', sa.String(length=50), nullable=True)),
        ('last_sync_at', sa.Column('last_sync_at', sa.DateTime(), nullable=True)),
        ('last_successful_sync_at', sa.Column('last_successful_sync_at', sa.DateTime(), nullable=True)),
        ('last_sync_status', sa.Column('last_sync_status', sa.String(length=50), server_default='PENDING', nullable=True)),
        ('last_sync_error', sa.Column('last_sync_error', sa.Text(), nullable=True)),
        ('consecutive_failures', sa.Column('consecutive_failures', sa.Integer(), server_default='0', nullable=True)),
        ('next_sync_at', sa.Column('next_sync_at', sa.DateTime(), nullable=True)),
        ('is_terminal', sa.Column('is_terminal', sa.Boolean(), server_default=sa.text('false'), nullable=True)),
    ]

    for col_name, col in cols_to_add:
        if col_name not in existing_cols:
            op.add_column('carrier_shipments', col)

    existing_indices = {i['name'] for i in insp.get_indexes('carrier_shipments')}
    if 'ix_carrier_shipments_is_terminal' not in existing_indices:
        op.create_index('ix_carrier_shipments_is_terminal', 'carrier_shipments', ['is_terminal'])

    # Tracking Events external_event_id
    tracking_cols = {c['name'] for c in insp.get_columns('tracking_events')}
    if 'external_event_id' not in tracking_cols:
        op.add_column('tracking_events', sa.Column('external_event_id', sa.String(), nullable=True))
    tracking_indices = {i['name'] for i in insp.get_indexes('tracking_events')}
    if 'ix_tracking_events_external_event_id' not in tracking_indices:
        op.create_index('ix_tracking_events_external_event_id', 'tracking_events', ['external_event_id'])


def downgrade() -> None:
    pass
