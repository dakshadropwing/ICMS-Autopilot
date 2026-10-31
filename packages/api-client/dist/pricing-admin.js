/**
 * Pricing administration APIs
 */
import { request } from './core';
export const pricingAdminApi = {
    getConfig: () => request('/api/pricing/config'),
    updateConfig: (data) => request('/api/pricing/config', {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    /** List active country rate overrides (all or filtered) */
    listCountryOverrides: (params) => {
        const q = new URLSearchParams();
        if (params?.search)
            q.set('search', params.search);
        if (params?.include_inactive)
            q.set('include_inactive', 'true');
        const qs = q.toString();
        return request(`/api/pricing/config${qs ? `?${qs}` : ''}`).then(
        // The config endpoint nests country_overrides; extract them
        (data) => (data?.country_overrides ?? []));
    },
    createOverride: (data) => request('/api/pricing/rate-override', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateOverride: (data) => request('/api/pricing/rate-override', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    deleteOverride: (id) => request(`/api/pricing/rate-override/${id}`, {
        method: 'DELETE',
    }),
    /** List customer pricing rules for a specific user */
    listCustomerPricingRules: (userId) => request(`/api/admin/users/${userId}/pricing-rules`),
    createCustomerPricingRule: (userId, data) => request(`/api/admin/users/${userId}/pricing-rules`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateCustomerPricingRule: (userId, ruleId, data) => request(`/api/admin/users/${userId}/pricing-rules/${ruleId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteCustomerPricingRule: (userId, ruleId) => request(`/api/admin/users/${userId}/pricing-rules/${ruleId}`, {
        method: 'DELETE',
    }),
    refreshCache: () => request('/api/pricing/refresh-cache', {
        method: 'POST',
    }),
};
//# sourceMappingURL=pricing-admin.js.map