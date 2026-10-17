/**
 * Admin Performa Invoices API
 */
import { BASE_URL, request } from './core';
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
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    downloadPdf: async (shipmentIdOrInvoiceId, filename) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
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
};
//# sourceMappingURL=admin-invoices.js.map