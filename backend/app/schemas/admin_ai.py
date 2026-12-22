"""Typed Pydantic schemas for the UniEx AI Admin Command Center."""
import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


PriorityLevel = Literal["P0", "P1", "P2", "P3"]
TaskStatus = Literal["pending", "in_progress", "completed", "skipped", "deferred", "blocked", "awaiting_handoff"]
ReportPeriod = Literal["today", "yesterday", "week", "month"]


class DataSourceError(BaseModel):
    department: str
    error: str


class ReportMetricItem(BaseModel):
    key: str
    label: str
    value: Any
    unit: Optional[str] = None
    delta_vs_previous: Optional[float] = None


class DepartmentReportSection(BaseModel):
    department: str
    label: str
    available: bool = True
    error: Optional[str] = None
    metrics: List[ReportMetricItem] = Field(default_factory=list)
    highlights: List[str] = Field(default_factory=list)
    pending_count: int = 0


class DailyReportOut(BaseModel):
    reporting_period: str
    period_start_utc: str
    period_end_utc: str
    timezone: str
    data_freshness: str
    source_departments: List[str] = Field(default_factory=list)
    departments: List[DepartmentReportSection] = Field(default_factory=list)
    department_with_most_pending_work: Optional[str] = None
    total_pending_work_count: int = 0
    observations: List[str] = Field(default_factory=list)
    missing_or_unavailable: List[DataSourceError] = Field(default_factory=list)
    recommended_next_actions: List[str] = Field(default_factory=list)
    comparison: Optional[Dict[str, Any]] = None


class OverviewKPIsOut(BaseModel):
    timezone: str
    data_freshness: str
    shipments_today: int = 0
    in_transit_shipments: int = 0
    delivered_today: int = 0
    delayed_shipments: int = 0
    revenue_today_inr: float = 0.0
    collected_payments_today_inr: float = 0.0
    pending_customer_kyc: int = 0
    pending_business_verification: int = 0
    overdue_crm_followups: int = 0
    pending_pickups: int = 0
    open_exceptions: int = 0
    unreconciled_cash_count: int = 0
    unreconciled_cash_inr: float = 0.0
    pending_invoices: int = 0
    open_support_tickets: int = 0
    total_actionable_tasks: int = 0
    priority_counts: Dict[str, int] = Field(default_factory=dict)
    missing_sources: List[DataSourceError] = Field(default_factory=list)


class PriorityExplanationOut(BaseModel):
    priority: PriorityLevel
    score: float
    overridden: bool = False
    why_priority: str
    delay_consequence: str
    ranking_reason: str
    factors: Dict[str, Any] = Field(default_factory=dict)


class PendingTaskOut(BaseModel):
    task_id: str
    source_module: str
    department: str
    record_type: str
    record_id: str
    title: str
    description: str
    priority: PriorityLevel
    priority_score: float
    priority_overridden: bool = False
    priority_explanation: PriorityExplanationOut
    status: str = "pending"
    pending_since: Optional[str] = None
    pending_duration_hours: Optional[float] = None
    sla_deadline: Optional[str] = None
    sla_breached: bool = False
    business_impact: str = "medium"
    financial_impact_inr: Optional[float] = None
    recommended_action: str
    recommended_tool: Optional[str] = None
    can_execute_in_chat: bool = False
    requires_secure_handoff: bool = False
    handoff_reason: Optional[str] = None
    record_url: str
    assigned_user_id: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class PendingWorkListOut(BaseModel):
    total: int
    offset: int
    limit: int
    priority_distribution: Dict[str, int] = Field(default_factory=dict)
    department_counts: Dict[str, int] = Field(default_factory=dict)
    items: List[PendingTaskOut] = Field(default_factory=list)
    missing_sources: List[DataSourceError] = Field(default_factory=list)


class ProactiveInsightOut(BaseModel):
    insight_id: str
    category: str
    department: str
    severity: PriorityLevel
    title: str
    detail: str
    count: int = 1
    recommended_action: str
    related_task_id: Optional[str] = None
    record_url: Optional[str] = None


class InsightsListOut(BaseModel):
    generated_at: str
    total: int
    items: List[ProactiveInsightOut] = Field(default_factory=list)
    missing_sources: List[DataSourceError] = Field(default_factory=list)


class WorkSessionProgressOut(BaseModel):
    total_tasks: int = 0
    completed_tasks: int = 0
    skipped_tasks: int = 0
    deferred_tasks: int = 0
    blocked_tasks: int = 0
    awaiting_handoff_tasks: int = 0
    remaining_tasks: int = 0
    current_task_number: int = 0
    completion_percentage: float = 0.0


class WorkTaskStateOut(BaseModel):
    task_id: str
    source_module: str
    department: str
    record_type: str
    record_id: str
    record_url: Optional[str] = None
    title: str
    description: Optional[str] = None
    business_impact: str
    recommended_action: Optional[str] = None
    recommended_tool: Optional[str] = None
    priority: str
    priority_score: float
    priority_overridden: bool = False
    priority_reason: Optional[str] = None
    status: str
    requires_secure_handoff: bool = False
    pending_since: Optional[str] = None
    pending_duration_hours: Optional[float] = None
    sla_deadline: Optional[str] = None
    defer_reason: Optional[str] = None
    block_reason: Optional[str] = None
    last_error: Optional[str] = None
    verification_result: Optional[Dict[str, Any]] = None
    can_execute_in_chat: bool = False
    priority_explanation: Optional[PriorityExplanationOut] = None


class WorkSessionOut(BaseModel):
    session_id: str
    title: Optional[str] = None
    status: str
    timezone: str
    conversation_session_id: Optional[str] = None
    current_task_id: Optional[str] = None
    current_task: Optional[WorkTaskStateOut] = None
    next_task: Optional[WorkTaskStateOut] = None
    progress: WorkSessionProgressOut
    tasks: List[WorkTaskStateOut] = Field(default_factory=list)
    resumed_summary: Optional[str] = None
    created_at: str
    last_activity_at: str
    completed_at: Optional[str] = None


class WorkSessionSummaryOut(BaseModel):
    session_id: str
    title: Optional[str] = None
    status: str
    current_task_id: Optional[str] = None
    progress: WorkSessionProgressOut
    created_at: str
    last_activity_at: str
    completed_at: Optional[str] = None


class WorkSessionCreateIn(BaseModel):
    title: Optional[str] = None
    department: Optional[str] = None
    priority: Optional[PriorityLevel] = None
    conversation_session_id: Optional[str] = None


class TaskPrioritizeIn(BaseModel):
    priority: PriorityLevel
    reason: Optional[str] = None
    work_session_id: Optional[str] = None


class TaskSkipIn(BaseModel):
    reason: Optional[str] = None
    work_session_id: Optional[str] = None


class TaskDeferIn(BaseModel):
    reason: str = Field(..., min_length=2, max_length=500)
    defer_hours: int = Field(default=24, ge=1, le=720)
    work_session_id: Optional[str] = None


class TaskExecuteIn(BaseModel):
    work_session_id: Optional[str] = None
    action: Optional[str] = None
    arguments: Dict[str, Any] = Field(default_factory=dict)
    idempotency_key: Optional[str] = None


class ActionRecordOut(BaseModel):
    action_id: str
    action_type: str
    tool_name: Optional[str] = None
    intent: Optional[str] = None
    task_id: Optional[str] = None
    summary: str
    payload: Dict[str, Any] = Field(default_factory=dict)
    status: str
    requires_confirmation: bool = True
    expires_at: str
    executed_at: Optional[str] = None
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


class TaskActionResponseOut(BaseModel):
    task: Optional[WorkTaskStateOut] = None
    work_session: WorkSessionOut
    pending_action: Optional[ActionRecordOut] = None
    secure_handoff: Optional[Dict[str, Any]] = None
    verified: bool = False
    message: str


class ActionConfirmIn(BaseModel):
    confirm: bool = True
    idempotency_key: Optional[str] = None
    note: Optional[str] = None


class AdminAIChatIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_id: Optional[str] = None
    work_session_id: Optional[str] = None
    idempotency_key: Optional[str] = None
    agent_mode: Optional[str] = None


class AdminAIChatOut(BaseModel):
    reply: str
    session_id: str
    intent: str
    department: Optional[str] = None
    status: str
    work_session: Optional[WorkSessionOut] = None
    report: Optional[DailyReportOut] = None
    pending_work: Optional[PendingWorkListOut] = None
    insights: Optional[InsightsListOut] = None
    current_task: Optional[WorkTaskStateOut] = None
    pending_action: Optional[ActionRecordOut] = None
    secure_handoff: Optional[Dict[str, Any]] = None
    knowledge_sources: List[Dict[str, Any]] = Field(default_factory=list)
    tool_results: List[Dict[str, Any]] = Field(default_factory=list)
    options: List[Dict[str, Any]] = Field(default_factory=list)
    staff_breakdown: List[Dict[str, Any]] = Field(default_factory=list)
    requires_ceo_approval: bool = False


class KnowledgeAnswerOut(BaseModel):
    query: str
    answer: str
    sources: List[Dict[str, Any]] = Field(default_factory=list)
    suggested_routes: List[Dict[str, str]] = Field(default_factory=list)


class ConversationHistoryItemOut(BaseModel):
    session_id: str
    title: str
    pinned: bool = False
    work_session_id: Optional[str] = None
    last_message_at: str
    message_count: int
    last_intent: Optional[str] = None
    last_preview: Optional[str] = None


class ConversationUpdateIn(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=120)
    pinned: Optional[bool] = None


class AuditActionHistoryItemOut(BaseModel):
    id: int
    action: str
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    actor_email: Optional[str] = None
    actor_role: Optional[str] = None
    reason: Optional[str] = None
    new_value: Optional[str] = None
    created_at: str


class HistoryListOut(BaseModel):
    conversations: List[ConversationHistoryItemOut] = Field(default_factory=list)
    work_sessions: List[WorkSessionSummaryOut] = Field(default_factory=list)
    recent_actions: List[AuditActionHistoryItemOut] = Field(default_factory=list)


class CapabilitiesOut(BaseModel):
    role: str
    tenant_id: int
    timezone: str
    allowed_departments: List[str] = Field(default_factory=list)
    allowed_concierge_intents: List[str] = Field(default_factory=list)
    registered_tools_count: int = 0
    direct_execution_enabled: bool = False
    restrictions: List[str] = Field(default_factory=list)
