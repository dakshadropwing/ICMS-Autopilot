"""Scope blog_posts.slug uniqueness to (tenant_id, slug) instead of global.

# contract-phase: replaces global blog_posts.slug unique constraint/index with tenant-scoped uq_blog_posts_tenant_slug

Revision ID: y0082_blog_tenant_slug_contract
Revises: y0081_ai_autopilot_expand
Create Date: 2026-12-08 00:05:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0082_blog_tenant_slug_contract"
down_revision: Union[str, Sequence[str], None] = "y0081_ai_autopilot_expand"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "blog_posts" not in set(inspector.get_table_names()):
        return

    for idx in inspector.get_indexes("blog_posts"):
        if idx.get("unique") and idx.get("column_names") == ["slug"]:
            op.drop_index(idx["name"], table_name="blog_posts")

    existing_uqs = {uc["name"] for uc in inspector.get_unique_constraints("blog_posts")}
    with op.batch_alter_table("blog_posts") as batch_op:
        for uc in inspector.get_unique_constraints("blog_posts"):
            if uc.get("column_names") == ["slug"] and uc.get("name"):
                batch_op.drop_constraint(uc["name"], type_="unique")
        if "uq_blog_posts_tenant_slug" not in existing_uqs:
            batch_op.create_unique_constraint("uq_blog_posts_tenant_slug", ["tenant_id", "slug"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "blog_posts" not in set(inspector.get_table_names()):
        return
    existing_uqs = {uc["name"] for uc in inspector.get_unique_constraints("blog_posts")}
    with op.batch_alter_table("blog_posts") as batch_op:
        if "uq_blog_posts_tenant_slug" in existing_uqs:
            batch_op.drop_constraint("uq_blog_posts_tenant_slug", type_="unique")
