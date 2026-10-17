/**
 * Hub management APIs
 */
import { request } from './core';
export const hubsApi = {
    list: () => request('/api/hubs'),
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
    merge: (hubId, data) => request(`/api/hubs/${hubId}/merge`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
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
    inwardHandover: (hubId, data) => request(`/api/hubs/${hubId}/handover`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    dispatchShipments: (hubId, data) => request(`/api/hubs/${hubId}/dispatch`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=hubs.js.map