"""add customer_product_value column to shipments table

Revision ID: x0053_customer_product_value
Revises: x0052_invoices_table
Create Date: 2026-09-22 21:58:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'x0053_customer_product_value'
down_revision = 'x0052_invoices_table'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    # Check if column already exists before adding
    inspector = sa.inspect(conn)
    columns = [col['name'] for col in inspector.get_columns('shipments')]
    if 'customer_product_value' not in columns:
        op.add_column('shipments', sa.Column('customer_product_value', sa.Float(), nullable=True))


def downgrade():
    op.drop_column('shipments', 'customer_product_value')
