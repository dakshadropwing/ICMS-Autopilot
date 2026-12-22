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

export interface HelpdeskOverviewMetrics {
  total_tickets: number;
  new_tickets: number;
  open_tickets: number;
  in_progress_tickets: number;
  pending_customer_responses: number;
  awaiting_staff_responses: number;
  resolved_tickets: number;
  closed_tickets: number;
  escalated_tickets: number;
  overdue_tickets: number;
  avg_resolution_hours?: number | null;
}

export interface HelpdeskTicketItem {
  id: number;
  tenant_id: number;
  ticket_number: string;
  user_id?: number | null;
  customer_name: string;
  customer_email?: string | null;
  customer_phone?: string | null;
  source?: string | null;
  subject: string;
  message: string;
  category: string;
  subcategory?: string | null;
  priority: string;
  status: string;
  assigned_to_id?: number | null;
  assigned_to_name?: string | null;
  assigned_to_code?: string | null;
  assigned_department?: string | null;
  preferred_contact_method?: string | null;
  shipment_id?: number | null;
  invoice_id?: number | null;
  payment_id?: number | null;
  sla_deadline?: string | null;
  is_sla_breached: boolean;
  sla_risk: string;
  is_escalated: boolean;
  escalation_level: number;
  escalation_reason?: string | null;
  reopened_count: number;
  awaiting_staff_response: boolean;
  first_response_at?: string | null;
  resolved_at?: string | null;
  closed_at?: string | null;
  resolution_summary?: string | null;
  customer_rating?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface HelpdeskTicketReplyItem {
  id: number;
  user_id: number;
  author_name: string;
  message: string;
  is_staff_reply: boolean;
  is_internal_note: boolean;
  attachment_url?: string | null;
  attachment_name?: string | null;
  created_at?: string | null;
}

export interface HelpdeskAuditEntry {
  id: number;
  action: string;
  actor_email?: string | null;
  reason?: string | null;
  old_value?: Record<string, unknown> | null;
  new_value?: Record<string, unknown> | null;
  created_at?: string | null;
}

export interface HelpdeskTicketDetail {
  ticket: HelpdeskTicketItem;
  replies: HelpdeskTicketReplyItem[];
  audit_history: HelpdeskAuditEntry[];
}

export interface HelpdeskSlaPolicy {
  id: number;
  category: string;
  priority: string;
  first_response_hours: number;
  resolution_hours: number;
  default_department: string;
  is_active: boolean;
}

export interface HelpdeskAnalyticsData {
  total_tickets: number;
  by_category: Record<string, number>;
  by_priority: Record<string, number>;
  by_status: Record<string, number>;
  employee_workload: Array<{
    employee_name: string;
    open: number;
    resolved: number;
    total: number;
  }>;
  avg_first_response_hours?: number | null;
  avg_resolution_hours?: number | null;
  sla_compliance_pct: number;
  reopened_pct: number;
  issue_trends: Array<{ date: string; count: number }>;
}

export interface HelpdeskSlaScanResult {
  scanned_open: number;
  breached: number;
  at_risk: number;
  alerts_sent: number;
}

export interface HelpdeskAgentResponse {
  intent: string;
  reply: string;
  requires_confirmation: boolean;
  confirmation_token?: string;
  preview?: Record<string, unknown>;
  data?: Record<string, unknown>;
  session_id: string;
}

export const helpdeskAdminApi = {
  getOverview: () => request<HelpdeskOverviewMetrics>('/api/support/admin/overview'),

  listTickets: (params?: {
    q?: string;
    status?: string;
    priority?: string;
    category?: string;
    assigned_to_id?: number;
    escalated_only?: boolean;
    overdue_only?: boolean;
    awaiting_staff_only?: boolean;
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
    skip?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.priority && params.priority !== 'all') qs.set('priority', params.priority);
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.assigned_to_id) qs.set('assigned_to_id', String(params.assigned_to_id));
    if (params?.escalated_only) qs.set('escalated_only', 'true');
    if (params?.overdue_only) qs.set('overdue_only', 'true');
    if (params?.awaiting_staff_only) qs.set('awaiting_staff_only', 'true');
    if (params?.sort_by) qs.set('sort_by', params.sort_by);
    if (params?.sort_order) qs.set('sort_order', params.sort_order);
    if (params?.skip !== undefined) qs.set('skip', String(params.skip));
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    const qstr = qs.toString();
    return request<{ items: HelpdeskTicketItem[]; total: number; skip: number; limit: number }>(
      `/api/support/admin/tickets${qstr ? `?${qstr}` : ''}`
    );
  },

  createTicket: (payload: {
    customer_id?: number;
    guest_name?: string;
    guest_email?: string;
    guest_phone?: string;
    subject: string;
    message: string;
    category?: string;
    subcategory?: string;
    priority?: 'low' | 'normal' | 'high' | 'critical';
    shipment_id?: number;
    invoice_id?: number;
    payment_id?: number;
    preferred_contact_method?: 'email' | 'phone' | 'in_app' | 'whatsapp';
    assigned_department?: string;
    assigned_to_id?: number;
    source?: string;
    initial_status?: 'new' | 'open';
  }) =>
    request<HelpdeskTicketDetail>('/api/support/admin/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTicketDetail: (ticketId: number) =>
    request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}`),

  updateTicket: (
    ticketId: number,
    payload: {
      priority?: 'low' | 'normal' | 'high' | 'critical';
      category?: string;
      subcategory?: string;
      assigned_department?: string;
      sla_deadline?: string;
      reason?: string;
    }
  ) =>
    request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addReplyOrNote: (
    ticketId: number,
    payload: {
      message: string;
      is_internal_note?: boolean;
      set_status?: 'in_progress' | 'waiting_customer' | 'waiting_internal' | 'resolved' | 'closed';
    }
  ) =>
    request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}/reply`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadAttachment: (
    ticketId: number,
    input: { file: File; message?: string; is_internal_note?: boolean }
  ) => {
    const formData = new FormData();
    formData.append('message', input.message || 'Attached evidence file');
    formData.append('is_internal_note', input.is_internal_note ? 'true' : 'false');
    formData.append('file', input.file, input.file.name);
    return request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}/attachment`, {
      method: 'POST',
      body: formData,
    });
  },

  assignTicket: (
    ticketId: number,
    payload: { agent_id: number; department?: string; reason?: string }
  ) =>
    request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  escalateTicket: (
    ticketId: number,
    payload: { reason: string; target_level?: number; department?: string; assign_to_id?: number }
  ) =>
    request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}/escalate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  transitionStatus: (
    ticketId: number,
    payload: { status: string; resolution_summary?: string; reason?: string }
  ) =>
    request<HelpdeskTicketDetail>(`/api/support/admin/tickets/${ticketId}/transition`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSlaPolicies: () => request<HelpdeskSlaPolicy[]>('/api/support/admin/sla-policies'),

  upsertSlaPolicy: (payload: {
    category: string;
    priority: 'low' | 'normal' | 'high' | 'critical';
    first_response_hours: number;
    resolution_hours: number;
    default_department: string;
    is_active: boolean;
  }) =>
    request<HelpdeskSlaPolicy>('/api/support/admin/sla-policies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAnalytics: () => request<HelpdeskAnalyticsData>('/api/support/admin/analytics'),

  runSlaScan: () =>
    request<HelpdeskSlaScanResult>('/api/support/admin/automation/sla-scan', {
      method: 'POST',
    }),

  agentMessage: (payload: { message: string; ticket_id?: number; session_id?: string }) =>
    request<HelpdeskAgentResponse>('/api/support/admin/agent/message', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  agentConfirm: (confirmationToken: string) =>
    request<{ executed: boolean; operation: string; message: string; result: HelpdeskTicketDetail }>(
      '/api/support/admin/agent/confirm',
      {
        method: 'POST',
        body: JSON.stringify({ confirmation_token: confirmationToken }),
      }
    ),
};
