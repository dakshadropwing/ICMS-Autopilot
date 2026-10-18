"""Add claims, api_keys, and webhooks tables

Revision ID: x0064_claims_api_keys_webhooks
Revises: x0063_tenant_id_indexes
Create Date: 2026-10-14 16:30:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0064_claims_api_keys_webhooks'
down_revision = 'x0063_tenant_id_indexes'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = set(inspector.get_table_names())

    # 1. claims table
    if 'claims' not in tables:
        op.create_table(
            'claims',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id', ondelete='CASCADE'), nullable=False),
            sa.Column('claim_number', sa.String(length=32), unique=True, nullable=False),
            sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id', ondelete='CASCADE'), nullable=False),
            sa.Column('customer_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('claim_type', sa.String(length=32), nullable=False),
            sa.Column('status', sa.String(length=32), nullable=False, server_default='SUBMITTED'),
            sa.Column('amount_claimed', sa.Float(), nullable=False),
            sa.Column('amount_approved', sa.Float(), nullable=True),
            sa.Column('currency', sa.String(length=3), nullable=False, server_default='INR'),
            sa.Column('description', sa.Text(), nullable=False),
            sa.Column('evidence_urls', sa.JSON(), nullable=True),
            sa.Column('insurer_reference', sa.String(length=100), nullable=True),
            sa.Column('resolution_notes', sa.Text(), nullable=True),
            sa.Column('settlement_type', sa.String(length=32), nullable=True),
            sa.Column('refund_wallet_tx_id', sa.Integer(), sa.ForeignKey('wallet_transactions.id', ondelete='SET NULL'), nullable=True),
            sa.Column('adjudicated_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
            sa.Column('adjudicated_at', sa.DateTime(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index('ix_claims_tenant_id', 'claims', ['tenant_id'])
        op.create_index('ix_claims_tenant_status', 'claims', ['tenant_id', 'status'])
        op.create_index('ix_claims_claim_number', 'claims', ['claim_number'])
        op.create_index('ix_claims_shipment_id', 'claims', ['shipment_id'])
        op.create_index('ix_claims_customer_id', 'claims', ['customer_id'])
        op.create_index('ix_claims_status', 'claims', ['status'])
        op.create_index('ix_claims_claim_type', 'claims', ['claim_type'])

    # 2. api_keys table
    if 'api_keys' not in tables:
        op.create_table(
            'api_keys',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id', ondelete='CASCADE'), nullable=False),
            sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('name', sa.String(length=100), nullable=False),
            sa.Column('key_prefix', sa.String(length=16), nullable=False),
            sa.Column('hashed_key', sa.String(length=128), unique=True, nullable=False),
            sa.Column('scopes', sa.JSON(), nullable=False),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('last_used_at', sa.DateTime(), nullable=True),
            sa.Column('expires_at', sa.DateTime(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index('ix_api_keys_tenant_id', 'api_keys', ['tenant_id'])
        op.create_index('ix_api_keys_hashed_key', 'api_keys', ['hashed_key'])
        op.create_index('ix_api_keys_key_prefix', 'api_keys', ['key_prefix'])

    # 3. webhook_subscriptions table
    if 'webhook_subscriptions' not in tables:
        op.create_table(
            'webhook_subscriptions',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id', ondelete='CASCADE'), nullable=False),
            sa.Column('url', sa.String(length=500), nullable=False),
            sa.Column('secret', sa.String(length=128), nullable=False),
            sa.Column('description', sa.String(length=255), nullable=True),
            sa.Column('events', sa.JSON(), nullable=False),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('failure_count', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('last_delivery_at', sa.DateTime(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index('ix_webhook_subscriptions_tenant_id', 'webhook_subscriptions', ['tenant_id'])

    # 4. webhook_delivery_logs table
    if 'webhook_delivery_logs' not in tables:
        op.create_table(
            'webhook_delivery_logs',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id', ondelete='CASCADE'), nullable=False),
            sa.Column('subscription_id', sa.Integer(), sa.ForeignKey('webhook_subscriptions.id', ondelete='CASCADE'), nullable=False),
            sa.Column('event_type', sa.String(length=64), nullable=False),
            sa.Column('payload', sa.JSON(), nullable=False),
            sa.Column('response_status_code', sa.Integer(), nullable=True),
            sa.Column('response_body', sa.Text(), nullable=True),
            sa.Column('execution_duration_ms', sa.Integer(), nullable=True),
            sa.Column('status', sa.String(length=32), nullable=False, server_default='SUCCESS'),
            sa.Column('attempt_number', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('error_message', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index('ix_webhook_delivery_logs_tenant_id', 'webhook_delivery_logs', ['tenant_id'])
        op.create_index('ix_webhook_delivery_logs_sub_created', 'webhook_delivery_logs', ['subscription_id', 'created_at'])
        op.create_index('ix_webhook_delivery_logs_event_type', 'webhook_delivery_logs', ['event_type'])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = set(inspector.get_table_names())

    if 'webhook_delivery_logs' in tables:
        op.drop_table('webhook_delivery_logs')
    if 'webhook_subscriptions' in tables:
        op.drop_table('webhook_subscriptions')
    if 'api_keys' in tables:
        op.drop_table('api_keys')
    if 'claims' in tables:
        op.drop_table('claims')
