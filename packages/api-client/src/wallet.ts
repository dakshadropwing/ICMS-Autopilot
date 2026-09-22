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

  topup: (amount: number, payment_reference?: string) =>
    request<WalletSummary>('/api/wallet/topup', {
      method: 'POST',
      body: JSON.stringify({ amount, payment_reference }),
    }),

  payWithWallet: (shipment_id: number, amount: number) =>
    request<{
      success: boolean;
      shipment_id: number;
      booking_number: string;
      wallet_debited: number;
      wallet_balance_after: number;
      payment_status: string;
    }>('/api/wallet/pay', {
      method: 'POST',
      body: JSON.stringify({ shipment_id, amount }),
    }),
};
