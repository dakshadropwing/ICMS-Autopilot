"""Administration Prompt 4: Promo Coupons campaign, restrictions & lifecycle extensions.

Revision ID: y0095_coupons_management_prompt4
Revises: y0094_kyc_management_prompt3
Create Date: 2026-12-22 15:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "y0095_coupons_management_prompt4"
down_revision = "y0094_kyc_management_prompt3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("coupons")}

    add_cols = [
        ("campaign_name", sa.String(length=160)),
        ("lifecycle_status", sa.String(length=32)),
        ("applicable_service", sa.String(length=80)),
        ("applicable_shipment_type", sa.String(length=80)),
        ("customer_eligibility_type", sa.String(length=32)),
        ("origin_restriction", sa.String(length=160)),
        ("destination_restriction", sa.String(length=160)),
        ("campaign_budget", sa.Float()),
        ("budget_spent", sa.Float()),
        ("currency", sa.String(length=10)),
        ("created_by_id", sa.Integer()),
        ("approved_by_id", sa.Integer()),
        ("approved_at", sa.DateTime()),
        ("archived_at", sa.DateTime()),
        ("updated_at", sa.DateTime()),
    ]
    for cname, ctype in add_cols:
        if cname not in cols:
            op.add_column("coupons", sa.Column(cname, ctype, nullable=True))

    existing_idx = {ix["name"] for ix in inspector.get_indexes("coupons")}
    if "ix_coupons_lifecycle_status" not in existing_idx:
        op.create_index("ix_coupons_lifecycle_status", "coupons", ["lifecycle_status"])


def downgrade() -> None:
    op.drop_index("ix_coupons_lifecycle_status", table_name="coupons")
    for cname in (
        "updated_at", "archived_at", "approved_at", "approved_by_id", "created_by_id",
        "currency", "budget_spent", "campaign_budget", "destination_restriction",
        "origin_restriction", "customer_eligibility_type", "applicable_shipment_type",
        "applicable_service", "lifecycle_status", "campaign_name",
    ):
        op.drop_column("coupons", cname)
