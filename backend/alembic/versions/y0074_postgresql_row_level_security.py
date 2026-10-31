"""Enable PostgreSQL Row-Level Security (RLS) for multi-tenant data isolation

Revision ID: y0074_postgresql_row_level_security
Revises: y0073_coupon_valid_from
Create Date: 2026-10-31 19:40:00.000000

Enables engine-level RLS on core tenant-scoped tables:
  - shipments
  - invoices
  - users
  - kyc_documents
  - claims
  - support_tickets
  - manifests
  - vendor_bills

Enforces that queries only access rows belonging to the active transaction's
`app.current_tenant_id` unless `app.is_superadmin` or `app.bypass_rls` is enabled.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0074_postgresql_row_level_security"
down_revision = "y0073_coupon_valid_from"
branch_labels = None
depends_on = None

RLS_TABLES = [
    "shipments",
    "invoices",
    "users",
    "kyc_documents",
    "claims",
    "support_tickets",
    "manifests",
    "vendor_bills",
]


def upgrade():
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in RLS_TABLES:
            # Enable Row-Level Security
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;")
            # Drop policy if already exists to ensure idempotent migration
            op.execute(f"DROP POLICY IF EXISTS rls_{table}_tenant_isolation ON {table};")

            if table == "kyc_documents":
                op.execute(f"""
                    CREATE POLICY rls_kyc_documents_tenant_isolation ON kyc_documents
                    AS PERMISSIVE FOR ALL
                    USING (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR current_setting('app.is_superadmin', true) = 'on'
                        OR user_id IN (
                            SELECT id FROM users
                            WHERE tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer
                        )
                    )
                    WITH CHECK (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR current_setting('app.is_superadmin', true) = 'on'
                        OR user_id IN (
                            SELECT id FROM users
                            WHERE tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer
                        )
                    );
                """)
            else:
                # Create tenant isolation policy
                op.execute(f"""
                    CREATE POLICY rls_{table}_tenant_isolation ON {table}
                    AS PERMISSIVE FOR ALL
                    USING (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR current_setting('app.is_superadmin', true) = 'on'
                        OR tenant_id IS NULL
                        OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer
                    )
                    WITH CHECK (
                        current_setting('app.bypass_rls', true) = 'on'
                        OR current_setting('app.is_superadmin', true) = 'on'
                        OR tenant_id IS NULL
                        OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::integer
                    );
                """)


def downgrade():
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in RLS_TABLES:
            op.execute(f"DROP POLICY IF EXISTS rls_{table}_tenant_isolation ON {table};")
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;")
