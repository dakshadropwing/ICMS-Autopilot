"""Persistent Admin AI Command Center models:
- AdminAIWorkSession: durable per-admin, per-tenant work sessions holding ordered task queues
- AdminAIWorkTaskState: normalized task state transitions, priority overrides, deferrals & verifications
- AdminAIPendingAction: bound, expiring, single-use confirmation & idempotency records for mutations
"""
import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class AdminAIWorkSession(Base):
    __tablename__ = "admin_ai_work_sessions"
    __table_args__ = (
        Index("ix_admin_ai_ws_tenant_admin_status", "tenant_id", "admin_user_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String, nullable=False, unique=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    admin_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    title = Column(String, nullable=True)
    status = Column(String, nullable=False, default="active")  # active | paused | completed
    timezone = Column(String, nullable=False, default="Asia/Kolkata")
    department_filter = Column(String, nullable=True)
    priority_filter = Column(String, nullable=True)

    conversation_session_id = Column(String, nullable=True, index=True)
    current_task_id = Column(String, nullable=True)
    task_order = Column(JSON, nullable=False, default=list)
    completion_summary = Column(JSON, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    last_activity_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)

    tasks = relationship(
        "AdminAIWorkTaskState",
        back_populates="work_session",
        cascade="all, delete-orphan",
    )


class AdminAIWorkTaskState(Base):
    __tablename__ = "admin_ai_work_task_states"
    __table_args__ = (
        UniqueConstraint("work_session_id", "task_id", name="uq_admin_ai_task_session_id"),
        Index("ix_admin_ai_task_tenant_status", "tenant_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    work_session_id = Column(Integer, ForeignKey("admin_ai_work_sessions.id"), nullable=False, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    task_id = Column(String, nullable=False, index=True)

    source_module = Column(String, nullable=False, index=True)
    record_type = Column(String, nullable=False)
    record_id = Column(String, nullable=False)
    record_url = Column(String, nullable=True)

    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    business_impact = Column(String, nullable=False, default="medium")
    recommended_action = Column(Text, nullable=True)
    recommended_tool = Column(String, nullable=True)

    priority = Column(String, nullable=False, default="P2")  # P0 | P1 | P2 | P3
    priority_score = Column(Float, nullable=False, default=40.0)
    priority_overridden = Column(Boolean, nullable=False, default=False)
    priority_reason = Column(Text, nullable=True)

    # pending | in_progress | completed | skipped | deferred | blocked | awaiting_handoff
    status = Column(String, nullable=False, default="pending")
    requires_secure_handoff = Column(Boolean, nullable=False, default=False)
    pending_since = Column(DateTime, nullable=True)
    sla_deadline = Column(DateTime, nullable=True)

    defer_reason = Column(Text, nullable=True)
    deferred_until = Column(DateTime, nullable=True)
    block_reason = Column(Text, nullable=True)
    verification_result = Column(JSON, nullable=True)
    last_error = Column(Text, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)

    work_session = relationship("AdminAIWorkSession", back_populates="tasks")


class AdminAIPendingAction(Base):
    __tablename__ = "admin_ai_pending_actions"
    __table_args__ = (
        Index("ix_admin_ai_action_owner_status", "tenant_id", "user_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    action_id = Column(String, nullable=False, unique=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    work_session_id = Column(Integer, ForeignKey("admin_ai_work_sessions.id"), nullable=True, index=True)
    session_id = Column(String, nullable=True, index=True)
    task_id = Column(String, nullable=True, index=True)

    action_type = Column(String, nullable=False)  # tool_execute | task_execute | priority_override
    tool_name = Column(String, nullable=True)
    intent = Column(String, nullable=True)
    summary = Column(Text, nullable=False)

    payload_json = Column(JSON, nullable=False, default=dict)
    payload_hash = Column(String, nullable=False)
    idempotency_key = Column(String, nullable=True, index=True)

    # pending | executed | failed | cancelled | expired
    status = Column(String, nullable=False, default="pending")
    result_json = Column(JSON, nullable=True)
    error = Column(Text, nullable=True)

    expires_at = Column(DateTime, nullable=False)
    executed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
