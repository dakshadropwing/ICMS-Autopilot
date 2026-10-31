"""saas billing invoices and subscriptions

Revision ID: y0075_saas_billing_invoices
Revises: y0074_postgresql_row_level_security
Create Date: 2026-11-01 01:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'y0075_saas_billing_invoices'
down_revision = 'y0074_postgresql_row_level_security'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Create billing_invoices table
    op.create_table(
        'billing_invoices',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id'), nullable=False, index=True),
        sa.Column('subscription_id', sa.Integer(), sa.ForeignKey('tenant_subscriptions.id'), nullable=True, index=True),
        sa.Column('invoice_number', sa.String(), unique=True, nullable=False, index=True),
        sa.Column('invoice_date', sa.Date(), nullable=False),
        sa.Column('period_start', sa.DateTime(), nullable=True),
        sa.Column('period_end', sa.DateTime(), nullable=True),
        sa.Column('subtotal', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('tax_rate', sa.Float(), nullable=False, server_default='18.0'),
        sa.Column('cgst_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('sgst_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('igst_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('total_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('currency', sa.String(), nullable=False, server_default='INR'),
        sa.Column('status', sa.String(), nullable=False, server_default='paid'),
        sa.Column('gateway', sa.String(), nullable=False, server_default='razorpay'),
        sa.Column('gateway_payment_id', sa.String(), nullable=True),
        sa.Column('gateway_subscription_id', sa.String(), nullable=True),
        sa.Column('hsn_sac_code', sa.String(), nullable=False, server_default='998313'),
        sa.Column('company_name', sa.String(), nullable=True),
        sa.Column('company_gstin', sa.String(), nullable=True),
        sa.Column('billing_address', sa.Text(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
    )
    op.create_index('ix_billing_invoices_tenant_status', 'billing_invoices', ['tenant_id', 'status'])

    # 2. Add gateway fields to tenant_subscriptions
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = [c['name'] for c in insp.get_columns('tenant_subscriptions')]

    if 'gateway' not in cols:
        op.add_column('tenant_subscriptions', sa.Column('gateway', sa.String(), nullable=True, server_default='razorpay'))
    if 'gateway_subscription_id' not in cols:
        op.add_column('tenant_subscriptions', sa.Column('gateway_subscription_id', sa.String(), nullable=True))
        op.create_index('ix_tenant_subscriptions_gateway_sub_id', 'tenant_subscriptions', ['gateway_subscription_id'])
    if 'gateway_customer_id' not in cols:
        op.add_column('tenant_subscriptions', sa.Column('gateway_customer_id', sa.String(), nullable=True))
    if 'auto_renew' not in cols:
        op.add_column('tenant_subscriptions', sa.Column('auto_renew', sa.Boolean(), nullable=True, server_default='true'))
    if 'last_payment_id' not in cols:
        op.add_column('tenant_subscriptions', sa.Column('last_payment_id', sa.String(), nullable=True))

    # 3. If PostgreSQL, apply Row-Level Security policy
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TABLE billing_invoices ENABLE ROW LEVEL SECURITY;")
        op.execute("DROP POLICY IF EXISTS billing_invoices_tenant_isolation ON billing_invoices;")
        op.execute("""
            CREATE POLICY billing_invoices_tenant_isolation ON billing_invoices
            AS RESTRICTIVE
            USING (
                current_setting('app.is_superadmin', true) = 'true'
                OR current_setting('app.bypass_rls', true) = 'true'
                OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer
            )
            WITH CHECK (
                current_setting('app.is_superadmin', true) = 'true'
                OR current_setting('app.bypass_rls', true) = 'true'
                OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer
            );
        """)


def downgrade():
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP POLICY IF EXISTS billing_invoices_tenant_isolation ON billing_invoices;")
        op.execute("ALTER TABLE billing_invoices DISABLE ROW LEVEL SECURITY;")

    op.drop_table('billing_invoices')
