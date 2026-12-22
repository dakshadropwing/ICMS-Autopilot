import { request, getApiBaseUrl } from './core';

export interface VendorBillPayment {
  id: number;
  vendor_bill_id: number;
  amount_paid: number;
  payment_method: string;
  transaction_reference?: string | null;
  payment_date: string;
  receipt_attachment_url?: string | null;
  notes?: string | null;
  recorded_by_user_id?: number | null;
  created_at: string;
}

export interface VendorBillPaymentCreate {
  amount_paid: number;
  payment_method: string;
  transaction_reference?: string | null;
  payment_date?: string;
  receipt_attachment_url?: string | null;
  notes?: string | null;
}

export interface VendorBillAwbItem {
  shipment_id?: number | null;
  awb_number: string;
  carrier_awb?: string | null;
  consignee_name?: string | null;
  destination?: string | null;
  weight?: number;
  amount?: number;
  service?: string | null;
}

export interface ReconciliationItem {
  awb_number: string;
  carrier_awb?: string | null;
  booking_number?: string | null;
  measured_weight: number;
  billed_weight: number;
  weight_delta: number;
  discrepancy_detected: boolean;
  measured_amount?: number | null;
  billed_amount?: number | null;
  rate_per_kg: number;
  excess_cost: number;
  reason?: string | null;
}

export interface VendorBillReconciliationRequest {
  tolerance_kg?: number;
  auto_flag_dispute?: boolean;
  rate_per_kg_default?: number;
  carrier_data?: Array<Record<string, any>> | null;
}

export interface VendorBillReconciliationResponse {
  bill_id: number;
  bill_number: string;
  vendor_code: string;
  total_items: number;
  matched_items: number;
  discrepancy_count: number;
  total_measured_weight: number;
  total_billed_weight: number;
  total_weight_delta: number;
  total_excess_cost: number;
  tolerance_kg: number;
  status: string;
  discrepancies: ReconciliationItem[];
  all_items: ReconciliationItem[];
}

export interface CarrierRecord {
  id: number;
  tenant_id: number;
  partner_id: number | null;
  code: string;
  name: string;
  carrier_type: string;
  contact_person: string;
  phone: string;
  email: string;
  registered_address: string;
  operating_regions: string[];
  services_provided: string[];
  transport_modes: string[];
  tax_id: string | null;
  registration_number: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_ifsc_swift: string | null;
  bank_name: string | null;
  sensitive_masked: boolean;
  contract_ref: string | null;
  contract_start_date: string | null;
  contract_end_date: string | null;
  default_payment_terms: string;
  documents: Array<{ doc_type: string; file_name: string; file_url: string; expiry_date?: string | null; verified: boolean }>;
  checklist: Record<string, boolean>;
  pending_requirements: string[];
  onboarding_status: string;
  status: string;
  is_active: boolean;
  rejection_reason?: string | null;
  notes?: string | null;
}

export interface CarrierProfileResponse {
  carrier: CarrierRecord;
  rate_sheet: { partner_code: string; zone_count: number; slab_count: number };
  financial_summary: { total_bills: number; total_billed_inr: number; total_paid_inr: number; total_outstanding_inr: number };
  vendor_bills: Array<{ id: number; bill_number: string; bill_date: string; due_date?: string | null; total_amount: number; paid_amount: number; balance_amount: number; payment_status: string; workflow_status: string }>;
  payment_history: Array<{ id: number; vendor_bill_id: number; amount_paid: number; payment_method: string; transaction_reference?: string | null; payment_date: string }>;
  audit_logs: Array<{ timestamp: string | null; action: string; actor: string; details: string | null }>;
}

export interface CarrierAutomationAlert {
  id?: number;
  alert_type: string;
  severity: string;
  entity_type: string;
  entity_id: number;
  title: string;
  message: string;
  notified_at?: string | null;
}

export interface VendorBill {
  id: number;
  tenant_id: number;
  hub_id?: number | null;
  vendor_code: string;
  vendor_name: string;
  manifest_no?: string | null;
  bill_number: string;
  bill_date: string;
  due_date?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  currency: string;
  subtotal: number;
  tax_amount: number;
  other_charges: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: 'unpaid' | 'partially_paid' | 'paid' | 'overdue' | 'disputed' | string;
  workflow_status?: string;
  approval_status?: string;
  verification_status?: string;
  is_flagged?: boolean;
  verification_flags?: string[];
  carrier_id?: number | null;
  carrier_name?: string | null;
  service_reference?: string | null;
  scheduled_payment_date?: string | null;
  rejection_reason?: string | null;
  payment_method?: string | null;
  payment_reference?: string | null;
  paid_at?: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  notes?: string | null;
  awb_count: number;
  awb_list?: string | null;
  awbs?: VendorBillAwbItem[];
  created_by_user_id?: number | null;
  created_at: string;
  updated_at: string;
  payments: VendorBillPayment[];
}

export interface VendorBillCreate {
  hub_id?: number | null;
  vendor_code: string;
  vendor_name: string;
  manifest_no?: string | null;
  bill_number: string;
  bill_date?: string;
  due_date?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  currency?: string;
  subtotal?: number;
  tax_amount?: number;
  other_charges?: number;
  total_amount: number;
  initial_paid_amount?: number;
  payment_method?: string | null;
  payment_reference?: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  notes?: string | null;
  awb_count?: number;
  awb_list?: string | null;
  awbs?: VendorBillAwbItem[];
  workflow_status?: string;
  carrier_id?: number | null;
  carrier_name?: string | null;
  service_reference?: string | null;
}

export interface VendorBillUpdate {
  vendor_code?: string;
  vendor_name?: string;
  bill_number?: string;
  bill_date?: string;
  due_date?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  currency?: string;
  subtotal?: number;
  tax_amount?: number;
  other_charges?: number;
  total_amount?: number;
  payment_status?: string;
  payment_method?: string | null;
  payment_reference?: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  notes?: string | null;
  awb_count?: number;
}

export interface VendorSummaryItem {
  vendor_code: string;
  vendor_name: string;
  total_bills: number;
  total_billed: number;
  total_paid: number;
  total_due: number;
}

export interface VendorBillSummary {
  total_bills: number;
  total_billed_amount: number;
  total_paid_amount: number;
  total_outstanding_due: number;
  total_overdue_amount: number;
  unpaid_count: number;
  partially_paid_count: number;
  paid_count: number;
  overdue_count: number;
  draft_count?: number;
  pending_review_count?: number;
  pending_approval_count?: number;
  approved_count?: number;
  scheduled_payment_count?: number;
  rejected_count?: number;
  vendor_breakdown: VendorSummaryItem[];
}

export interface VendorBillListResponse {
  items: VendorBill[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface VendorBillListParams {
  vendor_code?: string;
  payment_status?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}

export const vendorBillsApi = {
  /**
   * List vendor bills with filters & pagination
   */
  list: (params?: VendorBillListParams): Promise<VendorBillListResponse> => {
    const q = new URLSearchParams();
    if (params?.vendor_code) q.set('vendor_code', params.vendor_code);
    if (params?.payment_status) q.set('payment_status', params.payment_status);
    if (params?.search) q.set('search', params.search);
    if (params?.date_from) q.set('date_from', params.date_from);
    if (params?.date_to) q.set('date_to', params.date_to);
    if (params?.page) q.set('page', String(params.page));
    if (params?.page_size) q.set('page_size', String(params.page_size));

    const qs = q.toString();
    return request<VendorBillListResponse>(`/api/vendor-bills${qs ? `?${qs}` : ''}`);
  },

  /**
   * Get high-level summary KPIs and vendor breakdown
   */
  getSummary: (): Promise<VendorBillSummary> => {
    return request<VendorBillSummary>('/api/vendor-bills/summary');
  },

  /**
   * Get a single bill with full payment ledger
   */
  get: (id: number): Promise<VendorBill> => {
    return request<VendorBill>(`/api/vendor-bills/${id}`);
  },

  /**
   * Record a new vendor bill / dealer invoice
   */
  create: (data: VendorBillCreate): Promise<VendorBill> => {
    return request<VendorBill>('/api/vendor-bills', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Update bill details
   */
  update: (id: number, data: VendorBillUpdate): Promise<VendorBill> => {
    return request<VendorBill>(`/api/vendor-bills/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  /**
   * Record a payment installment against a bill
   */
  recordPayment: (id: number, data: VendorBillPaymentCreate): Promise<VendorBill> => {
    return request<VendorBill>(`/api/vendor-bills/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Delete a bill record
   */
  delete: (id: number): Promise<void> => {
    return request<void>(`/api/vendor-bills/${id}`, {
      method: 'DELETE',
    });
  },

  /**
   * Upload an invoice PDF or payment receipt
   */
  uploadDocument: async (file: File): Promise<{ file_url: string; file_name: string; size_bytes: number; mime_type: string }> => {
    const formData = new FormData();
    formData.append('file', file);

    const baseUrl = getApiBaseUrl();

    const headers: Record<string, string> = {};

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
  syncFromCarrier: (carrier_code: string, days = 7): Promise<VendorBill> => {
    return request<VendorBill>(`/api/vendor-bills/sync-from-carrier?carrier_code=${encodeURIComponent(carrier_code)}&days=${days}`, {
      method: 'POST',
    });
  },

  /**
   * Generate vendor bill directly from a linehaul dispatch manifest
   */
  generateFromManifest: (payload: { manifest_id?: number; manifest_no?: string }): Promise<VendorBill> => {
    return request<VendorBill>('/api/vendor-bills/generate-from-manifest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Get constituent AWBs for a vendor bill
   */
  getBillAwbs: (billId: number): Promise<VendorBillAwbItem[]> => {
    return request<VendorBillAwbItem[]>(`/api/vendor-bills/${billId}/awbs`);
  },

  /**
   * Audit and reconcile vendor billed weights against warehouse scale weights
   */
  reconcile: (billId: number, payload: VendorBillReconciliationRequest): Promise<VendorBillReconciliationResponse> => {
    return request<VendorBillReconciliationResponse>(`/api/vendor-bills/${billId}/reconcile`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Upload carrier CSV file and directly run weight/cost reconciliation
   */
  reconcileCsv: async (
    billId: number,
    file: File,
    tolerance_kg = 0.1,
    auto_flag_dispute = true,
    rate_per_kg_default = 400.0,
  ): Promise<VendorBillReconciliationResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('tolerance_kg', String(tolerance_kg));
    formData.append('auto_flag_dispute', String(auto_flag_dispute));
    formData.append('rate_per_kg_default', String(rate_per_kg_default));

    const baseUrl = getApiBaseUrl();

    const headers: Record<string, string> = {};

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
  uploadCarrierCsv: async (
    file: File,
    vendor_code: string,
    vendor_name?: string,
    bill_number?: string,
  ): Promise<VendorBill> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('vendor_code', vendor_code);
    if (vendor_name) formData.append('vendor_name', vendor_name);
    if (bill_number) formData.append('bill_number', bill_number);

    const baseUrl = getApiBaseUrl();

    const headers: Record<string, string> = {};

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

  parseDocument: async (file: File): Promise<{
    parser_method: string;
    file_url: string;
    file_name: string;
    extracted: Record<string, any>;
    warnings: string[];
  }> => {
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

  verify: (billId: number) =>
    request<{ valid: boolean; verification_status: string; flags: string[]; warnings: string[] }>(
      `/api/vendor-bills/${billId}/verify`,
      { method: 'POST' },
    ),

  transitionWorkflow: (
    billId: number,
    action: 'submit_review' | 'submit_approval' | 'approve' | 'schedule_payment' | 'reject',
    reason?: string,
    scheduled_payment_date?: string,
  ) =>
    request<VendorBill>(`/api/vendor-bills/${billId}/workflow`, {
      method: 'POST',
      body: JSON.stringify({ action, reason, scheduled_payment_date }),
    }),

  getAuditHistory: (billId: number) =>
    request<{ items: Array<{ timestamp: string | null; action: string; actor: string; details: string | null }> }>(
      `/api/vendor-bills/${billId}/audit-history`,
    ),

  exportServerCsv: async (): Promise<Blob> => {
    const res = await fetch(`${getApiBaseUrl()}/api/vendor-bills/export/csv`);
    if (!res.ok) throw new Error('Failed to export vendor bills CSV');
    return res.blob();
  },

  listCarriers: (params?: { search?: string; status?: string; onboarding_status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    if (params?.onboarding_status && params.onboarding_status !== 'all') sp.set('onboarding_status', params.onboarding_status);
    const qs = sp.toString();
    return request<CarrierRecord[]>(`/api/vendor-bills/carriers${qs ? `?${qs}` : ''}`);
  },

  createCarrier: (payload: Record<string, any>) =>
    request<CarrierRecord>('/api/vendor-bills/carriers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCarrier: (carrierId: number) =>
    request<CarrierProfileResponse>(`/api/vendor-bills/carriers/${carrierId}`),

  updateCarrier: (carrierId: number, payload: Record<string, any>) =>
    request<CarrierRecord>(`/api/vendor-bills/carriers/${carrierId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addCarrierDocument: (carrierId: number, payload: { doc_type: string; file_name: string; file_url: string; expiry_date?: string }) =>
    request<CarrierRecord>(`/api/vendor-bills/carriers/${carrierId}/documents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  advanceCarrierOnboarding: (carrierId: number, step: string, reason?: string) =>
    request<CarrierRecord>(`/api/vendor-bills/carriers/${carrierId}/onboarding`, {
      method: 'POST',
      body: JSON.stringify({ step, reason }),
    }),

  getAutomationAlerts: () =>
    request<CarrierAutomationAlert[]>('/api/vendor-bills/automation/alerts'),

  runAutomation: () =>
    request<{ alerts_count: number; alerts: CarrierAutomationAlert[] }>('/api/vendor-bills/automation/run', {
      method: 'POST',
    }),
};

