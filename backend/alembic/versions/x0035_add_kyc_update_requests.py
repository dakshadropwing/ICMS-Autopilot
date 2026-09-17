"""Add kyc_update_requests table

Revision ID: x0035_kyc_updates
Revises: x0034merge0001
Create Date: 2026-09-11 17:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'x0035_kyc_updates'
down_revision = 'x0034merge0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'kyc_update_requests',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('existing_doc_id', sa.Integer(), nullable=True),
        sa.Column('doc_type', sa.String(), nullable=False),
        sa.Column('reason', sa.String(), nullable=False),
        sa.Column('file_url', sa.String(), nullable=False),
        sa.Column('file_name', sa.String(), nullable=True),
        sa.Column('storage_path', sa.String(), nullable=True),
        sa.Column('mime_type', sa.String(), nullable=True),
        sa.Column('size_bytes', sa.Integer(), nullable=True),
        sa.Column('checksum', sa.String(), nullable=True),
        sa.Column('status', sa.String(), nullable=False, server_default='pending'),
        sa.Column('rejection_reason', sa.String(), nullable=True),
        sa.Column('reviewed_by_id', sa.Integer(), nullable=True),
        sa.Column('reviewed_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['existing_doc_id'], ['kyc_documents.id'], ),
        sa.ForeignKeyConstraint(['reviewed_by_id'], ['users.id'], ),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_kyc_update_requests_id'), 'kyc_update_requests', ['id'], unique=False)
    op.create_index(op.f('ix_kyc_update_requests_user_id'), 'kyc_update_requests', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_kyc_update_requests_user_id'), table_name='kyc_update_requests')
    op.drop_index(op.f('ix_kyc_update_requests_id'), table_name='kyc_update_requests')
    op.drop_table('kyc_update_requests')
