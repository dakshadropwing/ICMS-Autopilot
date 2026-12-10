/**
 * Marketing — persistent consent/opt-out and campaign drafting/approval/
 * sending. Mirrors backend/app/schemas/marketing.py and
 * backend/app/api/marketing.py exactly.
 */
import { request } from './core';
export const marketingApi = {
    optIn: (data) => request('/api/marketing/consents/opt-in', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    optOut: (data) => request('/api/marketing/consents/opt-out', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listConsents: (params) => {
        const q = new URLSearchParams();
        if (params?.channel)
            q.set('channel', params.channel);
        if (params?.status)
            q.set('status', params.status);
        if (params?.limit != null)
            q.set('limit', String(params.limit));
        if (params?.offset != null)
            q.set('offset', String(params.offset));
        const qs = q.toString();
        return request(`/api/marketing/consents${qs ? `?${qs}` : ''}`);
    },
    createCampaign: (data) => request('/api/marketing/campaigns', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listCampaigns: (params) => {
        const q = new URLSearchParams();
        if (params?.status)
            q.set('status', params.status);
        if (params?.channel)
            q.set('channel', params.channel);
        if (params?.limit != null)
            q.set('limit', String(params.limit));
        if (params?.offset != null)
            q.set('offset', String(params.offset));
        const qs = q.toString();
        return request(`/api/marketing/campaigns${qs ? `?${qs}` : ''}`);
    },
    getCampaign: (id) => request(`/api/marketing/campaigns/${id}`),
    previewCampaign: (id) => request(`/api/marketing/campaigns/${id}/preview`),
    approveCampaign: (id) => request(`/api/marketing/campaigns/${id}/approve`, { method: 'POST' }),
    cancelCampaign: (id) => request(`/api/marketing/campaigns/${id}/cancel`, { method: 'POST' }),
    sendCampaign: (id) => request(`/api/marketing/campaigns/${id}/send`, { method: 'POST' }),
    listRecipients: (id, params) => {
        const q = new URLSearchParams();
        if (params?.status)
            q.set('status', params.status);
        if (params?.limit != null)
            q.set('limit', String(params.limit));
        if (params?.offset != null)
            q.set('offset', String(params.offset));
        const qs = q.toString();
        return request(`/api/marketing/campaigns/${id}/recipients${qs ? `?${qs}` : ''}`);
    },
};
//# sourceMappingURL=marketing.js.map