"""rider_kyc_devices_consent

Revision ID: v0032fba0f70
Revises: u0031fba0f69
Create Date: 2026-09-06 15:35:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = 'v0032fba0f70'
down_revision = 'e8a00c5a8a8b'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Add rider columns to users
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('hub_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('vehicle_type', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('vehicle_number', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('licence_number', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('emergency_contact_name', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('emergency_contact_phone', sa.String(), nullable=True))

    # 2. Add columns to kyc_documents
    with op.batch_alter_table('kyc_documents', schema=None) as batch_op:
        batch_op.add_column(sa.Column('expires_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('is_superseded', sa.Boolean(), server_default='0', nullable=True))

    # 3. Create rider_applications table
    op.create_table(
        'rider_applications',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('full_name', sa.String(), nullable=False),
        sa.Column('email', sa.String(), nullable=False),
        sa.Column('phone', sa.String(), nullable=False),
        sa.Column('city', sa.String(), nullable=True),
        sa.Column('hub_id', sa.Integer(), nullable=True),
        sa.Column('vehicle_type', sa.String(), nullable=True),
        sa.Column('vehicle_number', sa.String(), nullable=True),
        sa.Column('licence_number', sa.String(), nullable=True),
        sa.Column('emergency_contact_name', sa.String(), nullable=True),
        sa.Column('emergency_contact_phone', sa.String(), nullable=True),
        sa.Column('status', sa.String(), server_default='pending', nullable=True),
        sa.Column('reviewed_by_id', sa.Integer(), nullable=True),
        sa.Column('reviewed_at', sa.DateTime(), nullable=True),
        sa.Column('rejection_reason', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.ForeignKeyConstraint(['reviewed_by_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_rider_applications_id'), 'rider_applications', ['id'], unique=False)

    # 4. Create device_tokens table
    op.create_table(
        'device_tokens',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('device_token', sa.String(), nullable=False),
        sa.Column('platform', sa.String(), server_default='android', nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default='1', nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_device_tokens_id'), 'device_tokens', ['id'], unique=False)
    op.create_index(op.f('ix_device_tokens_device_token'), 'device_tokens', ['device_token'], unique=True)

    # 5. Create user_policy_consents table
    op.create_table(
        'user_policy_consents',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('document_type', sa.String(), nullable=False),
        sa.Column('version', sa.String(), nullable=False),
        sa.Column('ip_address', sa.String(), nullable=True),
        sa.Column('user_agent', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_user_policy_consents_id'), 'user_policy_consents', ['id'], unique=False)


def downgrade():
    op.drop_table('user_policy_consents')
    op.drop_table('device_tokens')
    op.drop_table('rider_applications')
    with op.batch_alter_table('kyc_documents', schema=None) as batch_op:
        batch_op.drop_column('is_superseded')
        batch_op.drop_column('expires_at')
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('emergency_contact_phone')
        batch_op.drop_column('emergency_contact_name')
        batch_op.drop_column('licence_number')
        batch_op.drop_column('vehicle_number')
        batch_op.drop_column('vehicle_type')
        batch_op.drop_column('hub_id')
