/**
 * Customer Retention — real, persisted inactivity assessments and the
 * authorized inactivity-threshold setting. Mirrors
 * backend/app/schemas/retention.py and backend/app/api/retention.py exactly.
 */
import { request } from './core';
export const retentionApi = {
    listAssessments: (params) => {
        const q = new URLSearchParams();
        if (params?.riskLevel)
            q.set('risk_level', params.riskLevel);
        if (params?.action)
            q.set('action', params.action);
        if (params?.notableOnly)
            q.set('notable_only', 'true');
        if (params?.limit != null)
            q.set('limit', String(params.limit));
        if (params?.offset != null)
            q.set('offset', String(params.offset));
        const qs = q.toString();
        return request(`/api/retention/assessments${qs ? `?${qs}` : ''}`);
    },
    getAssessment: (id) => request(`/api/retention/assessments/${id}`),
    handoff: (id) => request(`/api/retention/assessments/${id}/handoff`, { method: 'POST' }),
    getSettings: () => request('/api/retention/settings'),
    updateSettings: (inactivityThresholdDays) => request('/api/retention/settings', {
        method: 'PATCH',
        body: JSON.stringify({ inactivity_threshold_days: inactivityThresholdDays }),
    }),
    runScan: () => request('/api/retention/scan', { method: 'POST' }),
};
//# sourceMappingURL=retention.js.map