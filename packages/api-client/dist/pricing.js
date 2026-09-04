/**
 * Pricing calculation APIs
 */
import { request } from './core';
export const pricingApi = {
    calculate: (data) => request('/api/pricing/calculate', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=pricing.js.map