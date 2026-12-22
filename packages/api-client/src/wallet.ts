/**
 * Customer/Staff wallet lookup, filtered ledger, and budget management APIs
 */

import { request, getApiBaseUrl, withCookieAuth } from './core';
import type { WalletTransaction, WalletSummary, AdminWalletLookup } from './types';

function qs(params: Record<string, unknown>): string {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') clean[k] = String(v);
  }
  const s = new URLSearchParams(clean).toString();
  return s ? `?${s}` : '';
}

export const walletApi = {
  getBalance: () => request<WalletSummary>('/api/wallet/balance'),

  /** Admin/finance lookup by wallet ID (W-x), employee badge (E-10x), user ID, email, or phone. */
  adminLookup: (q: string, filters: Record<string, unknown> = {}) =>
    request<AdminWalletLookup>(`/api/wallet/admin/lookup${qs({ q, ...filters })}`),

  listWallets: (q?: string, wallet_type?: string) =>
    request<any[]>(`/api/wallet/admin/wallets${qs({ q, wallet_type })}`),

  exportTransactionsCsv: async (userId: number, filters: Record<string, unknown> = {}): Promise<string> => {
    const init = await withCookieAuth({ method: 'GET' });
    const res = await fetch(`${getApiBaseUrl()}/api/wallet/admin/transactions/export${qs({ user_id: userId, ...filters })}`, init);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },

  getTransactions: (limit = 50) =>
    request<WalletTransaction[]>(`/api/wallet/transactions?limit=${limit}`),

  createTopupOrder: (amount: number) =>
    request<{ order_id: string; amount: number; currency: string; key_id: string; mock?: boolean }>(
      '/api/wallet/topup/create-order',
      { method: 'POST', body: JSON.stringify({ amount }) }
    ),

  verifyTopup: (payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    amount?: number;
  }) =>
    request<WalletSummary>('/api/wallet/topup/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  payWithWallet: (shipment_id: number, amount: number, idempotencyKey?: string) =>
    request<{
      success: boolean;
      shipment_id: number;
      booking_number: string;
      wallet_debited: number;
      wallet_balance_after: number;
      payment_status: string;
    }>('/api/wallet/pay', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify({ shipment_id, amount }),
    }),

  // Budget Management & Controls inside Wallet Lookup workspace
  listBudgets: (params: { fiscal_period?: string; category?: string } = {}) =>
    request<any[]>(`/api/wallet/admin/budgets${qs(params)}`),

  upsertBudget: (payload: Record<string, unknown>) =>
    request<any>('/api/wallet/admin/budgets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordBudgetSpend: (budgetId: number, payload: { amount: number; reference?: string; notes?: string }) =>
    request<any>(`/api/wallet/admin/budgets/${budgetId}/spend`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listBudgetRequests: () => request<any[]>('/api/wallet/admin/budgets/requests'),

  requestBudgetChange: (payload: {
    budget_id: number;
    request_type: 'increase' | 'transfer';
    amount: number;
    reason: string;
    target_budget_id?: number | null;
  }) =>
    request<any>('/api/wallet/admin/budgets/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideBudgetRequest: (requestId: number, action: 'approve' | 'reject', review_notes?: string) =>
    request<any>(`/api/wallet/admin/budgets/requests/${requestId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, review_notes }),
    }),

  scanBudgetControls: () =>
    request<{ alerts_created: number; scanned_at: string }>('/api/wallet/admin/budgets/scan', {
      method: 'POST',
    }),

  listBudgetAlerts: (includeResolved = false) =>
    request<any[]>(`/api/wallet/admin/budgets/alerts${qs({ include_resolved: includeResolved })}`),

  resolveBudgetAlert: (alertId: number) =>
    request<{ id: number; is_resolved: boolean }>(`/api/wallet/admin/budgets/alerts/${alertId}/resolve`, {
      method: 'POST',
    }),

  getAuditTrail: (limit = 50) =>
    request<any[]>(`/api/wallet/admin/audit-trail${qs({ limit })}`),
};
