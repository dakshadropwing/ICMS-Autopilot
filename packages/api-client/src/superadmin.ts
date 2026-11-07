/**
 * Super Admin (SaaS control plane) and platform-wide APIs
 */

import { request as coreRequest, getSuperadminApiBaseUrl, getAppId, withCookieAuth } from './core';

/**
 * Thin wrapper around core request() that always targets the
 * superadmin-backend URL (NEXT_PUBLIC_SUPERADMIN_API_URL → NEXT_PUBLIC_API_URL → localhost:8100).
 */
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const baseUrl = getSuperadminApiBaseUrl();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${path}`, await withCookieAuth({ ...options, headers }));
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    let missing: string[] = [];
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') detail = err.detail;
      else if (err.detail && typeof err.detail.message === 'string') {
        detail = err.detail.message;
        missing = Array.isArray(err.detail.missing) ? err.detail.missing : [];
      }
      else if (Array.isArray(err.detail))
        detail = err.detail.map((e: any) => e.msg || JSON.stringify(e)).join(', ');
      else if (err.message) detail = err.message;
    } catch {}
    throw Object.assign(new Error(detail), { missing });
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
import type {
  TenantInfo,
  SaaSPlan,
  PlatformFeatureItem,
  GlobalIntegrationItem,
  MasterDataItem,
  PlatformAuditLog,
  ExpiringTenantInfo,
  SuperAdminDashboardData,
  SystemHealthData,
  TenantUserOut,
  TenantUserInvite,
  TenantUserUpdate,
  TenantSubscription,
  AuditLogPage,
  KYCDocOut,
  SuperAdminSessionOut,
  LiveConversation,
  LiveMessage,
  LiveConversationDetail,
  OperatorOut,
  BillingSummaryOut,
  TenantIntegrationOverride,
  TenantProvisioningOut,
  SystemAnnouncement,
  AnnouncementCreate,
  AnnouncementPatch,
  TenantExportBundle,
  SessionRevocationResult,
  MaintenanceSchedule,
  MaintenanceIpBypass,
  IntegrationTestResult,
  TenantFeatureMatrix,
  TenantWebhookConfig,
  WebhookDeliveryRow,
  TenantWebhookSendResult,
  DomainDnsInfo,
  DomainVerifyResult,
  DomainSslResult,
  TenantUsageHistory,
  BusinessKycOverviewRow,
  TenantBusinessKyc,
} from './types';

export interface BillingSellerProfile {
  legal_name: string | null;
  gstin: string | null;
  address: string | null;
  state: string | null;
  pincode: string | null;
  email: string | null;
  phone: string | null;
  invoice_prefix: string;
  default_gst_rate: string | null;
  missing_for_invoicing: string[];
}

export interface BillingSellerProfileInput {
  legal_name: string | null;
  gstin: string | null;
  address: string | null;
  state: string | null;
  pincode: string | null;
  email: string | null;
  phone: string | null;
  invoice_prefix: string;
  default_gst_rate: number | null;
}

export interface InvoiceLineInput {
  description: string;
  quantity?: string;
  unit_price: string;
}

export interface InvoiceIssueInput {
  tenant_id: number;
  subscription_id?: number;
  line_items?: InvoiceLineInput[];
  due_date?: string;
  notes?: string;
}

export interface IssuedInvoice {
  id: number;
  invoice_number: string;
  financial_year: string;
  tenant_id: number;
  issue_date: string;
  due_date: string | null;
  currency: string;
  line_items: { description: string; quantity: string; unit_price: string; amount: string }[];
  subtotal: string;
  tax_rate: string;
  tax_treatment: 'intra_state' | 'inter_state';
  cgst_amount: string;
  sgst_amount: string;
  igst_amount: string;
  total: string;
  payment_status: string;
}

export interface InvoiceListItem {
  id: number;
  invoice_number: string;
  tenant_id: number;
  issue_date: string;
  total: string;
  currency: string;
  payment_status: string;
}

export const superadminApi = {
  getDashboard: () =>
    request<SuperAdminDashboardData>('/api/superadmin/dashboard'),

  listTenants: (status?: string) =>
    request<TenantInfo[]>(
      `/api/superadmin/tenants${status ? `?status=${status}` : ''}`
    ),

  createTenant: (data: any) =>
    request<{
      success: boolean;
      tenant_id: number;
      slug: string;
      subscription_ends_at?: string;
      provisioning_status?: string;
    }>('/api/superadmin/tenants', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getTenantProvisioning: (tenantId: number) =>
    request<TenantProvisioningOut>(`/api/superadmin/tenants/${tenantId}/provisioning`),

  retryTenantProvisioning: (tenantId: number) =>
    request<{
      success: boolean;
      tenant_id: number;
      provisioning_status: string;
      provisioning_error?: string | null;
    }>(`/api/superadmin/tenants/${tenantId}/provisioning/retry`, {
      method: 'POST',
    }),

  getTenant: (id: number) =>
    request<TenantInfo>(`/api/superadmin/tenants/${id}`),

  updateTenant: (id: number, data: Partial<TenantInfo>) =>
    request<{ success: boolean; tenant_id: number; company_name: string; status: string }>(`/api/superadmin/tenants/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  updateTenantStatus: (id: number, status: string) =>
    request<{ success: boolean }>(`/api/superadmin/tenants/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  deleteTenant: (id: number) =>
    request<{ ok: boolean; message?: string }>(`/api/superadmin/tenants/${id}`, {
      method: 'DELETE',
    }),

  revokeTenantSessions: (id: number) =>
    request<SessionRevocationResult>(`/api/superadmin/tenants/${id}/revoke-sessions`, {
      method: 'POST',
    }),

  exportTenantData: (id: number) =>
    request<TenantExportBundle>(`/api/superadmin/tenants/${id}/export`),

  listFeatures: (tenantId: number) =>
    request<{
      id: number;
      feature_key: string;
      is_enabled: boolean;
      config?: string;
    }[]>(`/api/superadmin/tenants/${tenantId}/features`),

  updateFeature: (
    tenantId: number,
    data: { feature_key: string; is_enabled: boolean; config?: string }
  ) =>
    request<{
      success: boolean;
      feature_key: string;
      is_enabled: boolean;
    }>(`/api/superadmin/tenants/${tenantId}/features`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  batchUpdateFeatures: (
    tenantId: number,
    flags: { feature_key: string; is_enabled: boolean; config?: string }[]
  ) =>
    request<{
      success: boolean;
      features: { feature_key: string; is_enabled: boolean; config?: string }[];
    }>(`/api/superadmin/tenants/${tenantId}/features/batch`, {
      method: 'POST',
      body: JSON.stringify(flags),
    }),

  listPlans: () => request<SaaSPlan[]>('/api/superadmin/plans'),

  createPlan: (data: Partial<SaaSPlan>) =>
    request<SaaSPlan>('/api/superadmin/plans', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updatePlan: (id: number, data: Partial<SaaSPlan>) =>
    request<SaaSPlan>(`/api/superadmin/plans/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deletePlan: (id: number) =>
    request<{ success: boolean; message: string; id: number }>(
      `/api/superadmin/plans/${id}`,
      { method: 'DELETE' }
    ),

  // Platform feature catalog -- the set of feature keys tenants can be
  // toggled on/off for. Distinct from listFeatures/updateFeature above,
  // which toggle one tenant's flags against this catalog.
  listPlatformFeatures: () =>
    request<PlatformFeatureItem[]>('/api/superadmin/platform-features'),

  createPlatformFeature: (data: Partial<PlatformFeatureItem>) =>
    request<PlatformFeatureItem>('/api/superadmin/platform-features', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updatePlatformFeature: (id: number, data: Partial<PlatformFeatureItem>) =>
    request<PlatformFeatureItem>(`/api/superadmin/platform-features/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deletePlatformFeature: (id: number) =>
    request<{ success: boolean; message: string; id: number }>(
      `/api/superadmin/platform-features/${id}`,
      { method: 'DELETE' }
    ),

  listIntegrations: () =>
    request<GlobalIntegrationItem[]>('/api/superadmin/integrations'),

  updateIntegration: (providerCode: string, data: any) =>
    request<GlobalIntegrationItem>(
      `/api/superadmin/integrations/${providerCode}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    ),

  testIntegration: (providerCode: string, data: any) =>
    request<{
      success: boolean;
      provider_code: string;
      message: string;
      latency_ms: number;
      details: any;
    }>(`/api/superadmin/integrations/${providerCode}/test`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getExpiringTenants: () =>
    request<ExpiringTenantInfo[]>('/api/superadmin/expiring-tenants'),

  triggerExpirationScan: () =>
    request<{ success: boolean; locked_count: number; message: string }>(
      '/api/superadmin/maintenance/check-expirations',
      { method: 'POST' }
    ),

  sendAIReminder: (data: {
    tenant_id: number;
    channel?: string;
    custom_message?: string;
    offer_discount_pct?: number;
  }) =>
    request<{
      success: boolean;
      tenant_name: string;
      channel: string;
      message: string;
      sent_at: string;
    }>('/api/superadmin/reminders/send', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listMasterData: (category?: string) =>
    request<MasterDataItem[]>(
      `/api/superadmin/master-data${category ? `?category=${category}` : ''}`
    ),

  createMasterData: (data: Partial<MasterDataItem>) =>
    request<MasterDataItem>('/api/superadmin/master-data', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateMasterData: (id: number, data: Partial<MasterDataItem>) =>
    request<MasterDataItem>(`/api/superadmin/master-data/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteMasterData: (id: number) =>
    request<{ success: boolean; id: number; message?: string }>(`/api/superadmin/master-data/${id}`, {
      method: 'DELETE',
    }),

  deactivateMasterData: (id: number) =>
    request<{ success: boolean; id: number; message?: string }>(`/api/superadmin/master-data/${id}`, {
      method: 'DELETE',
    }),

  listAuditLogs: (tenantId?: number) =>
    request<PlatformAuditLog[]>(
      `/api/superadmin/audit-logs${tenantId ? `?tenant_id=${tenantId}` : ''}`
    ),

  getSystemHealth: () =>
    request<SystemHealthData>('/api/superadmin/system-health'),

  getMaintenanceStatus: () =>
    request<{
      enabled: boolean;
      message: string;
      updated_at?: string | null;
      updated_by?: string | null;
    }>('/api/superadmin/maintenance'),

  toggleMaintenanceMode: (enabled: boolean, message?: string) =>
    request<{
      enabled: boolean;
      message: string;
      updated_at?: string | null;
      updated_by?: string | null;
    }>('/api/superadmin/maintenance/toggle', {
      method: 'POST',
      body: JSON.stringify({ enabled, message }),
    }),

  impersonateTenant: (tenantId: number) =>
    request<{
      exchange_code: string;
      tenant_id: number;
      tenant_name: string;
      expires_in: number;
      audit_ref: string;
    }>(`/api/superadmin/impersonate/${tenantId}`, {
      method: 'POST',
    }),

  getBranding: (tenantId: number) =>
    request<any>('/api/tenant/branding', {
      headers: { 'X-Tenant-ID': String(tenantId) },
    }),

  updateBranding: (tenantId: number, data: any) =>
    request<any>('/api/tenant/branding', {
      method: 'PATCH',
      headers: { 'X-Tenant-ID': String(tenantId) },
      body: JSON.stringify(data),
    }),

  getDomains: (tenantId: number) =>
    request<any[]>('/api/tenant/domains', {
      headers: { 'X-Tenant-ID': String(tenantId) },
    }),

  addDomain: (tenantId: number, data: { domain: string; is_primary?: boolean }) =>
    request<any>('/api/tenant/domains', {
      method: 'POST',
      headers: { 'X-Tenant-ID': String(tenantId) },
      body: JSON.stringify(data),
    }),

  deleteDomain: (tenantId: number, domainId: number) =>
    request<any>(`/api/tenant/domains/${domainId}`, {
      method: 'DELETE',
      headers: { 'X-Tenant-ID': String(tenantId) },
    }),

  // ── Tenant Users ──────────────────────────────────────────────────────────

  listTenantUsers: (tenantId: number) =>
    request<TenantUserOut[]>(`/api/superadmin/tenants/${tenantId}/users`),

  inviteTenantUser: (tenantId: number, data: TenantUserInvite) =>
    request<{
      success: boolean; user_id: number; email: string; role: string;
      temp_password?: string; message: string;
    }>(`/api/superadmin/tenants/${tenantId}/users`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTenantUser: (tenantId: number, userId: number, data: TenantUserUpdate) =>
    request<{ success: boolean; user_id: number; email: string; role: string; is_active: boolean }>(
      `/api/superadmin/tenants/${tenantId}/users/${userId}`,
      { method: 'PATCH', body: JSON.stringify(data) }
    ),

  deactivateTenantUser: (tenantId: number, userId: number) =>
    request<{ success: boolean; message: string }>(
      `/api/superadmin/tenants/${tenantId}/users/${userId}`,
      { method: 'DELETE' }
    ),

  // ── Subscription lifecycle ────────────────────────────────────────────────

  getTenantSubscription: (tenantId: number) =>
    request<TenantSubscription>(`/api/superadmin/tenants/${tenantId}/subscription`),

  extendSubscription: (tenantId: number, data: { months: number; reason?: string }) =>
    request<{ success: boolean; months_extended: number; new_expiry: string; status: string }>(
      `/api/superadmin/tenants/${tenantId}/subscription/extend`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  changeSubscriptionPlan: (tenantId: number, data: { plan_id: number; reason?: string }) =>
    request<{ success: boolean; old_plan: string; new_plan: string; new_plan_id: number }>(
      `/api/superadmin/tenants/${tenantId}/subscription/change-plan`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  cancelSubscription: (tenantId: number, data: { reason?: string }) =>
    request<{ success: boolean; message: string; expiry?: string }>(
      `/api/superadmin/tenants/${tenantId}/subscription/cancel`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  // ── Audit logs paginated ──────────────────────────────────────────────────

  listAuditLogsPaginated: (params: {
    tenant_id?: number; action?: string; actor_email?: string;
    entity_type?: string; date_from?: string; date_to?: string;
    page?: number; page_size?: number;
  }) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
    return request<AuditLogPage>(`/api/superadmin/audit-logs/paginated?${q.toString()}`);
  },

  // ── KYC ──────────────────────────────────────────────────────────────────

  /** One row per agency with its business-verification progress. */
  listBusinessKyc: () => request<BusinessKycOverviewRow[]>('/api/superadmin/kyc/business'),

  getTenantBusinessKyc: (tenantId: number) =>
    request<TenantBusinessKyc>(`/api/superadmin/tenants/${tenantId}/business-kyc`),

  listTenantKYC: (tenantId: number) =>
    request<KYCDocOut[]>(`/api/superadmin/tenants/${tenantId}/kyc`),

  reviewKYCDocument: (docId: number, data: { status: string; rejection_reason?: string }) =>
    request<{ success: boolean; doc_id: number; status: string }>(
      `/api/superadmin/kyc/${docId}/review`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  /** Fetch the KYC document binary as a Blob for in-browser preview. */
  fetchKYCDocument: async (docId: number): Promise<Blob> => {
    const baseUrl = getSuperadminApiBaseUrl();
    const res = await fetch(`${baseUrl}/api/superadmin/kyc/${docId}/document`, {
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  },

  // ── Sessions ──────────────────────────────────────────────────────────────

  listSessions: () =>
    request<SuperAdminSessionOut[]>('/api/superadmin/sessions'),

  /** End one device — pass all of its `session_ids`. */
  revokeSessions: (sessionIds: string[]) =>
    request<{ success: boolean; ended: number; message: string }>('/api/superadmin/sessions/revoke', {
      method: 'POST',
      body: JSON.stringify({ session_ids: sessionIds }),
    }),

  /** Log the explicit end of an impersonation session in the audit trail. */
  logImpersonationEnd: (tenantId: number, auditRef: string) =>
    request<{ success: boolean; action: string; audit_ref: string }>(
      '/api/superadmin/impersonation/end',
      { method: 'POST', body: JSON.stringify({ tenant_id: tenantId, audit_ref: auditRef }) }
    ),

  // ── Maintenance: schedule & IP bypass ────────────────────────────────────

  getMaintenanceSchedule: () =>
    request<MaintenanceSchedule>('/api/superadmin/maintenance/scheduled'),

  setMaintenanceSchedule: (data: Partial<MaintenanceSchedule>) =>
    request<MaintenanceSchedule>('/api/superadmin/maintenance/scheduled', {
      method: 'POST', body: JSON.stringify(data),
    }),

  getMaintenanceIpBypass: () =>
    request<MaintenanceIpBypass>('/api/superadmin/maintenance/ip-bypass'),

  setMaintenanceIpBypass: (ipList: string[]) =>
    request<MaintenanceIpBypass>('/api/superadmin/maintenance/ip-bypass', {
      method: 'POST', body: JSON.stringify({ ip_list: ipList }),
    }),

  // ── Operators / Access Control ────────────────────────────────────────────

  listOperators: () =>
    request<OperatorOut[]>('/api/superadmin/operators'),

  inviteOperator: (data: { email: string; full_name: string; role?: string; password?: string }) =>
    request<{ success: boolean; user_id: number; email: string; temp_password?: string; message: string }>(
      '/api/superadmin/operators/invite',
      { method: 'POST', body: JSON.stringify(data) }
    ),

  updateOperator: (operatorId: number, data: { is_active?: boolean; role?: string }) =>
    request<{ success: boolean; operator_id: number; is_active: boolean }>(
      `/api/superadmin/operators/${operatorId}`,
      { method: 'PATCH', body: JSON.stringify(data) }
    ),

  deleteOperator: (operatorId: number) =>
    request<{ success: boolean; operator_id: number }>(
      `/api/superadmin/operators/${operatorId}`,
      { method: 'DELETE' }
    ),

  // ── Billing ───────────────────────────────────────────────────────────────

  getBillingSummary: () =>
    request<BillingSummaryOut>('/api/superadmin/billing/summary'),

  getSellerProfile: () =>
    request<BillingSellerProfile>('/api/superadmin/billing/seller-profile'),

  saveSellerProfile: (body: BillingSellerProfileInput) =>
    request<BillingSellerProfile>('/api/superadmin/billing/seller-profile', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  issueInvoice: (body: InvoiceIssueInput) =>
    request<IssuedInvoice>('/api/superadmin/billing/invoices', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listInvoices: (params: { tenant_id?: number; limit?: number; offset?: number } = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined) query.set(k, String(v));
    });
    const qs = query.toString();
    return request<{ total: number; items: InvoiceListItem[] }>(
      `/api/superadmin/billing/invoices${qs ? `?${qs}` : ''}`,
    );
  },

  downloadInvoicePdf: async (invoiceId: number, invoiceNumber: string) => {
    const res = await fetch(`${getSuperadminApiBaseUrl()}/api/superadmin/billing/invoices/${invoiceId}/pdf`, {
    });
    if (!res.ok) throw new Error(`Could not download the invoice (HTTP ${res.status}).`);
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

  listTenantIntegrations: (tenantId: number) =>
    request<TenantIntegrationOverride[]>(`/api/superadmin/tenants/${tenantId}/integrations`),

  updateTenantIntegration: (tenantId: number, providerCode: string, data: {
    is_enabled?: boolean;
    environment?: string;
    api_key?: string;
    api_secret?: string;
    account_number?: string;
    webhook_secret?: string;
    config_json?: string;
    /** Provider-specific credential fields (see `fields` on the listing). Blank values keep what is stored. */
    credentials?: Record<string, string>;
    clear_fields?: string[];
  }) =>
    request<{ success: boolean; synced_to_platform?: boolean; provider_code: string; has_custom_credentials: boolean; credentials_masked: Record<string, string>; is_enabled: boolean; environment: string }>(
      `/api/superadmin/tenants/${tenantId}/integrations/${providerCode}`,
      { method: 'PATCH', body: JSON.stringify(data) }
    ),

  testTenantIntegration: (tenantId: number, providerCode: string) =>
    request<IntegrationTestResult>(
      `/api/superadmin/tenants/${tenantId}/integrations/${providerCode}/test`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  /** Remove the tenant's own settings so the platform defaults apply again. */
  resetTenantIntegration: (tenantId: number, providerCode: string) =>
    request<{ success: boolean }>(`/api/superadmin/tenants/${tenantId}/integrations/${providerCode}`, { method: 'DELETE' }),

  // ── Tenant feature matrix ────────────────────────────────────────────────
  getFeatureMatrix: (tenantId: number) =>
    request<TenantFeatureMatrix>(`/api/superadmin/tenants/${tenantId}/features-matrix`),

  removeLegacyFeature: (tenantId: number, key: string) =>
    request<{ success: boolean }>(`/api/superadmin/tenants/${tenantId}/features/${key}`, { method: 'DELETE' }),

  // ── Tenant webhook ───────────────────────────────────────────────────────
  getTenantWebhook: (tenantId: number) =>
    request<TenantWebhookConfig>(`/api/superadmin/tenants/${tenantId}/webhook`),

  saveTenantWebhook: (tenantId: number, data: { url: string | null; events: string[] | null }) =>
    request<TenantWebhookConfig>(`/api/superadmin/tenants/${tenantId}/webhook`, { method: 'PUT', body: JSON.stringify(data) }),

  rotateTenantWebhookSecret: (tenantId: number) =>
    request<TenantWebhookConfig>(`/api/superadmin/tenants/${tenantId}/webhook/rotate-secret`, { method: 'POST' }),

  testTenantWebhook: (tenantId: number) =>
    request<TenantWebhookSendResult>(`/api/superadmin/tenants/${tenantId}/webhook/test`, { method: 'POST' }),

  listTenantWebhookDeliveries: (tenantId: number, status?: 'success' | 'failed') =>
    request<WebhookDeliveryRow[]>(`/api/superadmin/tenants/${tenantId}/webhook/deliveries${status ? `?status=${status}` : ''}`),

  retryTenantWebhookDelivery: (tenantId: number, deliveryId: number) =>
    request<TenantWebhookSendResult>(`/api/superadmin/tenants/${tenantId}/webhook/deliveries/${deliveryId}/retry`, { method: 'POST' }),

  // ── Tenant domains (verification) ────────────────────────────────────────
  getDomainDns: (tenantId: number, domainId: number) =>
    request<DomainDnsInfo>(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/dns`),

  verifyTenantDomain: (tenantId: number, domainId: number) =>
    request<DomainVerifyResult>(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/verify`, { method: 'POST' }),

  makeTenantDomainPrimary: (tenantId: number, domainId: number) =>
    request<{ success: boolean; domain: string }>(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/primary`, { method: 'POST' }),

  checkTenantDomainSsl: (tenantId: number, domainId: number) =>
    request<DomainSslResult>(`/api/superadmin/tenants/${tenantId}/domains/${domainId}/check-ssl`, { method: 'POST' }),

  // ── Tenant usage ─────────────────────────────────────────────────────────
  getTenantUsage: (tenantId: number, months = 6) =>
    request<TenantUsageHistory>(`/api/superadmin/tenants/${tenantId}/usage?months=${months}`),
};

export const notificationsApi = {
  list: (limit = 50) =>
    request<{
      unread_count: number;
      total_count: number;
      notifications: any[];
    }>(`/api/notifications?limit=${limit}`),

  markRead: (id: number) =>
    request<any>(`/api/notifications/${id}/read`, { method: 'PATCH' }),

  markAllRead: () =>
    request<{ message: string; count: number }>('/api/notifications/read-all', {
      method: 'POST',
    }),

  sendAIReminder: (data: {
    tenant_id: number;
    channel?: string;
    custom_message?: string;
    offer_discount_pct?: number;
  }) =>
    request<{
      success: boolean;
      tenant_name: string;
      message: string;
      sent_at: string;
    }>('/api/notifications/ai-reminder', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};


// ---------------------------------------------------------------------------
// RBAC — platform roles & permissions (superadmin-backend /api/superadmin/rbac)
// ---------------------------------------------------------------------------
export interface RbacPermission {
  id: number;
  code: string;
  description?: string | null;
  category?: string | null;
}

export interface RbacRole {
  id: number;
  name: string;
  description?: string | null;
  is_system: boolean;
  permissions: string[];
}

export const rbacApi = {
  listPermissions: () =>
    request<RbacPermission[]>('/api/superadmin/rbac/permissions'),

  listRoles: () =>
    request<RbacRole[]>('/api/superadmin/rbac/roles'),

  createRole: (data: { name: string; description?: string; permissions: string[] }) =>
    request<RbacRole>('/api/superadmin/rbac/roles', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateRole: (id: number, data: { description?: string; permissions?: string[] }) =>
    request<RbacRole>(`/api/superadmin/rbac/roles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteRole: (id: number) =>
    request<void>(`/api/superadmin/rbac/roles/${id}`, { method: 'DELETE' }),
};


// ---------------------------------------------------------------------------
// Live support — platform chat (superadmin-backend /api/superadmin/support)
// ---------------------------------------------------------------------------


export const liveSupportApi = {
  listConversations: (status?: string) =>
    request<LiveConversation[]>(
      `/api/superadmin/support/conversations${status ? `?status=${status}` : ''}`
    ),

  inbox: () =>
    request<LiveConversation[]>('/api/superadmin/support/inbox'),

  getConversation: (id: number) =>
    request<LiveConversationDetail>(`/api/superadmin/support/conversations/${id}`),

  sendMessage: (id: number, body: string, attachment_url?: string) =>
    request<LiveMessage>(`/api/superadmin/support/conversations/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, attachment_url }),
    }),

  setStatus: (id: number, status: 'open' | 'pending' | 'resolved' | 'closed') =>
    request<LiveConversation>(`/api/superadmin/support/conversations/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  createConversation: (data: { subject?: string; message: string; priority?: string; tenant_id?: number }) =>
    request<LiveConversationDetail>('/api/superadmin/support/conversations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

/**
 * Build the WebSocket URL for a live-support conversation room. The session travels in the httpOnly cookie the
 * browser attaches to the handshake (WebSockets cannot send Authorization headers); the URL carries only the app id.
 */
export function supportWsUrl(conversationId: number): string {
  const httpBase = getSuperadminApiBaseUrl();
  const wsBase = httpBase.replace(/^http/i, 'ws');
  return `${wsBase}/api/superadmin/support/ws/${conversationId}?app=${encodeURIComponent(getAppId() || '')}`;
}

export interface LoggableContainer {
  name: string;
  status: string;
  image: string;
  container_id: string;
}

export const logsApi = {
  listContainers: () => request<LoggableContainer[]>('/api/superadmin/logs/containers'),
};

// ── Usage metering ────────────────────────────────────────────────────────────

export interface TenantUsageRow {
  tenant_id: number;
  company_name: string;
  plan_name: string;
  month_key: string;
  shipments_used: number;
  /** All-time bookings for the tenant (shipments_used is the selected month only). */
  shipments_total: number;
  shipments_limit: number;
  customers_used: number;
  customers_limit: number;
  users_used: number;
  users_limit: number;
}

export const usageApi = {
  listAll: (month_key?: string) =>
    request<TenantUsageRow[]>(`/api/superadmin/usage${month_key ? `?month_key=${month_key}` : ''}`),
};

export const systemAnnouncementsApi = {
  list: () =>
    request<SystemAnnouncement[]>('/api/superadmin/announcements'),

  create: (data: AnnouncementCreate) =>
    request<SystemAnnouncement>('/api/superadmin/announcements', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: AnnouncementPatch) =>
    request<SystemAnnouncement>(`/api/superadmin/announcements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ status: string; id: number }>(`/api/superadmin/announcements/${id}`, {
      method: 'DELETE',
    }),
};

/** Website enquiries (demo / quote / contact) from the ShippySoft marketing site. */
export type MarketingLeadStatus =
  | 'new'
  | 'contacted'
  | 'qualified'
  | 'demo_scheduled'
  | 'closed_won'
  | 'closed_lost';

export type MarketingLead = {
  id: string;
  source: string;
  intent: 'demo' | 'quote' | 'contact' | 'waitlist';
  full_name: string;
  email: string;
  company: string;
  job_title: string | null;
  website: string | null;
  country: string;
  volume_tier: string | null;
  improvement_notes: string;
  contact_method: string | null;
  phone: string | null;
  consent_given: boolean;
  status: MarketingLeadStatus;
  is_priority: boolean;
  submitted_at: string | null;
  created_at: string;
};

export type MarketingLeadFilters = {
  intent?: MarketingLead['intent'];
  status?: MarketingLeadStatus;
  priority_only?: boolean;
  date_from?: string;
  date_to?: string;
  limit?: number;
  offset?: number;
};

export const marketingLeadsApi = {
  list: (filters: MarketingLeadFilters = {}) => {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value === undefined || value === '' || value === false) continue;
      qs.set(key, String(value));
    }
    const query = qs.toString();
    return request<MarketingLead[]>(`/api/superadmin/leads${query ? `?${query}` : ''}`);
  },

  setStatus: (id: string, status: MarketingLeadStatus) =>
    request<MarketingLead>(`/api/superadmin/leads/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  /** Permanently erase an enquiry (GDPR erasure). Needs leads.manage; audited server-side. */
  remove: (id: string) =>
    request<void>(`/api/superadmin/leads/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

// ── Public branding (no auth) ─────────────────────────────────────────────────

export interface PublicBranding {
  slug: string;
  portal_name: string;
  logo_url: string | null;
  favicon_url: string | null;
  primary_color: string;
  secondary_color: string;
  theme_css: string | null;
}

async function publicRequest<T>(path: string): Promise<T> {
  const base = getSuperadminApiBaseUrl();
  const res = await fetch(`${base}${path}`, { method: 'GET' });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export const publicApi = {
  getBranding: (slug: string) => publicRequest<PublicBranding>(`/api/public/branding/${slug}`),
  // These two endpoints now require a super-admin session (cookie + CSRF), so they go through
  // the authenticated request() helper instead of an anonymous fetch.
  getDomainVerificationToken: (tenantId: number, domain: string) =>
    request<{ domain: string; record_type: string; record_name: string; record_value: string; instructions: string }>(
      `/api/public/domain-verification-token?tenant_id=${tenantId}&domain=${encodeURIComponent(domain)}`
    ),
  verifyDomain: (tenantId: number, domain: string) =>
    request<any>(`/api/public/domain-verification?tenant_id=${tenantId}&domain=${encodeURIComponent(domain)}`, { method: 'POST' }),
  getQuota: (slug: string) => publicRequest<any>(`/api/public/quota/${slug}`),
};

/** Same cookie-session pattern as supportWsUrl -- see above. */
export function logStreamWsUrl(containerName: string, tail: number = 200): string {
  const httpBase = getSuperadminApiBaseUrl();
  const wsBase = httpBase.replace(/^http/i, 'ws');
  return `${wsBase}/api/superadmin/logs/stream/${encodeURIComponent(containerName)}?app=${encodeURIComponent(getAppId() || '')}&tail=${tail}`;
}
