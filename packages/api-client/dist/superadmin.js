/**
 * Super Admin (SaaS control plane) and platform-wide APIs
 */
import { getSuperadminApiBaseUrl, getAppId, withCookieAuth } from './core';
/**
 * Thin wrapper around core request() that always targets the
 * superadmin-backend URL (NEXT_PUBLIC_SUPERADMIN_API_URL → NEXT_PUBLIC_API_URL → localhost:8100).
 */
async function request(path, options = {}) {
    const baseUrl = getSuperadminApiBaseUrl();
    const headers = {
        ...options.headers,
    };
    if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, await withCookieAuth({ ...options, headers }));
    if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        let missing = [];
        try {
            const err = await res.json();
            if (typeof err.detail === 'string')
                detail = err.detail;
            else if (err.detail && typeof err.detail.message === 'string') {
                detail = err.detail.message;
                missing = Array.isArray(err.detail.missing) ? err.detail.missing : [];
            }
            else if (Array.isArray(err.detail))
                detail = err.detail.map((e) => e.msg || JSON.stringify(e)).join(', ');
            else if (err.message)
                detail = err.message;
        }
        catch { }
        throw Object.assign(new Error(detail), { missing });
    }
    if (res.status === 204)
        return undefined;
    return res.json();
}
export const superadminApi = {
    getDashboard: () => request('/api/superadmin/dashboard'),
    listTenants: (status) => request(`/api/superadmin/tenants${status ? `?status=${status}` : ''}`),
    createTenant: (data) => request('/api/superadmin/tenants', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getTenantProvisioning: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/provisioning`),
    retryTenantProvisioning: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/provisioning/retry`, {
        method: 'POST',
    }),
    getTenant: (id) => request(`/api/superadmin/tenants/${id}`),
    updateTenant: (id, data) => request(`/api/superadmin/tenants/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    updateTenantStatus: (id, status) => request(`/api/superadmin/tenants/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
    }),
    deleteTenant: (id) => request(`/api/superadmin/tenants/${id}`, {
        method: 'DELETE',
    }),
    revokeTenantSessions: (id) => request(`/api/superadmin/tenants/${id}/revoke-sessions`, {
        method: 'POST',
    }),
    exportTenantData: (id) => request(`/api/superadmin/tenants/${id}/export`),
    listFeatures: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/features`),
    updateFeature: (tenantId, data) => request(`/api/superadmin/tenants/${tenantId}/features`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    batchUpdateFeatures: (tenantId, flags) => request(`/api/superadmin/tenants/${tenantId}/features/batch`, {
        method: 'POST',
        body: JSON.stringify(flags),
    }),
    listPlans: () => request('/api/superadmin/plans'),
    createPlan: (data) => request('/api/superadmin/plans', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updatePlan: (id, data) => request(`/api/superadmin/plans/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deletePlan: (id) => request(`/api/superadmin/plans/${id}`, { method: 'DELETE' }),
    // Platform feature catalog -- the set of feature keys tenants can be
    // toggled on/off for. Distinct from listFeatures/updateFeature above,
    // which toggle one tenant's flags against this catalog.
    listPlatformFeatures: () => request('/api/superadmin/platform-features'),
    createPlatformFeature: (data) => request('/api/superadmin/platform-features', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updatePlatformFeature: (id, data) => request(`/api/superadmin/platform-features/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deletePlatformFeature: (id) => request(`/api/superadmin/platform-features/${id}`, { method: 'DELETE' }),
    listIntegrations: () => request('/api/superadmin/integrations'),
    updateIntegration: (providerCode, data) => request(`/api/superadmin/integrations/${providerCode}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    testIntegration: (providerCode, data) => request(`/api/superadmin/integrations/${providerCode}/test`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    getExpiringTenants: () => request('/api/superadmin/expiring-tenants'),
    triggerExpirationScan: () => request('/api/superadmin/maintenance/check-expirations', { method: 'POST' }),
    sendAIReminder: (data) => request('/api/superadmin/reminders/send', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    listMasterData: (category) => request(`/api/superadmin/master-data${category ? `?category=${category}` : ''}`),
    createMasterData: (data) => request('/api/superadmin/master-data', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateMasterData: (id, data) => request(`/api/superadmin/master-data/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteMasterData: (id) => request(`/api/superadmin/master-data/${id}`, {
        method: 'DELETE',
    }),
    deactivateMasterData: (id) => request(`/api/superadmin/master-data/${id}`, {
        method: 'DELETE',
    }),
    listAuditLogs: (tenantId) => request(`/api/superadmin/audit-logs${tenantId ? `?tenant_id=${tenantId}` : ''}`),
    getSystemHealth: () => request('/api/superadmin/system-health'),
    getMaintenanceStatus: () => request('/api/superadmin/maintenance'),
    toggleMaintenanceMode: (enabled, message) => request('/api/superadmin/maintenance/toggle', {
        method: 'POST',
        body: JSON.stringify({ enabled, message }),
    }),
    impersonateTenant: (tenantId) => request(`/api/superadmin/impersonate/${tenantId}`, {
        method: 'POST',
    }),
    getBranding: (tenantId) => request('/api/tenant/branding', {
        headers: { 'X-Tenant-ID': String(tenantId) },
    }),
    updateBranding: (tenantId, data) => request('/api/tenant/branding', {
        method: 'PATCH',
        headers: { 'X-Tenant-ID': String(tenantId) },
        body: JSON.stringify(data),
    }),
    getDomains: (tenantId) => request('/api/tenant/domains', {
        headers: { 'X-Tenant-ID': String(tenantId) },
    }),
    addDomain: (tenantId, data) => request('/api/tenant/domains', {
        method: 'POST',
        headers: { 'X-Tenant-ID': String(tenantId) },
        body: JSON.stringify(data),
    }),
    deleteDomain: (tenantId, domainId) => request(`/api/tenant/domains/${domainId}`, {
        method: 'DELETE',
        headers: { 'X-Tenant-ID': String(tenantId) },
    }),
    // ── Tenant Users ──────────────────────────────────────────────────────────
    listTenantUsers: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/users`),
    inviteTenantUser: (tenantId, data) => request(`/api/superadmin/tenants/${tenantId}/users`, {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateTenantUser: (tenantId, userId, data) => request(`/api/superadmin/tenants/${tenantId}/users/${userId}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deactivateTenantUser: (tenantId, userId) => request(`/api/superadmin/tenants/${tenantId}/users/${userId}`, { method: 'DELETE' }),
    // ── Subscription lifecycle ────────────────────────────────────────────────
    getTenantSubscription: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/subscription`),
    extendSubscription: (tenantId, data) => request(`/api/superadmin/tenants/${tenantId}/subscription/extend`, { method: 'POST', body: JSON.stringify(data) }),
    changeSubscriptionPlan: (tenantId, data) => request(`/api/superadmin/tenants/${tenantId}/subscription/change-plan`, { method: 'POST', body: JSON.stringify(data) }),
    cancelSubscription: (tenantId, data) => request(`/api/superadmin/tenants/${tenantId}/subscription/cancel`, { method: 'POST', body: JSON.stringify(data) }),
    // ── Audit logs paginated ──────────────────────────────────────────────────
    listAuditLogsPaginated: (params) => {
        const q = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '')
            q.set(k, String(v)); });
        return request(`/api/superadmin/audit-logs/paginated?${q.toString()}`);
    },
    // ── KYC ──────────────────────────────────────────────────────────────────
    /** One row per agency with its business-verification progress. */
    listBusinessKyc: () => request('/api/superadmin/kyc/business'),
    getTenantBusinessKyc: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/business-kyc`),
    listTenantKYC: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/kyc`),
    reviewKYCDocument: (docId, data) => request(`/api/superadmin/kyc/${docId}/review`, { method: 'POST', body: JSON.stringify(data) }),
    /** Fetch the KYC document binary as a Blob for in-browser preview. */
    fetchKYCDocument: async (docId) => {
        const baseUrl = getSuperadminApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/superadmin/kyc/${docId}/document`, {});
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        return res.blob();
    },
    // ── Sessions ──────────────────────────────────────────────────────────────
    listSessions: () => request('/api/superadmin/sessions'),
    /** End one device — pass all of its `session_ids`. */
    revokeSessions: (sessionIds) => request('/api/superadmin/sessions/revoke', {
        method: 'POST',
        body: JSON.stringify({ session_ids: sessionIds }),
    }),
    /** Log the explicit end of an impersonation session in the audit trail. */
    logImpersonationEnd: (tenantId, auditRef) => request('/api/superadmin/impersonation/end', { method: 'POST', body: JSON.stringify({ tenant_id: tenantId, audit_ref: auditRef }) }),
    // ── Maintenance: schedule & IP bypass ────────────────────────────────────
    getMaintenanceSchedule: () => request('/api/superadmin/maintenance/scheduled'),
    setMaintenanceSchedule: (data) => request('/api/superadmin/maintenance/scheduled', {
        method: 'POST', body: JSON.stringify(data),
    }),
    getMaintenanceIpBypass: () => request('/api/superadmin/maintenance/ip-bypass'),
    setMaintenanceIpBypass: (ipList) => request('/api/superadmin/maintenance/ip-bypass', {
        method: 'POST', body: JSON.stringify({ ip_list: ipList }),
    }),
    // ── Operators / Access Control ────────────────────────────────────────────
    listOperators: () => request('/api/superadmin/operators'),
    inviteOperator: (data) => request('/api/superadmin/operators/invite', { method: 'POST', body: JSON.stringify(data) }),
    updateOperator: (operatorId, data) => request(`/api/superadmin/operators/${operatorId}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteOperator: (operatorId) => request(`/api/superadmin/operators/${operatorId}`, { method: 'DELETE' }),
    // ── Billing ───────────────────────────────────────────────────────────────
    getBillingSummary: () => request('/api/superadmin/billing/summary'),
    getSellerProfile: () => request('/api/superadmin/billing/seller-profile'),
    saveSellerProfile: (body) => request('/api/superadmin/billing/seller-profile', {
        method: 'PUT',
        body: JSON.stringify(body),
    }),
    issueInvoice: (body) => request('/api/superadmin/billing/invoices', {
        method: 'POST',
        body: JSON.stringify(body),
    }),
    listInvoices: (params = {}) => {
        const query = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined)
                query.set(k, String(v));
        });
        const qs = query.toString();
        return request(`/api/superadmin/billing/invoices${qs ? `?${qs}` : ''}`);
    },
    downloadInvoicePdf: async (invoiceId, invoiceNumber) => {
        const res = await fetch(`${getSuperadminApiBaseUrl()}/api/superadmin/billing/invoices/${invoiceId}/pdf`, {});
        if (!res.ok)
            throw new Error(`Could not download the invoice (HTTP ${res.status}).`);
        const url = URL.createObjectURL(await res.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = `${invoiceNumber.replace(/\//g, '-')}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    // ── Tenant Integration Overrides ──────────────────────────────────────────
    listTenantIntegrations: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/integrations`),
    updateTenantIntegration: (tenantId, providerCode, data) => request(`/api/superadmin/tenants/${tenantId}/integrations/${providerCode}`, { method: 'PATCH', body: JSON.stringify(data) }),
    testTenantIntegration: (tenantId, providerCode) => request(`/api/superadmin/tenants/${tenantId}/integrations/${providerCode}/test`, { method: 'POST', body: JSON.stringify({}) }),
    /** Remove the tenant's own settings so the platform defaults apply again. */
    resetTenantIntegration: (tenantId, providerCode) => request(`/api/superadmin/tenants/${tenantId}/integrations/${providerCode}`, { method: 'DELETE' }),
    // ── Tenant feature matrix ────────────────────────────────────────────────
    getFeatureMatrix: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/features-matrix`),
    removeLegacyFeature: (tenantId, key) => request(`/api/superadmin/tenants/${tenantId}/features/${key}`, { method: 'DELETE' }),
    // ── Tenant webhook ───────────────────────────────────────────────────────
    getTenantWebhook: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/webhook`),
    saveTenantWebhook: (tenantId, data) => request(`/api/superadmin/tenants/${tenantId}/webhook`, { method: 'PUT', body: JSON.stringify(data) }),
    rotateTenantWebhookSecret: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/webhook/rotate-secret`, { method: 'POST' }),
    testTenantWebhook: (tenantId) => request(`/api/superadmin/tenants/${tenantId}/webhook/test`, { method: 'POST' }),
    listTenantWebhookDeliveries: (tenantId, status) => request(`/api/superadmin/tenants/${tenantId}/webhook/deliveries${status ? `?status=${status}` : ''}`),
    retryTenantWebhookDelivery: (tenantId, deliveryId) => request(`/api/superadmin/tenants/${tenantId}/webhook/deliveries/${deliveryId}/retry`, { method: 'POST' }),
    // ── Tenant domains (verification) ────────────────────────────────────────
    getDomainDns: (tenantId, domainId) => request(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/dns`),
    verifyTenantDomain: (tenantId, domainId) => request(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/verify`, { method: 'POST' }),
    makeTenantDomainPrimary: (tenantId, domainId) => request(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/primary`, { method: 'POST' }),
    checkTenantDomainSsl: (tenantId, domainId) => request(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/check-ssl`, { method: 'POST' }),
    // ── Tenant usage ─────────────────────────────────────────────────────────
    getTenantUsage: (tenantId, months = 6) => request(`/api/superadmin/tenants/${tenantId}/usage?months=${months}`),
};
export const notificationsApi = {
    list: (limit = 50) => request(`/api/notifications?limit=${limit}`),
    markRead: (id) => request(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    markAllRead: () => request('/api/notifications/read-all', {
        method: 'POST',
    }),
    sendAIReminder: (data) => request('/api/notifications/ai-reminder', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
export const rbacApi = {
    listPermissions: () => request('/api/superadmin/rbac/permissions'),
    listRoles: () => request('/api/superadmin/rbac/roles'),
    createRole: (data) => request('/api/superadmin/rbac/roles', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    updateRole: (id, data) => request(`/api/superadmin/rbac/roles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    deleteRole: (id) => request(`/api/superadmin/rbac/roles/${id}`, { method: 'DELETE' }),
};
// ---------------------------------------------------------------------------
// Live support — platform chat (superadmin-backend /api/superadmin/support)
// ---------------------------------------------------------------------------
export const liveSupportApi = {
    listConversations: (status) => request(`/api/superadmin/support/conversations${status ? `?status=${status}` : ''}`),
    inbox: () => request('/api/superadmin/support/inbox'),
    getConversation: (id) => request(`/api/superadmin/support/conversations/${id}`),
    sendMessage: (id, body, attachment_url) => request(`/api/superadmin/support/conversations/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, attachment_url }),
    }),
    setStatus: (id, status) => request(`/api/superadmin/support/conversations/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
    }),
    createConversation: (data) => request('/api/superadmin/support/conversations', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
/**
 * Build the WebSocket URL for a live-support conversation room. The session travels in the httpOnly cookie the
 * browser attaches to the handshake (WebSockets cannot send Authorization headers); the URL carries only the app id.
 */
export function supportWsUrl(conversationId) {
    const httpBase = getSuperadminApiBaseUrl();
    const wsBase = httpBase.replace(/^http/i, 'ws');
    return `${wsBase}/api/superadmin/support/ws/${conversationId}?app=${encodeURIComponent(getAppId() || '')}`;
}
export const logsApi = {
    listContainers: () => request('/api/superadmin/logs/containers'),
};
export const usageApi = {
    listAll: (month_key) => request(`/api/superadmin/usage${month_key ? `?month_key=${month_key}` : ''}`),
};
export const systemAnnouncementsApi = {
    list: () => request('/api/superadmin/announcements'),
    create: (data) => request('/api/superadmin/announcements', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    update: (id, data) => request(`/api/superadmin/announcements/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    delete: (id) => request(`/api/superadmin/announcements/${id}`, {
        method: 'DELETE',
    }),
};
export const marketingLeadsApi = {
    list: (filters = {}) => {
        const qs = new URLSearchParams();
        for (const [key, value] of Object.entries(filters)) {
            if (value === undefined || value === '' || value === false)
                continue;
            qs.set(key, String(value));
        }
        const query = qs.toString();
        return request(`/api/superadmin/leads${query ? `?${query}` : ''}`);
    },
    setStatus: (id, status) => request(`/api/superadmin/leads/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    }),
    /** Permanently erase an enquiry (GDPR erasure). Needs leads.manage; audited server-side. */
    remove: (id) => request(`/api/superadmin/leads/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
async function publicRequest(path) {
    const base = getSuperadminApiBaseUrl();
    const res = await fetch(`${base}${path}`, { method: 'GET' });
    if (!res.ok)
        throw new Error(await res.text());
    return res.json();
}
export const publicApi = {
    getBranding: (slug) => publicRequest(`/api/public/branding/${slug}`),
    // These two endpoints now require a super-admin session (cookie + CSRF), so they go through
    // the authenticated request() helper instead of an anonymous fetch.
    getDomainVerificationToken: (tenantId, domain) => request(`/api/public/domain-verification-token?tenant_id=${tenantId}&domain=${encodeURIComponent(domain)}`),
    verifyDomain: (tenantId, domain) => request(`/api/public/domain-verification?tenant_id=${tenantId}&domain=${encodeURIComponent(domain)}`, { method: 'POST' }),
    getQuota: (slug) => publicRequest(`/api/public/quota/${slug}`),
};
/** Same cookie-session pattern as supportWsUrl -- see above. */
export function logStreamWsUrl(containerName, tail = 200) {
    const httpBase = getSuperadminApiBaseUrl();
    const wsBase = httpBase.replace(/^http/i, 'ws');
    return `${wsBase}/api/superadmin/logs/stream/${encodeURIComponent(containerName)}?app=${encodeURIComponent(getAppId() || '')}&tail=${tail}`;
}
//# sourceMappingURL=superadmin.js.map