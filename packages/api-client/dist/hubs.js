/**
 * Hub management APIs
 */
import { request } from './core';
export const hubsApi = {
    list: () => request('/api/hubs'),
    get: (id) => request(`/api/hubs/${id}`),
    assignableStaff: (id) => request(`/api/hubs/${id}/assignable-staff`),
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
    assignStaff: (hubId, userId) => request(`/api/hubs/${hubId}/staff`, {
        method: 'POST',
        body: JSON.stringify({ user_id: userId }),
    }),
    unassignStaff: (hubId, userId) => request(`/api/hubs/${hubId}/staff/${userId}`, {
        method: 'DELETE',
    }),
    createStaff: (hubId, data) => request(`/api/hubs/${hubId}/staff/create`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=hubs.js.map