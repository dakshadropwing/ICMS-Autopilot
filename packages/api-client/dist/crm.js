/**
 * Customer Relationship Management APIs
 */
import { getApiBaseUrl, request } from './core';
export const crmApi = {
    getDashboard: () => request('/api/crm/dashboard'),
    listStaff: () => request('/api/crm/staff'),
    listLeads: (params) => {
        const q = new URLSearchParams();
        if (params?.query)
            q.set('query', params.query);
        if (params?.stage)
            q.set('stage', params.stage);
        if (params?.source)
            q.set('source', params.source);
        if (params?.assigned_id)
            q.set('assigned_id', String(params.assigned_id));
        if (params?.priority)
            q.set('priority', params.priority);
        return request(`/api/crm/leads?${q.toString()}`);
    },
    checkLeadDuplicates: (data) => request('/api/crm/leads/check-duplicates', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    createLead: (data) => request('/api/crm/leads', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    importLeadsCsv: (file) => {
        const form = new FormData();
        form.append('file', file);
        return request('/api/crm/leads/import-csv', { method: 'POST', body: form });
    },
    getLead: (id) => request(`/api/crm/leads/${id}`),
    updateLead: (id, data) => request(`/api/crm/leads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteLead: (id) => request(`/api/crm/leads/${id}`, {
        method: 'DELETE',
    }),
    updateLeadStage: (id, data) => request(`/api/crm/leads/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    assignLead: (id, data) => request(`/api/crm/leads/${id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    convertLead: (id, data) => request(`/api/crm/leads/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getPipeline: () => request('/api/crm/pipeline'),
    getPipelineHealth: (stuckDays = 7) => request(`/api/crm/pipeline/health?stuck_days=${stuckDays}`),
    listFollowups: (status) => request(`/api/crm/followups${status ? `?status=${status}` : ''}`),
    createFollowup: (data) => request('/api/crm/followups', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateFollowup: (id, data) => request(`/api/crm/followups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteFollowup: (id) => request(`/api/crm/followups/${id}`, {
        method: 'DELETE',
    }),
    listTasks: (status) => request(`/api/crm/tasks${status ? `?status=${status}` : ''}`),
    createTask: (data) => request('/api/crm/tasks', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateTask: (id, data) => request(`/api/crm/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteTask: (id) => request(`/api/crm/tasks/${id}`, {
        method: 'DELETE',
    }),
    listActivities: (params) => {
        const q = new URLSearchParams();
        if (params?.lead_id)
            q.set('lead_id', String(params.lead_id));
        if (params?.customer_id)
            q.set('customer_id', String(params.customer_id));
        return request(`/api/crm/activities?${q.toString()}`);
    },
    createActivity: (data) => request('/api/crm/activities', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listQuotes: (leadId) => {
        const q = leadId ? `?lead_id=${leadId}` : '';
        return request(`/api/crm/quotes${q}`);
    },
    requestCustomerQuote: (data) => request('/api/crm/quotes/request', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    createQuote: (data) => request('/api/crm/quotes', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateQuote: (id, data) => request(`/api/crm/quotes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteQuote: (id) => request(`/api/crm/quotes/${id}`, {
        method: 'DELETE',
    }),
    getQuoteBreakdown: (quoteId) => request(`/api/crm/quotes/${quoteId}/breakdown`),
    verifyQuoteMargin: (quoteId, data) => request(`/api/crm/quotes/${quoteId}/verify-margin`, {
        method: 'POST',
        body: JSON.stringify(data || {}),
    }),
    approveQuote: (quoteId, data) => request(`/api/crm/quotes/${quoteId}/approve`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    reviseQuote: (quoteId, data) => request(`/api/crm/quotes/${quoteId}/revise`, {
        method: 'POST',
        body: JSON.stringify(data || {}),
    }),
    getQuoteVersions: (quoteId) => request(`/api/crm/quotes/${quoteId}/versions`),
    getQuotePdfUrl: (quoteId) => `${getApiBaseUrl()}/api/crm/quotes/${quoteId}/pdf`,
    updateQuoteStatus: (quoteId, data) => request(`/api/crm/quotes/${quoteId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    acceptQuote: (id, data) => request(`/api/crm/quotes/${id}/accept`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    triggerAutoDrip: (thresholdHours) => request(`/api/crm/quotes/auto-drip${thresholdHours ? `?threshold_hours=${thresholdHours}` : ''}`, {
        method: 'POST',
    }),
    listCustomers: (params) => {
        const q = new URLSearchParams();
        if (params?.query)
            q.set('query', params.query);
        if (params?.status)
            q.set('status', params.status);
        if (params?.city)
            q.set('city', params.city);
        if (params?.business_type)
            q.set('business_type', params.business_type);
        if (params?.industry)
            q.set('industry', params.industry);
        if (params?.account_manager_id)
            q.set('account_manager_id', String(params.account_manager_id));
        if (params?.has_active_quotes)
            q.set('has_active_quotes', 'true');
        if (params?.ongoing_business)
            q.set('ongoing_business', 'true');
        if (params?.requires_followup)
            q.set('requires_followup', 'true');
        if (params?.limit)
            q.set('limit', String(params.limit));
        const qs = q.toString();
        return request(`/api/crm/customers${qs ? `?${qs}` : ''}`);
    },
    getCustomersSummary: () => request('/api/crm/customers/summary'),
    checkCustomerDuplicates: (body) => request('/api/crm/customers/check-duplicates', {
        method: 'POST',
        body: JSON.stringify(body),
    }),
    createCustomer: (body) => request('/api/crm/customers', {
        method: 'POST',
        body: JSON.stringify(body),
    }),
    updateCustomer: (customerId, body) => request(`/api/crm/customers/${customerId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
    }),
    assignCustomerManager: (customerId, accountManagerId) => request(`/api/crm/customers/${customerId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ account_manager_id: accountManagerId }),
    }),
    updateCustomerStatus: (customerId, customerStatus, reason) => request(`/api/crm/customers/${customerId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ customer_status: customerStatus, reason }),
    }),
    getCustomersExportUrl: (params) => {
        const q = new URLSearchParams();
        if (params?.query)
            q.set('query', params.query);
        if (params?.status)
            q.set('status', params.status);
        if (params?.city)
            q.set('city', params.city);
        const qs = q.toString();
        return `${getApiBaseUrl()}/api/crm/customers/export${qs ? `?${qs}` : ''}`;
    },
    getAnalyticsSummary: (period = '30d', filters) => {
        const q = new URLSearchParams({ period });
        if (filters?.from_date)
            q.set('from_date', filters.from_date);
        if (filters?.to_date)
            q.set('to_date', filters.to_date);
        if (filters?.employee_id)
            q.set('employee_id', String(filters.employee_id));
        if (filters?.service)
            q.set('service', filters.service);
        if (filters?.customer_id)
            q.set('customer_id', String(filters.customer_id));
        return request(`/api/crm/analytics/summary?${q.toString()}`);
    },
    getCustomer360: (customerId) => request(`/api/crm/customers/${customerId}/360`),
};
//# sourceMappingURL=crm.js.map