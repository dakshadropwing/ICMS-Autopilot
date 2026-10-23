/**
 * Persisted admin settings: tenant-wide (organisation, operations, IP allow-list,
 * webhook URL) and per-user (profile preferences, notification channels).
 */

import { request } from './core';

export interface OrganizationSettings {
  orgName: string;
  orgGstin: string;
  orgEmail: string;
  orgPhone: string;
  orgHub: string;
  orgAddress: string;
}

export interface OpsDefaultsSettings {
  cutoffTime: string;
  volumetricDivisor: number;
  dispatchStrategy: 'proximity' | 'round_robin' | 'manual';
  minDriverPayout: number;
  autoAllocationEnabled: boolean;
  podOtpMandatory: boolean;
  podSignatureMandatory: boolean;
  podGeofenceEnforced: boolean;
  maxCodLimit: number;
  sameDayHandoverEnforced: boolean;
}

export interface IpAllowlistSettings {
  ips: string[];
}

export interface WebhookSettings {
  url: string;
}

export interface ProfilePrefsSettings {
  timezone: string;
  currency: string;
}

export interface NotificationChannelsSettings {
  emailAlerts: boolean;
  smsAlerts: boolean;
  inAppAlerts: boolean;
  subShipmentCreated: boolean;
  subExceptions: boolean;
  subKycQueue: boolean;
  subFinanceRecon: boolean;
  subSecurityAlerts: boolean;
}

export interface TenantSettingsMap {
  organization: OrganizationSettings;
  ops_defaults: OpsDefaultsSettings;
  ip_allowlist: IpAllowlistSettings;
  webhook: WebhookSettings;
}

export interface MySettingsMap {
  profile_prefs: ProfilePrefsSettings;
  notification_channels: NotificationChannelsSettings;
}

export interface WebhookTestResult {
  ok: boolean;
  status_code: number | null;
  latency_ms: number;
  error: string | null;
  url_host: string;
}

export const settingsApi = {
  getTenantSetting: <K extends keyof TenantSettingsMap>(key: K) =>
    request<TenantSettingsMap[K]>(`/api/settings/tenant/${key}`),

  putTenantSetting: <K extends keyof TenantSettingsMap>(key: K, body: TenantSettingsMap[K]) =>
    request<TenantSettingsMap[K]>(`/api/settings/tenant/${key}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  getMySetting: <K extends keyof MySettingsMap>(key: K) =>
    request<MySettingsMap[K]>(`/api/settings/me/${key}`),

  putMySetting: <K extends keyof MySettingsMap>(key: K, body: MySettingsMap[K]) =>
    request<MySettingsMap[K]>(`/api/settings/me/${key}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  testWebhook: (url?: string) =>
    request<WebhookTestResult>('/api/settings/webhook/test', {
      method: 'POST',
      body: JSON.stringify(url ? { url } : {}),
    }),
};
