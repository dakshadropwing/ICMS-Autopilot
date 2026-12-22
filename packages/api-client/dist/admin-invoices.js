/**
 * Admin Performa Invoices API
 */
import { BASE_URL, getApiBaseUrl, getTenantId, getTenantSlug, request, withCookieAuth } from './core';
function buildManagementQuery(params = {}) {
    const sp = new URLSearchParams();
    if (params.search?.trim())
        sp.set('search', params.search.trim());
    if (params.workflow_status && params.workflow_status !== 'all')
        sp.set('workflow_status', params.workflow_status);
    if (params.payment_status && params.payment_status !== 'all')
        sp.set('payment_status', params.payment_status);
    if (params.customer_id !== undefined)
        sp.set('customer_id', String(params.customer_id));
    if (params.sort_by)
        sp.set('sort_by', params.sort_by);
    if (params.sort_dir)
        sp.set('sort_dir', params.sort_dir);
    if (params.page !== undefined)
        sp.set('page', String(params.page));
    if (params.page_size !== undefined)
        sp.set('page_size', String(params.page_size));
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
export const adminInvoiceApi = {
    list: (params) => {
        const q = new URLSearchParams();
        if (params?.shipment_id)
            q.set('shipment_id', String(params.shipment_id));
        if (params?.invoice_type)
            q.set('invoice_type', params.invoice_type);
        if (params?.status)
            q.set('status', params.status);
        if (params?.skip !== undefined)
            q.set('skip', String(params.skip));
        if (params?.limit !== undefined)
            q.set('limit', String(params.limit));
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return request(`/api/admin/invoices${queryStr}`);
    },
    get: (shipmentIdOrInvoiceId) => {
        return request(`/api/admin/invoices/${shipmentIdOrInvoiceId}`);
    },
    update: (shipmentIdOrInvoiceId, data) => {
        return request(`/api/admin/invoices/${shipmentIdOrInvoiceId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    confirm: async (shipmentIdOrInvoiceId) => {
        const res = await request(`/api/admin/invoices/${shipmentIdOrInvoiceId}/confirm`, {
            method: 'POST',
        });
        return (res?.invoice || res);
    },
    reopen: async (shipmentIdOrInvoiceId) => {
        const res = await request(`/api/admin/invoices/${shipmentIdOrInvoiceId}/reopen`, {
            method: 'POST',
        });
        return (res?.invoice || res);
    },
    getPdfUrl: (shipmentIdOrInvoiceId) => {
        return `${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf`;
    },
    downloadPdf: async (shipmentIdOrInvoiceId, filename) => {
        const res = await fetch(`${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf`, {});
        if (!res.ok) {
            let detail = 'Failed to download invoice PDF';
            try {
                const err = await res.json();
                detail = err.detail || detail;
            }
            catch { }
            throw new Error(detail);
        }
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || `Proforma_Invoice_${shipmentIdOrInvoiceId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
    getManagement: (params) => request(`/api/admin/invoices/management${buildManagementQuery(params)}`),
    exportCsv: async (params) => {
        const tenantId = getTenantId();
        const tenantSlug = getTenantSlug();
        const headers = {};
        if (tenantId)
            headers['X-Tenant-ID'] = tenantId;
        if (tenantSlug)
            headers['x-tenant-slug'] = tenantSlug;
        const init = await withCookieAuth({ headers });
        const res = await fetch(`${getApiBaseUrl()}/api/admin/invoices/management/export${buildManagementQuery(params)}`, init);
        if (!res.ok)
            throw new Error(`Failed to export invoices (HTTP ${res.status})`);
        return res.blob();
    },
    getReferences: () => request('/api/admin/invoices/references'),
    pricingLookup: (payload) => request('/api/admin/invoices/pricing-lookup', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    createCommercial: (payload) => request('/api/admin/invoices', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateCommercial: (invoiceId, payload) => request(`/api/admin/invoices/${invoiceId}/commercial`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    validate: (invoiceId) => request(`/api/admin/invoices/${invoiceId}/validate`, {
        method: 'POST',
    }),
    transitionWorkflow: (invoiceId, action, reason) => request(`/api/admin/invoices/${invoiceId}/workflow`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
    }),
    getHistory: (invoiceId) => request(`/api/admin/invoices/${invoiceId}/history`),
    downloadCommercialPdf: async (invoiceId, filename) => {
        const tenantId = getTenantId();
        const tenantSlug = getTenantSlug();
        const headers = {};
        if (tenantId)
            headers['X-Tenant-ID'] = tenantId;
        if (tenantSlug)
            headers['x-tenant-slug'] = tenantSlug;
        const init = await withCookieAuth({ headers });
        const res = await fetch(`${getApiBaseUrl()}/api/admin/invoices/commercial/${invoiceId}/pdf`, init);
        if (!res.ok) {
            let detail = 'Failed to download invoice PDF';
            try {
                const err = await res.json();
                detail = err.detail || detail;
            }
            catch { }
            throw new Error(detail);
        }
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || `Proforma_Invoice_${invoiceId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
};
//# sourceMappingURL=admin-invoices.js.map