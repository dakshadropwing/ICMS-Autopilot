import { request } from './core';
export const tenantApi = {
    getSubscription: () => request('/api/tenant/subscription'),
    getPlans: () => request('/api/tenant/subscription/plans'),
    requestUpgrade: (payload) => request('/api/tenant/subscription/upgrade-request', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getPlugins: () => request('/api/tenant/plugins'),
    getPlugin: (pluginKey) => request(`/api/tenant/plugins/${pluginKey}`),
    togglePlugin: (pluginKey, enabled, config) => request(`/api/tenant/plugins/${pluginKey}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ enabled, config }),
    }),
    updatePluginConfig: (pluginKey, config) => request(`/api/tenant/plugins/${pluginKey}/config`, {
        method: 'PATCH',
        body: JSON.stringify({ config }),
    }),
    getBranding: () => request('/api/tenant/branding'),
    updateBranding: (data) => request('/api/tenant/branding', {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    getDomains: () => request('/api/tenant/domains'),
    addDomain: (data) => request('/api/tenant/domains', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    deleteDomain: (domainId) => request(`/api/tenant/domains/${domainId}`, {
        method: 'DELETE',
    }),
    getSmtpConfig: () => request('/api/tenant/integrations/smtp'),
    updateSmtpConfig: (data) => request('/api/tenant/integrations/smtp', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    testSmtpConfig: (testEmail) => request('/api/tenant/integrations/smtp/test', {
        method: 'POST',
        body: JSON.stringify({ test_email: testEmail }),
    }),
    getRazorpayConfig: () => request('/api/tenant/integrations/razorpay'),
    updateRazorpayConfig: (data) => request('/api/tenant/integrations/razorpay', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    testRazorpayConfig: () => request('/api/tenant/integrations/razorpay/test', {
        method: 'POST',
    }),
};
//# sourceMappingURL=tenant.js.map