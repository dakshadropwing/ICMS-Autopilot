/**
 * Document generation and download APIs (AWB, invoice, label, KYC, merged)
 */

import { BASE_URL, request } from './core';

export const documentsApi = {
  /** Rider-captured scale-weight evidence photo at pickup or hub inward. */
  uploadScalePhoto: (shipmentId: number, file: File | Blob, scaleWeight?: number) => {
    const form = new FormData();
    form.append('file', file, file instanceof File ? file.name : 'scale.jpg');
    if (scaleWeight != null) form.append('scale_weight', String(scaleWeight));
    return request<{
      success: boolean;
      shipment_id: number;
      scale_photo_url: string;
      verified_scale_weight: number | null;
      weight_mismatch_pct: number | null;
    }>(`/api/shipments/${shipmentId}/photos/scale`, { method: 'POST', body: form });
  },

  /** Pickup executive captured parcel condition photo at doorstep pickup. */
  uploadPackagePhoto: (shipmentId: number, file: File | Blob) => {
    const form = new FormData();
    form.append('file', file, file instanceof File ? file.name : 'package.jpg');
    return request<{
      success: boolean;
      shipment_id: number;
      package_photo_url: string;
    }>(`/api/shipments/${shipmentId}/photos/package`, { method: 'POST', body: form });
  },

  /** Hub operator / receiver captured parcel condition photo during hub handover / inward. */
  uploadHandoverPhoto: (shipmentId: number, file: File | Blob) => {
    const form = new FormData();
    form.append('file', file, file instanceof File ? file.name : 'handover.jpg');
    return request<{
      success: boolean;
      shipment_id: number;
      handover_photo_url: string;
    }>(`/api/shipments/${shipmentId}/photos/handover`, { method: 'POST', body: form });
  },


  awbUrl: (shipmentId: number) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/awb${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`;
  },

  labelUrl: (shipmentId: number) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/label${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`;
  },

  mergedUrl: (shipmentId: number) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/documents/merged${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`;
  },

  kycUrl: (shipmentId: number) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/kyc${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`;
  },

  proformaInvoiceUrl: (shipmentId: number) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/proforma-invoice${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`;
  },

  downloadAwb: async (shipmentId: number, bookingNumber?: string) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(
      `${BASE_URL}/api/shipments/${shipmentId}/awb`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      let detail = 'Failed to download AWB';
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {}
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

  downloadProformaInvoice: async (shipmentId: number, bookingNumber?: string) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(
      `${BASE_URL}/api/shipments/${shipmentId}/proforma-invoice`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      let detail = 'Failed to download Proforma Invoice';
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {}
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

  downloadLabel: async (shipmentId: number, bookingNumber?: string) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(
      `${BASE_URL}/api/shipments/${shipmentId}/label`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      let detail = 'Failed to download shipping label';
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {}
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

  downloadMerged: async (shipmentId: number, bookingNumber?: string) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(
      `${BASE_URL}/api/shipments/${shipmentId}/documents/merged`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      let detail = 'Failed to download merged documents package';
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {}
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

  downloadKyc: async (shipmentId: number, bookingNumber?: string) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(
      `${BASE_URL}/api/shipments/${shipmentId}/kyc`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      let detail = 'KYC document not submitted';
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {}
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

  checkAvailableDocuments: async (shipmentId: number) => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(
      `${BASE_URL}/api/shipments/${shipmentId}/documents/available`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      return { has_label: false, has_invoice: true, has_awb: false, has_kyc: false };
    }
    return res.json();
  },
};
