import { request } from './core';

export interface TenantSubscriptionOverview {
  tenant_id: number;
  company_name: string;
  status: string;
  is_active: boolean;
  plan_id?: number | null;
  plan_name: string;
  plan_code: string;
  price_monthly: number;
  billing_cycle: string;
  subscription_ends_at?: string | null;
  days_remaining?: number | null;
  grace_period_days: number;
  max_users: number;
  current_users_count: number;
  max_shipments_per_month: number;
  current_month_shipments: number;
  max_customers: number;
  current_customers_count: number;
  features: Record<string, boolean>;
}

export interface UpgradeRequestPayload {
  target_plan_code: string;
  contact_phone?: string;
  notes?: string;
}

export interface TenantBranding {
  id?: number;
  tenant_id?: number;
  logo_url?: string | null;
  favicon_url?: string | null;
  primary_color?: string;
  secondary_color?: string;
  theme_css?: string | null;
  white_label_portal_name?: string | null;
}

export interface TenantDomain {
  id: number;
  domain: string;
  is_primary: boolean;
  is_verified: boolean;
  ssl_status: string;
}

export interface SmtpConfigOut {
  is_enabled: boolean;
  host?: string | null;
  port: number;
  user?: string | null;
  from_email?: string | null;
  from_name?: string | null;
  password_set: boolean;
  last_tested_at?: string | null;
  last_test_success?: boolean | null;
}

export interface SmtpConfigIn {
  is_enabled?: boolean;
  host: string;
  port?: number;
  user: string;
  password?: string;
  from_email?: string;
  from_name?: string;
}

export interface RazorpayConfigOut {
  is_enabled: boolean;
  key_id?: string | null;
  key_secret_set: boolean;
  webhook_secret_set: boolean;
  last_tested_at?: string | null;
  last_test_success?: boolean | null;
}

export interface RazorpayConfigIn {
  is_enabled?: boolean;
  key_id: string;
  key_secret?: string;
  webhook_secret?: string;
}

export interface SubscriptionPlanItem {
  id: number;
  name: string;
  code: string;
  price_monthly: number;
  price_annual: number;
  max_users: number;
  max_shipments_per_month: number;
  max_customers: number;
  features: Record<string, any>;
  is_active: boolean;
}

export interface PluginItem {
  code: string;
  key: string;
  name: string;
  description: string;
  category: string;
  price_monthly: number;
  currency: string;
  icon: string;
  features: string[];
  default_config: Record<string, any>;
  config: Record<string, any>;
  is_enabled: boolean;
  included_in_plan: boolean;
  is_addon: boolean;
  requires_setup: boolean;
  setup_route?: string | null;
  plugin_type?: string;
  parent_key?: string | null;
  blocked_reason?: string | null;
}

export const tenantApi = {
  getSubscription: () =>
    request<TenantSubscriptionOverview>('/api/tenant/subscription'),

  getPlans: () =>
    request<SubscriptionPlanItem[]>('/api/tenant/subscription/plans'),

  requestUpgrade: (payload: UpgradeRequestPayload) =>
    request<{ success: boolean; message: string }>('/api/tenant/subscription/upgrade-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPlugins: () =>
    request<PluginItem[]>('/api/tenant/plugins'),

  getPlugin: (pluginKey: string) =>
    request<PluginItem>(`/api/tenant/plugins/${pluginKey}`),

  togglePlugin: (pluginKey: string, enabled: boolean, config?: Record<string, any>) =>
    request<{ success: boolean; key: string; name: string; is_enabled: boolean; message: string }>(
      `/api/tenant/plugins/${pluginKey}/toggle`,
      {
        method: 'POST',
        body: JSON.stringify({ enabled, config }),
      }
    ),

  updatePluginConfig: (pluginKey: string, config: Record<string, any>) =>
    request<{ success: boolean; key: string; config: Record<string, any>; message: string }>(
      `/api/tenant/plugins/${pluginKey}/config`,
      {
        method: 'PATCH',
        body: JSON.stringify({ config }),
      }
    ),

  getBranding: () =>
    request<TenantBranding>('/api/tenant/branding'),

  updateBranding: (data: Partial<TenantBranding>) =>
    request<TenantBranding>('/api/tenant/branding', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getDomains: () =>
    request<TenantDomain[]>('/api/tenant/domains'),

  addDomain: (data: { domain: string; is_primary?: boolean }) =>
    request<TenantDomain>('/api/tenant/domains', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteDomain: (domainId: number) =>
    request<void>(`/api/tenant/domains/${domainId}`, {
      method: 'DELETE',
    }),

  getSmtpConfig: () =>
    request<SmtpConfigOut>('/api/tenant/integrations/smtp'),

  updateSmtpConfig: (data: SmtpConfigIn) =>
    request<SmtpConfigOut>('/api/tenant/integrations/smtp', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  testSmtpConfig: (testEmail: string) =>
    request<{ success: boolean; message: string; detail?: string }>('/api/tenant/integrations/smtp/test', {
      method: 'POST',
      body: JSON.stringify({ test_email: testEmail }),
    }),

  getRazorpayConfig: () =>
    request<RazorpayConfigOut>('/api/tenant/integrations/razorpay'),

  updateRazorpayConfig: (data: RazorpayConfigIn) =>
    request<RazorpayConfigOut>('/api/tenant/integrations/razorpay', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  testRazorpayConfig: () =>
    request<{ success: boolean; message: string }>('/api/tenant/integrations/razorpay/test', {
      method: 'POST',
    }),
};

