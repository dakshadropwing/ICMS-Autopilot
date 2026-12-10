/**
 * @uniex/api-client — Admin AI Command Center API client (/api/admin-ai/*)
 */
import { request } from './core';
export const adminAiApi = {
    chat: (payload) => request('/api/admin-ai/chat', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getOverview: () => request('/api/admin-ai/overview'),
    getDailyReport: (period = 'today', compare = false) => request(`/api/admin-ai/daily-report?period=${encodeURIComponent(period)}&compare=${compare ? 'true' : 'false'}`),
    getPendingWork: (params) => {
        const qs = new URLSearchParams();
        if (params?.department)
            qs.set('department', params.department);
        if (params?.priority)
            qs.set('priority', params.priority);
        if (params?.limit != null)
            qs.set('limit', String(params.limit));
        if (params?.offset != null)
            qs.set('offset', String(params.offset));
        const qStr = qs.toString();
        return request(`/api/admin-ai/pending-work${qStr ? `?${qStr}` : ''}`);
    },
    getInsights: () => request('/api/admin-ai/insights'),
    listWorkSessions: () => request('/api/admin-ai/work-sessions'),
    createWorkSession: (payload) => request('/api/admin-ai/work-sessions', {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
    }),
    getWorkSession: (sessionId) => request(`/api/admin-ai/work-sessions/${encodeURIComponent(sessionId)}`),
    resumeWorkSession: (sessionId) => request(`/api/admin-ai/work-sessions/${encodeURIComponent(sessionId)}/resume`, {
        method: 'POST',
    }),
    pauseWorkSession: (sessionId) => request(`/api/admin-ai/work-sessions/${encodeURIComponent(sessionId)}/pause`, {
        method: 'POST',
    }),
    prioritizeTask: (taskId, payload) => request(`/api/admin-ai/tasks/${encodeURIComponent(taskId)}/prioritize`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    skipTask: (taskId, payload) => request(`/api/admin-ai/tasks/${encodeURIComponent(taskId)}/skip`, {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
    }),
    deferTask: (taskId, payload) => request(`/api/admin-ai/tasks/${encodeURIComponent(taskId)}/defer`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    executeTask: (taskId, payload) => request(`/api/admin-ai/tasks/${encodeURIComponent(taskId)}/execute`, {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
    }),
    verifyTask: (taskId, workSessionId) => request(`/api/admin-ai/tasks/${encodeURIComponent(taskId)}/verify${workSessionId ? `?work_session_id=${encodeURIComponent(workSessionId)}` : ''}`, { method: 'POST' }),
    confirmAction: (actionId, payload) => request(`/api/admin-ai/actions/${encodeURIComponent(actionId)}/confirm`, {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
    }),
    cancelAction: (actionId) => request(`/api/admin-ai/actions/${encodeURIComponent(actionId)}/cancel`, {
        method: 'POST',
    }),
    getHistory: () => request('/api/admin-ai/history'),
    getConversationMessages: (sessionId) => request(`/api/admin-ai/history/${encodeURIComponent(sessionId)}`),
    updateConversation: (sessionId, payload) => request(`/api/admin-ai/history/${encodeURIComponent(sessionId)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    deleteConversation: (sessionId) => request(`/api/admin-ai/history/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
    getCapabilities: () => request('/api/admin-ai/capabilities'),
};
//# sourceMappingURL=admin-ai.js.map