import { request } from './core';
export const developerApi = {
    getOverview: () => request('/developer/overview'),
    listApiKeys: () => request('/developer/api-keys'),
    createApiKey: (payload) => request('/developer/api-keys', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    revokeApiKey: (id) => request(`/developer/api-keys/${id}`, {
        method: 'DELETE',
    }),
    toggleApiKey: (id) => request(`/developer/api-keys/${id}/toggle`, {
        method: 'PATCH',
    }),
    listWebhooks: () => request('/developer/webhooks'),
    createWebhook: (payload) => request('/developer/webhooks', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateWebhook: (id, payload) => request(`/developer/webhooks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
    }),
    deleteWebhook: (id) => request(`/developer/webhooks/${id}`, {
        method: 'DELETE',
    }),
    getWebhookLogs: (id) => request(`/developer/webhooks/${id}/logs`),
    testWebhookPing: (id) => request(`/developer/webhooks/${id}/test-ping`, {
        method: 'POST',
    }),
    regenerateWebhookSecret: (id) => request(`/developer/webhooks/${id}/regenerate-secret`, {
        method: 'POST',
    }),
};
//# sourceMappingURL=developer.js.map