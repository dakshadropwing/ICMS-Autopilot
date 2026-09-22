/**
 * Customer wallet management APIs
 */
import { request } from './core';
export const walletApi = {
    getBalance: () => request('/api/wallet/balance'),
    /** Admin/finance lookup of any user's wallet by id, email, or phone. */
    adminLookup: (q) => request(`/api/wallet/admin/lookup?q=${encodeURIComponent(q)}`),
    getTransactions: (limit = 50) => request(`/api/wallet/transactions?limit=${limit}`),
    topup: (amount, payment_reference) => request('/api/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({ amount, payment_reference }),
    }),
    payWithWallet: (shipment_id, amount) => request('/api/wallet/pay', {
        method: 'POST',
        body: JSON.stringify({ shipment_id, amount }),
    }),
};
//# sourceMappingURL=wallet.js.map