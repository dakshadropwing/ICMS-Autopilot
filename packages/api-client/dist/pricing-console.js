/**
 * Pricing Console Prompt 5 API Client
 * Mounted under `/api/pricing/console/...`
 */
import { request, getApiBaseUrl, withCookieAuth } from './core';
function qs(params) {
    const clean = {};
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '')
            clean[k] = String(v);
    }
    const s = new URLSearchParams(clean).toString();
    return s ? `?${s}` : '';
}
export const pricingConsoleApi = {
    getOverview: () => request('/api/pricing/console/overview'),
    listRates: (params = {}) => request(`/api/pricing/console/rates${qs(params)}`),
    createRate: (payload) => request('/api/pricing/console/rates', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateRate: (rateId, payload) => request(`/api/pricing/console/rates/${rateId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    decideRate: (rateId, action, reason) => request(`/api/pricing/console/rates/${rateId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
    }),
    deleteRate: (rateId) => request(`/api/pricing/console/rates/${rateId}`, {
        method: 'DELETE',
    }),
    calculate: (payload) => request('/api/pricing/console/calculate', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    previewRateSheet: (carrierCode, file) => {
        const form = new FormData();
        form.append('carrier_code', carrierCode);
        form.append('file', file);
        return request('/api/pricing/console/rate-sheets/preview', {
            method: 'POST',
            body: form,
        });
    },
    commitRateSheet: (payload) => request('/api/pricing/console/rate-sheets/commit', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    listRateSheets: (carrierCode) => request(`/api/pricing/console/rate-sheets${qs({ carrier_code: carrierCode })}`),
    decideRateSheet: (versionId, action, reason) => request(`/api/pricing/console/rate-sheets/${versionId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
    }),
    downloadErrorReport: async (versionId) => {
        const init = await withCookieAuth({ method: 'GET' });
        const res = await fetch(`${getApiBaseUrl()}/api/pricing/console/rate-sheets/${versionId}/error-report`, init);
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        return res.text();
    },
    getAutomationPolicy: () => request('/api/pricing/console/automation/policy'),
    updateAutomationPolicy: (payload) => request('/api/pricing/console/automation/policy', {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    runAutomationScan: () => request('/api/pricing/console/automation/scan', { method: 'POST' }),
    listAlerts: (includeResolved = false) => request(`/api/pricing/console/automation/alerts${qs({ include_resolved: includeResolved })}`),
    resolveAlert: (alertId) => request(`/api/pricing/console/automation/alerts/${alertId}/resolve`, { method: 'POST' }),
    getAuditTrail: (limit = 50) => request(`/api/pricing/console/audit-trail${qs({ limit })}`),
};
//# sourceMappingURL=pricing-console.js.map