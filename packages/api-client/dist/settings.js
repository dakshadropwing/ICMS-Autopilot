/**
 * Persisted admin settings: tenant-wide (organisation, operations, IP allow-list,
 * webhook URL) and per-user (profile preferences, notification channels).
 */
import { request } from './core';
export const settingsApi = {
    getTenantSetting: (key) => request(`/api/settings/tenant/${key}`),
    putTenantSetting: (key, body) => request(`/api/settings/tenant/${key}`, {
        method: 'PUT',
        body: JSON.stringify(body),
    }),
    getMySetting: (key) => request(`/api/settings/me/${key}`),
    putMySetting: (key, body) => request(`/api/settings/me/${key}`, {
        method: 'PUT',
        body: JSON.stringify(body),
    }),
    testWebhook: (url) => request('/api/settings/webhook/test', {
        method: 'POST',
        body: JSON.stringify(url ? { url } : {}),
    }),
};
//# sourceMappingURL=settings.js.map