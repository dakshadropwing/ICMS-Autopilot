export type AdminAIPriorityLevel = 'P0' | 'P1' | 'P2' | 'P3';
export type AdminAIReportPeriod = 'today' | 'yesterday' | 'week' | 'month';
export interface AdminAIDataSourceError {
    department: string;
    error: string;
}
export interface AdminAIReportMetricItem {
    key: string;
    label: string;
    value: string | number | boolean | null;
    unit?: string | null;
    delta_vs_previous?: number | null;
}
export interface AdminAIDepartmentReportSection {
    department: string;
    label: string;
    available: boolean;
    error?: string | null;
    metrics: AdminAIReportMetricItem[];
    highlights: string[];
    pending_count: number;
}
export interface AdminAIDailyReport {
    reporting_period: string;
    period_start_utc: string;
    period_end_utc: string;
    timezone: string;
    data_freshness: string;
    source_departments: string[];
    departments: AdminAIDepartmentReportSection[];
    department_with_most_pending_work?: string | null;
    total_pending_work_count: number;
    observations: string[];
    missing_or_unavailable: AdminAIDataSourceError[];
    recommended_next_actions: string[];
    comparison?: Record<string, unknown> | null;
}
export interface AdminAIOverviewKPIs {
    timezone: string;
    data_freshness: string;
    shipments_today: number;
    in_transit_shipments: number;
    delivered_today: number;
    delayed_shipments: number;
    revenue_today_inr: number;
    collected_payments_today_inr: number;
    pending_customer_kyc: number;
    pending_business_verification: number;
    overdue_crm_followups: number;
    pending_pickups: number;
    open_exceptions: number;
    unreconciled_cash_count: number;
    unreconciled_cash_inr: number;
    pending_invoices: number;
    open_support_tickets: number;
    total_actionable_tasks: number;
    priority_counts: Record<string, number>;
    missing_sources: AdminAIDataSourceError[];
}
export interface AdminAIPriorityExplanation {
    priority: AdminAIPriorityLevel;
    score: number;
    overridden: boolean;
    why_priority: string;
    delay_consequence: string;
    ranking_reason: string;
    factors: Record<string, unknown>;
}
export interface AdminAIPendingTask {
    task_id: string;
    source_module: string;
    department: string;
    record_type: string;
    record_id: string;
    title: string;
    description: string;
    priority: AdminAIPriorityLevel;
    priority_score: number;
    priority_overridden: boolean;
    priority_explanation: AdminAIPriorityExplanation;
    status: string;
    pending_since?: string | null;
    pending_duration_hours?: number | null;
    sla_deadline?: string | null;
    sla_breached: boolean;
    business_impact: string;
    financial_impact_inr?: number | null;
    recommended_action: string;
    recommended_tool?: string | null;
    can_execute_in_chat: boolean;
    requires_secure_handoff: boolean;
    handoff_reason?: string | null;
    record_url: string;
    assigned_user_id?: number | null;
    metadata: Record<string, unknown>;
}
export interface AdminAIPendingWorkList {
    total: number;
    offset: number;
    limit: number;
    priority_distribution: Record<string, number>;
    department_counts: Record<string, number>;
    items: AdminAIPendingTask[];
    missing_sources: AdminAIDataSourceError[];
}
export interface AdminAIProactiveInsight {
    insight_id: string;
    category: string;
    department: string;
    severity: AdminAIPriorityLevel;
    title: string;
    detail: string;
    count: number;
    recommended_action: string;
    related_task_id?: string | null;
    record_url?: string | null;
}
export interface AdminAIInsightsList {
    generated_at: string;
    total: number;
    items: AdminAIProactiveInsight[];
    missing_sources: AdminAIDataSourceError[];
}
export interface AdminAIWorkSessionProgress {
    total_tasks: number;
    completed_tasks: number;
    skipped_tasks: number;
    deferred_tasks: number;
    blocked_tasks: number;
    awaiting_handoff_tasks: number;
    remaining_tasks: number;
    current_task_number: number;
    completion_percentage: number;
}
export interface AdminAIWorkTaskState {
    task_id: string;
    source_module: string;
    department: string;
    record_type: string;
    record_id: string;
    record_url?: string | null;
    title: string;
    description?: string | null;
    business_impact: string;
    recommended_action?: string | null;
    recommended_tool?: string | null;
    priority: AdminAIPriorityLevel;
    priority_score: number;
    priority_overridden: boolean;
    priority_reason?: string | null;
    status: string;
    requires_secure_handoff: boolean;
    pending_since?: string | null;
    pending_duration_hours?: number | null;
    sla_deadline?: string | null;
    defer_reason?: string | null;
    block_reason?: string | null;
    last_error?: string | null;
    verification_result?: Record<string, unknown> | null;
    can_execute_in_chat: boolean;
    priority_explanation?: AdminAIPriorityExplanation | null;
}
export interface AdminAIWorkSession {
    session_id: string;
    title?: string | null;
    status: string;
    timezone: string;
    conversation_session_id?: string | null;
    current_task_id?: string | null;
    current_task?: AdminAIWorkTaskState | null;
    next_task?: AdminAIWorkTaskState | null;
    progress: AdminAIWorkSessionProgress;
    tasks: AdminAIWorkTaskState[];
    resumed_summary?: string | null;
    created_at: string;
    last_activity_at: string;
    completed_at?: string | null;
}
export interface AdminAIWorkSessionSummary {
    session_id: string;
    title?: string | null;
    status: string;
    current_task_id?: string | null;
    progress: AdminAIWorkSessionProgress;
    created_at: string;
    last_activity_at: string;
    completed_at?: string | null;
}
export interface AdminAIActionRecord {
    action_id: string;
    action_type: string;
    tool_name?: string | null;
    intent?: string | null;
    task_id?: string | null;
    summary: string;
    payload: Record<string, unknown>;
    status: string;
    requires_confirmation: boolean;
    expires_at: string;
    executed_at?: string | null;
    result?: Record<string, unknown> | null;
    error?: string | null;
}
export interface AdminAITaskActionResponse {
    task?: AdminAIWorkTaskState | null;
    work_session: AdminAIWorkSession;
    pending_action?: AdminAIActionRecord | null;
    secure_handoff?: {
        required: boolean;
        task_id: string;
        title: string;
        record_url: string;
        reason: string;
    } | null;
    verified: boolean;
    message: string;
}
export interface AdminAIChatResponse {
    reply: string;
    session_id: string;
    intent: string;
    department?: string | null;
    status: string;
    work_session?: AdminAIWorkSession | null;
    report?: AdminAIDailyReport | null;
    pending_work?: AdminAIPendingWorkList | null;
    insights?: AdminAIInsightsList | null;
    current_task?: AdminAIWorkTaskState | null;
    pending_action?: AdminAIActionRecord | null;
    secure_handoff?: {
        required: boolean;
        task_id: string;
        title: string;
        record_url: string;
        reason: string;
    } | null;
    knowledge_sources: Array<{
        id: string;
        title: string;
        category: string;
    }>;
    tool_results: Array<Record<string, unknown>>;
    options: Array<Record<string, unknown>>;
    staff_breakdown: Array<Record<string, unknown>>;
    requires_ceo_approval: boolean;
}
export interface AdminAIHistoryResponse {
    conversations: Array<{
        session_id: string;
        title: string;
        pinned: boolean;
        work_session_id?: string | null;
        last_message_at: string;
        message_count: number;
        last_intent?: string | null;
        last_preview?: string | null;
    }>;
    work_sessions: AdminAIWorkSessionSummary[];
    recent_actions: Array<{
        id: number;
        action: string;
        entity_type?: string | null;
        entity_id?: string | null;
        actor_email?: string | null;
        actor_role?: string | null;
        reason?: string | null;
        new_value?: string | null;
        created_at: string;
    }>;
}
export interface AdminAICapabilities {
    role: string;
    tenant_id: number;
    timezone: string;
    allowed_departments: string[];
    allowed_concierge_intents: string[];
    registered_tools_count: number;
    direct_execution_enabled: boolean;
    restrictions: string[];
}
export declare const adminAiApi: {
    chat: (payload: {
        message: string;
        session_id?: string | null;
        work_session_id?: string | null;
        idempotency_key?: string | null;
    }) => Promise<AdminAIChatResponse>;
    getOverview: () => Promise<AdminAIOverviewKPIs>;
    getDailyReport: (period?: AdminAIReportPeriod, compare?: boolean) => Promise<AdminAIDailyReport>;
    getPendingWork: (params?: {
        department?: string;
        priority?: AdminAIPriorityLevel;
        limit?: number;
        offset?: number;
    }) => Promise<AdminAIPendingWorkList>;
    getInsights: () => Promise<AdminAIInsightsList>;
    listWorkSessions: () => Promise<AdminAIWorkSessionSummary[]>;
    createWorkSession: (payload?: {
        title?: string;
        department?: string;
        priority?: AdminAIPriorityLevel;
        conversation_session_id?: string;
    }) => Promise<AdminAIWorkSession>;
    getWorkSession: (sessionId: string) => Promise<AdminAIWorkSession>;
    resumeWorkSession: (sessionId: string) => Promise<AdminAIWorkSession>;
    pauseWorkSession: (sessionId: string) => Promise<AdminAIWorkSession>;
    prioritizeTask: (taskId: string, payload: {
        priority: AdminAIPriorityLevel;
        reason?: string;
        work_session_id?: string;
    }) => Promise<AdminAITaskActionResponse>;
    skipTask: (taskId: string, payload?: {
        reason?: string;
        work_session_id?: string;
    }) => Promise<AdminAITaskActionResponse>;
    deferTask: (taskId: string, payload: {
        reason: string;
        defer_hours?: number;
        work_session_id?: string;
    }) => Promise<AdminAITaskActionResponse>;
    executeTask: (taskId: string, payload?: {
        work_session_id?: string;
        action?: string;
        arguments?: Record<string, unknown>;
        idempotency_key?: string;
    }) => Promise<AdminAITaskActionResponse>;
    verifyTask: (taskId: string, workSessionId?: string) => Promise<AdminAITaskActionResponse>;
    confirmAction: (actionId: string, payload?: {
        idempotency_key?: string;
        note?: string;
    }) => Promise<AdminAITaskActionResponse>;
    cancelAction: (actionId: string) => Promise<AdminAIActionRecord>;
    getHistory: () => Promise<AdminAIHistoryResponse>;
    getConversationMessages: (sessionId: string) => Promise<{
        session_id: string;
        title?: string;
        pinned?: boolean;
        work_session_id?: string | null;
        messages: Array<{
            id: number;
            role: "user" | "assistant";
            content: string;
            intent?: string | null;
            created_at?: string | null;
        }>;
    }>;
    updateConversation: (sessionId: string, payload: {
        title?: string;
        pinned?: boolean;
    }) => Promise<{
        session_id: string;
        title?: string | null;
        pinned: boolean;
    }>;
    deleteConversation: (sessionId: string) => Promise<{
        deleted: boolean;
        session_id: string;
    }>;
    getCapabilities: () => Promise<AdminAICapabilities>;
};
//# sourceMappingURL=admin-ai.d.ts.map