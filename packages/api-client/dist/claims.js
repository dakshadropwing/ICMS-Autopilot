import { request } from './core';
export const claimsApi = {
    // Customer endpoints
    fileClaim: (payload) => request('/claims', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getMyClaims: () => request('/claims/my-claims'),
    getClaimById: (id) => request(`/claims/${id}`),
    // Admin endpoints
    getAdminClaims: (params) => {
        const sp = new URLSearchParams();
        if (params?.status)
            sp.set('status', params.status);
        if (params?.claim_type)
            sp.set('claim_type', params.claim_type);
        if (params?.search)
            sp.set('search', params.search);
        if (params?.skip !== undefined)
            sp.set('skip', String(params.skip));
        if (params?.limit !== undefined)
            sp.set('limit', String(params.limit));
        const qs = sp.toString();
        return request(`/admin/claims${qs ? `?${qs}` : ''}`);
    },
    getAdminClaimDetail: (id) => request(`/admin/claims/${id}`),
    adjudicate: (id, payload) => request(`/admin/claims/${id}/adjudicate`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
};
//# sourceMappingURL=claims.js.map