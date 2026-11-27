"""Scope user email uniqueness to the tenant.

Tenantless platform accounts remain supported and have their own unique-email
index, because SQL composite uniqueness treats NULL values as distinct.
"""
from alembic import op
import sqlalchemy as sa


revision = "y0078_tenant_scoped_user_emails"
down_revision = "y0077_tenant_usage_and_pricing"
branch_labels = None
depends_on = None


def _duplicates(query):
    # Offline SQL generation cannot inspect application data. The same checks
    # execute before DDL whenever this revision is applied to a live database.
    if op.get_context().as_sql:
        return []
    return op.get_bind().execute(sa.text(query)).fetchall()


def upgrade():
    if _duplicates(
        "SELECT 1 FROM users WHERE tenant_id IS NOT NULL "
        "GROUP BY tenant_id, email HAVING COUNT(*) > 1 LIMIT 1"
    ):
        raise RuntimeError(
            "Cannot enable tenant-scoped user email uniqueness: duplicate "
            "(tenant_id, email) records exist. Resolve duplicates and retry."
        )
    if _duplicates(
        "SELECT 1 FROM users WHERE tenant_id IS NULL "
        "GROUP BY email HAVING COUNT(*) > 1 LIMIT 1"
    ):
        raise RuntimeError(
            "Cannot enable tenantless user email uniqueness: duplicate "
            "tenant_id IS NULL accounts exist. Resolve duplicates and retry."
        )

    # Account-bound OTPs disambiguate reset and verification flows for users
    # who share an email address across tenants. Nullable preserves old
    # non-account OTP use cases and existing unconsumed challenges fail closed.
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = [c["name"] for c in insp.get_columns("email_otps")]
    if "user_id" not in cols:
        op.add_column("email_otps", sa.Column("user_id", sa.Integer(), nullable=True))
    indexes = [idx["name"] for idx in insp.get_indexes("email_otps")]
    if "ix_email_otps_user_id" not in indexes:
        op.create_index("ix_email_otps_user_id", "email_otps", ["user_id"], unique=False)

    # Existing deployments use this unique index for global email uniqueness.
    op.drop_index("ix_users_email", table_name="users")
    if op.get_context().dialect.name == "postgresql":
        op.create_unique_constraint(
            "uq_users_tenant_email", "users", ["tenant_id", "email"]
        )
    else:
        # SQLite supports unique indexes but not ALTER TABLE ADD CONSTRAINT.
        op.create_index(
            "uq_users_tenant_email", "users", ["tenant_id", "email"], unique=True
        )
    op.create_index(
        "uq_users_null_tenant_email", "users", ["email"], unique=True,
        postgresql_where=sa.text("tenant_id IS NULL"),
        sqlite_where=sa.text("tenant_id IS NULL"),
    )
    # Keep global email lookup paths (platform staff and account recovery)
    # efficient; tenant-scoped lookups use the composite unique index.
    op.create_index("ix_users_email", "users", ["email"], unique=False)


def downgrade():
    if _duplicates(
        "SELECT 1 FROM users GROUP BY email HAVING COUNT(*) > 1 LIMIT 1"
    ):
        raise RuntimeError(
            "Cannot restore global user email uniqueness: duplicate email "
            "records exist across tenants. Merge or rename accounts first."
        )

    op.drop_index("ix_users_email", table_name="users")
    op.drop_index("uq_users_null_tenant_email", table_name="users")
    if op.get_context().dialect.name == "postgresql":
        op.drop_constraint("uq_users_tenant_email", "users", type_="unique")
    else:
        op.drop_index("uq_users_tenant_email", table_name="users")
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.drop_index("ix_email_otps_user_id", table_name="email_otps")
    op.drop_column("email_otps", "user_id")
