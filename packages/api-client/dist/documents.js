/**
 * Document generation and download APIs (AWB, invoice, label, KYC, merged)
 */
import { BASE_URL } from './core';
export const documentsApi = {
    awbUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/awb${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    labelUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/label${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    invoiceUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    mergedUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/documents/merged${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    kycUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/kyc${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    },
    proformaInvoiceUrl: (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        return `${BASE_URL}/api/shipments/${shipmentId}/proforma-invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`;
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
    downloadLabel: async (shipmentId, bookingNumber) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/label`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let detail = 'Failed to download shipping label';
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
        a.download = `Label_${bookingNumber || shipmentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
    downloadMerged: async (shipmentId, bookingNumber) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/documents/merged`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let detail = 'Failed to download merged documents package';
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
        a.download = `All_Documents_${bookingNumber || shipmentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
    downloadKyc: async (shipmentId, bookingNumber) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/kyc`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            let detail = 'KYC document not submitted';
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
        a.download = `KYC_${bookingNumber || shipmentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    },
    checkAvailableDocuments: async (shipmentId) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/documents/available`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
            return { has_label: false, has_invoice: true, has_awb: false, has_kyc: false };
        }
        return res.json();
    },
};
//# sourceMappingURL=documents.js.map