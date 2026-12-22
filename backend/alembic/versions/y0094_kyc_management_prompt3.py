"""Administration Prompt 3: KYCSubmission table & KYCDocument metadata extensions.

Revision ID: y0094_kyc_management_prompt3
Revises: y0093_staff_management_prompt2
Create Date: 2026-12-22 14:50:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = "y0094_kyc_management_prompt3"
down_revision = "y0093_staff_management_prompt2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if "kyc_submissions" not in tables:
        op.create_table(
            "kyc_submissions",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("kyc_code", sa.String(length=40), nullable=False),
            sa.Column("entity_type", sa.String(length=32), nullable=False, server_default="customer"),
            sa.Column("entity_id", sa.Integer(), nullable=True),
            sa.Column("applicant_name", sa.String(length=200), nullable=False),
            sa.Column("applicant_email", sa.String(length=200), nullable=True),
            sa.Column("applicant_phone", sa.String(length=64), nullable=True),
            sa.Column("applicant_code", sa.String(length=64), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="not_submitted"),
            sa.Column("assigned_reviewer_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("assigned_at", sa.DateTime(), nullable=True),
            sa.Column("submitted_at", sa.DateTime(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("approved_at", sa.DateTime(), nullable=True),
            sa.Column("rejected_at", sa.DateTime(), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("reviewer_notes", sa.Text(), nullable=True),
            sa.Column("resubmission_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("earliest_expiry_at", sa.DateTime(), nullable=True),
            sa.Column("requires_manual_review", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("manual_review_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_kyc_submissions_tenant_id", "kyc_submissions", ["tenant_id"])
        op.create_index("ix_kyc_submissions_kyc_code", "kyc_submissions", ["kyc_code"], unique=True)
        op.create_index("ix_kyc_submissions_entity_type", "kyc_submissions", ["entity_type"])
        op.create_index("ix_kyc_submissions_entity_id", "kyc_submissions", ["entity_id"])
        op.create_index("ix_kyc_submissions_status", "kyc_submissions", ["status"])

    existing_cols = {c["name"] for c in inspector.get_columns("kyc_documents")}
    add_cols = [
        ("submission_id", sa.Integer()),
        ("tenant_id", sa.Integer()),
        ("entity_type", sa.String(length=32)),
        ("entity_id", sa.Integer()),
        ("doc_category", sa.String(length=40)),
        ("doc_number_masked", sa.String(length=80)),
        ("doc_number_hash", sa.String(length=64)),
        ("issuing_authority", sa.String(length=120)),
        ("issue_date", sa.DateTime()),
        ("reviewer_notes", sa.Text()),
        ("is_valid", sa.Boolean()),
    ]
    for col_name, col_type in add_cols:
        if col_name not in existing_cols:
            op.add_column("kyc_documents", sa.Column(col_name, col_type, nullable=True))

    existing_idx = {ix["name"] for ix in inspector.get_indexes("kyc_documents")}
    for idx_name, cols in [
        ("ix_kyc_documents_submission_id", ["submission_id"]),
        ("ix_kyc_documents_tenant_id", ["tenant_id"]),
        ("ix_kyc_documents_doc_number_hash", ["doc_number_hash"]),
    ]:
        if idx_name not in existing_idx:
            op.create_index(idx_name, "kyc_documents", cols)


def downgrade() -> None:
    for idx_name in ("ix_kyc_documents_doc_number_hash", "ix_kyc_documents_tenant_id", "ix_kyc_documents_submission_id"):
        op.drop_index(idx_name, table_name="kyc_documents")
    for col_name in (
        "is_valid", "reviewer_notes", "issue_date", "issuing_authority",
        "doc_number_hash", "doc_number_masked", "doc_category",
        "entity_id", "entity_type", "tenant_id", "submission_id",
    ):
        op.drop_column("kyc_documents", col_name)
    op.drop_table("kyc_submissions")
