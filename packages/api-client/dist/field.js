/**
 * Field operation constants
 */
export const NDR_REASONS = [
    'customer_unavailable',
    'wrong_address',
    'phone_unreachable',
    'customer_refused',
    'payment_issue',
    'customs_issue',
    'restricted_item',
    'other',
];
export const NDR_ACTIONS = [
    'retry_delivery',
    'contact_customer',
    'reschedule',
    'hold',
    'return_to_origin',
    'escalate',
];
import { request } from './core';
export const ndrApi = {
    getQueue: () => request('/api/shipments/ndr-queue'),
    resolve: (shipmentId, data) => request(`/api/shipments/${shipmentId}/ndr/resolve`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    publicAction: (bookingNumber, data) => request(`/api/tracking/${encodeURIComponent(bookingNumber)}/ndr-action`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=field.js.map