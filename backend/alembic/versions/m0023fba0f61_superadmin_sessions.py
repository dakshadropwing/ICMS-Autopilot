"""Add superadmin_sessions table

Revision ID: m0023fba0f61
Revises: l0022fba0f60
Create Date: 2026-09-03 10:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'm0023fba0f61'
down_revision: Union[str, None] = 'l0022fba0f60'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'superadmin_sessions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('user_email', sa.String(), nullable=False),
        sa.Column('ip_address', sa.String(), nullable=True),
        sa.Column('user_agent', sa.Text(), nullable=True),
        sa.Column('token_jti', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('last_activity_at', sa.DateTime(), nullable=True),
        sa.Column('is_revoked', sa.Boolean(), nullable=True),
        sa.Column('revoked_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_superadmin_sessions_id'), 'superadmin_sessions', ['id'], unique=False)
    op.create_index(op.f('ix_superadmin_sessions_user_id'), 'superadmin_sessions', ['user_id'], unique=False)
    op.create_index(op.f('ix_superadmin_sessions_is_revoked'), 'superadmin_sessions', ['is_revoked'], unique=False)
    op.create_index(op.f('ix_superadmin_sessions_created_at'), 'superadmin_sessions', ['created_at'], unique=False)
    op.create_index(op.f('ix_superadmin_sessions_token_jti'), 'superadmin_sessions', ['token_jti'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_superadmin_sessions_token_jti'), table_name='superadmin_sessions')
    op.drop_index(op.f('ix_superadmin_sessions_created_at'), table_name='superadmin_sessions')
    op.drop_index(op.f('ix_superadmin_sessions_is_revoked'), table_name='superadmin_sessions')
    op.drop_index(op.f('ix_superadmin_sessions_user_id'), table_name='superadmin_sessions')
    op.drop_index(op.f('ix_superadmin_sessions_id'), table_name='superadmin_sessions')
    op.drop_table('superadmin_sessions')
