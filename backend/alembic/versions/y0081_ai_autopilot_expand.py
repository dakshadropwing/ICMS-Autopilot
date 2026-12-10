"""Add AI Autopilot tables and additive route/triage columns on top of Standard y0080.

Revision ID: y0081_ai_autopilot_expand
Revises: y0080_customer_credit_limits
Create Date: 2026-12-08 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0081_ai_autopilot_expand"
down_revision: Union[str, Sequence[str], None] = "y0080_customer_credit_limits"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _cols(inspector, table_name: str) -> set[str]:
    if table_name not in inspector.get_table_names():
        return set()
    return {c["name"] for c in inspector.get_columns(table_name)}


def _add_if_missing(inspector, table_name: str, col: sa.Column) -> None:
    if col.name not in _cols(inspector, table_name):
        op.add_column(table_name, col)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "ai_conversations" not in tables:
        op.create_table(
            "ai_conversations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("session_id", sa.String(), nullable=False),
            sa.Column("agent_type", sa.String(), nullable=False, server_default="website_assistant"),
            sa.Column("escalation_ticket_id", sa.String(), nullable=True),
            sa.Column("agent_state", sa.JSON(), nullable=True),
            sa.Column("linked_entity_type", sa.String(), nullable=True),
            sa.Column("linked_entity_id", sa.Integer(), nullable=True),
            sa.Column("responder_status", sa.String(), nullable=False, server_default="ai"),
            sa.Column("assigned_to_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("assigned_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("last_message_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_ai_conversations_id", "ai_conversations", ["id"])
        op.create_index("ix_ai_conv_session", "ai_conversations", ["session_id"])
        op.create_index("ix_ai_conv_tenant", "ai_conversations", ["tenant_id"])
        op.create_index("ix_ai_conversations_user_id", "ai_conversations", ["user_id"])
        op.create_index("ix_ai_conversations_escalation_ticket_id", "ai_conversations", ["escalation_ticket_id"])
        op.create_index("ix_ai_conversations_responder_status", "ai_conversations", ["responder_status"])
        op.create_index("ix_ai_conversations_assigned_to_id", "ai_conversations", ["assigned_to_id"])
        op.create_index("ix_ai_conversations_created_at", "ai_conversations", ["created_at"])
        op.create_index("ix_ai_conversations_last_message_at", "ai_conversations", ["last_message_at"])
        op.create_index(
            "ix_ai_conv_owner_scope",
            "ai_conversations",
            ["session_id", "agent_type", "tenant_id", "user_id"],
        )

    if "ai_messages" not in tables:
        op.create_table(
            "ai_messages",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "conversation_id",
                sa.Integer(),
                sa.ForeignKey("ai_conversations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("role", sa.String(), nullable=False),
            sa.Column("author_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("tool_calls", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_ai_messages_id", "ai_messages", ["id"])
        op.create_index("ix_ai_messages_conversation_id", "ai_messages", ["conversation_id"])
        op.create_index("ix_ai_msg_conv_created", "ai_messages", ["conversation_id", "created_at"])
        op.create_index("ix_ai_messages_created_at", "ai_messages", ["created_at"])

    if "ai_conversation_assignment_events" not in tables:
        op.create_table(
            "ai_conversation_assignment_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "conversation_id",
                sa.Integer(),
                sa.ForeignKey("ai_conversations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=True),
            sa.Column("event_type", sa.String(), nullable=False),
            sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("from_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("to_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_ai_conv_assign_ev_id", "ai_conversation_assignment_events", ["id"])
        op.create_index("ix_ai_conv_assign_ev_conv_id", "ai_conversation_assignment_events", ["conversation_id"])
        op.create_index("ix_ai_conv_assign_ev_tenant", "ai_conversation_assignment_events", ["tenant_id"])
        op.create_index(
            "ix_ai_conv_assign_event_conv",
            "ai_conversation_assignment_events",
            ["conversation_id", "created_at"],
        )

    if "admin_ai_work_sessions" not in tables:
        op.create_table(
            "admin_ai_work_sessions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("session_id", sa.String(), nullable=False, unique=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("admin_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("title", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, server_default="active"),
            sa.Column("timezone", sa.String(), nullable=False, server_default="Asia/Kolkata"),
            sa.Column("department_filter", sa.String(), nullable=True),
            sa.Column("priority_filter", sa.String(), nullable=True),
            sa.Column("conversation_session_id", sa.String(), nullable=True),
            sa.Column("current_task_id", sa.String(), nullable=True),
            sa.Column("task_order", sa.JSON(), nullable=False),
            sa.Column("completion_summary", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("last_activity_at", sa.DateTime(), nullable=False),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_admin_ai_ws_session_id", "admin_ai_work_sessions", ["session_id"], unique=True)
        op.create_index("ix_admin_ai_ws_tenant_id", "admin_ai_work_sessions", ["tenant_id"])
        op.create_index("ix_admin_ai_ws_admin_user_id", "admin_ai_work_sessions", ["admin_user_id"])
        op.create_index("ix_admin_ai_ws_conv_sess", "admin_ai_work_sessions", ["conversation_session_id"])
        op.create_index(
            "ix_admin_ai_ws_tenant_admin_status",
            "admin_ai_work_sessions",
            ["tenant_id", "admin_user_id", "status"],
        )

    if "admin_ai_work_task_states" not in tables:
        op.create_table(
            "admin_ai_work_task_states",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("work_session_id", sa.Integer(), sa.ForeignKey("admin_ai_work_sessions.id"), nullable=False),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("task_id", sa.String(), nullable=False),
            sa.Column("source_module", sa.String(), nullable=False),
            sa.Column("record_type", sa.String(), nullable=False),
            sa.Column("record_id", sa.String(), nullable=False),
            sa.Column("record_url", sa.String(), nullable=True),
            sa.Column("title", sa.String(), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("business_impact", sa.String(), nullable=False, server_default="medium"),
            sa.Column("recommended_action", sa.Text(), nullable=True),
            sa.Column("recommended_tool", sa.String(), nullable=True),
            sa.Column("priority", sa.String(), nullable=False, server_default="P2"),
            sa.Column("priority_score", sa.Float(), nullable=False, server_default="40.0"),
            sa.Column("priority_overridden", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("priority_reason", sa.Text(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, server_default="pending"),
            sa.Column("requires_secure_handoff", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("pending_since", sa.DateTime(), nullable=True),
            sa.Column("sla_deadline", sa.DateTime(), nullable=True),
            sa.Column("defer_reason", sa.Text(), nullable=True),
            sa.Column("deferred_until", sa.DateTime(), nullable=True),
            sa.Column("block_reason", sa.Text(), nullable=True),
            sa.Column("verification_result", sa.JSON(), nullable=True),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("work_session_id", "task_id", name="uq_admin_ai_task_session_id"),
        )
        op.create_index("ix_admin_ai_task_ws_id", "admin_ai_work_task_states", ["work_session_id"])
        op.create_index("ix_admin_ai_task_tenant", "admin_ai_work_task_states", ["tenant_id"])
        op.create_index("ix_admin_ai_task_task_id", "admin_ai_work_task_states", ["task_id"])
        op.create_index("ix_admin_ai_task_source", "admin_ai_work_task_states", ["source_module"])
        op.create_index("ix_admin_ai_task_tenant_status", "admin_ai_work_task_states", ["tenant_id", "status"])

    if "admin_ai_pending_actions" not in tables:
        op.create_table(
            "admin_ai_pending_actions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("action_id", sa.String(), nullable=False, unique=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("work_session_id", sa.Integer(), sa.ForeignKey("admin_ai_work_sessions.id"), nullable=True),
            sa.Column("session_id", sa.String(), nullable=True),
            sa.Column("task_id", sa.String(), nullable=True),
            sa.Column("action_type", sa.String(), nullable=False),
            sa.Column("tool_name", sa.String(), nullable=True),
            sa.Column("intent", sa.String(), nullable=True),
            sa.Column("summary", sa.Text(), nullable=False),
            sa.Column("payload_json", sa.JSON(), nullable=False),
            sa.Column("payload_hash", sa.String(), nullable=False),
            sa.Column("idempotency_key", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, server_default="pending"),
            sa.Column("result_json", sa.JSON(), nullable=True),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("executed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_admin_ai_act_action_id", "admin_ai_pending_actions", ["action_id"], unique=True)
        op.create_index("ix_admin_ai_act_tenant", "admin_ai_pending_actions", ["tenant_id"])
        op.create_index("ix_admin_ai_act_user", "admin_ai_pending_actions", ["user_id"])
        op.create_index("ix_admin_ai_act_idemp", "admin_ai_pending_actions", ["idempotency_key"])
        op.create_index(
            "ix_admin_ai_action_owner_status",
            "admin_ai_pending_actions",
            ["tenant_id", "user_id", "status"],
        )

    if "orders" not in tables:
        op.create_table(
            "orders",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("order_number", sa.String(), nullable=False, unique=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("customer_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("crm_lead_id", sa.Integer(), sa.ForeignKey("crm_leads.id"), nullable=True),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id"), nullable=True, unique=True),
            sa.Column("booking_number", sa.String(), nullable=True),
            sa.Column("awb_number", sa.String(), nullable=True),
            sa.Column("quote_ref", sa.String(), nullable=True),
            sa.Column("origin_country_code", sa.String(length=4), nullable=True),
            sa.Column("origin_country_name", sa.String(), nullable=True),
            sa.Column("destination_country_code", sa.String(length=4), nullable=True),
            sa.Column("destination_country_name", sa.String(), nullable=True),
            sa.Column("courier_name", sa.String(), nullable=True),
            sa.Column("service_name", sa.String(), nullable=True),
            sa.Column("recommended_courier", sa.String(), nullable=True),
            sa.Column("recommended_service", sa.String(), nullable=True),
            sa.Column("decision_reference", sa.String(), nullable=True),
            sa.Column("subtotal_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("tax_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("discount_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("wallet_amount_used", sa.Float(), nullable=False, server_default="0"),
            sa.Column("final_amount", sa.Float(), nullable=False, server_default="0"),
            sa.Column("currency", sa.String(), nullable=False, server_default="INR"),
            sa.Column("coupon_code", sa.String(), nullable=True),
            sa.Column("payment_mode", sa.String(), nullable=False, server_default="prepaid_online"),
            sa.Column("payment_reference", sa.String(), nullable=True),
            sa.Column("razorpay_order_id", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, server_default="DRAFT"),
            sa.Column("idempotency_key", sa.String(), nullable=True),
            sa.Column("sender_snapshot", sa.JSON(), nullable=False),
            sa.Column("receiver_snapshot", sa.JSON(), nullable=False),
            sa.Column("package_snapshot", sa.JSON(), nullable=False),
            sa.Column("customs_snapshot", sa.JSON(), nullable=False),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_orders_order_number", "orders", ["order_number"])
        op.create_index("ix_orders_tenant_customer_status", "orders", ["tenant_id", "customer_id", "status"])
        op.create_index("ix_orders_razorpay_order_id", "orders", ["razorpay_order_id"])

    if "customer_booking_sessions" not in tables:
        op.create_table(
            "customer_booking_sessions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("session_id", sa.String(), nullable=False, unique=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("customer_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("conversation_session_id", sa.String(), nullable=True),
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("state", sa.String(), nullable=False, server_default="INITIAL"),
            sa.Column("current_step", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("origin_country_code", sa.String(length=4), nullable=True),
            sa.Column("origin_country_name", sa.String(), nullable=True),
            sa.Column("destination_country_code", sa.String(length=4), nullable=True),
            sa.Column("destination_country_name", sa.String(), nullable=True),
            sa.Column("package_data", sa.JSON(), nullable=False),
            sa.Column("sender_data", sa.JSON(), nullable=False),
            sa.Column("receiver_data", sa.JSON(), nullable=False),
            sa.Column("customs_data", sa.JSON(), nullable=False),
            sa.Column("quote_data", sa.JSON(), nullable=False),
            sa.Column("payment_data", sa.JSON(), nullable=False),
            sa.Column("decision_internal", sa.JSON(), nullable=True),
            sa.Column("validation_errors", sa.JSON(), nullable=False),
            sa.Column("pending_confirmation_hash", sa.String(), nullable=True),
            sa.Column("confirmation_accepted_at", sa.DateTime(), nullable=True),
            sa.Column("crm_lead_id", sa.Integer(), sa.ForeignKey("crm_leads.id"), nullable=True),
            sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id"), nullable=True),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id"), nullable=True),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("is_prohibited_blocked", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_cbs_session_id", "customer_booking_sessions", ["session_id"])
        op.create_index("ix_cbs_tenant_customer_state", "customer_booking_sessions", ["tenant_id", "customer_id", "state"])
        op.create_index("ix_cbs_conv_sid", "customer_booking_sessions", ["conversation_session_id"])

    if "carrier_performance_snapshots" not in tables:
        op.create_table(
            "carrier_performance_snapshots",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("vendor_code", sa.String(), nullable=False),
            sa.Column("vendor_name", sa.String(), nullable=True),
            sa.Column("period_start", sa.Date(), nullable=False),
            sa.Column("period_end", sa.Date(), nullable=False),
            sa.Column("total_shipments", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("delivered_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("cancelled_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("rto_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("ndr_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("in_progress_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("on_time_eligible_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("on_time_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("sla_on_time_rate", sa.Float(), nullable=True),
            sa.Column("average_transit_days", sa.Float(), nullable=True),
            sa.Column("sla_breaches_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("weight_verification_eligible_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("weight_mismatch_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("bill_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("total_billed_amount", sa.Float(), nullable=True),
            sa.Column("total_paid_amount", sa.Float(), nullable=True),
            sa.Column("total_outstanding_amount", sa.Float(), nullable=True),
            sa.Column("sample_count_audited", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("scorecard_grade", sa.String(), nullable=True),
            sa.Column("executive_summary", sa.Text(), nullable=True),
            sa.Column("total_overbilled_inr", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("weight_anomalies_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("tariff_discrepancies_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("weight_discrepancy_data_available", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("tariff_discrepancy_data_available", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("computed_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("computed_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.UniqueConstraint(
                "tenant_id",
                "vendor_code",
                "period_start",
                "period_end",
                name="uq_carrier_perf_tenant_vendor_period",
            ),
        )
        op.create_index("ix_carrier_perf_tenant_id", "carrier_performance_snapshots", ["tenant_id"])
        op.create_index("ix_carrier_perf_vendor_code", "carrier_performance_snapshots", ["vendor_code"])

    if "coupon_approvals" not in tables:
        op.create_table(
            "coupon_approvals",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("approval_code", sa.String(), nullable=False, unique=True),
            sa.Column("requested_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("approved_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("coupon_code", sa.String(), nullable=False),
            sa.Column("discount_type", sa.String(), nullable=False),
            sa.Column("discount_value", sa.Float(), nullable=False),
            sa.Column("min_order_amount", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("max_uses", sa.Integer(), nullable=True),
            sa.Column("valid_days", sa.Integer(), nullable=False, server_default="30"),
            sa.Column("payload_hash", sa.String(), nullable=False),
            sa.Column("status", sa.String(), nullable=False, server_default="approved"),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("consumed_at", sa.DateTime(), nullable=True),
            sa.Column("consumed_coupon_id", sa.Integer(), sa.ForeignKey("coupons.id"), nullable=True),
            sa.Column("reason", sa.String(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_coupon_approvals_tenant", "coupon_approvals", ["tenant_id"])
        op.create_index("ix_coupon_approvals_code", "coupon_approvals", ["approval_code"], unique=True)

    if "marketing_consents" not in tables:
        op.create_table(
            "marketing_consents",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column("channel", sa.String(), nullable=False, index=True),
            sa.Column("identifier", sa.String(), nullable=False, index=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True, index=True),
            sa.Column("lead_id", sa.Integer(), sa.ForeignKey("crm_leads.id"), nullable=True, index=True),
            sa.Column("status", sa.String(), nullable=False, index=True),
            sa.Column("source", sa.String(), nullable=False),
            sa.Column("consented_at", sa.DateTime(), nullable=True),
            sa.Column("withdrawn_at", sa.DateTime(), nullable=True),
            sa.Column("withdrawal_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint(
                "tenant_id",
                "channel",
                "identifier",
                name="uq_marketing_consent_tenant_channel_identifier",
            ),
        )

    if "marketing_campaigns" not in tables:
        op.create_table(
            "marketing_campaigns",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column("name", sa.String(), nullable=False),
            sa.Column("channel", sa.String(), nullable=False),
            sa.Column("segment_filter", sa.Text(), nullable=False),
            sa.Column("subject", sa.String(), nullable=True),
            sa.Column("body_template", sa.Text(), nullable=False),
            sa.Column("discount_code", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, index=True),
            sa.Column("scheduled_at", sa.DateTime(), nullable=True),
            sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("approved_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("approved_at", sa.DateTime(), nullable=True),
            sa.Column("sent_at", sa.DateTime(), nullable=True),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.Column("cancelled_at", sa.DateTime(), nullable=True),
            sa.Column("total_recipients", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=True, index=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("tenant_id", "name", "channel", name="uq_marketing_campaign_tenant_name_channel"),
        )

    if "marketing_campaign_recipients" not in tables:
        op.create_table(
            "marketing_campaign_recipients",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("campaign_id", sa.Integer(), sa.ForeignKey("marketing_campaigns.id"), nullable=False, index=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("lead_id", sa.Integer(), sa.ForeignKey("crm_leads.id"), nullable=True),
            sa.Column("identifier", sa.String(), nullable=False),
            sa.Column("display_name", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, index=True),
            sa.Column("provider_message_id", sa.String(), nullable=True),
            sa.Column("failure_reason", sa.Text(), nullable=True),
            sa.Column("attempted_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint(
                "campaign_id",
                "identifier",
                name="uq_marketing_campaign_recipient_campaign_identifier",
            ),
        )

    if "retention_settings" not in tables:
        op.create_table(
            "retention_settings",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, unique=True, index=True),
            sa.Column("inactivity_threshold_days", sa.Integer(), nullable=True),
            sa.Column("updated_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )

    if "retention_assessments" not in tables:
        op.create_table(
            "retention_assessments",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column("customer_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False, index=True),
            sa.Column("rule_id", sa.String(), nullable=False),
            sa.Column("evaluation_date", sa.Date(), nullable=False, index=True),
            sa.Column("inactive_days", sa.Integer(), nullable=False),
            sa.Column("frequency_count", sa.Integer(), nullable=False),
            sa.Column("monetary_total_inr", sa.Float(), nullable=False),
            sa.Column("avg_order_interval_days", sa.Float(), nullable=True),
            sa.Column("has_insufficient_history", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("churn_probability", sa.Float(), nullable=True),
            sa.Column("churn_risk_level", sa.String(), nullable=True),
            sa.Column("action_recommendation", sa.String(), nullable=False),
            sa.Column("winback_discount_code", sa.String(), nullable=True),
            sa.Column("retention_message_draft", sa.Text(), nullable=True),
            sa.Column("reasoning", sa.Text(), nullable=False),
            sa.Column("consent_channel_eligible", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("eligible_channel", sa.String(), nullable=True),
            sa.Column("is_notable_change", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("last_notified_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True, index=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint(
                "tenant_id",
                "customer_id",
                "rule_id",
                "evaluation_date",
                name="uq_retention_assessment_tenant_customer_rule_date",
            ),
        )

    if "quotation_followup_attempts" not in tables:
        op.create_table(
            "quotation_followup_attempts",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column("quotation_id", sa.Integer(), sa.ForeignKey("crm_quotations.id"), nullable=False, index=True),
            sa.Column("followup_id", sa.Integer(), sa.ForeignKey("crm_followups.id"), nullable=False, unique=True, index=True),
            sa.Column("channel", sa.String(), nullable=False),
            sa.Column("identifier", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False),
            sa.Column("provider_message_id", sa.String(), nullable=True),
            sa.Column("failure_reason", sa.Text(), nullable=True),
            sa.Column("attempted_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )

    if "leads" not in tables:
        op.create_table(
            "leads",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("lead_number", sa.String(), nullable=False, unique=True, index=True),
            sa.Column("name", sa.String(), nullable=False),
            sa.Column("email", sa.String(), nullable=True, index=True),
            sa.Column("phone", sa.String(), nullable=True, index=True),
            sa.Column("company_name", sa.String(), nullable=True),
            sa.Column("origin_city", sa.String(), nullable=True),
            sa.Column("destination_country", sa.String(), nullable=False),
            sa.Column("estimated_weight", sa.Float(), nullable=True),
            sa.Column("cargo_type", sa.String(), nullable=True, server_default="parcel"),
            sa.Column("source", sa.String(), nullable=True, server_default="website"),
            sa.Column("status", sa.String(), nullable=True, server_default="new"),
            sa.Column("score", sa.Integer(), nullable=True, server_default="50"),
            sa.Column("priority", sa.String(), nullable=True, server_default="warm"),
            sa.Column("assigned_to", sa.String(), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("followup_date", sa.String(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )

    if "quotations" not in tables:
        op.create_table(
            "quotations",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("quote_number", sa.String(), nullable=False, unique=True, index=True),
            sa.Column("customer_name", sa.String(), nullable=False),
            sa.Column("customer_email", sa.String(), nullable=True, index=True),
            sa.Column("customer_phone", sa.String(), nullable=True, index=True),
            sa.Column("company_name", sa.String(), nullable=True),
            sa.Column("origin_city", sa.String(), nullable=True, server_default="Chennai"),
            sa.Column("destination_country", sa.String(), nullable=False),
            sa.Column("actual_weight", sa.Float(), nullable=False),
            sa.Column("length", sa.Float(), nullable=True),
            sa.Column("width", sa.Float(), nullable=True),
            sa.Column("height", sa.Float(), nullable=True),
            sa.Column("chargeable_weight", sa.Float(), nullable=False),
            sa.Column("courier_name", sa.String(), nullable=False),
            sa.Column("service_name", sa.String(), nullable=False),
            sa.Column("estimated_days", sa.String(), nullable=True),
            sa.Column("base_rate", sa.Float(), nullable=False),
            sa.Column("fuel_surcharge", sa.Float(), nullable=True, server_default="0.0"),
            sa.Column("discount_percent", sa.Float(), nullable=True, server_default="0.0"),
            sa.Column("discount_amount", sa.Float(), nullable=True, server_default="0.0"),
            sa.Column("subtotal", sa.Float(), nullable=False),
            sa.Column("gst", sa.Float(), nullable=False),
            sa.Column("total_price", sa.Float(), nullable=False),
            sa.Column("currency", sa.String(), nullable=True, server_default="INR"),
            sa.Column("status", sa.String(), nullable=True, server_default="sent"),
            sa.Column("requires_approval", sa.Boolean(), nullable=True, server_default=sa.false()),
            sa.Column("approved_by", sa.String(), nullable=True),
            sa.Column("valid_until", sa.DateTime(), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )

    if "payments" not in tables:
        op.create_table(
            "payments",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("payment_reference", sa.String(), nullable=False, unique=True, index=True),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id"), nullable=False),
            sa.Column("booking_number", sa.String(), nullable=False, index=True),
            sa.Column("transaction_id", sa.String(), nullable=True, index=True),
            sa.Column("amount", sa.Float(), nullable=False),
            sa.Column("currency", sa.String(), nullable=True, server_default="INR"),
            sa.Column("payment_method", sa.String(), nullable=True, server_default="Razorpay"),
            sa.Column("gateway", sa.String(), nullable=True, server_default="Razorpay"),
            sa.Column("status", sa.String(), nullable=True, server_default="completed"),
            sa.Column("invoice_number", sa.String(), nullable=True),
            sa.Column("notes", sa.String(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )

    # Additive nullable columns on existing Standard tables
    _add_if_missing(inspector, "shipments", sa.Column("origin_country", sa.String(), nullable=True))
    _add_if_missing(inspector, "shipments", sa.Column("origin_country_code", sa.String(length=4), nullable=True))
    _add_if_missing(inspector, "shipments", sa.Column("destination_country_code", sa.String(length=4), nullable=True))

    _add_if_missing(inspector, "crm_leads", sa.Column("origin_country", sa.String(), nullable=True))
    _add_if_missing(inspector, "crm_leads", sa.Column("origin_country_code", sa.String(length=4), nullable=True))
    _add_if_missing(inspector, "crm_leads", sa.Column("destination_country", sa.String(), nullable=True))
    _add_if_missing(inspector, "crm_leads", sa.Column("destination_country_code", sa.String(length=4), nullable=True))

    _add_if_missing(inspector, "partner_zones", sa.Column("origin_country", sa.String(length=120), nullable=True))

    exc_cols = _cols(inspector, "exceptions")
    with op.batch_alter_table("exceptions") as batch_op:
        if "assigned_to_id" not in exc_cols:
            batch_op.add_column(sa.Column("assigned_to_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key("fk_exceptions_assigned_to_id", "users", ["assigned_to_id"], ["id"])
        if "assigned_at" not in exc_cols:
            batch_op.add_column(sa.Column("assigned_at", sa.DateTime(), nullable=True))
        if "escalated_to_id" not in exc_cols:
            batch_op.add_column(sa.Column("escalated_to_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key("fk_exceptions_escalated_to_id", "users", ["escalated_to_id"], ["id"])
        if "escalated_at" not in exc_cols:
            batch_op.add_column(sa.Column("escalated_at", sa.DateTime(), nullable=True))
        if "escalation_reason" not in exc_cols:
            batch_op.add_column(sa.Column("escalation_reason", sa.Text(), nullable=True))

    # CRM lead dedup indexes (additive if no duplicate data exists)
    crm_indexes = {i["name"] for i in inspector.get_indexes("crm_leads")}
    dup_phone = bind.execute(
        sa.text("SELECT tenant_id, phone, COUNT(*) FROM crm_leads GROUP BY tenant_id, phone HAVING COUNT(*) > 1")
    ).fetchall()
    dup_email = bind.execute(
        sa.text(
            "SELECT tenant_id, LOWER(email), COUNT(*) FROM crm_leads "
            "WHERE email IS NOT NULL AND email <> '' GROUP BY tenant_id, LOWER(email) HAVING COUNT(*) > 1"
        )
    ).fetchall()
    if not dup_phone and not dup_email:
        bind.execute(sa.text("UPDATE crm_leads SET email = LOWER(TRIM(email)) WHERE email IS NOT NULL"))
        bind.execute(sa.text("UPDATE crm_leads SET email = NULL WHERE email = ''"))
        if "uq_crm_leads_tenant_phone" not in crm_indexes:
            op.create_index("uq_crm_leads_tenant_phone", "crm_leads", ["tenant_id", "phone"], unique=True)
        if "uq_crm_leads_tenant_email" not in crm_indexes:
            op.create_index("uq_crm_leads_tenant_email", "crm_leads", ["tenant_id", "email"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    for tbl in (
        "payments",
        "quotations",
        "leads",
        "quotation_followup_attempts",
        "retention_assessments",
        "retention_settings",
        "marketing_campaign_recipients",
        "marketing_campaigns",
        "marketing_consents",
        "coupon_approvals",
        "carrier_performance_snapshots",
        "customer_booking_sessions",
        "orders",
        "admin_ai_pending_actions",
        "admin_ai_work_task_states",
        "admin_ai_work_sessions",
        "ai_conversation_assignment_events",
        "ai_messages",
        "ai_conversations",
    ):
        if tbl in tables:
            op.drop_table(tbl)
