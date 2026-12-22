/**
 * Staff Management & Staff AI Agent APIs (Administration & Tools Prompt 2)
 */
import { request } from './core';
export const staffAdminApi = {
    getOverview: () => request('/api/admin/staff/overview'),
    listStaff: (params) => {
        const q = new URLSearchParams();
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '')
                    q.set(k, String(v));
            });
        }
        const qs = q.toString();
        return request(`/api/admin/staff${qs ? `?${qs}` : ''}`);
    },
    exportCsvUrl: (params) => {
        const q = new URLSearchParams();
        if (params?.q)
            q.set('q', params.q);
        if (params?.role)
            q.set('role', params.role);
        if (params?.employment_status)
            q.set('employment_status', params.employment_status);
        const qs = q.toString();
        return `/api/admin/staff/export${qs ? `?${qs}` : ''}`;
    },
    getProfile: (userId) => request(`/api/admin/staff/${userId}/profile`),
    createStaff: (payload) => request('/api/admin/staff', { method: 'POST', body: JSON.stringify(payload) }),
    updateStaff: (userId, payload) => request(`/api/admin/staff/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    applyLifecycle: (userId, payload) => request(`/api/admin/staff/${userId}/lifecycle`, { method: 'POST', body: JSON.stringify(payload) }),
    deleteStaff: (userId, reason) => request(`/api/admin/staff/${userId}${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`, { method: 'DELETE' }),
    runAutomationScan: () => request('/api/admin/staff/automation/scan', { method: 'POST', body: JSON.stringify({}) }),
    sendAgentMessage: (message, sessionId) => request('/api/admin/staff/agent/message', {
        method: 'POST',
        body: JSON.stringify({ message, session_id: sessionId }),
    }),
    confirmAgentAction: (confirmation_token, opts) => request('/api/admin/staff/agent/confirm', {
        method: 'POST',
        body: JSON.stringify({ confirmation_token, ...(opts || {}) }),
    }),
    listRoles: () => request('/api/rbac/roles'),
    listPermissions: () => request('/api/rbac/permissions'),
};
//# sourceMappingURL=staff.js.map