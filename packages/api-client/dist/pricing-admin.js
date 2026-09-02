/**
 * Pricing administration APIs
 */
import { request } from './core';
export const pricingAdminApi = {
    getConfig: () => request('/api/pricing/config'),
    updateConfig: (data) => request('/api/pricing/config', {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    createOverride: (data) => request('/api/pricing/rate-override', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=pricing-admin.js.map