"""multi_tenant_and_crm

Revision ID: f0017fba0f55
Revises: e9017fba0f54
Create Date: 2026-08-29 07:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'f0017fba0f55'
down_revision: Union[str, Sequence[str], None] = 'e9017fba0f54'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Plans
    op.create_table(
        'plans',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('code', sa.String(), nullable=False, unique=True),
        sa.Column('price_monthly', sa.Float(), nullable=False, server_default='0'),
        sa.Column('price_annual', sa.Float(), nullable=False, server_default='0'),
        sa.Column('max_users', sa.Integer(), nullable=False, server_default='10'),
        sa.Column('max_shipments_per_month', sa.Integer(), nullable=False, server_default='500'),
        sa.Column('max_customers', sa.Integer(), nullable=False, server_default='1000'),
        sa.Column('features', sa.Text(), nullable=False, server_default='{}'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )

    # 2. Tenants
    op.create_table(
        'tenants',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('company_name', sa.String(), nullable=False),
        sa.Column('slug', sa.String(), nullable=False, unique=True),
        sa.Column('legal_name', sa.String(), nullable=True),
        sa.Column('email', sa.String(), nullable=True),
        sa.Column('phone', sa.String(), nullable=True),
        sa.Column('address', sa.String(), nullable=True),
        sa.Column('city', sa.String(), nullable=True),
        sa.Column('state', sa.String(), nullable=True),
        sa.Column('country', sa.String(), nullable=False, server_default='India'),
        sa.Column('gst_number', sa.String(), nullable=True),
        sa.Column('logo_url', sa.String(), nullable=True),
        sa.Column('status', sa.String(), nullable=False, server_default='active'),
        sa.Column('plan_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('activation_date', sa.DateTime(), nullable=True),
        sa.Column('subscription_ends_at', sa.DateTime(), nullable=True),
        sa.Column('last_payment_date', sa.DateTime(), nullable=True),
        sa.Column('grace_period_days', sa.Integer(), nullable=False, server_default='3'),
        sa.Column('reminder_sent_at', sa.DateTime(), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.ForeignKeyConstraint(['plan_id'], ['plans.id']),
    )
    op.create_index(op.f('ix_tenants_slug'), 'tenants', ['slug'], unique=True)
    op.create_index(op.f('ix_tenants_status'), 'tenants', ['status'], unique=False)

    # 3. Tenant Features & Subscriptions & Integrations & Master Data
    op.create_table(
        'tenant_subscriptions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False),
        sa.Column('plan_id', sa.Integer(), nullable=False),
        sa.Column('billing_cycle', sa.String(), nullable=False, server_default='monthly'),
        sa.Column('duration_months', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('amount', sa.Float(), nullable=False, server_default='0'),
        sa.Column('currency', sa.String(), nullable=False, server_default='INR'),
        sa.Column('status', sa.String(), nullable=False, server_default='active'),
        sa.Column('start_date', sa.DateTime(), nullable=True),
        sa.Column('renewal_date', sa.DateTime(), nullable=True),
        sa.Column('cancelled_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
        sa.ForeignKeyConstraint(['plan_id'], ['plans.id']),
    )

    op.create_table(
        'tenant_features',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False),
        sa.Column('feature_key', sa.String(), nullable=False),
        sa.Column('is_enabled', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('config', sa.Text(), nullable=False, server_default='{}'),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
    )

    op.create_table(
        'global_integrations',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('provider_code', sa.String(), nullable=False, unique=True),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('category', sa.String(), nullable=False),
        sa.Column('is_enabled', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('environment', sa.String(), nullable=False, server_default='sandbox'),
        sa.Column('credentials_json', sa.Text(), nullable=False, server_default='{}'),
        sa.Column('supported_services', sa.Text(), nullable=False, server_default='*'),
        sa.Column('supported_countries', sa.Text(), nullable=False, server_default='*'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
    )

    op.create_table(
        'global_master_data',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('category', sa.String(), nullable=False),
        sa.Column('code', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('parent_code', sa.String(), nullable=True),
        sa.Column('metadata_json', sa.Text(), nullable=False, server_default='{}'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
    )

    # 4. Add tenant_id to users, shipments, support_tickets, audit_logs
    with op.batch_alter_table('users') as batch:
        batch.add_column(sa.Column('tenant_id', sa.Integer(), nullable=True, server_default='1'))
        batch.create_foreign_key('fk_users_tenant', 'tenants', ['tenant_id'], ['id'])

    with op.batch_alter_table('shipments') as batch:
        batch.add_column(sa.Column('tenant_id', sa.Integer(), nullable=True, server_default='1'))
        batch.create_foreign_key('fk_shipments_tenant', 'tenants', ['tenant_id'], ['id'])

    with op.batch_alter_table('support_tickets') as batch:
        batch.add_column(sa.Column('tenant_id', sa.Integer(), nullable=True, server_default='1'))
        batch.create_foreign_key('fk_support_tenant', 'tenants', ['tenant_id'], ['id'])

    with op.batch_alter_table('audit_logs') as batch:
        batch.add_column(sa.Column('tenant_id', sa.Integer(), nullable=True, server_default='1'))
        batch.create_foreign_key('fk_audit_tenant', 'tenants', ['tenant_id'], ['id'])

    # 5. CRM Tables
    op.create_table(
        'crm_leads',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('full_name', sa.String(), nullable=False),
        sa.Column('phone', sa.String(), nullable=False),
        sa.Column('alternate_phone', sa.String(), nullable=True),
        sa.Column('email', sa.String(), nullable=True),
        sa.Column('company_name', sa.String(), nullable=True),
        sa.Column('address', sa.String(), nullable=True),
        sa.Column('city', sa.String(), nullable=True),
        sa.Column('state', sa.String(), nullable=True),
        sa.Column('country', sa.String(), nullable=False, server_default='India'),
        sa.Column('customer_type', sa.String(), nullable=False, server_default='individual'),
        sa.Column('business_type', sa.String(), nullable=True),
        sa.Column('shipment_category', sa.String(), nullable=False, server_default='Document & Parcels'),
        sa.Column('expected_shipment_volume', sa.Float(), nullable=False, server_default='1.0'),
        sa.Column('expected_monthly_shipments', sa.Integer(), nullable=False, server_default='5'),
        sa.Column('preferred_destination_countries', sa.String(), nullable=True),
        sa.Column('preferred_service', sa.String(), nullable=False, server_default='Standard Express'),
        sa.Column('estimated_monthly_value', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('source', sa.String(), nullable=False, server_default='Website'),
        sa.Column('assigned_user_id', sa.Integer(), nullable=True),
        sa.Column('pipeline_stage', sa.String(), nullable=False, server_default='New'),
        sa.Column('status', sa.String(), nullable=False, server_default='open'),
        sa.Column('priority', sa.String(), nullable=False, server_default='medium'),
        sa.Column('lead_score', sa.Integer(), nullable=False, server_default='10'),
        sa.Column('score_category', sa.String(), nullable=False, server_default='Warm'),
        sa.Column('expected_conversion_date', sa.DateTime(), nullable=True),
        sa.Column('last_contacted_at', sa.DateTime(), nullable=True),
        sa.Column('next_follow_up_at', sa.DateTime(), nullable=True),
        sa.Column('tags', sa.String(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('lost_reason', sa.String(), nullable=True),
        sa.Column('converted_customer_id', sa.Integer(), nullable=True),
        sa.Column('converted_at', sa.DateTime(), nullable=True),
        sa.Column('converted_by_id', sa.Integer(), nullable=True),
        sa.Column('created_by_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
        sa.ForeignKeyConstraint(['assigned_user_id'], ['users.id']),
        sa.ForeignKeyConstraint(['converted_customer_id'], ['users.id']),
    )

    op.create_table(
        'crm_followups',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('lead_id', sa.Integer(), nullable=True),
        sa.Column('customer_id', sa.Integer(), nullable=True),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('type', sa.String(), nullable=False, server_default='Call'),
        sa.Column('assigned_user_id', sa.Integer(), nullable=True),
        sa.Column('due_date', sa.DateTime(), nullable=False),
        sa.Column('due_time', sa.String(), nullable=True),
        sa.Column('priority', sa.String(), nullable=False, server_default='medium'),
        sa.Column('status', sa.String(), nullable=False, server_default='pending'),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('outcome', sa.Text(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
        sa.ForeignKeyConstraint(['lead_id'], ['crm_leads.id']),
        sa.ForeignKeyConstraint(['customer_id'], ['users.id']),
    )

    op.create_table(
        'crm_tasks',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('lead_id', sa.Integer(), nullable=True),
        sa.Column('customer_id', sa.Integer(), nullable=True),
        sa.Column('title', sa.String(), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('assigned_user_id', sa.Integer(), nullable=True),
        sa.Column('created_by_id', sa.Integer(), nullable=True),
        sa.Column('priority', sa.String(), nullable=False, server_default='medium'),
        sa.Column('due_date', sa.DateTime(), nullable=True),
        sa.Column('status', sa.String(), nullable=False, server_default='pending'),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
        sa.ForeignKeyConstraint(['lead_id'], ['crm_leads.id']),
    )

    op.create_table(
        'crm_activities',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('lead_id', sa.Integer(), nullable=True),
        sa.Column('customer_id', sa.Integer(), nullable=True),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('activity_type', sa.String(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=False),
        sa.Column('outcome', sa.String(), nullable=True),
        sa.Column('next_action', sa.String(), nullable=True),
        sa.Column('channel', sa.String(), nullable=False, server_default='Manual'),
        sa.Column('direction', sa.String(), nullable=False, server_default='Outbound'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
        sa.ForeignKeyConstraint(['lead_id'], ['crm_leads.id']),
    )

    op.create_table(
        'crm_quotations',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tenant_id', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('quote_number', sa.String(), nullable=False, unique=True),
        sa.Column('lead_id', sa.Integer(), nullable=True),
        sa.Column('customer_id', sa.Integer(), nullable=True),
        sa.Column('origin_country', sa.String(), nullable=False, server_default='India'),
        sa.Column('destination_country', sa.String(), nullable=False),
        sa.Column('actual_weight', sa.Float(), nullable=False),
        sa.Column('length', sa.Float(), nullable=False, server_default='10.0'),
        sa.Column('width', sa.Float(), nullable=False, server_default='10.0'),
        sa.Column('height', sa.Float(), nullable=False, server_default='10.0'),
        sa.Column('chargeable_weight', sa.Float(), nullable=False),
        sa.Column('category', sa.String(), nullable=False),
        sa.Column('courier_name', sa.String(), nullable=True),
        sa.Column('service_name', sa.String(), nullable=False),
        sa.Column('estimated_days', sa.String(), nullable=False, server_default='3-5 Days'),
        sa.Column('base_rate', sa.Float(), nullable=False),
        sa.Column('fuel_surcharge', sa.Float(), nullable=False, server_default='0'),
        sa.Column('gst_amount', sa.Float(), nullable=False, server_default='0'),
        sa.Column('insurance_amount', sa.Float(), nullable=False, server_default='0'),
        sa.Column('discount_amount', sa.Float(), nullable=False, server_default='0'),
        sa.Column('final_total', sa.Float(), nullable=False),
        sa.Column('currency', sa.String(), nullable=False, server_default='INR'),
        sa.Column('status', sa.String(), nullable=False, server_default='sent'),
        sa.Column('valid_until', sa.DateTime(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('converted_shipment_id', sa.Integer(), nullable=True),
        sa.Column('created_by_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id']),
        sa.ForeignKeyConstraint(['lead_id'], ['crm_leads.id']),
        sa.ForeignKeyConstraint(['customer_id'], ['users.id']),
    )


def downgrade() -> None:
    op.drop_table('crm_quotations')
    op.drop_table('crm_activities')
    op.drop_table('crm_tasks')
    op.drop_table('crm_followups')
    op.drop_table('crm_leads')
    op.drop_table('global_master_data')
    op.drop_table('global_integrations')
    op.drop_table('tenant_features')
    op.drop_table('tenant_subscriptions')
    op.drop_table('tenants')
    op.drop_table('plans')
