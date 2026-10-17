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
    delete: (code) => request(`/api/partners/${code}`, {
        method: 'DELETE',
    }),
    seedFromDoc: () => request('/api/partners/seed-from-doc', {
        method: 'POST',
    }),
    listZones: (code, params = {}) => request(`/api/partners/${code}/zones?${toQueryString(params)}`),
    createZone: (code, data) => request(`/api/partners/${code}/zones`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateZone: (zoneId, data) => request(`/api/partners/zones/${zoneId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteZone: (zoneId) => request(`/api/partners/zones/${zoneId}`, { method: 'DELETE' }),
    listZoneRules: (code) => request(`/api/partners/${code}/zone-rules`),
    createZoneRule: (code, data) => request(`/api/partners/${code}/zone-rules`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateZoneRule: (ruleId, data) => request(`/api/partners/zone-rules/${ruleId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteZoneRule: (ruleId) => request(`/api/partners/zone-rules/${ruleId}`, { method: 'DELETE' }),
    listSlabs: (code, params = {}) => request(`/api/partners/${code}/slabs?${toQueryString(params)}`),
    createSlab: (code, data) => request(`/api/partners/${code}/slabs`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateSlab: (arg1, arg2, arg3) => {
        if (typeof arg1 === 'string' && typeof arg2 === 'number') {
            return request(`/api/partners/${arg1}/slabs/${arg2}`, {
                method: 'PUT',
                body: JSON.stringify(arg3 || {}),
            });
        }
        const slabId = arg1;
        const data = arg2;
        return request(`/api/partners/slabs/${slabId}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    deleteSlab: (slabId) => request(`/api/partners/slabs/${slabId}`, { method: 'DELETE' }),
    /** Step 1: upload a vendor's rate card (any layout — Excel/CSV/PDF/image)
     * and get back every table AWS Textract found, each with a suggested
     * column mapping to confirm/override before committing. */
    previewRateCardImport: (code, file) => {
        const form = new FormData();
        form.append('file', file);
        return request(`/api/partners/${code}/import/preview`, {
            method: 'POST',
            body: form,
        });
    },
    /** Step 2: apply a confirmed column mapping against the grids cached by
     * `previewRateCardImport` and run the usual stage/verify/commit pipeline. */
    commitRateCardImport: (code, payload) => request(`/api/partners/${code}/import/commit`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    calculateBreakdown: (payload) => request('/api/pricing/calculate/breakdown', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    resolveZone: (arg1, country, postal_code, service) => {
        let params;
        if (typeof arg1 === 'string') {
            params = {
                code: arg1,
                country: country || '',
                postal_code,
                service,
            };
        }
        else {
            params = arg1;
        }
        const code = (params.code || 'DHL').toUpperCase();
        const qs = toQueryString({
            country: params.country,
            postal_code: params.postal_code,
            service: params.service,
        });
        return request(`/api/partners/${code}/resolve-zone${qs ? `?${qs}` : ''}`);
    },
    // ── Legacy Lane Rate Management ──────────────────────────────────────────
    listLanes: (params) => {
        const qs = params ? toQueryString(params) : '';
        return request(`/api/partners/lanes${qs ? `?${qs}` : ''}`);
    },
    createLane: (data) => request('/api/partners/lanes', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateLane: (laneId, data) => request(`/api/partners/lanes/${laneId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteLane: (laneId) => request(`/api/partners/lanes/${laneId}`, { method: 'DELETE' }),
    listLaneCountries: (laneCode) => request(`/api/partners/lanes/${laneCode}/countries`),
    createLaneCountry: (laneCode, country_name) => request(`/api/partners/lanes/${laneCode}/countries`, {
        method: 'POST',
        body: JSON.stringify({ country_name, lane_code: laneCode }),
    }),
    deleteLaneCountry: (countryId) => request(`/api/partners/lanes/countries/${countryId}`, { method: 'DELETE' }),
    listLaneSlabs: (laneCode) => request(`/api/partners/lanes/${laneCode}/slabs`),
    createLaneSlab: (laneCode, data) => request(`/api/partners/lanes/${laneCode}/slabs`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateLaneSlab: (slabId, data) => request(`/api/partners/lanes/slabs/${slabId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteLaneSlab: (slabId) => request(`/api/partners/lanes/slabs/${slabId}`, { method: 'DELETE' }),
};
//# sourceMappingURL=delivery-partners.js.map