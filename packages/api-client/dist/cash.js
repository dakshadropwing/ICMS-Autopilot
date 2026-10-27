/**
 * Hub cash collection & reconciliation — wraps the cash_router endpoints in
 * backend/app/api/fulfilment.py (prefix /cash).
 */
import { request } from './core';
function toQueryString(params) {
    const usable = {};
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null)
            usable[key] = String(value);
    }
    return new URLSearchParams(usable).toString();
}
export const cashApi = {
    /** Tenant-scoped list of cash transactions (finance/operations only). */
    listTransactions: (params) => {
        const qs = params ? toQueryString(params) : '';
        return request(`/api/cash/transactions${qs ? `?${qs}` : ''}`);
    },
    /** COD cash the ledger alone cannot show (settled-but-unledgered, still outstanding). */
    summary: () => request('/api/cash/summary'),
    /** Finance: create ledger entries for COD shipments already marked paid that have none. */
    backfill: () => request('/api/cash/backfill', { method: 'POST' }),
    /** My own collected-cash transactions (field roles). */
    myTransactions: () => request('/api/cash/my-transactions'),
    /** Rider hands collected cash to a hub manager. */
    handover: (payload) => request('/api/cash/handover', { method: 'POST', body: JSON.stringify(payload) }),
    /** Finance marks a set of transactions as reconciled. */
    reconcile: (payload) => request('/api/cash/reconcile', { method: 'POST', body: JSON.stringify(payload) }),
    /** Raise exceptions for cash left unreconciled past a threshold. */
    sweepUnreconciled: (olderThanHours = 24) => request(`/api/cash/sweep-unreconciled?older_than_hours=${olderThanHours}`, { method: 'POST' }),
};
//# sourceMappingURL=cash.js.map