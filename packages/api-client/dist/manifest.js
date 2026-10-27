/**
 * Dispatch Manifest API client
 */
import { request, getApiBaseUrl } from './core';
export const manifestApi = {
    getShipments: (params) => {
        const q = new URLSearchParams();
        if (params?.carrier_code && params.carrier_code !== 'ALL')
            q.append('carrier_code', params.carrier_code);
        if (params?.status && params.status !== 'ALL')
            q.append('status', params.status);
        if (params?.from_date)
            q.append('from_date', params.from_date);
        if (params?.to_date)
            q.append('to_date', params.to_date);
        if (params?.hub_id)
            q.append('hub_id', String(params.hub_id));
        if (params?.search?.trim())
            q.append('search', params.search.trim());
        return request(`/api/manifest/shipments?${q.toString()}`);
    },
    generate: (payload) => {
        return request('/api/manifest/generate', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
    generatePdf: async (payload) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') || localStorage.getItem('token') : null;
        const baseUrl = getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/manifest/pdf`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Failed to generate manifest PDF');
        }
        return res.blob();
    },
    getHistory: (params) => {
        const q = new URLSearchParams();
        if (params?.carrier_code && params.carrier_code !== 'ALL')
            q.append('carrier_code', params.carrier_code);
        if (params?.status && params.status !== 'ALL')
            q.append('status', params.status);
        if (params?.from_date)
            q.append('from_date', params.from_date);
        if (params?.to_date)
            q.append('to_date', params.to_date);
        if (params?.search?.trim())
            q.append('search', params.search.trim());
        if (params?.hub_id)
            q.append('hub_id', String(params.hub_id));
        if (params?.page)
            q.append('page', String(params.page));
        if (params?.limit)
            q.append('limit', String(params.limit));
        return request(`/api/manifest/history?${q.toString()}`);
    },
    getById: (manifestId, hubId) => {
        const q = hubId ? `?hub_id=${hubId}` : '';
        return request(`/api/manifest/${manifestId}${q}`);
    },
    downloadPdf: async (manifestId, hubId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') || localStorage.getItem('token') : null;
        const baseUrl = getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/manifest/${manifestId}/download${hubId ? `?hub_id=${hubId}` : ''}`, {
            method: 'GET',
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
        });
        if (!res.ok) {
            throw new Error('Failed to download manifest PDF');
        }
        return res.blob();
    },
    dispatch: (payload) => {
        return request('/api/manifest/dispatch', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
};
//# sourceMappingURL=manifest.js.map