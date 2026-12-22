/**
 * Staff incentive management APIs
 */
import { request } from './core';
export const incentivesApi = {
    getMyIncentives: () => request('/api/incentives/my-incentives'),
    getAdminSummary: (staffId, periodMonth) => {
        const q = new URLSearchParams();
        if (staffId)
            q.set('staff_id', String(staffId));
        if (periodMonth)
            q.set('period_month', periodMonth);
        const qs = q.toString();
        return request(`/api/incentives/admin/summary${qs ? `?${qs}` : ''}`);
    },
    listPolicies: () => request('/api/incentives/admin/policies'),
    createPolicy: (payload) => request('/api/incentives/admin/policies', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    calculatePeriod: (period_month, dry_run = true) => request('/api/incentives/admin/calculate', {
        method: 'POST',
        body: JSON.stringify({ period_month, dry_run }),
    }),
    queryAgent: (message, period_month) => request('/api/incentives/admin/agent/query', {
        method: 'POST',
        body: JSON.stringify({ message, period_month }),
    }),
    transitionWorkflow: (id, action, reason) => request(`/api/incentives/admin/${id}/workflow`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
    }),
    adjustIncentive: (id, deduction_amount, reason) => request(`/api/incentives/admin/${id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ deduction_amount, reason }),
    }),
    settleIncentive: (id) => request(`/api/incentives/admin/${id}/settle`, {
        method: 'POST',
    }),
};
//# sourceMappingURL=incentives.js.map