/**
 * Delivery-partner rate-card administration: vendor config, manual zone/slab
 * entry, and rule-based rate-sheet import.
 */
import { request } from './core';
/** Builds a query string, dropping undefined/null values instead of
 * stringifying them as the literal "undefined" (URLSearchParams' default
 * behaviour, which otherwise sends e.g. `?q=undefined` to the server). */
function toQueryString(params) {
    const usable = {};
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null)
            usable[key] = String(value);
    }
    return new URLSearchParams(usable).toString();
}
export const deliveryPartnersApi = {
    list: () => request('/api/partners'),
    create: (code, name, pricing_mode = 'RATE_CARD') => request(`/api/partners/${code}?${new URLSearchParams({ name, pricing_mode }).toString()}`, { method: 'POST' }),
    update: (code, data) => request(`/api/partners/${code}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    listZones: (code, params = {}) => request(`/api/partners/${code}/zones?${toQueryString(params)}`),
    createZone: (code, data) => request(`/api/partners/${code}/zones`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    deleteZone: (zoneId) => request(`/api/partners/zones/${zoneId}`, { method: 'DELETE' }),
    listSlabs: (code, params = {}) => request(`/api/partners/${code}/slabs?${toQueryString(params)}`),
    createSlab: (code, data) => request(`/api/partners/${code}/slabs`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    deleteSlab: (slabId) => request(`/api/partners/slabs/${slabId}`, { method: 'DELETE' }),
    importRateCard: (code, file, dryRun) => {
        const form = new FormData();
        form.append('file', file);
        form.append('dry_run', String(dryRun));
        return request(`/api/partners/${code}/import`, {
            method: 'POST',
            body: form,
        });
    },
    calculateBreakdown: (payload) => request('/api/pricing/calculate/breakdown', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
};
//# sourceMappingURL=delivery-partners.js.map