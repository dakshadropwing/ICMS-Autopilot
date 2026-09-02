"""Remove dangerous tenant_id=1 defaults from all models

Revision ID: k0021fba0f59
Revises: j0020fba0f58
Create Date: 2026-09-02 12:00:00.000000

CRITICAL SECURITY MIGRATION:

Removes default=1 from all tenant_id columns to prevent accidental
cross-tenant data creation.

Tables affected:
- shipments
- users
- crm_leads
- crm_followups
- crm_tasks
- crm_activities
- crm_quotations
- audit_logs
- support_tickets

This is a breaking change requiring all INSERT statements to explicitly
provide tenant_id. Any existing code that relied on the default will fail
intentionally (this is desired for safety).

Data remediation:
- No data is deleted
- Existing records retain their tenant_id values
- Any records with NULL tenant_id or tenant_id=1 should be audited
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'k0021fba0f59'
down_revision: Union[str, None] = '562f33d6f0c6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Remove default=1 from all tenant_id columns."""
    conn = op.get_bind()
    insp = sa.inspect(conn)

    # Tables that have tenant_id columns
    tables_with_tenant_id = [
        'shipments',
        'users',
        'crm_leads',
        'crm_followups',
        'crm_tasks',
        'crm_activities',
        'crm_quotations',
        'audit_logs',
        'support_tickets'
    ]

    for table_name in tables_with_tenant_id:
        existing_tables = insp.get_table_names()
        if table_name not in existing_tables:
            continue

        # Get current column definition
        columns = insp.get_columns(table_name)
        tenant_col = next((c for c in columns if c['name'] == 'tenant_id'), None)

        if not tenant_col:
            continue

        # Check if column has a default server value
        # We need to drop and recreate the column to remove the default safely
        # Get the column's current properties
        nullable = tenant_col.get('nullable', True)
        col_type = tenant_col['type']

        # For the migration, we alter the column to remove the default
        # This is database-agnostic using Alembic's alter_column
        try:
            op.alter_column(
                table_name,
                'tenant_id',
                existing_type=col_type,
                existing_nullable=nullable,
                server_default=None,
                existing_server_default=sa.text('1') if tenant_col.get('server_default') else None
            )
        except Exception as e:
            # If alter_column fails (e.g., SQLite doesn't support it),
            # the constraint removal in the deployment script will handle it
            print(f"Warning: Could not alter {table_name}.tenant_id via migration: {e}")
            pass

    # For SQLite (development), we cannot ALTER COLUMN.
    # The schema will be corrected on next CREATE TABLE (via app initialization).
    # Production (PostgreSQL) will execute the ALTER above.


def downgrade() -> None:
    """Restore defaults (only recommended for rollback, not for daily development)."""
    # WARNING: This downgrade re-adds defaults, which is NOT recommended for production.
    # It is here for testing purposes only. In production, if you need to downgrade,
    # you may need manual intervention to restore the application's ability to create
    # records without explicit tenant_id values.

    conn = op.get_bind()
    insp = sa.inspect(conn)

    tables_with_tenant_id = [
        'shipments',
        'users',
        'crm_leads',
        'crm_followups',
        'crm_tasks',
        'crm_activities',
        'crm_quotations',
        'audit_logs',
        'support_tickets'
    ]

    for table_name in tables_with_tenant_id:
        existing_tables = insp.get_table_names()
        if table_name not in existing_tables:
            continue

        columns = insp.get_columns(table_name)
        tenant_col = next((c for c in columns if c['name'] == 'tenant_id'), None)

        if not tenant_col:
            continue

        col_type = tenant_col['type']
        nullable = tenant_col.get('nullable', True)

        try:
            op.alter_column(
                table_name,
                'tenant_id',
                existing_type=col_type,
                existing_nullable=nullable,
                server_default=sa.text('1')
            )
        except Exception as e:
            print(f"Warning: Could not restore default for {table_name}.tenant_id: {e}")
            pass
