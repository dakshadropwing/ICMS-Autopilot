/**
 * Pricing calculation APIs
 */

import { request } from './core';
import type { PricingRequest, PricingResponse } from './types';

export const pricingApi = {
  calculate: (data: PricingRequest) =>
    request<PricingResponse>('/api/pricing/calculate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
