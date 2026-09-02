"use strict";
/**
 * Customer Relationship Management APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.crmApi = void 0;
var core_1 = require("./core");
exports.crmApi = {
    getDashboard: function () { return (0, core_1.request)('/api/crm/dashboard'); },
    listLeads: function (params) {
        var q = new URLSearchParams();
        if (params === null || params === void 0 ? void 0 : params.query)
            q.set('query', params.query);
        if (params === null || params === void 0 ? void 0 : params.stage)
            q.set('stage', params.stage);
        if (params === null || params === void 0 ? void 0 : params.source)
            q.set('source', params.source);
        if (params === null || params === void 0 ? void 0 : params.assigned_id)
            q.set('assigned_id', String(params.assigned_id));
        return (0, core_1.request)("/api/crm/leads?".concat(q.toString()));
    },
    createLead: function (data) {
        return (0, core_1.request)('/api/crm/leads', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    getLead: function (id) { return (0, core_1.request)("/api/crm/leads/".concat(id)); },
    updateLead: function (id, data) {
        return (0, core_1.request)("/api/crm/leads/".concat(id), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    updateLeadStage: function (id, data) {
        return (0, core_1.request)("/api/crm/leads/".concat(id, "/stage"), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    convertLead: function (id, data) {
        return (0, core_1.request)("/api/crm/leads/".concat(id, "/convert"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    getPipeline: function () {
        return (0, core_1.request)('/api/crm/pipeline');
    },
    listFollowups: function (status) {
        return (0, core_1.request)("/api/crm/followups".concat(status ? "?status=".concat(status) : ''));
    },
    createFollowup: function (data) {
        return (0, core_1.request)('/api/crm/followups', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    updateFollowup: function (id, data) {
        return (0, core_1.request)("/api/crm/followups/".concat(id), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    listTasks: function (status) {
        return (0, core_1.request)("/api/crm/tasks".concat(status ? "?status=".concat(status) : ''));
    },
    createTask: function (data) {
        return (0, core_1.request)('/api/crm/tasks', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    updateTask: function (id, data) {
        return (0, core_1.request)("/api/crm/tasks/".concat(id), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    listActivities: function (params) {
        var q = new URLSearchParams();
        if (params === null || params === void 0 ? void 0 : params.lead_id)
            q.set('lead_id', String(params.lead_id));
        if (params === null || params === void 0 ? void 0 : params.customer_id)
            q.set('customer_id', String(params.customer_id));
        return (0, core_1.request)("/api/crm/activities?".concat(q.toString()));
    },
    createActivity: function (data) {
        return (0, core_1.request)('/api/crm/activities', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    createQuote: function (data) {
        return (0, core_1.request)('/api/crm/quotes', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    acceptQuote: function (id, data) {
        return (0, core_1.request)("/api/crm/quotes/".concat(id, "/accept"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    getCustomer360: function (customerId) {
        return (0, core_1.request)("/api/crm/customers/".concat(customerId, "/360"));
    },
};
//# sourceMappingURL=crm.js.map