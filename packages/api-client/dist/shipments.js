/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */
import { request, getApiBaseUrl } from './core';
export const shipmentsApi = {
    create: (data, idempotencyKey) => request('/api/shipments', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }),
    updateReceiverAddress: (shipmentId, data) => request(`/api/shipments/${shipmentId}/receiver-address`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    updateSenderAddress: (shipmentId, data) => request(`/api/shipments/${shipmentId}/sender-address`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    lockAddress: (shipmentId, data) => request(`/api/shipments/${shipmentId}/lock-address`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    /** Customer: keep an unpaid booking by choosing Cash on Pickup after an online payment failed. */
    switchToCod: (shipmentId) => request(`/api/shipments/${shipmentId}/switch-to-cod`, { method: 'POST' }),
    getVendorOptions: (shipmentId) => request(`/api/shipments/${shipmentId}/vendor-options`),
    confirmVendor: (shipmentId, data) => request(`/api/shipments/${shipmentId}/confirm-vendor`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    assignCarrier: (shipmentId, data) => request(`/api/shipments/${shipmentId}/assign-carrier`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateMeasurements: (shipmentId, data) => request(`/api/shipments/${shipmentId}/measurements`, {
        method: 'PATCH',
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
    /** Clone a shipment — creates a new booking with the same sender/receiver/package details. */
    clone: (shipmentId) => request(`/api/shipments/${shipmentId}/clone`, { method: 'POST' }),
    /** Generate (or retrieve) the Aero Bill for a shipment. Auto-allocates AWB if missing. */
    generateAeroBill: async (shipmentId) => {
        try {
            return await request(`/api/shipments/${shipmentId}/generate-aero-bill`, {
                method: 'POST',
            });
        }
        catch (primaryErr) {
            try {
                const s = await request(`/api/shipments/${shipmentId}`);
                const chargeableWeight = s.chargeable_weight || s.actual_weight || 0;
                let volumetricWeight = s.volumetric_weight;
                if (!volumetricWeight && s.length && s.width && s.height) {
                    volumetricWeight = Math.round(((s.length * s.width * s.height) / 5000) * 1000) / 1000;
                }
                return {
                    id: s.id,
                    awb_number: s.awb_number || s.booking_number,
                    booking_number: s.booking_number,
                    status: s.status,
                    created_at: s.created_at || null,
                    estimated_days: s.estimated_days || null,
                    estimated_delivery_date: s.estimated_delivery_date || null,
                    pickup_date: s.pickup_date || null,
                    pickup_slot: s.pickup_slot || null,
                    carrier_name: s.courier_name || null,
                    service_name: s.service_name || null,
                    carrier_awb: s.carrier_awb || null,
                    sender: {
                        name: s.sender_name,
                        phone: s.sender_phone || null,
                        email: s.sender_email || null,
                        address: s.sender_address || null,
                        city: s.sender_city || null,
                        state: s.sender_state || null,
                        pincode: s.sender_pincode || null,
                        country: 'India',
                    },
                    receiver: {
                        name: s.receiver_name,
                        phone: s.receiver_phone || null,
                        email: s.receiver_email || null,
                        address: s.receiver_address || null,
                        city: s.receiver_city || null,
                        state: s.receiver_state || null,
                        pincode: s.receiver_pincode || null,
                        country: s.receiver_country,
                    },
                    package: {
                        actual_weight_kg: s.actual_weight,
                        volumetric_weight_kg: volumetricWeight || null,
                        chargeable_weight_kg: chargeableWeight,
                        length_cm: s.length || null,
                        width_cm: s.width || null,
                        height_cm: s.height || null,
                        category: s.category || null,
                        description: s.description || s.item_description || null,
                        declared_value_inr: s.declared_value || null,
                        insurance: Boolean(s.insurance),
                        insurance_value_inr: s.insurance_value || null,
                    },
                    pricing: {
                        base_price: s.base_price || null,
                        fuel_surcharge: s.fuel_surcharge || null,
                        remote_area_surcharge: s.remote_area_surcharge || null,
                        medicine_surcharge: s.medicine_surcharge || null,
                        electronics_surcharge: s.electronics_surcharge || null,
                        gst: s.gst || null,
                        total_price: s.total_price || null,
                        currency: s.currency || 'INR',
                        payment_mode: s.payment_mode || null,
                        payment_status: s.payment_status || null,
                        invoice_number: s.invoice_number || null,
                    },
                };
            }
            catch {
                throw primaryErr;
            }
        }
    },
    /** Bulk import shipments via CSV file. */
    bulkImport: (file) => {
        const formData = new FormData();
        formData.append('file', file);
        return request('/api/shipments/bulk-import', {
            method: 'POST',
            body: formData,
        });
    },
    /** URL to download the bulk import CSV template. */
    getBulkTemplateUrl: () => `${getApiBaseUrl()}/api/shipments/bulk-template`,
    /** Generate and download a consolidated 4x6 thermal PDF roll for multiple selected shipments. */
    batchLabels: async (shipmentIds) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${getApiBaseUrl()}/api/shipments/batch-labels`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ shipment_ids: shipmentIds }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: 'Failed to generate batch labels' }));
            throw new Error(err.detail || 'Failed to generate batch labels');
        }
        return res.blob();
    },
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
    updateTracking: (shipmentId, eventId, data) => request(`/api/shipments/${shipmentId}/tracking/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteTracking: (shipmentId, eventId) => request(`/api/shipments/${shipmentId}/tracking/${eventId}`, {
        method: 'DELETE',
    }),
    setAWB: (id, data) => request(`/api/shipments/${id}/awb`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    updateReceiverAddress: (id, data) => request(`/api/shipments/${id}/receiver-address`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    updateSenderAddress: (id, data) => request(`/api/shipments/${id}/sender-address`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    lockAddress: (id, data) => request(`/api/shipments/${id}/lock-address`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    getPackageCategories: (admin_only = false) => request(`/api/package-categories${admin_only ? '?all=true' : ''}`),
    createPackageCategory: (data) => request(`/api/package-categories`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updatePackageCategory: (id, data) => request(`/api/package-categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
    }),
    deletePackageCategory: (id) => request(`/api/package-categories/${id}`, {
        method: 'DELETE',
    }),
    getUsers: (skip = 0, limit = 50, kyc_status) => request(`/api/admin/users?skip=${skip}&limit=${limit}${kyc_status ? `&kyc_status=${kyc_status}` : ''}`),
    createStaffUser: (data) => request('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateUser: (id, data) => request(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    getAddresses: (skip = 0, limit = 100) => request(`/api/admin/addresses?skip=${skip}&limit=${limit}`),
    getReportsOverview: () => request('/api/admin/reports/overview'),
    getDayEndReport: (date) => request(`/api/admin/reports/day-end?date=${encodeURIComponent(date)}`),
    closeDayEndReport: (date, notes) => request(`/api/admin/reports/day-end/close?date=${encodeURIComponent(date)}${notes ? `&notes=${encodeURIComponent(notes)}` : ''}`, {
        method: 'POST',
    }),
    getEodHistory: (limit = 30, skip = 0) => request(`/api/admin/reports/day-end/history?limit=${limit}&skip=${skip}`),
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
    hubInward: (data) => request('/api/field/hub-inward', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    /** Hub managers in the current tenant, for the "hand over cash to" picker. */
    hubManagers: () => request('/api/field/hub-managers'),
    /** Bulk import shipments via CSV file. */
    bulkImport: (file) => {
        const formData = new FormData();
        formData.append('file', file);
        return request('/api/shipments/bulk-import', {
            method: 'POST',
            body: formData,
        });
    },
    /** URL to download the bulk import CSV template. */
    getBulkTemplateUrl: () => `${getApiBaseUrl()}/api/shipments/bulk-template`,
    /** Generate and download a consolidated 4x6 thermal PDF roll for multiple selected shipments. */
    batchLabels: async (shipmentIds) => {
        const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
        const res = await fetch(`${getApiBaseUrl()}/api/shipments/batch-labels`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ shipment_ids: shipmentIds }),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: 'Failed to generate batch labels' }));
            throw new Error(err.detail || 'Failed to generate batch labels');
        }
        return res.blob();
    },
};
//# sourceMappingURL=shipments.js.map