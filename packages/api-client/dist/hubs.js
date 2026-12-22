/**
 * Hub management APIs
 */
import { request } from './core';
export const hubsApi = {
    list: (params) => {
        if (!params)
            return request('/api/hubs');
        const qs = new URLSearchParams();
        if (params.is_active !== undefined)
            qs.set('is_active', String(params.is_active));
        if (params.hub_type)
            qs.set('hub_type', params.hub_type);
        if (params.city)
            qs.set('city', params.city);
        if (params.search)
            qs.set('search', params.search);
        if (params.skip !== undefined)
            qs.set('skip', String(params.skip));
        if (params.limit !== undefined)
            qs.set('limit', String(params.limit));
        const q = qs.toString();
        return request(`/api/hubs${q ? `?${q}` : ''}`);
    },
    get: (id) => request(`/api/hubs/${id}`),
    stats: (id) => request(`/api/hubs/${id}/stats`),
    assignableStaff: (id) => request(`/api/hubs/${id}/assignable-staff`),
    assignableShipments: (id) => request(`/api/hubs/${id}/assignable-shipments`),
    create: (data) => request('/api/hubs', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    update: (id, data) => request(`/api/hubs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    remove: (id) => request(`/api/hubs/${id}`, {
        method: 'DELETE',
    }),
    changeStatus: (id, data) => request(`/api/hubs/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    getCapacity: (id) => request(`/api/hubs/${id}/capacity`),
    getOperationalSummary: (id) => request(`/api/hubs/${id}/operational-summary`),
    validateMerge: (hubId, data) => request(`/api/hubs/${hubId}/merge/validate`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    previewMerge: (hubId, data) => request(`/api/hubs/${hubId}/merge/preview`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    merge: (hubId, data) => request(`/api/hubs/${hubId}/merge`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    mergeHistory: (hubId) => request(`/api/hubs/${hubId}/merge/history`),
    assignStaff: (hubId, userId) => request(`/api/hubs/${hubId}/staff`, {
        method: 'POST',
        body: JSON.stringify({ user_id: userId }),
    }),
    bulkAssignStaff: (hubId, data) => request(`/api/hubs/${hubId}/staff/bulk-assign`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    unassignStaff: (hubId, userId) => request(`/api/hubs/${hubId}/staff/${userId}`, {
        method: 'DELETE',
    }),
    bulkUnassignStaff: (hubId, data) => request(`/api/hubs/${hubId}/staff/bulk-unassign`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    createStaff: (hubId, data) => request(`/api/hubs/${hubId}/staff/create`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    transferStaff: (hubId, userId, data) => request(`/api/hubs/${hubId}/staff/${userId}/transfer`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    assignShipment: (hubId, data) => request(`/api/hubs/${hubId}/shipments`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    bulkAssignShipments: (hubId, data) => request(`/api/hubs/${hubId}/shipments/bulk-assign`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    unassignShipment: (hubId, shipmentId) => request(`/api/hubs/${hubId}/shipments/${shipmentId}`, {
        method: 'DELETE',
    }),
    listUnassignedQueue: (hubId) => request(`/api/hubs/${hubId}/queue/unassigned`),
    inwardHandover: (hubId, data) => request(`/api/hubs/${hubId}/handover`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    dispatchShipments: (hubId, data) => request(`/api/hubs/${hubId}/dispatch`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listInventory: (hubId, params) => {
        const qs = new URLSearchParams();
        if (params?.custody_state)
            qs.set('custody_state', params.custody_state);
        if (params?.condition_status)
            qs.set('condition_status', params.condition_status);
        if (params?.min_age_hours !== undefined)
            qs.set('min_age_hours', String(params.min_age_hours));
        if (params?.search)
            qs.set('search', params.search);
        const q = qs.toString();
        return request(`/api/hubs/${hubId}/inventory${q ? `?${q}` : ''}`);
    },
    scanInventory: (hubId, data) => request(`/api/hubs/${hubId}/inventory/scan`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    reconcileInventory: (hubId, data) => request(`/api/hubs/${hubId}/inventory/reconcile`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getInventoryAging: (hubId) => request(`/api/hubs/${hubId}/inventory/aging`),
    getInventoryDetails: (hubId, shipmentId) => request(`/api/hubs/${hubId}/inventory/${shipmentId}`),
    flagInventoryException: (hubId, data) => request(`/api/hubs/${hubId}/inventory/exception`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listBags: (hubId) => request(`/api/hubs/${hubId}/bags`),
    listHandovers: (hubId, direction = 'all', status) => {
        const qs = new URLSearchParams({ direction });
        if (status)
            qs.set('status', status);
        return request(`/api/hubs/${hubId}/handovers?${qs.toString()}`);
    },
    getHandoverHistory: (hubId, skip = 0, limit = 50) => request(`/api/hubs/${hubId}/handovers/history?skip=${skip}&limit=${limit}`),
    getHandoverDetails: (hubId, handoverId) => request(`/api/hubs/${hubId}/handovers/${handoverId}`),
    createHandover: (hubId, data) => request(`/api/hubs/${hubId}/handovers`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    dispatchHandover: (hubId, handoverId, data) => request(`/api/hubs/${hubId}/handovers/${handoverId}/dispatch`, {
        method: 'POST',
        body: JSON.stringify(data || {}),
    }),
    markHandoverArrived: (hubId, handoverId) => request(`/api/hubs/${hubId}/handovers/${handoverId}/arrive`, {
        method: 'POST',
    }),
    acknowledgeHandover: (hubId, handoverId, data) => request(`/api/hubs/${hubId}/handovers/${handoverId}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    rejectHandover: (hubId, handoverId, reason) => request(`/api/hubs/${hubId}/handovers/${handoverId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
    }),
    recordHandoverDiscrepancy: (hubId, handoverId, data) => request(`/api/hubs/${hubId}/handovers/${handoverId}/discrepancy`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getDispatchFloor: (hubId) => request(`/api/hubs/${hubId}/dispatch-floor`),
    listDispatchHalls: (hubId) => request(`/api/hubs/${hubId}/dispatch-halls`),
    createDispatchHall: (hubId, data) => request(`/api/hubs/${hubId}/dispatch-halls`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateDispatchHall: (hubId, hallId, data) => request(`/api/hubs/${hubId}/dispatch-halls/${hallId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    getDispatchStagingQueue: (hubId, laneId) => request(`/api/hubs/${hubId}/dispatch-lanes/staging${laneId !== undefined ? `?lane_id=${laneId}` : ''}`),
    prepareDispatchManifest: (hubId, laneId) => request(`/api/hubs/${hubId}/dispatch-lanes/${laneId}/prepare-manifest`, {
        method: 'POST',
    }),
    createDispatchLane: (hubId, data) => request(`/api/hubs/${hubId}/dispatch-lanes`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    stageLane: (hubId, laneId, shipmentIds) => request(`/api/hubs/${hubId}/dispatch-lanes/${laneId}/stage`, {
        method: 'POST',
        body: JSON.stringify({ shipment_ids: shipmentIds }),
    }),
    confirmLaneDispatch: (hubId, laneId, dispatchNotes) => request(`/api/hubs/${hubId}/dispatch-lanes/${laneId}/dispatch`, {
        method: 'POST',
        body: JSON.stringify({ dispatch_notes: dispatchNotes }),
    }),
    listShifts: (hubId) => request(`/api/hubs/${hubId}/shifts`),
    createShift: (hubId, data) => request(`/api/hubs/${hubId}/shifts`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateShiftAttendance: (hubId, shiftId, action) => request(`/api/hubs/${hubId}/shifts/${shiftId}/attendance`, {
        method: 'POST',
        body: JSON.stringify({ action }),
    }),
    listStaff: (hubId, params) => {
        const qs = new URLSearchParams();
        if (params?.role)
            qs.set('role', params.role);
        if (params?.is_active !== undefined)
            qs.set('is_active', String(params.is_active));
        const q = qs.toString();
        return request(`/api/hubs/${hubId}/staff${q ? `?${q}` : ''}`);
    },
    getStaffDetails: (hubId, userId) => request(`/api/hubs/${hubId}/staff/${userId}`),
    updateStaffAssignment: (hubId, userId, data) => request(`/api/hubs/${hubId}/staff/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    networkReports: (days = 7) => request(`/api/hubs/reports/network?days=${days}`),
    hubReport: (hubId, days = 7) => request(`/api/hubs/${hubId}/reports?days=${days}`),
    hubReportSection: (hubId, section, days = 7) => request(`/api/hubs/${hubId}/reports/${section}?days=${days}`),
};
//# sourceMappingURL=hubs.js.map