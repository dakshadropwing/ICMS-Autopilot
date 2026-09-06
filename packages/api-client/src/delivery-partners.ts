/**
 * Delivery-partner rate-card administration: vendor config, manual zone/slab
 * entry, and rule-based rate-sheet import.
 */

import { request } from './core';

/** Builds a query string, dropping undefined/null values instead of
 * stringifying them as the literal "undefined" (URLSearchParams' default
 * behaviour, which otherwise sends e.g. `?q=undefined` to the server). */
function toQueryString(params: Record<string, unknown>): string {
  const usable: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) usable[key] = String(value);
  }
  return new URLSearchParams(usable).toString();
}

export interface DeliveryPartner {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
  pricing_mode: 'RATE_CARD' | 'DERIVED';
  derived_multiplier: number;
  derived_reference: string;
  fuel_percentage: number;
  gst_percentage: number | null;
  awb_fee: number;
  covid_surcharge: number;
  margin_percentage: number | null;
  margin_flat_inr: number | null;
  margin_per_kg_inr: number | null;
  estimated_days: string;
  default_service: string | null;
  zone_count: number;
  slab_count: number;
}

export interface PartnerZone {
  id: number;
  partner_code: string;
  match_type: 'COUNTRY' | 'POSTCODE_PREFIX' | 'POSTCODE_RANGE';
  match_value: string;
  country: string | null;
  zone: string;
  service: string | null;
  source: string | null;
  is_active: boolean;
}

/** DOC/PARCEL feed the live quote engine's document-vs-parcel split; the
 * finer categories are for rate cards that price differently by item type
 * and are matched by the importer/admin form but not yet split further by
 * the pricing engine itself. */
export type PartnerRateCategory = 'DOC' | 'PARCEL' | 'ELECTRONICS' | 'CLOTHING' | 'OTHER';

export interface PartnerRateSlab {
  id: number;
  partner_code: string;
  service: string;
  category: PartnerRateCategory;
  zone: string;
  from_weight_kg: number;
  upto_weight_kg: number;
  rate: number;
  rate_basis: 'FLAT' | 'PER_KG' | 'INCREMENTAL_PER_KG';
  source: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean;
}

export interface ImportResult {
  dry_run: boolean;
  zones_found?: number;
  slabs_found?: number;
  zones_imported?: number;
  slabs_imported?: number;
  warnings: string[];
  sample_zones?: Partial<PartnerZone>[];
  sample_slabs?: Partial<PartnerRateSlab>[];
}

export interface CourierBreakdown {
  courier_name: string;
  service_name: string;
  vendor_cost: number;
  fuel_surcharge: number;
  other_surcharges: number;
  gst: number;
  margin_amount: number;
  margin_percentage: number;
  pickup_executive_payout: number;
  customer_total: number;
  requires_ceo_approval: boolean;
  margin_health_badge: string;
}

export const deliveryPartnersApi = {
  list: () => request<DeliveryPartner[]>('/api/partners'),

  create: (code: string, name: string, pricing_mode: 'RATE_CARD' | 'DERIVED' = 'RATE_CARD') =>
    request<DeliveryPartner>(
      `/api/partners/${code}?${new URLSearchParams({ name, pricing_mode }).toString()}`,
      { method: 'POST' }
    ),

  update: (code: string, data: Partial<DeliveryPartner>) =>
    request<DeliveryPartner>(`/api/partners/${code}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  listZones: (code: string, params: { q?: string; limit?: number; offset?: number } = {}) =>
    request<{ total: number; rows: PartnerZone[] }>(
      `/api/partners/${code}/zones?${toQueryString(params)}`
    ),

  createZone: (code: string, data: Partial<PartnerZone>) =>
    request<PartnerZone>(`/api/partners/${code}/zones`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteZone: (zoneId: number) =>
    request<{ deleted: boolean }>(`/api/partners/zones/${zoneId}`, { method: 'DELETE' }),

  listSlabs: (code: string, params: { zone?: string; limit?: number; offset?: number } = {}) =>
    request<{ total: number; rows: PartnerRateSlab[] }>(
      `/api/partners/${code}/slabs?${toQueryString(params)}`
    ),

  createSlab: (code: string, data: Partial<PartnerRateSlab>) =>
    request<PartnerRateSlab>(`/api/partners/${code}/slabs`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteSlab: (slabId: number) =>
    request<{ deleted: boolean }>(`/api/partners/slabs/${slabId}`, { method: 'DELETE' }),

  importRateCard: (code: string, file: File, dryRun: boolean) => {
    const form = new FormData();
    form.append('file', file);
    form.append('dry_run', String(dryRun));
    return request<ImportResult>(`/api/partners/${code}/import`, {
      method: 'POST',
      body: form,
    });
  },

  calculateBreakdown: (payload: Record<string, any>) =>
    request<{ quote: any; breakdown: CourierBreakdown[] }>('/api/pricing/calculate/breakdown', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
