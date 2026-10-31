/**
 * Pricing administration APIs
 */

import { request } from './core';
import type { PricingConfig } from './types';

export const pricingAdminApi = {
  getConfig: () => request<PricingConfig>('/api/pricing/config'),

  updateConfig: (data: Partial<PricingConfig>) =>
    request<PricingConfig>('/api/pricing/config', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  /** List active country rate overrides (all or filtered) */
  listCountryOverrides: (params?: { search?: string; include_inactive?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.include_inactive) q.set('include_inactive', 'true');
    const qs = q.toString();
    return request<any[]>(`/api/pricing/config${qs ? `?${qs}` : ''}`).then(
      // The config endpoint nests country_overrides; extract them
      (data: any) => (data?.country_overrides ?? []) as any[]
    );
  },

  createOverride: (data: {
    country_name: string;
    per_kg_rate: number;
    documents_base_rate?: number;
    estimated_days?: string;
    is_active?: boolean;
  }) =>
    request<any>('/api/pricing/rate-override', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateOverride: (data: {
    country_name: string;
    per_kg_rate: number;
    documents_base_rate?: number;
    estimated_days?: string;
    is_active?: boolean;
  }) =>
    request<any>('/api/pricing/rate-override', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteOverride: (id: number) =>
    request<any>(`/api/pricing/rate-override/${id}`, {
      method: 'DELETE',
    }),

  /** List customer pricing rules for a specific user */
  listCustomerPricingRules: (userId: number) =>
    request<any[]>(`/api/admin/users/${userId}/pricing-rules`),

  createCustomerPricingRule: (userId: number, data: any) =>
    request<any>(`/api/admin/users/${userId}/pricing-rules`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCustomerPricingRule: (userId: number, ruleId: number, data: any) =>
    request<any>(`/api/admin/users/${userId}/pricing-rules/${ruleId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteCustomerPricingRule: (userId: number, ruleId: number) =>
    request<{ deleted: boolean }>(`/api/admin/users/${userId}/pricing-rules/${ruleId}`, {
      method: 'DELETE',
    }),

  refreshCache: () =>
    request<{ message: string; tenant_id?: number }>('/api/pricing/refresh-cache', {
      method: 'POST',
    }),
};

