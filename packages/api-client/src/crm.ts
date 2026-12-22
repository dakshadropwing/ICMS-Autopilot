/**
 * Customer Relationship Management APIs
 */

import { getApiBaseUrl, request } from './core';
import type {
  CRMLead,
  CRMFollowUp,
  CRMTask,
  CRMActivity,
  CRMQuotation,
  QuotationBreakdown,
  CRMDashboardStats,
  Customer360Data,
  CRMCustomerRow,
  CustomerDashboardSummary,
  CustomerDuplicateCheckResult,
  CustomerCreateInput,
  CustomerUpdateInput,
  PipelineHealth,
  SalesCrmAnalyticsFilterParams,
  SalesCrmAnalyticsSummary,
  LeadDuplicateCheckResult,
  CrmStaffMember,
} from './types';

interface PipelineLead extends Pick<CRMLead,
  'id' | 'full_name' | 'company_name' | 'phone' | 'email' | 'source' | 'city' |
  'origin_country' | 'destination_country' | 'preferred_destination_countries' |
  'preferred_service' | 'expected_monthly_shipments' | 'next_follow_up_at' |
  'lead_score' | 'score_category' | 'priority' | 'assigned_user_id' | 'assigned_user_name' | 'created_at'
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

  listStaff: () => request<CrmStaffMember[]>('/api/crm/staff'),

  listLeads: (params?: {
    query?: string;
    stage?: string;
    source?: string;
    assigned_id?: number;
    priority?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.query) q.set('query', params.query);
    if (params?.stage) q.set('stage', params.stage);
    if (params?.source) q.set('source', params.source);
    if (params?.assigned_id) q.set('assigned_id', String(params.assigned_id));
    if (params?.priority) q.set('priority', params.priority);
    return request<CRMLead[]>(`/api/crm/leads?${q.toString()}`);
  },

  checkLeadDuplicates: (data: {
    phone?: string;
    email?: string;
    company_name?: string;
    exclude_lead_id?: number;
  }) =>
    request<LeadDuplicateCheckResult>('/api/crm/leads/check-duplicates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  createLead: (data: Partial<CRMLead> & { reject_duplicates?: boolean }) =>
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

  assignLead: (
    id: number,
    data: {
      assigned_user_id?: number | null;
      notes?: string;
    }
  ) =>
    request<CRMLead>(`/api/crm/leads/${id}/assign`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  convertLead: (
    id: number,
    data: {
      create_new_customer?: boolean;
      reuse_existing_if_matched?: boolean;
      existing_customer_id?: number;
      customer_name?: string;
      customer_email?: string;
      customer_phone?: string;
      company_name?: string;
      business_type?: string;
      industry?: string;
      password?: string;
      notes?: string;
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

  getPipelineHealth: (stuckDays = 7) =>
    request<PipelineHealth>(`/api/crm/pipeline/health?stuck_days=${stuckDays}`),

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

  verifyQuoteMargin: (
    quoteId: number,
    data?: {
      discount_amount?: number;
      handling_cost?: number;
      warehousing_cost?: number;
      packaging_cost?: number;
      labour_operational_cost?: number;
      additional_services_cost?: number;
      actual_vendor_cost?: number;
      action?: 'verify' | 'request_correction' | 'reject';
      notes?: string;
    },
  ) =>
    request<QuotationBreakdown>(`/api/crm/quotes/${quoteId}/verify-margin`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),

  approveQuote: (
    quoteId: number,
    data: { decision: 'approve' | 'override' | 'reject'; override_reason?: string; notes?: string },
  ) =>
    request<CRMQuotation>(`/api/crm/quotes/${quoteId}/approve`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  reviseQuote: (quoteId: number, data?: any) =>
    request<CRMQuotation>(`/api/crm/quotes/${quoteId}/revise`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),

  getQuoteVersions: (quoteId: number) =>
    request<CRMQuotation[]>(`/api/crm/quotes/${quoteId}/versions`),

  getQuotePdfUrl: (quoteId: number) => `${getApiBaseUrl()}/api/crm/quotes/${quoteId}/pdf`,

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

  listCustomers: (params?: {
    query?: string;
    status?: string;
    city?: string;
    business_type?: string;
    industry?: string;
    account_manager_id?: number;
    has_active_quotes?: boolean;
    ongoing_business?: boolean;
    requires_followup?: boolean;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.query) q.set('query', params.query);
    if (params?.status) q.set('status', params.status);
    if (params?.city) q.set('city', params.city);
    if (params?.business_type) q.set('business_type', params.business_type);
    if (params?.industry) q.set('industry', params.industry);
    if (params?.account_manager_id) q.set('account_manager_id', String(params.account_manager_id));
    if (params?.has_active_quotes) q.set('has_active_quotes', 'true');
    if (params?.ongoing_business) q.set('ongoing_business', 'true');
    if (params?.requires_followup) q.set('requires_followup', 'true');
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request<CRMCustomerRow[]>(`/api/crm/customers${qs ? `?${qs}` : ''}`);
  },

  getCustomersSummary: () =>
    request<CustomerDashboardSummary>('/api/crm/customers/summary'),

  checkCustomerDuplicates: (body: { email?: string; phone?: string; company_name?: string; full_name?: string }) =>
    request<CustomerDuplicateCheckResult>('/api/crm/customers/check-duplicates', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createCustomer: (body: CustomerCreateInput) =>
    request<CRMCustomerRow>('/api/crm/customers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateCustomer: (customerId: number, body: CustomerUpdateInput) =>
    request<CRMCustomerRow>(`/api/crm/customers/${customerId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  assignCustomerManager: (customerId: number, accountManagerId: number | null) =>
    request<CRMCustomerRow>(`/api/crm/customers/${customerId}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ account_manager_id: accountManagerId }),
    }),

  updateCustomerStatus: (customerId: number, customerStatus: 'active' | 'inactive' | 'archived', reason?: string) =>
    request<CRMCustomerRow>(`/api/crm/customers/${customerId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ customer_status: customerStatus, reason }),
    }),

  getCustomersExportUrl: (params?: { query?: string; status?: string; city?: string }) => {
    const q = new URLSearchParams();
    if (params?.query) q.set('query', params.query);
    if (params?.status) q.set('status', params.status);
    if (params?.city) q.set('city', params.city);
    const qs = q.toString();
    return `${getApiBaseUrl()}/api/crm/customers/export${qs ? `?${qs}` : ''}`;
  },

  getAnalyticsSummary: (period = '30d', filters?: SalesCrmAnalyticsFilterParams) => {
    const q = new URLSearchParams({ period });
    if (filters?.from_date) q.set('from_date', filters.from_date);
    if (filters?.to_date) q.set('to_date', filters.to_date);
    if (filters?.employee_id) q.set('employee_id', String(filters.employee_id));
    if (filters?.service) q.set('service', filters.service);
    if (filters?.customer_id) q.set('customer_id', String(filters.customer_id));
    return request<SalesCrmAnalyticsSummary>(`/api/crm/analytics/summary?${q.toString()}`);
  },

  getCustomer360: (customerId: number) =>
    request<Customer360Data>(`/api/crm/customers/${customerId}/360`),
};

