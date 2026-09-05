"""RBAC (roles/permissions) and platform live-support chat tables

Revision ID: 0002_rbac_and_live_support
Revises: 0001_initial_schema
Create Date: 2026-09-05 00:00:00.000000
"""
from typing import Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_rbac_and_live_support"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # --- RBAC -------------------------------------------------------------
    op.create_table(
        "permissions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("category", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_permissions_id"), "permissions", ["id"], unique=False)
    op.create_index(op.f("ix_permissions_code"), "permissions", ["code"], unique=True)
    op.create_index(op.f("ix_permissions_category"), "permissions", ["category"], unique=False)

    op.create_table(
        "roles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("is_system", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name", name="uq_roles_name"),
    )
    op.create_index(op.f("ix_roles_id"), "roles", ["id"], unique=False)
    op.create_index(op.f("ix_roles_name"), "roles", ["name"], unique=False)

    op.create_table(
        "role_permissions",
        sa.Column("role_id", sa.Integer(), nullable=False),
        sa.Column("permission_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["permission_id"], ["permissions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("role_id", "permission_id"),
    )

    # --- Platform live support -------------------------------------------
    op.create_table(
        "platform_support_conversations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("requester_id", sa.Integer(), nullable=False),
        sa.Column("requester_email", sa.String(), nullable=True),
        sa.Column("requester_name", sa.String(), nullable=True),
        sa.Column("subject", sa.String(), nullable=True),
        sa.Column("status", sa.String(), nullable=False, server_default="open"),
        sa.Column("priority", sa.String(), nullable=False, server_default="normal"),
        sa.Column("assigned_agent_id", sa.Integer(), nullable=True),
        sa.Column("assigned_agent_email", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("last_message_at", sa.DateTime(), nullable=True),
        sa.Column("closed_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_platform_support_conversations_id"), "platform_support_conversations", ["id"], unique=False)
    op.create_index(op.f("ix_platform_support_conversations_tenant_id"), "platform_support_conversations", ["tenant_id"], unique=False)
    op.create_index(op.f("ix_platform_support_conversations_requester_id"), "platform_support_conversations", ["requester_id"], unique=False)
    op.create_index(op.f("ix_platform_support_conversations_status"), "platform_support_conversations", ["status"], unique=False)
    op.create_index(op.f("ix_platform_support_conversations_assigned_agent_id"), "platform_support_conversations", ["assigned_agent_id"], unique=False)
    op.create_index(op.f("ix_platform_support_conversations_created_at"), "platform_support_conversations", ["created_at"], unique=False)
    op.create_index(op.f("ix_platform_support_conversations_last_message_at"), "platform_support_conversations", ["last_message_at"], unique=False)
    op.create_index("ix_psc_tenant_status", "platform_support_conversations", ["tenant_id", "status"], unique=False)

    op.create_table(
        "platform_support_messages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("conversation_id", sa.Integer(), nullable=False),
        sa.Column("sender_id", sa.Integer(), nullable=False),
        sa.Column("sender_email", sa.String(), nullable=True),
        sa.Column("sender_role", sa.String(), nullable=False),
        sa.Column("sender_name", sa.String(), nullable=True),
        sa.Column("is_staff", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("attachment_url", sa.String(), nullable=True),
        sa.Column("read_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["conversation_id"], ["platform_support_conversations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_platform_support_messages_id"), "platform_support_messages", ["id"], unique=False)
    op.create_index(op.f("ix_platform_support_messages_conversation_id"), "platform_support_messages", ["conversation_id"], unique=False)
    op.create_index(op.f("ix_platform_support_messages_created_at"), "platform_support_messages", ["created_at"], unique=False)
    op.create_index("ix_psm_conv_created", "platform_support_messages", ["conversation_id", "created_at"], unique=False)


def downgrade() -> None:
    op.drop_table("platform_support_messages")
    op.drop_table("platform_support_conversations")
    op.drop_table("role_permissions")
    op.drop_index(op.f("ix_roles_name"), table_name="roles")
    op.drop_table("roles")
    op.drop_table("permissions")
