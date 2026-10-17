/**
 * Customer Relationship Management APIs
 */
import { request } from './core';
export const crmApi = {
    getDashboard: () => request('/api/crm/dashboard'),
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
        return request(`/api/crm/leads?${q.toString()}`);
    },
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
    convertLead: (id, data) => request(`/api/crm/leads/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getPipeline: () => request('/api/crm/pipeline'),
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
    getCustomer360: (customerId) => request(`/api/crm/customers/${customerId}/360`),
};
//# sourceMappingURL=crm.js.map