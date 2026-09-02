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
};
