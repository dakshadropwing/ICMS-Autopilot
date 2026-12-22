/**
 * Payment processing & Finance Payments Ledger APIs
 */
import { getApiBaseUrl, getTenantId, getTenantSlug, request, withCookieAuth } from './core';
function buildLedgerQuery(params = {}) {
    const sp = new URLSearchParams();
    if (params.q?.trim())
        sp.set('q', params.q.trim());
    if (params.direction && params.direction !== 'all')
        sp.set('direction', params.direction);
    if (params.status && params.status !== 'all')
        sp.set('status', params.status);
    if (params.method && params.method !== 'all')
        sp.set('method', params.method);
    if (params.customer_id !== undefined)
        sp.set('customer_id', String(params.customer_id));
    if (params.vendor_code && params.vendor_code !== 'ALL')
        sp.set('vendor_code', params.vendor_code);
    if (params.from_date)
        sp.set('from_date', params.from_date);
    if (params.to_date)
        sp.set('to_date', params.to_date);
    if (params.sort_by)
        sp.set('sort_by', params.sort_by);
    if (params.sort_dir)
        sp.set('sort_dir', params.sort_dir);
    if (params.page !== undefined)
        sp.set('page', String(params.page));
    if (params.page_size !== undefined)
        sp.set('page_size', String(params.page_size));
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
export const paymentsApi = {
    createOrder: (shipment_id) => request('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ shipment_id }),
    }),
    verify: (data) => request('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getLedger: (params = {}) => request(`/api/payments/ledger${buildLedgerQuery(params)}`),
    exportLedgerCsv: async (params = {}) => {
        const tenantId = getTenantId();
        const tenantSlug = getTenantSlug();
        const headers = {};
        if (tenantId)
            headers['X-Tenant-ID'] = tenantId;
        if (tenantSlug)
            headers['x-tenant-slug'] = tenantSlug;
        const init = await withCookieAuth({ headers });
        const res = await fetch(`${getApiBaseUrl()}/api/payments/ledger/export${buildLedgerQuery(params)}`, init);
        if (!res.ok) {
            throw new Error(`Failed to export payments ledger CSV (HTTP ${res.status})`);
        }
        return res.blob();
    },
    recordPayment: (payload, idempotencyKey) => request('/api/payments/record', {
        method: 'POST',
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
        body: JSON.stringify(payload),
    }),
    updatePayment: (paymentId, payload) => request(`/api/payments/${paymentId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    getHistory: (paymentId) => request(`/api/payments/${paymentId}/history`),
    reconcilePayment: (paymentId, expected_reference) => request(`/api/payments/${paymentId}/reconcile`, {
        method: 'POST',
        body: JSON.stringify(expected_reference ? { expected_reference } : {}),
    }),
    markShipmentPaid: (shipmentId, payload) => request(`/api/payments/${shipmentId}/mark-paid`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
};
//# sourceMappingURL=payments.js.map