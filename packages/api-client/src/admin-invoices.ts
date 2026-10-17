/**
 * Admin Performa Invoices API
 */

import { BASE_URL, request } from './core';

export interface InvoiceItem {
  box_no?: number;
  description: string;
  hsn_code: string;
  quantity: number;
  unit: string;
  unit_value: number;
  total_value?: number;
  igst_rate?: number;
  igst_amount?: number;
}

export interface AdminInvoice {
  id: number;
  shipment_id: number;
  invoice_number: string;
  invoice_type: string;
  status: 'draft' | 'confirmed';
  confirmed_at: string | null;
  confirmed_by_id: number | null;
  last_edited_at: string | null;
  last_edited_by_id: number | null;

  shipper_name: string | null;
  shipper_company: string | null;
  shipper_address: string | null;
  shipper_city: string | null;
  shipper_state: string | null;
  shipper_pincode: string | null;
  shipper_country: string | null;
  shipper_phone: string | null;
  shipper_email: string | null;
  shipper_pan: string | null;
  shipper_gstin: string | null;
  shipper_aadhaar: string | null;
  shipper_iec: string | null;

  consignee_name: string | null;
  consignee_company: string | null;
  consignee_address: string | null;
  consignee_city: string | null;
  consignee_state: string | null;
  consignee_pincode: string | null;
  consignee_country: string | null;
  consignee_phone: string | null;
  consignee_email: string | null;
  consignee_tax_id: string | null;

  awb_number: string | null;
  booking_number: string | null;
  invoice_date: string | null;
  terms_of_invoice: string | null;
  destination_country: string | null;
  total_packages: number | null;
  actual_weight_kg: number | null;
  chargeable_weight_kg: number | null;
  carrier_code: string | null;
  carrier_service: string | null;
  currency: string;

  items_json: InvoiceItem[];
  subtotal: number;
  tax_total: number;
  grand_total: number;
  customer_product_value?: number;
  declared_value?: number;
  bill_amount?: number;
  courier_total_price?: number;
  amount_in_words: string | null;
  declaration_text: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminInvoiceUpdatePayload {
  shipper_name?: string | null;
  shipper_company?: string | null;
  shipper_address?: string | null;
  shipper_city?: string | null;
  shipper_state?: string | null;
  shipper_pincode?: string | null;
  shipper_country?: string | null;
  shipper_phone?: string | null;
  shipper_email?: string | null;
  shipper_pan?: string | null;
  shipper_gstin?: string | null;
  shipper_aadhaar?: string | null;
  shipper_iec?: string | null;

  consignee_name?: string | null;
  consignee_company?: string | null;
  consignee_address?: string | null;
  consignee_city?: string | null;
  consignee_state?: string | null;
  consignee_pincode?: string | null;
  consignee_country?: string | null;
  consignee_phone?: string | null;
  consignee_email?: string | null;
  consignee_tax_id?: string | null;

  awb_number?: string | null;
  invoice_date?: string | null;
  terms_of_invoice?: string | null;
  destination_country?: string | null;
  total_packages?: number | null;
  actual_weight_kg?: number | null;
  chargeable_weight_kg?: number | null;
  currency?: string;

  items_json?: InvoiceItem[];
  subtotal?: number;
  tax_total?: number;
  grand_total?: number;
  amount_in_words?: string | null;
  declaration_text?: string | null;
}

export const adminInvoiceApi = {
  list: (params?: { shipment_id?: number; invoice_type?: string; status?: string; skip?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.shipment_id) q.set('shipment_id', String(params.shipment_id));
    if (params?.invoice_type) q.set('invoice_type', params.invoice_type);
    if (params?.status) q.set('status', params.status);
    if (params?.skip !== undefined) q.set('skip', String(params.skip));
    if (params?.limit !== undefined) q.set('limit', String(params.limit));
    const queryStr = q.toString() ? `?${q.toString()}` : '';
    return request<AdminInvoice[]>(`/api/admin/invoices${queryStr}`);
  },

  get: (shipmentIdOrInvoiceId: number) => {
    return request<AdminInvoice>(`/api/admin/invoices/${shipmentIdOrInvoiceId}`);
  },

  update: (shipmentIdOrInvoiceId: number, data: AdminInvoiceUpdatePayload) => {
    return request<AdminInvoice>(`/api/admin/invoices/${shipmentIdOrInvoiceId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  confirm: async (shipmentIdOrInvoiceId: number) => {
    const res = await request<any>(
      `/api/admin/invoices/${shipmentIdOrInvoiceId}/confirm`,
      {
        method: 'POST',
      }
    );
    return (res?.invoice || res) as AdminInvoice;
  },

  reopen: async (shipmentIdOrInvoiceId: number) => {
    const res = await request<any>(
      `/api/admin/invoices/${shipmentIdOrInvoiceId}/reopen`,
      {
        method: 'POST',
      }
    );
    return (res?.invoice || res) as AdminInvoice;
  },

  getPdfUrl: (shipmentIdOrInvoiceId: number) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  downloadPdf: async (shipmentIdOrInvoiceId: number, filename?: string) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(`${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let detail = 'Failed to download invoice PDF';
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
    a.download = filename || `Proforma_Invoice_${shipmentIdOrInvoiceId}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};
