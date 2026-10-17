/**
 * Customer Relationship Management APIs
 */

import { request } from './core';
import type {
  CRMLead,
  CRMFollowUp,
  CRMTask,
  CRMActivity,
  CRMQuotation,
  QuotationBreakdown,
  CRMDashboardStats,
  Customer360Data,
} from './types';

interface PipelineLead extends Pick<CRMLead,
  'id' | 'full_name' | 'company_name' | 'phone' | 'lead_score' |
  'score_category' | 'priority' | 'assigned_user_name'
> {
  estimated_monthly_value: number | null;
  updated_at: string | null;
}

interface PipelineStage {
  stage: string;
  count: number;
  total_value: number;
  leads: PipelineLead[];
}

export const crmApi = {
  getDashboard: () => request<CRMDashboardStats>('/api/crm/dashboard'),

  listLeads: (params?: {
    query?: string;
    stage?: string;
    source?: string;
    assigned_id?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.query) q.set('query', params.query);
    if (params?.stage) q.set('stage', params.stage);
    if (params?.source) q.set('source', params.source);
    if (params?.assigned_id) q.set('assigned_id', String(params.assigned_id));
    return request<CRMLead[]>(`/api/crm/leads?${q.toString()}`);
  },

  createLead: (data: Partial<CRMLead>) =>
    request<CRMLead>('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  importLeadsCsv: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ imported: number; errors: Array<{ row: number; error: string }>; message: string }>(
      '/api/crm/leads/import-csv',
      { method: 'POST', body: form },
    );
  },

  getLead: (id: number) => request<CRMLead>(`/api/crm/leads/${id}`),

  updateLead: (id: number, data: Partial<CRMLead>) =>
    request<CRMLead>(`/api/crm/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteLead: (id: number) =>
    request<{ success: boolean; message: string }>(`/api/crm/leads/${id}`, {
      method: 'DELETE',
    }),

  updateLeadStage: (
    id: number,
    data: {
      pipeline_stage: string;
      notes?: string;
      lost_reason?: string;
    }
  ) =>
    request<CRMLead>(`/api/crm/leads/${id}/stage`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  convertLead: (
    id: number,
    data: {
      create_new_customer?: boolean;
      existing_customer_id?: number;
      customer_name?: string;
      customer_email?: string;
      customer_phone?: string;
      password?: string;
    }
  ) =>
    request<{
      success: boolean;
      message: string;
      customer_id: number;
    }>(`/api/crm/leads/${id}/convert`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getPipeline: () => request<Record<string, PipelineStage>>('/api/crm/pipeline'),

  listFollowups: (status?: string) =>
    request<CRMFollowUp[]>(`/api/crm/followups${status ? `?status=${status}` : ''}`),

  createFollowup: (data: Partial<CRMFollowUp>) =>
    request<CRMFollowUp>('/api/crm/followups', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateFollowup: (id: number, data: Partial<CRMFollowUp>) =>
    request<CRMFollowUp>(`/api/crm/followups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteFollowup: (id: number) =>
    request<{ success: boolean; message: string }>(`/api/crm/followups/${id}`, {
      method: 'DELETE',
    }),

  listTasks: (status?: string) =>
    request<CRMTask[]>(`/api/crm/tasks${status ? `?status=${status}` : ''}`),

  createTask: (data: Partial<CRMTask>) =>
    request<CRMTask>('/api/crm/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTask: (id: number, data: Partial<CRMTask>) =>
    request<CRMTask>(`/api/crm/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteTask: (id: number) =>
    request<{ success: boolean; message: string }>(`/api/crm/tasks/${id}`, {
      method: 'DELETE',
    }),

  listActivities: (params?: { lead_id?: number; customer_id?: number }) => {
    const q = new URLSearchParams();
    if (params?.lead_id) q.set('lead_id', String(params.lead_id));
    if (params?.customer_id) q.set('customer_id', String(params.customer_id));
    return request<CRMActivity[]>(`/api/crm/activities?${q.toString()}`);
  },

  createActivity: (data: Partial<CRMActivity>) =>
    request<CRMActivity>('/api/crm/activities', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listQuotes: (leadId?: number) => {
    const q = leadId ? `?lead_id=${leadId}` : '';
    return request<CRMQuotation[]>(`/api/crm/quotes${q}`);
  },

  requestCustomerQuote: (data: {
    customer_name: string;
    customer_phone: string;
    customer_email?: string;
    origin_country?: string;
    origin_pincode?: string;
    destination_country: string;
    actual_weight: number;
    length?: number;
    width?: number;
    height?: number;
    category?: string;
    courier_name?: string;
    notes?: string;
  }) =>
    request<CRMQuotation>('/api/crm/quotes/request', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  createQuote: (data: any) =>
    request<CRMQuotation>('/api/crm/quotes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateQuote: (id: number, data: any) =>
    request<CRMQuotation>(`/api/crm/quotes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteQuote: (id: number) =>
    request<{ success: boolean; message: string }>(`/api/crm/quotes/${id}`, {
      method: 'DELETE',
    }),

  getQuoteBreakdown: (quoteId: number) =>
    request<QuotationBreakdown>(`/api/crm/quotes/${quoteId}/breakdown`),

  updateQuoteStatus: (quoteId: number, data: { status: string; discount_amount?: number; notes?: string }) =>
    request<CRMQuotation>(`/api/crm/quotes/${quoteId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  acceptQuote: (id: number, data: any) =>
    request<{
      success: boolean;
      booking_number: string;
      shipment_id: number;
    }>(`/api/crm/quotes/${id}/accept`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  triggerAutoDrip: (thresholdHours?: number) =>
    request<{
      success: boolean;
      scanned: number;
      followups_created: number;
      quotes_expired: number;
      followup_quote_numbers: string[];
      expired_quote_numbers: string[];
      message: string;
    }>(`/api/crm/quotes/auto-drip${thresholdHours ? `?threshold_hours=${thresholdHours}` : ''}`, {
      method: 'POST',
    }),

  getCustomer360: (customerId: number) =>
    request<Customer360Data>(`/api/crm/customers/${customerId}/360`),
};

