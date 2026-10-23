/**
 * Hub cash collection & reconciliation — wraps the cash_router endpoints in
 * backend/app/api/fulfilment.py (prefix /cash).
 */

import { request } from './core';

export interface CashTransaction {
  id: number;
  transaction_ref: string;
  shipment_id: number;
  booking_number?: string | null;
  awb_number?: string | null;
  amount: number;
  collector_id?: number | null;
  branch?: string | null;
  receipt_number?: string | null;
  remarks?: string | null;
  is_otp_verified: boolean;
  is_handed_over: boolean;
  handed_over_at?: string | null;
  handed_over_to_id?: number | null;
  is_reconciled: boolean;
  collected_at: string;
}

export interface CashSummary {
  /** COD shipments marked paid that have no ledger entry yet. */
  unledgered_count: number;
  unledgered_amount: number;
  /** COD shipments whose cash has not been collected yet. */
  outstanding_count: number;
  outstanding_amount: number;
}

export interface CashHandoverPayload {
  transaction_ids: number[];
  hub_manager_id: number;
  note?: string;
}

export interface ReconcilePayload {
  transaction_ids: number[];
  note?: string;
}

function toQueryString(params: Record<string, unknown>): string {
  const usable: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) usable[key] = String(value);
  }
  return new URLSearchParams(usable).toString();
}

export const cashApi = {
  /** Tenant-scoped list of cash transactions (finance/operations only). */
  listTransactions: (params?: { reconciled?: boolean }) => {
    const qs = params ? toQueryString(params as Record<string, unknown>) : '';
    return request<CashTransaction[]>(`/api/cash/transactions${qs ? `?${qs}` : ''}`);
  },

  /** COD cash the ledger alone cannot show (settled-but-unledgered, still outstanding). */
  summary: () => request<CashSummary>('/api/cash/summary'),

  /** Finance: create ledger entries for COD shipments already marked paid that have none. */
  backfill: () => request<{ created: number }>('/api/cash/backfill', { method: 'POST' }),

  /** My own collected-cash transactions (field roles). */
  myTransactions: () => request<CashTransaction[]>('/api/cash/my-transactions'),

  /** Rider hands collected cash to a hub manager. */
  handover: (payload: CashHandoverPayload) =>
    request<{
      status: string;
      handed_over: boolean;
      pending_reconciliation: boolean;
      transactions_count: number;
      total_amount: number;
      hub_manager: string;
      handed_over_at: string;
    }>('/api/cash/handover', { method: 'POST', body: JSON.stringify(payload) }),

  /** Finance marks a set of transactions as reconciled. */
  reconcile: (payload: ReconcilePayload) =>
    request<{ reconciled: number }>('/api/cash/reconcile', { method: 'POST', body: JSON.stringify(payload) }),

  /** Raise exceptions for cash left unreconciled past a threshold. */
  sweepUnreconciled: (olderThanHours = 24) =>
    request<{ exceptions_created: number }>(`/api/cash/sweep-unreconciled?older_than_hours=${olderThanHours}`, { method: 'POST' }),
};
