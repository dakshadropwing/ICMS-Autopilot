/** Business verification (KYC) — an agency's administrators submit documents about the business. */
import { request, withCookieAuth, getApiBaseUrl, getTenantId } from './core';
export const businessKycApi = {
    get: () => request('/api/business-kyc'),
    upload: (docType, file) => {
        const form = new FormData();
        form.append('file', file, file.name);
        return request(`/api/business-kyc/${docType}`, { method: 'POST', body: form });
    },
    /** Review a business KYC document (approve or reject with reason). */
    review: (docId, status, rejectionReason) => request(`/api/business-kyc/${docId}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, rejection_reason: rejectionReason }),
    }),
    /** The document file as a Blob (the endpoint needs the session cookie, so it cannot be a plain link). */
    fetchFile: async (docId) => {
        const headers = {};
        const tenantId = getTenantId();
        if (tenantId)
            headers['X-Tenant-ID'] = tenantId;
        const res = await fetch(`${getApiBaseUrl()}/api/business-kyc/${docId}/file`, await withCookieAuth({ method: 'GET', headers }));
        if (!res.ok) {
            let detail = 'The document could not be opened.';
            try {
                detail = (await res.json()).detail || detail;
            }
            catch { /* keep default */ }
            throw new Error(detail);
        }
        return res.blob();
    },
};
//# sourceMappingURL=business-kyc.js.map