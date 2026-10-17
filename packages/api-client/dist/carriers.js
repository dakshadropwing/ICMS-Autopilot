/**
 * Carrier integration and management APIs
 */
import { request } from './core';
export const carrierApi = {
    getRegistry: () => request('/api/carriers/registry'),
    getEligibleOptions: (shipmentId) => request(`/api/carriers/shipments/${shipmentId}/eligible-options`),
    allocate: (shipmentId, data) => request(`/api/carriers/shipments/${shipmentId}/allocate`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    createShipment: (shipmentId, data) => {
        const body = typeof data === 'string'
            ? { idempotency_key: data }
            : data || {};
        return request(`/api/carriers/shipments/${shipmentId}/create-shipment`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
    },
    getLabel: (shipmentId, format = 'pdf') => request(`/api/carriers/shipments/${shipmentId}/label?format=${format}`),
    syncTracking: (shipmentId) => request(`/api/carriers/shipments/${shipmentId}/sync-tracking`, {
        method: 'POST',
    }),
    getTrackingStatus: (shipmentId) => request(`/api/carriers/shipments/${shipmentId}/tracking-status`),
    pollActiveBatch: (limit = 50) => request(`/api/carriers/tracking/poll-active?limit=${limit}`, {
        method: 'POST',
    }),
    getTelemetry: () => request('/api/carriers/tracking/telemetry'),
    testConnection: (carrierCode) => request(`/api/carriers/${carrierCode}/test-connection`, {
        method: 'POST',
    }),
    registerAfterShip: (shipmentId) => request(`/api/carriers/aftership/register/${shipmentId}`, {
        method: 'POST',
    }),
    getAfterShipTracking: (trackingNumber) => request(`/api/carriers/aftership/track/${encodeURIComponent(trackingNumber)}`),
};
//# sourceMappingURL=carriers.js.map