/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */
import { request } from './core';
export const shipmentsApi = {
    create: (data) => request('/api/shipments', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    list: (params) => {
        if (!params)
            return request('/api/shipments');
        const q = new URLSearchParams();
        if (params.status)
            q.append('status', params.status);
        if (params.search)
            q.append('search', params.search);
        if (params.limit !== undefined)
            q.append('limit', String(params.limit));
        if (params.skip !== undefined)
            q.append('skip', String(params.skip));
        if (params.date_from)
            q.append('date_from', params.date_from);
        if (params.date_to)
            q.append('date_to', params.date_to);
        const qs = q.toString();
        return request(`/api/shipments${qs ? `?${qs}` : ''}`);
    },
    get: (id) => request(`/api/shipments/${id}`),
    getByBooking: (bookingNumber) => request(`/api/tracking/${encodeURIComponent(bookingNumber)}`),
    /** Generate (or retrieve) the Aero Bill for a shipment. Auto-allocates AWB if missing. */
    generateAeroBill: (shipmentId) => request(`/api/shipments/${shipmentId}/generate-aero-bill`, {
        method: 'POST',
    }),
};
export const trackingApi = {
    get: (bookingNumber) => request(`/api/tracking/${encodeURIComponent(bookingNumber)}`),
};
export const addressesApi = {
    list: () => request('/api/users/addresses'),
    create: (data) => request('/api/users/addresses', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    delete: (id) => request(`/api/users/addresses/${id}`, { method: 'DELETE' }),
};
export const adminApi = {
    getStats: () => request('/api/admin/stats'),
    getShipments: (skip = 0, limit = 50, status) => request(`/api/admin/shipments?skip=${skip}&limit=${limit}${status ? `&status=${status}` : ''}`),
    updateStatus: (id, data) => request(`/api/shipments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    addTracking: (id, data) => request(`/api/shipments/${id}/tracking`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    setAWB: (id, data) => request(`/api/shipments/${id}/awb`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    getUsers: (skip = 0, limit = 50, kyc_status) => request(`/api/admin/users?skip=${skip}&limit=${limit}${kyc_status ? `&kyc_status=${kyc_status}` : ''}`),
    getAddresses: (skip = 0, limit = 100) => request(`/api/admin/addresses?skip=${skip}&limit=${limit}`),
    getReportsOverview: () => request('/api/admin/reports/overview'),
    getDayEndReport: (date) => request(`/api/admin/reports/day-end?date=${encodeURIComponent(date)}`),
};
export const operationsApi = {
    // Alias for backward compatibility
    getStats: () => adminApi.getStats(),
};
export const fieldApi = {
    runSheet: (limit = 100) => request(`/api/field/run-sheet?limit=${limit}`),
    summary: () => request('/api/field/summary'),
    setStatus: (id, data) => request(`/api/shipments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    requestPickupOtp: (id) => request(`/api/shipments/${id}/pickup-otp`, {
        method: 'POST',
    }),
    verifyPickupOtp: (id, otp) => request(`/api/shipments/${id}/verify-pickup-otp`, {
        method: 'POST',
        body: JSON.stringify({ otp }),
    }),
    requestCashOtp: (id) => request(`/api/shipments/${id}/cash-otp`, {
        method: 'POST',
    }),
    verifyCashOtp: (id, data) => request(`/api/shipments/${id}/verify-cash-otp`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    completePickup: (id) => request(`/api/shipments/${id}/complete-pickup`, {
        method: 'POST',
    }),
    retryNotification: (id) => request(`/api/shipments/${id}/retry-notification`, {
        method: 'POST',
    }),
    recordPod: (id, data) => request(`/api/shipments/${id}/pod`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getPod: (id) => request(`/api/shipments/${id}/pod`),
    logNdr: (id, data) => request(`/api/shipments/${id}/ndr`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listNdr: (id) => request(`/api/shipments/${id}/ndr`),
};
//# sourceMappingURL=shipments.js.map