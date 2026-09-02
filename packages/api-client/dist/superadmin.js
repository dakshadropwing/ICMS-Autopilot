"use strict";
/**
 * Super Admin (SaaS control plane) and platform-wide APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationsApi = exports.superadminApi = void 0;
var core_1 = require("./core");
exports.superadminApi = {
    getDashboard: function () {
        return (0, core_1.request)('/api/superadmin/dashboard');
    },
    listTenants: function (status) {
        return (0, core_1.request)("/api/superadmin/tenants".concat(status ? "?status=".concat(status) : ''));
    },
    createTenant: function (data) {
        return (0, core_1.request)('/api/superadmin/tenants', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    getTenant: function (id) {
        return (0, core_1.request)("/api/superadmin/tenants/".concat(id));
    },
    updateTenant: function (id, data) {
        return (0, core_1.request)("/api/superadmin/tenants/".concat(id), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    updateTenantStatus: function (id, status) {
        return (0, core_1.request)("/api/superadmin/tenants/".concat(id, "/status"), {
            method: 'POST',
            body: JSON.stringify({ status: status }),
        });
    },
    listFeatures: function (tenantId) {
        return (0, core_1.request)("/api/superadmin/tenants/".concat(tenantId, "/features"));
    },
    updateFeature: function (tenantId, data) {
        return (0, core_1.request)("/api/superadmin/tenants/".concat(tenantId, "/features"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    batchUpdateFeatures: function (tenantId, flags) {
        return (0, core_1.request)("/api/superadmin/tenants/".concat(tenantId, "/features/batch"), {
            method: 'POST',
            body: JSON.stringify(flags),
        });
    },
    listPlans: function () { return (0, core_1.request)('/api/superadmin/plans'); },
    createPlan: function (data) {
        return (0, core_1.request)('/api/superadmin/plans', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    updatePlan: function (id, data) {
        return (0, core_1.request)("/api/superadmin/plans/".concat(id), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    listIntegrations: function () {
        return (0, core_1.request)('/api/superadmin/integrations');
    },
    updateIntegration: function (providerCode, data) {
        return (0, core_1.request)("/api/superadmin/integrations/".concat(providerCode), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    testIntegration: function (providerCode, data) {
        return (0, core_1.request)("/api/superadmin/integrations/".concat(providerCode, "/test"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    getExpiringTenants: function () {
        return (0, core_1.request)('/api/superadmin/expiring-tenants');
    },
    triggerExpirationScan: function () {
        return (0, core_1.request)('/api/superadmin/maintenance/check-expirations', { method: 'POST' });
    },
    sendAIReminder: function (data) {
        return (0, core_1.request)('/api/superadmin/reminders/send', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    listMasterData: function (category) {
        return (0, core_1.request)("/api/superadmin/master-data".concat(category ? "?category=".concat(category) : ''));
    },
    createMasterData: function (data) {
        return (0, core_1.request)('/api/superadmin/master-data', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    listAuditLogs: function (tenantId) {
        return (0, core_1.request)("/api/superadmin/audit-logs".concat(tenantId ? "?tenant_id=".concat(tenantId) : ''));
    },
    getSystemHealth: function () {
        return (0, core_1.request)('/api/superadmin/system-health');
    },
    impersonateTenant: function (tenantId) {
        return (0, core_1.request)("/api/superadmin/impersonate/".concat(tenantId), {
            method: 'POST',
        });
    },
    getBranding: function (tenantId) {
        return (0, core_1.request)('/api/tenant/branding', {
            headers: { 'X-Tenant-ID': String(tenantId) },
        });
    },
    updateBranding: function (tenantId, data) {
        return (0, core_1.request)('/api/tenant/branding', {
            method: 'PATCH',
            headers: { 'X-Tenant-ID': String(tenantId) },
            body: JSON.stringify(data),
        });
    },
    getDomains: function (tenantId) {
        return (0, core_1.request)('/api/tenant/domains', {
            headers: { 'X-Tenant-ID': String(tenantId) },
        });
    },
    addDomain: function (tenantId, data) {
        return (0, core_1.request)('/api/tenant/domains', {
            method: 'POST',
            headers: { 'X-Tenant-ID': String(tenantId) },
            body: JSON.stringify(data),
        });
    },
    deleteDomain: function (tenantId, domainId) {
        return (0, core_1.request)("/api/tenant/domains/".concat(domainId), {
            method: 'DELETE',
            headers: { 'X-Tenant-ID': String(tenantId) },
        });
    },
};
exports.notificationsApi = {
    list: function (limit) {
        if (limit === void 0) { limit = 50; }
        return (0, core_1.request)("/api/notifications?limit=".concat(limit));
    },
    markRead: function (id) {
        return (0, core_1.request)("/api/notifications/".concat(id, "/read"), { method: 'PATCH' });
    },
    markAllRead: function () {
        return (0, core_1.request)('/api/notifications/read-all', {
            method: 'POST',
        });
    },
    sendAIReminder: function (data) {
        return (0, core_1.request)('/api/notifications/ai-reminder', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};
//# sourceMappingURL=superadmin.js.map