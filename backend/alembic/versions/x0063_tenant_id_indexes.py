"""Add missing tenant_id indexes for performance and multi-tenant isolation

Revision ID: x0063_tenant_id_indexes
Revises: x0062_address_locking
Create Date: 2026-10-14 15:05:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0063_tenant_id_indexes'
down_revision = 'x0062_address_locking'
branch_labels = None
depends_on = None


INDEXES_TO_CREATE = [
    ('ix_shipments_tenant_id', 'shipments', ['tenant_id']),
    ('ix_shipments_tenant_status_created', 'shipments', ['tenant_id', 'status', 'created_at']),
    ('ix_users_tenant_id', 'users', ['tenant_id']),
    ('ix_support_tickets_tenant_id', 'support_tickets', ['tenant_id']),
    ('ix_audit_logs_tenant_id', 'audit_logs', ['tenant_id']),
    ('ix_crm_leads_tenant_id', 'crm_leads', ['tenant_id']),
    ('ix_crm_activities_tenant_id', 'crm_activities', ['tenant_id']),
    ('ix_crm_followups_tenant_id', 'crm_followups', ['tenant_id']),
    ('ix_crm_quotations_tenant_id', 'crm_quotations', ['tenant_id']),
    ('ix_crm_tasks_tenant_id', 'crm_tasks', ['tenant_id']),
    ('ix_tenant_features_tenant_id', 'tenant_features', ['tenant_id']),
    ('ix_tenant_subscriptions_tenant_id', 'tenant_subscriptions', ['tenant_id']),
]


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = set(inspector.get_table_names())

    for idx_name, table_name, cols in INDEXES_TO_CREATE:
        if table_name in existing_tables:
            existing_indexes = {idx['name'] for idx in inspector.get_indexes(table_name)}
            if idx_name not in existing_indexes:
                op.create_index(idx_name, table_name, cols)


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = set(inspector.get_table_names())

    for idx_name, table_name, _ in reversed(INDEXES_TO_CREATE):
        if table_name in existing_tables:
            existing_indexes = {idx['name'] for idx in inspector.get_indexes(table_name)}
            if idx_name in existing_indexes:
                op.drop_index(idx_name, table_name=table_name)
