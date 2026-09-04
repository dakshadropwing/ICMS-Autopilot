/**
 * Customer wallet management APIs
 */
import { request } from './core';
export const walletApi = {
    getBalance: () => request('/api/wallet/balance'),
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