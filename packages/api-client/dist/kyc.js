/**
 * KYC (Know Your Customer) document management APIs
 */
import { request } from './core';
export const kycApi = {
    upload: async (input) => {
        let formData;
        if (input instanceof FormData) {
            formData = input;
        }
        else {
            formData = new FormData();
            formData.append('doc_type', input.doc_type);
            if (input.file) {
                formData.append('file', input.file, input.file_name || input.file.name);
            }
            else if (input.file_url && input.file_url.startsWith('data:')) {
                const res = await fetch(input.file_url);
                const blob = await res.blob();
                formData.append('file', blob, input.file_name || `${input.doc_type}_document`);
            }
            else {
                throw new Error('Please select a valid document file.');
            }
        }
        return request('/api/kyc/upload', {
            method: 'POST',
            body: formData,
        });
    },
    list: () => request('/api/kyc/'),
    status: () => request('/api/kyc/status'),
    adminPending: () => request('/api/kyc/admin/pending'),
    adminAll: (status) => request(`/api/kyc/admin/all${status ? `?status=${status}` : ''}`),
    adminReview: (id, data) => request(`/api/kyc/admin/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    requestUpdate: async (input) => {
        let formData;
        if (input instanceof FormData) {
            formData = input;
        }
        else {
            formData = new FormData();
            formData.append('doc_type', input.doc_type);
            formData.append('reason', input.reason);
            if (input.file) {
                formData.append('file', input.file, input.file_name || input.file.name);
            }
            else if (input.file_url && input.file_url.startsWith('data:')) {
                const res = await fetch(input.file_url);
                const blob = await res.blob();
                formData.append('file', blob, input.file_name || `${input.doc_type}_update_document`);
            }
            else {
                throw new Error('Please select a valid document file.');
            }
        }
        return request('/api/kyc/update-request', {
            method: 'POST',
            body: formData,
        });
    },
    listUpdateRequests: () => request('/api/kyc/update-requests'),
    adminUpdateRequests: (status) => request(`/api/kyc/admin/update-requests${status ? `?status=${status}` : ''}`),
    adminReviewUpdateRequest: (id, data) => request(`/api/kyc/admin/update-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    autoValidate: (docId) => request(`/api/kyc/admin/${docId}/auto-validate`, {
        method: 'POST',
    }),
    autoApprove: (docId) => request(`/api/kyc/admin/${docId}/auto-approve`, {
        method: 'POST',
    }),
    batchAutoValidate: () => request('/api/kyc/admin/batch-auto-validate', {
        method: 'POST',
    }),
};
//# sourceMappingURL=kyc.js.map