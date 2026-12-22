/**
 * Pricing Console Prompt 5 API Client
 * Mounted under `/api/pricing/console/...`
 */
import { request, getApiBaseUrl, withCookieAuth } from './core';

export interface PricingRateRecordItem {
  id: number;
  tenant_id: number;
  carrier_code: string;
  carrier_name: string;
  rate_type: string;
  service_type: string;
  transport_mode: string;
  origin: string | null;
  destination: string;
  zone: string | null;
  charge_basis: string;
  weight_from_kg: number | null;
  weight_to_kg: number | null;
  volume_from_cbm: number | null;
  volume_to_cbm: number | null;
  distance_from_km: number | null;
  distance_to_km: number | null;
  base_rate: number;
  per_unit_rate: number;
  min_charge: number;
  fuel_surcharge_pct: number;
  pickup_charge: number;
  delivery_charge: number;
  handling_charge: number;
  additional_charges: number;
  tax_pct: number | null;
  transit_days: string | null;
  currency: string;
  customer_id: number | null;
  contract_ref: string | null;
  effective_from: string | null;
  effective_to: string | null;
  status: string;
  approval_status: string;
  unusual_change_pct: number | null;
  rate_sheet_version_id: number | null;
  rate_sheet_version: string | null;
  source: string | null;
  notes: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ConsoleCalculatorOption {
  rate_record_id: number | null;
  carrier_code: string;
  carrier_name: string;
  service_name: string;
  transport_mode: string;
  zone: string | null;
  transit_time: string | null;
  rate_source: string;
  rate_sheet_version: string | null;
  valid_until: string | null;
  contract_ref: string | null;
  base_rate: number;
  transportation_charge: number;
  fuel_surcharge: number;
  pickup_charge: number;
  delivery_charge: number;
  handling_charge: number;
  additional_charges: number;
  tax: number;
  tax_pct: number;
  final_amount: number;
  currency: string;
  vendor_wholesale_cost?: number | null;
  margin_pct?: number | null;
}

export interface ConsoleCalculatorResponse {
  status: 'ok' | 'no_valid_rate';
  origin: string | null;
  destination: string;
  actual_weight_kg: number;
  volumetric_weight_kg: number;
  volume_cbm: number;
  chargeable_weight_kg: number;
  chargeable_weight_rule: string;
  volumetric_divisor: number;
  currency: string;
  options: ConsoleCalculatorOption[];
  missing_rates: string[];
}

export interface RateSheetPreviewResponse {
  import_token: string;
  carrier_code: string;
  filename: string;
  file_format: string;
  total_data_rows: number;
  headers: string[];
  suggested_mapping: Record<string, number | null>;
  sample_rows: string[][];
  has_existing_active_sheet: boolean;
  existing_active_version: string | null;
}

export interface RateSheetVersionItem {
  id: number;
  tenant_id: number;
  carrier_code: string;
  carrier_name: string;
  version_number: string;
  original_filename: string;
  file_format: string;
  file_reference: string | null;
  total_rows: number;
  valid_rows: number;
  duplicate_rows: number;
  invalid_rows: number;
  unusual_change_rows: number;
  import_status: string;
  is_active_sheet: boolean;
  requires_approval: boolean;
  approval_reason: string | null;
  currency: string;
  effective_from: string | null;
  effective_to: string | null;
  imported_at: string | null;
  has_error_report: boolean;
}

export interface RateSheetCommitResult {
  dry_run: boolean;
  version?: RateSheetVersionItem;
  carrier_code?: string;
  filename?: string;
  total_rows: number;
  valid_rows: number;
  duplicate_rows: number;
  invalid_rows: number;
  unusual_change_rows: number;
  import_status?: string;
  requires_approval?: boolean;
  preview_rows: Array<{
    row_number: number;
    status: string;
    destination: string;
    zone: string | null;
    service_type?: string;
    base_rate: number | null;
    per_unit_rate: number;
    currency?: string;
    delta_pct?: number | null;
    detail: string;
  }>;
  error_rows: Array<{ row_number: number; destination: string; zone: string | null; error: string }>;
}

export interface PricingAutomationPolicy {
  id?: number;
  expiry_reminder_days: number;
  renewal_alert_days: number;
  unusual_change_threshold_pct: number;
  require_approval_for_new_rates: boolean;
  require_approval_for_rate_overwrite: boolean;
  auto_expire_elapsed_rates: boolean;
  block_duplicate_imports: boolean;
  default_chargeable_weight_rule: string;
}

export interface PricingAutomationAlertItem {
  id: number;
  alert_type: string;
  severity: string;
  carrier_code: string | null;
  rate_record_id: number | null;
  rate_sheet_version_id: number | null;
  title: string;
  message: string;
  is_resolved: boolean;
  created_at: string | null;
}

export interface PricingConsoleOverview {
  total_rates: number;
  active_rates: number;
  pending_approval_rates: number;
  expired_rates: number;
  rate_sheet_versions: number;
  pending_sheet_approvals: number;
  unresolved_alerts: number;
  policy: PricingAutomationPolicy;
}

function qs(params: Record<string, unknown>): string {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') clean[k] = String(v);
  }
  const s = new URLSearchParams(clean).toString();
  return s ? `?${s}` : '';
}

export const pricingConsoleApi = {
  getOverview: () => request<PricingConsoleOverview>('/api/pricing/console/overview'),

  listRates: (params: Record<string, unknown> = {}) =>
    request<{ total: number; rows: PricingRateRecordItem[] }>(`/api/pricing/console/rates${qs(params)}`),

  createRate: (payload: Partial<PricingRateRecordItem>) =>
    request<PricingRateRecordItem>('/api/pricing/console/rates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRate: (rateId: number, payload: Partial<PricingRateRecordItem>) =>
    request<PricingRateRecordItem>(`/api/pricing/console/rates/${rateId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  decideRate: (rateId: number, action: 'approve' | 'reject', reason?: string) =>
    request<PricingRateRecordItem>(`/api/pricing/console/rates/${rateId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    }),

  deleteRate: (rateId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/pricing/console/rates/${rateId}`, {
      method: 'DELETE',
    }),

  calculate: (payload: Record<string, unknown>) =>
    request<ConsoleCalculatorResponse>('/api/pricing/console/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewRateSheet: (carrierCode: string, file: File) => {
    const form = new FormData();
    form.append('carrier_code', carrierCode);
    form.append('file', file);
    return request<RateSheetPreviewResponse>('/api/pricing/console/rate-sheets/preview', {
      method: 'POST',
      body: form,
    });
  },

  commitRateSheet: (payload: Record<string, unknown>) =>
    request<RateSheetCommitResult>('/api/pricing/console/rate-sheets/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listRateSheets: (carrierCode?: string) =>
    request<RateSheetVersionItem[]>(`/api/pricing/console/rate-sheets${qs({ carrier_code: carrierCode })}`),

  decideRateSheet: (versionId: number, action: 'approve' | 'reject', reason?: string) =>
    request<RateSheetVersionItem>(`/api/pricing/console/rate-sheets/${versionId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    }),

  downloadErrorReport: async (versionId: number): Promise<string> => {
    const init = await withCookieAuth({ method: 'GET' });
    const res = await fetch(`${getApiBaseUrl()}/api/pricing/console/rate-sheets/${versionId}/error-report`, init);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },

  getAutomationPolicy: () => request<PricingAutomationPolicy>('/api/pricing/console/automation/policy'),

  updateAutomationPolicy: (payload: Partial<PricingAutomationPolicy>) =>
    request<PricingAutomationPolicy>('/api/pricing/console/automation/policy', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  runAutomationScan: () =>
    request<{ expired_rates_marked: number; alerts_created: number; scanned_at: string }>(
      '/api/pricing/console/automation/scan',
      { method: 'POST' }
    ),

  listAlerts: (includeResolved = false) =>
    request<PricingAutomationAlertItem[]>(
      `/api/pricing/console/automation/alerts${qs({ include_resolved: includeResolved })}`
    ),

  resolveAlert: (alertId: number) =>
    request<{ id: number; is_resolved: boolean }>(
      `/api/pricing/console/automation/alerts/${alertId}/resolve`,
      { method: 'POST' }
    ),

  getAuditTrail: (limit = 50) =>
    request<any[]>(`/api/pricing/console/audit-trail${qs({ limit })}`),
};
