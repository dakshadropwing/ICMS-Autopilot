import { request, getApiBaseUrl } from './core';
export const vendorBillsApi = {
    /**
     * List vendor bills with filters & pagination
     */
    list: (params) => {
        const q = new URLSearchParams();
        if (params?.vendor_code)
            q.set('vendor_code', params.vendor_code);
        if (params?.payment_status)
            q.set('payment_status', params.payment_status);
        if (params?.search)
            q.set('search', params.search);
        if (params?.date_from)
            q.set('date_from', params.date_from);
        if (params?.date_to)
            q.set('date_to', params.date_to);
        if (params?.page)
            q.set('page', String(params.page));
        if (params?.page_size)
            q.set('page_size', String(params.page_size));
        const qs = q.toString();
        return request(`/api/vendor-bills${qs ? `?${qs}` : ''}`);
    },
    /**
     * Get high-level summary KPIs and vendor breakdown
     */
    getSummary: () => {
        return request('/api/vendor-bills/summary');
    },
    /**
     * Get a single bill with full payment ledger
     */
    get: (id) => {
        return request(`/api/vendor-bills/${id}`);
    },
    /**
     * Record a new vendor bill / dealer invoice
     */
    create: (data) => {
        return request('/api/vendor-bills', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    /**
     * Update bill details
     */
    update: (id, data) => {
        return request(`/api/vendor-bills/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    /**
     * Record a payment installment against a bill
     */
    recordPayment: (id, data) => {
        return request(`/api/vendor-bills/${id}/payments`, {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    /**
     * Delete a bill record
     */
    delete: (id) => {
        return request(`/api/vendor-bills/${id}`, {
            method: 'DELETE',
        });
    },
    /**
     * Upload an invoice PDF or payment receipt
     */
    uploadDocument: async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        const baseUrl = getApiBaseUrl();
        const headers = {};
        const res = await fetch(`${baseUrl}/api/vendor-bills/upload`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: 'Failed to upload document' }));
            throw new Error(err.detail || 'Failed to upload document');
        }
        return res.json();
    },
    /**
     * Sync vendor bill directly from carrier integration
     */
    syncFromCarrier: (carrier_code, days = 7) => {
        return request(`/api/vendor-bills/sync-from-carrier?carrier_code=${encodeURIComponent(carrier_code)}&days=${days}`, {
            method: 'POST',
        });
    },
    /**
     * Generate vendor bill directly from a linehaul dispatch manifest
     */
    generateFromManifest: (payload) => {
        return request('/api/vendor-bills/generate-from-manifest', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
    /**
     * Get constituent AWBs for a vendor bill
     */
    getBillAwbs: (billId) => {
        return request(`/api/vendor-bills/${billId}/awbs`);
    },
    /**
     * Audit and reconcile vendor billed weights against warehouse scale weights
     */
    reconcile: (billId, payload) => {
        return request(`/api/vendor-bills/${billId}/reconcile`, {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
    /**
     * Upload carrier CSV file and directly run weight/cost reconciliation
     */
    reconcileCsv: async (billId, file, tolerance_kg = 0.1, auto_flag_dispute = true, rate_per_kg_default = 400.0) => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('tolerance_kg', String(tolerance_kg));
        formData.append('auto_flag_dispute', String(auto_flag_dispute));
        formData.append('rate_per_kg_default', String(rate_per_kg_default));
        const baseUrl = getApiBaseUrl();
        const headers = {};
        const res = await fetch(`${baseUrl}/api/vendor-bills/${billId}/reconcile-csv`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: 'Failed to reconcile CSV' }));
            throw new Error(err.detail || 'Failed to reconcile CSV');
        }
        return res.json();
    },
    /**
     * Upload carrier invoice CSV and generate a persistent Vendor Bill
     */
    uploadCarrierCsv: async (file, vendor_code, vendor_name, bill_number) => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('vendor_code', vendor_code);
        if (vendor_name)
            formData.append('vendor_name', vendor_name);
        if (bill_number)
            formData.append('bill_number', bill_number);
        const baseUrl = getApiBaseUrl();
        const headers = {};
        const res = await fetch(`${baseUrl}/api/vendor-bills/upload-carrier-csv`, {
            method: 'POST',
            headers,
            body: formData,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: 'Failed to upload carrier CSV' }));
            throw new Error(err.detail || 'Failed to upload carrier CSV');
        }
        return res.json();
    },
    parseDocument: async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch(`${getApiBaseUrl()}/api/vendor-bills/parse-document`, {
            method: 'POST',
            body: formData,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: 'Failed to extract document fields' }));
            throw new Error(err.detail || 'Failed to extract document fields');
        }
        return res.json();
    },
    verify: (billId) => request(`/api/vendor-bills/${billId}/verify`, { method: 'POST' }),
    transitionWorkflow: (billId, action, reason, scheduled_payment_date) => request(`/api/vendor-bills/${billId}/workflow`, {
        method: 'POST',
        body: JSON.stringify({ action, reason, scheduled_payment_date }),
    }),
    getAuditHistory: (billId) => request(`/api/vendor-bills/${billId}/audit-history`),
    exportServerCsv: async () => {
        const res = await fetch(`${getApiBaseUrl()}/api/vendor-bills/export/csv`);
        if (!res.ok)
            throw new Error('Failed to export vendor bills CSV');
        return res.blob();
    },
    listCarriers: (params) => {
        const sp = new URLSearchParams();
        if (params?.search)
            sp.set('search', params.search);
        if (params?.status && params.status !== 'all')
            sp.set('status', params.status);
        if (params?.onboarding_status && params.onboarding_status !== 'all')
            sp.set('onboarding_status', params.onboarding_status);
        const qs = sp.toString();
        return request(`/api/vendor-bills/carriers${qs ? `?${qs}` : ''}`);
    },
    createCarrier: (payload) => request('/api/vendor-bills/carriers', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getCarrier: (carrierId) => request(`/api/vendor-bills/carriers/${carrierId}`),
    updateCarrier: (carrierId, payload) => request(`/api/vendor-bills/carriers/${carrierId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    addCarrierDocument: (carrierId, payload) => request(`/api/vendor-bills/carriers/${carrierId}/documents`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    advanceCarrierOnboarding: (carrierId, step, reason) => request(`/api/vendor-bills/carriers/${carrierId}/onboarding`, {
        method: 'POST',
        body: JSON.stringify({ step, reason }),
    }),
    getAutomationAlerts: () => request('/api/vendor-bills/automation/alerts'),
    runAutomation: () => request('/api/vendor-bills/automation/run', {
        method: 'POST',
    }),
};
//# sourceMappingURL=vendor-bills.js.map