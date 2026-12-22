import { getApiBaseUrl, getTenantId, getTenantSlug, request, withCookieAuth } from './core';
function buildVendorProfitQuery(params = {}) {
    const sp = new URLSearchParams();
    if (params.countries?.length) {
        for (const c of params.countries)
            sp.append('countries', c);
    }
    if (params.postal_code?.trim()) {
        sp.set('postal_code', params.postal_code.trim());
    }
    if (params.weights_kg?.length) {
        for (const w of params.weights_kg)
            sp.append('weights_kg', String(w));
    }
    if (params.category)
        sp.set('category', params.category);
    if (params.discount_percentage !== undefined) {
        sp.set('discount_percentage', String(params.discount_percentage));
    }
    if (params.period_days !== undefined) {
        sp.set('period_days', String(params.period_days));
    }
    if (params.partner_codes?.length) {
        for (const code of params.partner_codes)
            sp.append('partner_codes', code);
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
function buildProfitDecisionQuery(params = {}) {
    const sp = new URLSearchParams();
    if (params.origin_country?.trim())
        sp.set('origin_country', params.origin_country.trim());
    if (params.origin_postal_code?.trim())
        sp.set('origin_postal_code', params.origin_postal_code.trim());
    const dest = params.destination_country?.trim() || params.country?.trim();
    if (dest)
        sp.set('country', dest);
    if (params.postal_code?.trim())
        sp.set('postal_code', params.postal_code.trim());
    if (params.weight_kg !== undefined)
        sp.set('weight_kg', String(params.weight_kg));
    if (params.category)
        sp.set('category', params.category);
    if (params.discount_percentage !== undefined) {
        sp.set('discount_percentage', String(params.discount_percentage));
    }
    if (params.period_days !== undefined)
        sp.set('period_days', String(params.period_days));
    if (params.partner_codes?.length) {
        for (const code of params.partner_codes)
            sp.append('partner_codes', code);
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
function buildDashboardQuery(filters = {}) {
    const sp = new URLSearchParams();
    if (filters.from_date)
        sp.set('from_date', filters.from_date);
    if (filters.to_date)
        sp.set('to_date', filters.to_date);
    if (filters.payment_status && filters.payment_status !== 'all')
        sp.set('payment_status', filters.payment_status);
    if (filters.vendor_code && filters.vendor_code !== 'ALL')
        sp.set('vendor_code', filters.vendor_code);
    if (filters.customer_id !== undefined)
        sp.set('customer_id', String(filters.customer_id));
    if (filters.category && filters.category !== 'all')
        sp.set('category', filters.category);
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
export const financeApi = {
    getDashboard: (filters = {}) => request(`/api/finance/dashboard${buildDashboardQuery(filters)}`),
    getBudgets: (fiscal_period) => request(`/api/finance/budgets${fiscal_period ? `?fiscal_period=${encodeURIComponent(fiscal_period)}` : ''}`),
    upsertBudget: (payload) => request('/api/finance/budgets', { method: 'POST', body: JSON.stringify(payload) }),
    getVendorProfitAnalysis: (params = {}) => request(`/api/finance/vendor-profit-analysis${buildVendorProfitQuery(params)}`),
    getProfitDecisions: (params = {}) => request(`/api/finance/profit-decisions${buildProfitDecisionQuery(params)}`),
    askProfitDecisionAgent: (payload) => request('/api/ai/profit-decision/message', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    exportVendorProfitCsv: async (params = {}) => {
        const tenantId = getTenantId();
        const tenantSlug = getTenantSlug();
        const headers = {};
        if (tenantId)
            headers['X-Tenant-ID'] = tenantId;
        if (tenantSlug)
            headers['x-tenant-slug'] = tenantSlug;
        const init = await withCookieAuth({ headers });
        const res = await fetch(`${getApiBaseUrl()}/api/finance/vendor-profit-analysis/export${buildVendorProfitQuery(params)}`, init);
        if (!res.ok) {
            let detail = `Failed to export vendor profit CSV (HTTP ${res.status})`;
            try {
                const err = await res.json();
                if (err?.detail)
                    detail = String(err.detail);
            }
            catch { }
            throw new Error(detail);
        }
        return res.blob();
    },
};
//# sourceMappingURL=finance.js.map