/**
 * Customer support ticket APIs
 */
import { request } from './core';
export const supportApi = {
    createTicket: (data) => request('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listTickets: () => request('/api/support/tickets'),
    getTicket: (id) => request(`/api/support/tickets/${id}`),
    trackTicketByNumber: (ticketNumber) => request(`/api/support/track/${encodeURIComponent(ticketNumber.trim().toUpperCase())}`),
    reply: (id, message) => request(`/api/support/tickets/${id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message }),
    }),
    adminAll: (status, category, priority) => {
        const params = new URLSearchParams();
        if (status)
            params.set('status', status);
        if (category)
            params.set('category', category);
        if (priority)
            params.set('priority', priority);
        const qs = params.toString();
        return request(`/api/support/admin/all${qs ? `?${qs}` : ''}`);
    },
    adminUpdateStatus: (id, status) => request(`/api/support/admin/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    }),
};
export const helpdeskAdminApi = {
    getOverview: () => request('/api/support/admin/overview'),
    listTickets: (params) => {
        const qs = new URLSearchParams();
        if (params?.q)
            qs.set('q', params.q);
        if (params?.status && params.status !== 'all')
            qs.set('status', params.status);
        if (params?.priority && params.priority !== 'all')
            qs.set('priority', params.priority);
        if (params?.category && params.category !== 'all')
            qs.set('category', params.category);
        if (params?.assigned_to_id)
            qs.set('assigned_to_id', String(params.assigned_to_id));
        if (params?.escalated_only)
            qs.set('escalated_only', 'true');
        if (params?.overdue_only)
            qs.set('overdue_only', 'true');
        if (params?.awaiting_staff_only)
            qs.set('awaiting_staff_only', 'true');
        if (params?.sort_by)
            qs.set('sort_by', params.sort_by);
        if (params?.sort_order)
            qs.set('sort_order', params.sort_order);
        if (params?.skip !== undefined)
            qs.set('skip', String(params.skip));
        if (params?.limit !== undefined)
            qs.set('limit', String(params.limit));
        const qstr = qs.toString();
        return request(`/api/support/admin/tickets${qstr ? `?${qstr}` : ''}`);
    },
    createTicket: (payload) => request('/api/support/admin/tickets', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getTicketDetail: (ticketId) => request(`/api/support/admin/tickets/${ticketId}`),
    updateTicket: (ticketId, payload) => request(`/api/support/admin/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    addReplyOrNote: (ticketId, payload) => request(`/api/support/admin/tickets/${ticketId}/reply`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    uploadAttachment: (ticketId, input) => {
        const formData = new FormData();
        formData.append('message', input.message || 'Attached evidence file');
        formData.append('is_internal_note', input.is_internal_note ? 'true' : 'false');
        formData.append('file', input.file, input.file.name);
        return request(`/api/support/admin/tickets/${ticketId}/attachment`, {
            method: 'POST',
            body: formData,
        });
    },
    assignTicket: (ticketId, payload) => request(`/api/support/admin/tickets/${ticketId}/assign`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    escalateTicket: (ticketId, payload) => request(`/api/support/admin/tickets/${ticketId}/escalate`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    transitionStatus: (ticketId, payload) => request(`/api/support/admin/tickets/${ticketId}/transition`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    listSlaPolicies: () => request('/api/support/admin/sla-policies'),
    upsertSlaPolicy: (payload) => request('/api/support/admin/sla-policies', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getAnalytics: () => request('/api/support/admin/analytics'),
    runSlaScan: () => request('/api/support/admin/automation/sla-scan', {
        method: 'POST',
    }),
    agentMessage: (payload) => request('/api/support/admin/agent/message', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    agentConfirm: (confirmationToken) => request('/api/support/admin/agent/confirm', {
        method: 'POST',
        body: JSON.stringify({ confirmation_token: confirmationToken }),
    }),
};
//# sourceMappingURL=support.js.map