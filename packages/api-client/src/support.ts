/**
 * Customer support ticket APIs
 */

import { request } from './core';
import type { SupportTicket } from './types';

export const supportApi = {
  createTicket: (data: {
    subject: string;
    message: string;
    shipment_id?: number;
    category?: string;
    priority?: string;
  }) =>
    request<SupportTicket>('/api/support/tickets', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listTickets: () => request<SupportTicket[]>('/api/support/tickets'),

  getTicket: (id: number) =>
    request<SupportTicket>(`/api/support/tickets/${id}`),

  trackTicketByNumber: (ticketNumber: string) =>
    request<SupportTicket>(`/api/support/track/${encodeURIComponent(ticketNumber.trim().toUpperCase())}`),

  reply: (id: number, message: string) =>
    request<{
      id: number;
      message: string;
      is_staff_reply: number;
      created_at: string;
    }>(`/api/support/tickets/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  adminAll: (status?: string, category?: string, priority?: string) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (category) params.set('category', category);
    if (priority) params.set('priority', priority);
    const qs = params.toString();
    return request<SupportTicket[]>(
      `/api/support/admin/all${qs ? `?${qs}` : ''}`
    );
  },

  adminUpdateStatus: (id: number, status: string) =>
    request<SupportTicket>(`/api/support/admin/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};
