/**
 * Customer support ticket APIs
 */
import { request } from './core';
export const supportApi = {
    createTicket: (data) => request('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listTickets: () => request('/api/support/tickets'),
    getTicket: (id) => request(`/api/support/tickets/${id}`),
    trackTicketByNumber: (ticketNumber) => request(`/api/support/track/${encodeURIComponent(ticketNumber.trim().toUpperCase())}`),
    reply: (id, message) => request(`/api/support/tickets/${id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message }),
    }),
    adminAll: (status, category, priority) => {
        const params = new URLSearchParams();
        if (status)
            params.set('status', status);
        if (category)
            params.set('category', category);
        if (priority)
            params.set('priority', priority);
        const qs = params.toString();
        return request(`/api/support/admin/all${qs ? `?${qs}` : ''}`);
    },
    adminUpdateStatus: (id, status) => request(`/api/support/admin/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    }),
};
//# sourceMappingURL=support.js.map