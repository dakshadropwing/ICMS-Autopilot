/**
 * Delivery-partner rate-card administration: vendor config, manual zone/slab
 * entry, and rule-based rate-sheet import.
 */

import { request } from './core';
import type { ZoneResolutionResult, ZonePreviewRow } from './types';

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
  emergency_surcharge?: number;
  percentage_surcharge: number | null;
  per_kg_surcharge: number | null;
  margin_percentage: number | null;
  margin_flat_inr: number | null;
  margin_per_kg_inr: number | null;
  min_chargeable_weight_kg: number | null;
  min_cost: number | null;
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
  base_rate?: number | null;
  base_weight_kg?: number | null;
  increment_step_kg?: number | null;
  min_charge?: number | null;
  min_weight_kg?: number | null;
  source: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean;
}

export interface PartnerZoneRule {
  id: number;
  partner_code: string;
  zone: string;
  percentage_surcharge: number | null;
  per_kg_surcharge: number | null;
  min_cost: number | null;
  margin_percentage: number | null;
  margin_flat_inr: number | null;
  margin_per_kg_inr: number | null;
}

export interface ImportResult {
  dry_run: boolean;
  zones_found?: number;
  slabs_found?: number;
  zones_imported?: number;
  slabs_imported?: number;
  warnings: string[];
  preview_rows?: ZonePreviewRow[];
  sample_zones?: Partial<PartnerZone>[];
  sample_slabs?: Partial<PartnerRateSlab>[];
}

/** One rate-card field a column can be mapped to. `null` means "not present
 * in this file" — a valid, explicit choice, not a missing value. */
export type RateCardFieldMapping = Record<string, number | null>;

export interface RateCardTableSuggestion {
  table_index: number;
  header_row_index: number;
  suggested_mapping: RateCardFieldMapping;
  confidence: number;
  row_count: number;
  /** First ~10 raw rows of this table, for rendering a mapping-confirmation preview. */
  sample_rows: string[][];
}

export interface RateCardImportPreview {
  import_token: string;
  filename: string;
  tables: RateCardTableSuggestion[];
}

export interface RateCardImportCommitPayload {
  import_token: string;
  table_index: number;
  header_row_index: number;
  column_mapping: RateCardFieldMapping;
  dry_run: boolean;
}

export interface CourierBreakdown {
  courier_name: string;
  carrier_code?: string;
  service_name: string;
  zone?: string;
  zone_match_type?: string;
  zone_match_value?: string;
  zone_country?: string;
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

  delete: (code: string) =>
    request<{ success: boolean; message: string }>(`/api/partners/${code}`, {
      method: 'DELETE',
    }),

  seedFromDoc: () =>
    request<{ success: boolean; message: string; partners: any[] }>('/api/partners/seed-from-doc', {
      method: 'POST',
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

  updateZone: (zoneId: number, data: Partial<PartnerZone>) =>
    request<PartnerZone>(`/api/partners/zones/${zoneId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteZone: (zoneId: number) =>
    request<{ deleted: boolean }>(`/api/partners/zones/${zoneId}`, { method: 'DELETE' }),

  listZoneRules: (code: string) =>
    request<PartnerZoneRule[]>(`/api/partners/${code}/zone-rules`),

  createZoneRule: (code: string, data: Partial<PartnerZoneRule>) =>
    request<PartnerZoneRule>(`/api/partners/${code}/zone-rules`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateZoneRule: (ruleId: number, data: Partial<PartnerZoneRule>) =>
    request<PartnerZoneRule>(`/api/partners/zone-rules/${ruleId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteZoneRule: (ruleId: number) =>
    request<{ deleted: boolean }>(`/api/partners/zone-rules/${ruleId}`, { method: 'DELETE' }),

  listSlabs: (code: string, params: { zone?: string; limit?: number; offset?: number } = {}) =>
    request<{ total: number; rows: PartnerRateSlab[] }>(
      `/api/partners/${code}/slabs?${toQueryString(params)}`
    ),

  createSlab: (code: string, data: Partial<PartnerRateSlab>) =>
    request<PartnerRateSlab>(`/api/partners/${code}/slabs`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateSlab: (arg1: string | number, arg2: number | Partial<PartnerRateSlab>, arg3?: Partial<PartnerRateSlab>) => {
    if (typeof arg1 === 'string' && typeof arg2 === 'number') {
      return request<PartnerRateSlab>(`/api/partners/${arg1}/slabs/${arg2}`, {
        method: 'PUT',
        body: JSON.stringify(arg3 || {}),
      });
    }
    const slabId = arg1 as number;
    const data = arg2 as Partial<PartnerRateSlab>;
    return request<PartnerRateSlab>(`/api/partners/slabs/${slabId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  deleteSlab: (slabId: number) =>
    request<{ deleted: boolean }>(`/api/partners/slabs/${slabId}`, { method: 'DELETE' }),

  /** Step 1: upload a vendor's rate card (any layout — Excel/CSV/PDF/image)
   * and get back every table AWS Textract found, each with a suggested
   * column mapping to confirm/override before committing. */
  previewRateCardImport: (code: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<RateCardImportPreview>(`/api/partners/${code}/import/preview`, {
      method: 'POST',
      body: form,
    });
  },

  /** Step 2: apply a confirmed column mapping against the grids cached by
   * `previewRateCardImport` and run the usual stage/verify/commit pipeline. */
  commitRateCardImport: (code: string, payload: RateCardImportCommitPayload) =>
    request<ImportResult>(`/api/partners/${code}/import/commit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  calculateBreakdown: (payload: Record<string, any>) =>
    request<{ quote: any; breakdown: CourierBreakdown[] }>('/api/pricing/calculate/breakdown', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resolveZone: (
    arg1: string | { code?: string; country: string; postal_code?: string; service?: string },
    country?: string,
    postal_code?: string,
    service?: string
  ) => {
    let params: { code?: string; country: string; postal_code?: string; service?: string };
    if (typeof arg1 === 'string') {
      params = {
        code: arg1,
        country: country || '',
        postal_code,
        service,
      };
    } else {
      params = arg1;
    }
    const code = (params.code || 'DHL').toUpperCase();
    const qs = toQueryString({
      country: params.country,
      postal_code: params.postal_code,
      service: params.service,
    });
    return request<ZoneResolutionResult>(`/api/partners/${code}/resolve-zone${qs ? `?${qs}` : ''}`);
  },

  // ── Legacy Lane Rate Management ──────────────────────────────────────────

  listLanes: (params?: { q?: string; limit?: number; offset?: number }) => {
    const qs = params ? toQueryString(params as Record<string, unknown>) : '';
    return request<{ total: number; rows: DestinationLaneRow[] }>(`/api/partners/lanes${qs ? `?${qs}` : ''}`);
  },

  createLane: (data: {
    code: string; name: string; carrier?: string;
    service_name?: string; transit_days?: string;
    default_zone?: string; is_active?: boolean;
  }) =>
    request<DestinationLaneRow>('/api/partners/lanes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateLane: (laneId: number, data: Partial<DestinationLaneRow>) =>
    request<DestinationLaneRow>(`/api/partners/lanes/${laneId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteLane: (laneId: number) =>
    request<{ deleted: boolean }>(`/api/partners/lanes/${laneId}`, { method: 'DELETE' }),

  listLaneCountries: (laneCode: string) =>
    request<LaneCountryRow[]>(`/api/partners/lanes/${laneCode}/countries`),

  createLaneCountry: (laneCode: string, country_name: string) =>
    request<LaneCountryRow>(`/api/partners/lanes/${laneCode}/countries`, {
      method: 'POST',
      body: JSON.stringify({ country_name, lane_code: laneCode }),
    }),

  deleteLaneCountry: (countryId: number) =>
    request<{ deleted: boolean }>(`/api/partners/lanes/countries/${countryId}`, { method: 'DELETE' }),

  listLaneSlabs: (laneCode: string) =>
    request<LaneRateRow[]>(`/api/partners/lanes/${laneCode}/slabs`),

  createLaneSlab: (laneCode: string, data: { zone?: string; upto_weight_kg: number; rate_per_kg: number; source?: string }) =>
    request<LaneRateRow>(`/api/partners/lanes/${laneCode}/slabs`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateLaneSlab: (slabId: number, data: Partial<LaneRateRow>) =>
    request<LaneRateRow>(`/api/partners/lanes/slabs/${slabId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteLaneSlab: (slabId: number) =>
    request<{ deleted: boolean }>(`/api/partners/lanes/slabs/${slabId}`, { method: 'DELETE' }),
};

export interface DestinationLaneRow {
  id: number;
  code: string;
  name: string;
  carrier: string | null;
  service_name: string | null;
  transit_days: string | null;
  default_zone: string | null;
  is_active: boolean;
  country_count: number;
  slab_count: number;
}

export interface LaneCountryRow {
  id: number;
  country_name: string;
  lane_code: string;
}

export interface LaneRateRow {
  id: number;
  lane_code: string;
  zone: string;
  upto_weight_kg: number;
  rate_per_kg: number;
  source: string | null;
  is_active: boolean;
}

