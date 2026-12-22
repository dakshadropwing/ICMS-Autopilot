/**
 * Coupon and discount code APIs
 */
import { request } from './core';
export const couponsApi = {
    validate: (data) => request('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    sendStudentOtp: (data) => request('/api/coupons/student/send-otp', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    verifyStudentOtp: (data) => request('/api/coupons/student/verify-otp', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    adminList: () => request('/api/coupons/admin'),
    adminCreate: (data) => request('/api/coupons/admin', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    adminUpdate: (id, data) => request(`/api/coupons/admin/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    adminDelete: (id) => request(`/api/coupons/admin/${id}`, { method: 'DELETE' }),
};
export const promoAdminApi = {
    getOverview: () => request('/api/coupons/admin/overview'),
    listDirectory: (params) => {
        const q = new URLSearchParams();
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '')
                    q.set(k, String(v));
            });
        }
        const qs = q.toString();
        return request(`/api/coupons/admin/directory${qs ? `?${qs}` : ''}`);
    },
    exportCsvUrl: (status) => `/api/coupons/admin/export${status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''}`,
    createCampaign: (payload) => request('/api/coupons/admin/campaigns', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getDetail: (id) => request(`/api/coupons/admin/campaigns/${id}`),
    transitionLifecycle: (id, payload) => request(`/api/coupons/admin/campaigns/${id}/lifecycle`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    validateRedemption: (payload) => request('/api/coupons/admin/validate-redemption', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getAnalytics: () => request('/api/coupons/admin/analytics'),
    sendAgentMessage: (message, session_id) => request('/api/coupons/admin/agent/message', {
        method: 'POST',
        body: JSON.stringify({ message, session_id }),
    }),
    confirmAgentAction: (confirmation_token) => request('/api/coupons/admin/agent/confirm', { method: 'POST', body: JSON.stringify({ confirmation_token }) }),
};
//# sourceMappingURL=coupons.js.map