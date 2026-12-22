/**
 * Payment processing & Finance Payments Ledger APIs
 */

import { getApiBaseUrl, getTenantId, getTenantSlug, request, withCookieAuth } from './core';
import type {
  CreateOrderResponse,
  VerifyPaymentPayload,
} from './types';

export interface PaymentLedgerItem {
  id: number;
  payment_id_code: string;
  source_type: 'payment' | 'shipment_receivable' | 'vendor_payment' | string;
  shipment_id: number | null;
  vendor_bill_id: number | null;
  vendor_code?: string | null;
  customer_id: number | null;
  invoice_number: string | null;
  booking_number: string;
  counterparty_name: string;
  direction: 'incoming' | 'outgoing' | string;
  amount: number;
  paid_amount: number;
  outstanding_amount: number;
  currency: string;
  payment_method: string;
  transaction_reference: string | null;
  payment_date: string | null;
  due_date: string | null;
  is_overdue: boolean;
  status: string;
  recorded_by_name: string;
  reconciliation_status: string;
  is_reconciled: boolean;
  evidence_note: string | null;
  attachment_url: string | null;
  failure_reason: string | null;
  notes: string | null;
  created_at: string | null;
  can_mutate: boolean;
}

export interface PaymentLedgerSummary {
  total_payments: number;
  paid_count: number;
  unpaid_count: number;
  partially_paid_count: number;
  pending_count: number;
  failed_count: number;
  overdue_count: number;
  total_collected_inr: number;
  total_outstanding_inr: number;
  total_outgoing_paid_inr: number;
}

export interface PaymentLedgerFilters {
  q?: string;
  direction?: 'all' | 'incoming' | 'outgoing' | string;
  status?: string;
  method?: string;
  customer_id?: number;
  vendor_code?: string;
  from_date?: string;
  to_date?: string;
  sort_by?: string;
  sort_dir?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
}

export interface PaymentLedgerResponse {
  summary: PaymentLedgerSummary;
  items: PaymentLedgerItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface RecordPaymentPayload {
  direction: 'incoming' | 'outgoing';
  amount: number;
  paid_amount?: number;
  shipment_id?: number | null;
  invoice_id?: number | null;
  vendor_bill_id?: number | null;
  customer_id?: number | null;
  counterparty_name?: string;
  invoice_number?: string;
  booking_number?: string;
  payment_method: string;
  transaction_reference?: string;
  due_date?: string;
  evidence_note?: string;
  attachment_url?: string;
  failure_reason?: string;
  status: string;
  notes?: string;
}

export interface UpdatePaymentPayload {
  add_paid_amount?: number;
  status?: string;
  payment_method?: string;
  transaction_reference?: string;
  due_date?: string;
  evidence_note?: string;
  attachment_url?: string;
  failure_reason?: string;
  notes?: string;
}

export interface PaymentHistoryEntry {
  timestamp: string | null;
  action: string;
  actor: string;
  details: string | null;
}

export interface ReconcilePaymentResponse {
  id: number;
  payment_reference: string;
  is_reconciled: boolean;
  reconciliation_status: string;
  issues: string[];
}

function buildLedgerQuery(params: PaymentLedgerFilters = {}): string {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.direction && params.direction !== 'all') sp.set('direction', params.direction);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.method && params.method !== 'all') sp.set('method', params.method);
  if (params.customer_id !== undefined) sp.set('customer_id', String(params.customer_id));
  if (params.vendor_code && params.vendor_code !== 'ALL') sp.set('vendor_code', params.vendor_code);
  if (params.from_date) sp.set('from_date', params.from_date);
  if (params.to_date) sp.set('to_date', params.to_date);
  if (params.sort_by) sp.set('sort_by', params.sort_by);
  if (params.sort_dir) sp.set('sort_dir', params.sort_dir);
  if (params.page !== undefined) sp.set('page', String(params.page));
  if (params.page_size !== undefined) sp.set('page_size', String(params.page_size));
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const paymentsApi = {
  createOrder: (shipment_id: number) =>
    request<CreateOrderResponse>('/api/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ shipment_id }),
    }),

  verify: (data: VerifyPaymentPayload) =>
    request<{
      message: string;
      booking_number: string;
      payment_status: string;
      payment_id: string;
    }>('/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getLedger: (params: PaymentLedgerFilters = {}) =>
    request<PaymentLedgerResponse>(`/api/payments/ledger${buildLedgerQuery(params)}`),

  exportLedgerCsv: async (params: PaymentLedgerFilters = {}): Promise<Blob> => {
    const tenantId = getTenantId();
    const tenantSlug = getTenantSlug();
    const headers: Record<string, string> = {};
    if (tenantId) headers['X-Tenant-ID'] = tenantId;
    if (tenantSlug) headers['x-tenant-slug'] = tenantSlug;
    const init = await withCookieAuth({ headers });
    const res = await fetch(`${getApiBaseUrl()}/api/payments/ledger/export${buildLedgerQuery(params)}`, init);
    if (!res.ok) {
      throw new Error(`Failed to export payments ledger CSV (HTTP ${res.status})`);
    }
    return res.blob();
  },

  recordPayment: (payload: RecordPaymentPayload, idempotencyKey?: string) =>
    request<{
      id: number;
      payment_reference?: string;
      status: string;
      amount?: number;
      paid_amount?: number;
      outstanding_amount?: number;
    }>('/api/payments/record', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify(payload),
    }),

  updatePayment: (paymentId: number, payload: UpdatePaymentPayload) =>
    request<{
      id: number;
      payment_reference: string;
      status: string;
      amount: number;
      paid_amount: number;
      outstanding_amount: number;
    }>(`/api/payments/${paymentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getHistory: (paymentId: number) =>
    request<{ items: PaymentHistoryEntry[] }>(`/api/payments/${paymentId}/history`),

  reconcilePayment: (paymentId: number, expected_reference?: string) =>
    request<ReconcilePaymentResponse>(`/api/payments/${paymentId}/reconcile`, {
      method: 'POST',
      body: JSON.stringify(expected_reference ? { expected_reference } : {}),
    }),

  markShipmentPaid: (
    shipmentId: number,
    payload: { payment_mode: string; payment_reference?: string; notes?: string },
  ) =>
    request<{ message: string; shipment_id: number }>(`/api/payments/${shipmentId}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
