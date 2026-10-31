import { request } from './core';
export const developerApi = {
    getOverview: () => request('/api/developer/overview'),
    listApiKeys: () => request('/api/developer/api-keys'),
    createApiKey: (payload) => request('/api/developer/api-keys', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    revokeApiKey: (id) => request(`/api/developer/api-keys/${id}`, {
        method: 'DELETE',
    }),
    toggleApiKey: (id) => request(`/api/developer/api-keys/${id}/toggle`, {
        method: 'PATCH',
    }),
    listWebhooks: () => request('/api/developer/webhooks'),
    createWebhook: (payload) => request('/api/developer/webhooks', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateWebhook: (id, payload) => request(`/api/developer/webhooks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
    }),
    deleteWebhook: (id) => request(`/api/developer/webhooks/${id}`, {
        method: 'DELETE',
    }),
    getWebhookLogs: (id) => request(`/api/developer/webhooks/${id}/logs`),
    testWebhookPing: (id) => request(`/api/developer/webhooks/${id}/test-ping`, {
        method: 'POST',
    }),
    regenerateWebhookSecret: (id) => request(`/api/developer/webhooks/${id}/regenerate-secret`, {
        method: 'POST',
    }),
};
//# sourceMappingURL=developer.js.map