/**
 * Customer/Staff wallet lookup, filtered ledger, and budget management APIs
 */
import { request, getApiBaseUrl, withCookieAuth } from './core';
function qs(params) {
    const clean = {};
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '')
            clean[k] = String(v);
    }
    const s = new URLSearchParams(clean).toString();
    return s ? `?${s}` : '';
}
export const walletApi = {
    getBalance: () => request('/api/wallet/balance'),
    /** Admin/finance lookup by wallet ID (W-x), employee badge (E-10x), user ID, email, or phone. */
    adminLookup: (q, filters = {}) => request(`/api/wallet/admin/lookup${qs({ q, ...filters })}`),
    listWallets: (q, wallet_type) => request(`/api/wallet/admin/wallets${qs({ q, wallet_type })}`),
    exportTransactionsCsv: async (userId, filters = {}) => {
        const init = await withCookieAuth({ method: 'GET' });
        const res = await fetch(`${getApiBaseUrl()}/api/wallet/admin/transactions/export${qs({ user_id: userId, ...filters })}`, init);
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        return res.text();
    },
    getTransactions: (limit = 50) => request(`/api/wallet/transactions?limit=${limit}`),
    createTopupOrder: (amount) => request('/api/wallet/topup/create-order', { method: 'POST', body: JSON.stringify({ amount }) }),
    verifyTopup: (payload) => request('/api/wallet/topup/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    payWithWallet: (shipment_id, amount, idempotencyKey) => request('/api/wallet/pay', {
        method: 'POST',
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
        body: JSON.stringify({ shipment_id, amount }),
    }),
    // Budget Management & Controls inside Wallet Lookup workspace
    listBudgets: (params = {}) => request(`/api/wallet/admin/budgets${qs(params)}`),
    upsertBudget: (payload) => request('/api/wallet/admin/budgets', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    recordBudgetSpend: (budgetId, payload) => request(`/api/wallet/admin/budgets/${budgetId}/spend`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    listBudgetRequests: () => request('/api/wallet/admin/budgets/requests'),
    requestBudgetChange: (payload) => request('/api/wallet/admin/budgets/requests', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    decideBudgetRequest: (requestId, action, review_notes) => request(`/api/wallet/admin/budgets/requests/${requestId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, review_notes }),
    }),
    scanBudgetControls: () => request('/api/wallet/admin/budgets/scan', {
        method: 'POST',
    }),
    listBudgetAlerts: (includeResolved = false) => request(`/api/wallet/admin/budgets/alerts${qs({ include_resolved: includeResolved })}`),
    resolveBudgetAlert: (alertId) => request(`/api/wallet/admin/budgets/alerts/${alertId}/resolve`, {
        method: 'POST',
    }),
    getAuditTrail: (limit = 50) => request(`/api/wallet/admin/audit-trail${qs({ limit })}`),
};
//# sourceMappingURL=wallet.js.map