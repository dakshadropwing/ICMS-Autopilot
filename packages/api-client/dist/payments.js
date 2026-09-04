/**
 * Payment processing APIs
 */
import { request } from './core';
export const paymentsApi = {
    createOrder: (shipment_id) => request('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ shipment_id }),
    }),
    verify: (data) => request('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=payments.js.map