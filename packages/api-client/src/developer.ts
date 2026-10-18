import { request } from './core';

export interface ApiKeyItem {
  id: number;
  name: str;
  key_prefix: string;
  scopes: string[];
  is_active: boolean;
  last_used_at?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export interface ApiKeyCreatedItem extends ApiKeyItem {
  raw_key: string;
}

export interface ApiKeyCreatePayload {
  name: string;
  scopes: string[];
  expires_in_days?: number;
}

export interface WebhookItem {
  id: number;
  tenant_id: number;
  url: string;
  secret: string;
  description?: string | null;
  events: string[];
  is_active: boolean;
  failure_count: number;
  last_delivery_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookCreatePayload {
  url: string;
  description?: string;
  events: string[];
}

export interface WebhookUpdatePayload {
  url?: string;
  description?: string;
  events?: string[];
  is_active?: boolean;
}

export interface WebhookDeliveryLogItem {
  id: number;
  subscription_id: number;
  event_type: string;
  payload: Record<string, any>;
  response_status_code?: number | null;
  response_body?: string | null;
  execution_duration_ms?: number | null;
  status: 'SUCCESS' | 'FAILED' | 'RETRYING';
  attempt_number: number;
  error_message?: string | null;
  created_at: string;
}

export interface DeveloperOverview {
  api_keys: ApiKeyItem[];
  webhooks: WebhookItem[];
  available_scopes: string[];
  supported_events: string[];
}

type str = string;

export const developerApi = {
  getOverview: () =>
    request<DeveloperOverview>('/developer/overview'),

  listApiKeys: () =>
    request<ApiKeyItem[]>('/developer/api-keys'),

  createApiKey: (payload: ApiKeyCreatePayload) =>
    request<ApiKeyCreatedItem>('/developer/api-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeApiKey: (id: number) =>
    request<void>(`/developer/api-keys/${id}`, {
      method: 'DELETE',
    }),

  toggleApiKey: (id: number) =>
    request<ApiKeyItem>(`/developer/api-keys/${id}/toggle`, {
      method: 'PATCH',
    }),

  listWebhooks: () =>
    request<WebhookItem[]>('/developer/webhooks'),

  createWebhook: (payload: WebhookCreatePayload) =>
    request<WebhookItem>('/developer/webhooks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateWebhook: (id: number, payload: WebhookUpdatePayload) =>
    request<WebhookItem>(`/developer/webhooks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteWebhook: (id: number) =>
    request<void>(`/developer/webhooks/${id}`, {
      method: 'DELETE',
    }),

  getWebhookLogs: (id: number) =>
    request<WebhookDeliveryLogItem[]>(`/developer/webhooks/${id}/logs`),

  testWebhookPing: (id: number) =>
    request<WebhookDeliveryLogItem[]>(`/developer/webhooks/${id}/test-ping`, {
      method: 'POST',
    }),

  regenerateWebhookSecret: (id: number) =>
    request<WebhookItem>(`/developer/webhooks/${id}/regenerate-secret`, {
      method: 'POST',
    }),
};
