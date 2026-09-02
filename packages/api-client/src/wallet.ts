/**
 * Customer wallet management APIs
 */

import { request } from './core';
import type { WalletTransaction, WalletSummary } from './types';

export const walletApi = {
  getBalance: () => request<WalletSummary>('/api/wallet/balance'),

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
