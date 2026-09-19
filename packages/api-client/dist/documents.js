/**
 * Document generation and download APIs (AWB, invoice)
 */
import { BASE_URL } from './core';
export const documentsApi = {
    awbUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/awb${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    invoiceUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    downloadInvoice: async (shipmentId, bookingNumber) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/invoice`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let detail = 'Failed to download invoice';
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
        a.download = `Invoice_${bookingNumber || shipmentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
    downloadAwb: async (shipmentId, bookingNumber) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/awb`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let detail = 'Failed to download AWB';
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
        a.download = `AWB_${bookingNumber || shipmentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
    proformaInvoiceUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/proforma-invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    downloadProformaInvoice: async (shipmentId, bookingNumber) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/proforma-invoice`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let detail = 'Failed to download Proforma Invoice';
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
        a.download = `Performa_Invoice_${bookingNumber || shipmentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
};
//# sourceMappingURL=documents.js.map