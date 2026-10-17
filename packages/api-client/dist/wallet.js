/**
 * Customer wallet management APIs
 */
import { request } from './core';
export const walletApi = {
    getBalance: () => request('/api/wallet/balance'),
    /** Admin/finance lookup of any user's wallet by id, email, or phone. */
    adminLookup: (q) => request(`/api/wallet/admin/lookup?q=${encodeURIComponent(q)}`),
    getTransactions: (limit = 50) => request(`/api/wallet/transactions?limit=${limit}`),
    /**
     * Razorpay wallet top-up flow — create the order, drive Razorpay Checkout
     * client-side with the returned order_id/key_id, then verifyTopup().
     * `amount` is rupees in the request; the response's `amount` is paise
     * (as Razorpay expects it), matching create_wallet_topup_order().
     */
    createTopupOrder: (amount) => request('/api/wallet/topup/create-order', { method: 'POST', body: JSON.stringify({ amount }) }),
    verifyTopup: (payload) => request('/api/wallet/topup/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    payWithWallet: (shipment_id, amount) => request('/api/wallet/pay', {
        method: 'POST',
        body: JSON.stringify({ shipment_id, amount }),
    }),
};
//# sourceMappingURL=wallet.js.map