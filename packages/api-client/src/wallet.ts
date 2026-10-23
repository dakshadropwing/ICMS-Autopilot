/**
 * Customer wallet management APIs
 */

import { request } from './core';
import type { WalletTransaction, WalletSummary, AdminWalletLookup } from './types';

export const walletApi = {
  getBalance: () => request<WalletSummary>('/api/wallet/balance'),

  /** Admin/finance lookup of any user's wallet by id, email, or phone. */
  adminLookup: (q: string) =>
    request<AdminWalletLookup>(`/api/wallet/admin/lookup?q=${encodeURIComponent(q)}`),

  getTransactions: (limit = 50) =>
    request<WalletTransaction[]>(`/api/wallet/transactions?limit=${limit}`),

  /**
   * Razorpay wallet top-up flow — create the order, drive Razorpay Checkout
   * client-side with the returned order_id/key_id, then verifyTopup().
   * `amount` is rupees in the request; the response's `amount` is paise
   * (as Razorpay expects it), matching create_wallet_topup_order().
   */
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

  /**
   * Pay (all or part of) a shipment from the wallet. Pass an `idempotencyKey`
   * so a retried request replays the first result instead of debiting twice.
   */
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
};
