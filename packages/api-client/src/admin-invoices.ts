/**
 * Admin Performa Invoices API
 */

import { BASE_URL, getApiBaseUrl, getTenantId, getTenantSlug, request, withCookieAuth } from './core';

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

export interface ProformaInvoiceItem {
  id: number;
  invoice_id: number | null;
  shipment_id: number | null;
  invoice_type: 'commercial_proforma' | 'customs_shipment' | string;
  invoice_number: string;
  customer_id: number | null;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  lead_id: number | null;
  quotation_id: number | null;
  booking_number: string | null;
  awb_number: string | null;
  invoice_date: string;
  due_date: string | null;
  service_description: string;
  origin: string;
  destination: string;
  carrier_code?: string | null;
  carrier_service?: string | null;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  additional_charges: number;
  discount_amount: number;
  grand_total: number;
  paid_amount: number;
  outstanding_amount: number;
  currency: string;
  status: string;
  workflow_status: string;
  approval_status: string;
  payment_status: string;
  is_expired: boolean;
  is_overdue: boolean;
  payment_terms: string;
  commercial_conditions: string;
  bank_details: string;
  notes: string;
  correction_notes: string | null;
  rejection_reason: string | null;
  version: number;
  items: InvoiceItem[];
  created_at: string | null;
  updated_at: string | null;
}

export interface ProformaStatusBucket {
  count: number;
  amount_inr: number;
}

export interface ProformaManagementSummary {
  total_invoices: number;
  total_amount_inr: number;
  draft: ProformaStatusBucket;
  pending_review: ProformaStatusBucket;
  pending_approval: ProformaStatusBucket;
  approved: ProformaStatusBucket;
  sent: ProformaStatusBucket;
  partially_paid: ProformaStatusBucket;
  paid: ProformaStatusBucket;
  rejected: ProformaStatusBucket;
  expired: ProformaStatusBucket;
  overdue: ProformaStatusBucket;
}

export interface ProformaManagementResponse {
  summary: ProformaManagementSummary;
  items: ProformaInvoiceItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ProformaCreatePayload {
  customer_id?: number | null;
  lead_id?: number | null;
  quotation_id?: number | null;
  invoice_number?: string;
  invoice_date?: string;
  due_date?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  customer_address?: string;
  origin?: string;
  destination?: string;
  carrier_code?: string;
  carrier_service?: string;
  service_description?: string;
  items: Array<{ description: string; hsn_code?: string; quantity: number; unit?: string; unit_value: number }>;
  subtotal?: number;
  additional_charges?: number;
  discount_amount?: number;
  tax_rate?: number;
  tax_amount?: number;
  currency?: string;
  payment_terms?: string;
  commercial_conditions?: string;
  bank_details?: string;
  notes?: string;
}

export interface ProformaValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  computed: {
    subtotal: number;
    tax_amount: number;
    additional_charges: number;
    discount_amount: number;
    grand_total: number;
  };
}

export interface ProformaReferences {
  customers: Array<{ id: number; name: string; company?: string | null; email: string; phone?: string | null }>;
  quotations: Array<{
    id: number;
    quote_number: string;
    customer_id: number | null;
    lead_id: number | null;
    origin_country: string;
    destination_country: string;
    courier_name: string | null;
    service_name: string | null;
    chargeable_weight: number;
    base_rate: number;
    fuel_surcharge: number;
    gst_amount: number;
    insurance_amount: number;
    discount_amount: number;
    final_total: number;
    currency: string;
    status: string;
    approval_status: string;
    commercial_terms?: string | null;
  }>;
}

export interface ProformaHistoryResponse {
  invoice: ProformaInvoiceItem;
  revisions: Array<{ id: number; version: number; workflow_status: string; change_summary: string | null; actor_email: string | null; created_at: string | null }>;
  payments: Array<{ id: number; payment_reference: string; transaction_id: string | null; amount: number; paid_amount: number; status: string; payment_method: string; payment_date: string | null }>;
  audit_logs: Array<{ timestamp: string | null; action: string; actor: string; details: string | null }>;
}

function buildManagementQuery(params: {
  search?: string;
  workflow_status?: string;
  payment_status?: string;
  customer_id?: number;
  sort_by?: string;
  sort_dir?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
} = {}): string {
  const sp = new URLSearchParams();
  if (params.search?.trim()) sp.set('search', params.search.trim());
  if (params.workflow_status && params.workflow_status !== 'all') sp.set('workflow_status', params.workflow_status);
  if (params.payment_status && params.payment_status !== 'all') sp.set('payment_status', params.payment_status);
  if (params.customer_id !== undefined) sp.set('customer_id', String(params.customer_id));
  if (params.sort_by) sp.set('sort_by', params.sort_by);
  if (params.sort_dir) sp.set('sort_dir', params.sort_dir);
  if (params.page !== undefined) sp.set('page', String(params.page));
  if (params.page_size !== undefined) sp.set('page_size', String(params.page_size));
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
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
    return `${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf`;
  },

  downloadPdf: async (shipmentIdOrInvoiceId: number, filename?: string) => {
    const res = await fetch(`${BASE_URL}/api/admin/invoices/${shipmentIdOrInvoiceId}/pdf`, {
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

  getManagement: (params?: Parameters<typeof buildManagementQuery>[0]) =>
    request<ProformaManagementResponse>(`/api/admin/invoices/management${buildManagementQuery(params)}`),

  exportCsv: async (params?: Parameters<typeof buildManagementQuery>[0]): Promise<Blob> => {
    const tenantId = getTenantId();
    const tenantSlug = getTenantSlug();
    const headers: Record<string, string> = {};
    if (tenantId) headers['X-Tenant-ID'] = tenantId;
    if (tenantSlug) headers['x-tenant-slug'] = tenantSlug;
    const init = await withCookieAuth({ headers });
    const res = await fetch(`${getApiBaseUrl()}/api/admin/invoices/management/export${buildManagementQuery(params)}`, init);
    if (!res.ok) throw new Error(`Failed to export invoices (HTTP ${res.status})`);
    return res.blob();
  },

  getReferences: () => request<ProformaReferences>('/api/admin/invoices/references'),

  pricingLookup: (payload: {
    origin_country?: string;
    destination_country: string;
    postal_code?: string;
    actual_weight: number;
    length?: number;
    width?: number;
    height?: number;
    category?: string;
  }) =>
    request<{
      chargeable_weight: number;
      options: Array<{
        courier_name: string;
        carrier_code: string;
        service_name: string;
        estimated_days: string;
        base_rate: number;
        fuel_surcharge: number;
        gst: number;
        total_before_gst: number;
        total: number;
      }>;
    }>('/api/admin/invoices/pricing-lookup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createCommercial: (payload: ProformaCreatePayload) =>
    request<ProformaInvoiceItem>('/api/admin/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCommercial: (invoiceId: number, payload: ProformaCreatePayload) =>
    request<ProformaInvoiceItem>(`/api/admin/invoices/${invoiceId}/commercial`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  validate: (invoiceId: number) =>
    request<ProformaValidationResult>(`/api/admin/invoices/${invoiceId}/validate`, {
      method: 'POST',
    }),

  transitionWorkflow: (
    invoiceId: number,
    action: 'submit_review' | 'submit_approval' | 'approve' | 'request_corrections' | 'reject' | 'mark_sent' | 'revise' | 'cancel',
    reason?: string,
  ) =>
    request<ProformaInvoiceItem>(`/api/admin/invoices/${invoiceId}/workflow`, {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    }),

  getHistory: (invoiceId: number) =>
    request<ProformaHistoryResponse>(`/api/admin/invoices/${invoiceId}/history`),

  downloadCommercialPdf: async (invoiceId: number, filename?: string) => {
    const tenantId = getTenantId();
    const tenantSlug = getTenantSlug();
    const headers: Record<string, string> = {};
    if (tenantId) headers['X-Tenant-ID'] = tenantId;
    if (tenantSlug) headers['x-tenant-slug'] = tenantSlug;
    const init = await withCookieAuth({ headers });
    const res = await fetch(`${getApiBaseUrl()}/api/admin/invoices/commercial/${invoiceId}/pdf`, init);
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
    a.download = filename || `Proforma_Invoice_${invoiceId}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};
