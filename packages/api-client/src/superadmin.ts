/**
 * Super Admin (SaaS control plane) and platform-wide APIs
 */

import { request } from './core';
import type {
  TenantInfo,
  SaaSPlan,
  GlobalIntegrationItem,
  MasterDataItem,
  PlatformAuditLog,
  ExpiringTenantInfo,
  SuperAdminDashboardData,
  SystemHealthData,
} from './types';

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
    }>('/api/superadmin/tenants', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getTenant: (id: number) =>
    request<TenantInfo>(`/api/superadmin/tenants/${id}`),

  updateTenant: (id: number, data: Partial<TenantInfo>) =>
    request<{ success: boolean }>(`/api/superadmin/tenants/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  updateTenantStatus: (id: number, status: string) =>
    request<{ success: boolean }>(`/api/superadmin/tenants/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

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

  listAuditLogs: (tenantId?: number) =>
    request<PlatformAuditLog[]>(
      `/api/superadmin/audit-logs${tenantId ? `?tenant_id=${tenantId}` : ''}`
    ),

  getSystemHealth: () =>
    request<SystemHealthData>('/api/superadmin/system-health'),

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
