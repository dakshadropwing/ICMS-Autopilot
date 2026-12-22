import { getApiBaseUrl, getTenantId, getTenantSlug, request, withCookieAuth } from './core';

export interface InvoiceWidget {
  id: number;
  booking_number: string;
  invoice_number: string;
  customer_name: string;
  amount: number;
  status: string;
  created_at: string;
}

export interface PaymentWidget {
  id: number;
  transaction_ref: string;
  amount: number;
  customer_name: string | null;
  collected_at: string;
  is_reconciled: boolean;
}

export interface PartnerAlert {
  code: string;
  name: string;
  issue: string;
}

export interface FinanceAlert {
  severity: 'high' | 'medium' | 'low' | string;
  category: string;
  title: string;
  detail: string;
  target_route: string;
}

export interface FinanceTimelineItem {
  timestamp: string;
  type: string;
  title: string;
  description: string;
  actor: string;
}

export interface FinanceDashboardFilters {
  from_date?: string;
  to_date?: string;
  payment_status?: string;
  vendor_code?: string;
  customer_id?: number;
  category?: string;
}

export interface FinanceBudgetRow {
  id: number;
  category: string;
  fiscal_period: string;
  allocated_amount: number;
  spent_amount: number;
  committed_amount: number;
  available_amount: number;
  warning_threshold_pct: number;
  status: string;
  notes?: string | null;
}

export interface FinanceDashboard {
  total_revenue: number;
  pending_receivables: number;
  gross_margin_percentage: number;
  carrier_cost_accrued: number;
  recent_invoices: InvoiceWidget[];
  recent_payments: PaymentWidget[];
  alerts: PartnerAlert[];
  total_revenue_received: number;
  total_payments_received: number;
  total_pending_receivables: number;
  total_overdue_payments: number;
  total_vendor_liabilities: number;
  total_paid_vendor_bills: number;
  outstanding_vendor_bills: number;
  total_approved_proforma_invoices: number;
  approved_proforma_value_inr: number;
  total_wallet_balances: number;
  allocated_budget: number;
  available_budget: number;
  accrued_staff_incentives: number;
  monthly_payment_collection_trend: Array<{ month: string; incoming_inr: number; outgoing_inr: number }>;
  paid_vs_unpaid_distribution: Array<{ status: string; count: number; amount_inr: number }>;
  receivables_ageing: Array<{ bucket: string; count: number; amount_inr: number }>;
  vendor_payment_trend: Array<{ month: string; billed_inr: number; paid_inr: number }>;
  revenue_vs_expenses: Array<{ month: string; revenue_inr: number; vendor_expense_inr: number; incentive_expense_inr?: number }>;
  outstanding_vendor_liabilities_by_vendor: Array<{
    vendor_code: string;
    vendor_name: string;
    total_billed_inr: number;
    balance_inr: number;
  }>;
  budget_utilisation: Array<{
    id: number;
    category: string;
    fiscal_period: string;
    allocated_amount: number;
    spent_amount: number;
    committed_amount: number;
    remaining_amount: number;
    utilisation_pct: number;
    warning_threshold_pct: number;
    status: string;
  }>;
  financial_activity_timeline: FinanceTimelineItem[];
  finance_alerts: FinanceAlert[];
}

export interface VendorRateComparisonRow {
  country: string;
  postal_code: string | null;
  weight_kg: number;
  chargeable_weight_kg: number;
  category: string;
  is_remote_area: boolean;
  partner_code: string;
  courier_name: string;
  service_name: string;
  estimated_days: string | null;
  pricing_mode: string;
  rate_card_source: string;
  vendor_rate_card_available: boolean;
  zone: string | null;
  rate_basis: string | null;
  engine_base_rate_inr: number;
  engine_fuel_surcharge_inr: number;
  engine_other_surcharges_inr: number;
  engine_taxable_cost_inr: number;
  vendor_card_base_cost_inr: number | null;
  vendor_card_fuel_inr: number | null;
  vendor_card_surcharges_inr: number | null;
  vendor_card_landed_cost_inr: number | null;
  effective_vendor_cost_inr: number;
  customer_gross_rate_inr: number;
  discount_percentage: number;
  discount_amount_inr: number;
  customer_gst_inr: number;
  customer_subtotal_ex_gst_inr: number;
  customer_total_incl_gst_inr: number;
  engine_margin_amount_inr: number;
  engine_margin_pct: number;
  pickup_payout_inr: number;
  net_profit_vs_effective_cost_inr: number;
  net_contribution_after_pickup_inr: number;
  net_margin_pct: number;
  max_safe_discount_pct: number;
  margin_health_badge: string;
  requires_ceo_approval: boolean;
  winner_tags: string[];
}

export interface VendorWeightMatrixGroup {
  country: string;
  weight_kg: number;
  category: string;
  cheapest_vendor_cost_partner: string | null;
  highest_profit_partner: string | null;
  highest_margin_pct_partner: string | null;
  cheapest_customer_price_partner: string | null;
  profit_spread_inr: number;
  rows: VendorRateComparisonRow[];
}

export interface RealizedVendorPnlRow {
  vendor_code: string;
  vendor_name: string;
  shipment_count: number;
  delivered_count: number;
  rto_count: number;
  total_customer_revenue_incl_gst_inr: number;
  total_customer_revenue_ex_gst_inr: number;
  total_gst_inr: number;
  estimated_vendor_cost_inr: number;
  actual_vendor_billed_inr: number;
  actual_vendor_paid_inr: number;
  vendor_bill_balance_inr: number;
  vendor_bill_count: number;
  bill_variance_inr: number;
  reweight_leakage_count: number;
  uncollected_balance_due_inr: number;
  realized_gross_profit_inr: number;
  realized_margin_pct: number;
  per_awb_reconciliation_available: boolean;
}

export interface VendorConfigDiagnostic {
  partner_code: string;
  severity: 'warning' | 'info' | string;
  code: string;
  message: string;
}

export interface VendorProfitSummaryKPIs {
  simulated_lanes_count: number;
  simulated_options_count: number;
  best_profit_partner: string | null;
  best_profit_inr: number;
  highest_margin_partner: string | null;
  highest_margin_pct: number;
  lowest_cost_partner: string | null;
  lowest_vendor_cost_inr: number;
  red_margin_risk_count: number;
  realized_shipments_count: number;
  realized_revenue_incl_gst_inr: number;
  realized_estimated_cost_inr: number;
  realized_gross_profit_inr: number;
  realized_vendor_billed_inr: number;
  total_uncollected_reweight_due_inr: number;
}

export interface VendorProfitFiltersApplied {
  countries: string[];
  postal_code: string | null;
  weights_kg: number[];
  category: string;
  discount_percentage: number;
  period_days: number;
  period_start: string;
  period_end: string;
  partner_codes: string[] | null;
}

export interface VendorProfitAnalysis {
  filters_applied: VendorProfitFiltersApplied;
  summary_kpis: VendorProfitSummaryKPIs;
  matrix_groups: VendorWeightMatrixGroup[];
  rows: VendorRateComparisonRow[];
  realized_pnl: RealizedVendorPnlRow[];
  diagnostics: VendorConfigDiagnostic[];
  recommendations: string[];
  has_shipments: boolean;
  has_vendor_bills: boolean;
  per_awb_reconciliation_available: boolean;
  generated_at: string;
}

export interface VendorProfitAnalysisParams {
  countries?: string[];
  postal_code?: string;
  weights_kg?: number[];
  category?: 'DOC' | 'PARCEL';
  discount_percentage?: number;
  period_days?: number;
  partner_codes?: string[];
}

function buildVendorProfitQuery(params: VendorProfitAnalysisParams = {}): string {
  const sp = new URLSearchParams();
  if (params.countries?.length) {
    for (const c of params.countries) sp.append('countries', c);
  }
  if (params.postal_code?.trim()) {
    sp.set('postal_code', params.postal_code.trim());
  }
  if (params.weights_kg?.length) {
    for (const w of params.weights_kg) sp.append('weights_kg', String(w));
  }
  if (params.category) sp.set('category', params.category);
  if (params.discount_percentage !== undefined) {
    sp.set('discount_percentage', String(params.discount_percentage));
  }
  if (params.period_days !== undefined) {
    sp.set('period_days', String(params.period_days));
  }
  if (params.partner_codes?.length) {
    for (const code of params.partner_codes) sp.append('partner_codes', code);
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export interface DeliveryPrediction {
  predicted_p50_days: number | null;
  predicted_p90_days: number | null;
  prior_estimated_days_text: string | null;
  sla_on_time_rate_pct: number | null;
  sample_size: number;
  lane_sample_size: number;
  fallback_scope: string;
  confidence_level: string;
}

export interface VendorRiskBreakdown {
  rto_rate_pct: number | null;
  ndr_rate_pct: number | null;
  reweight_frequency_pct: number | null;
  avg_uncollected_reweight_inr: number;
  expected_rto_loss_inr: number;
  expected_reweight_exposure_inr: number;
  total_risk_penalty_inr: number;
  risk_data_status: string;
}

export interface ProfitDecisionCandidate {
  partner_code: string;
  courier_name: string;
  service_name: string;
  rate_card_source: string;
  vendor_rate_card_available: boolean;
  zone: string | null;
  vendor_cost_inr: number;
  customer_subtotal_ex_gst_inr: number;
  customer_gst_inr: number;
  customer_total_incl_gst_inr: number;
  pickup_payout_inr: number;
  raw_net_profit_inr: number;
  raw_net_margin_pct: number;
  max_safe_discount_pct: number;
  margin_health_badge: string;
  requires_ceo_approval: boolean;
  delivery_prediction: DeliveryPrediction;
  risk_breakdown: VendorRiskBreakdown;
  expected_net_profit_inr: number;
  expected_net_margin_pct: number;
  decision_tags: string[];
}

export interface WeightSensitivityPoint {
  weight_kg: number;
  best_partner_code: string | null;
  best_courier_name: string | null;
  best_expected_profit_inr: number;
  runner_up_partner_code: string | null;
  profit_delta_inr: number;
  switches_winner_from_target: boolean;
}

export interface ProfitActionRecommendation {
  rank: number;
  lever_code: string;
  title: string;
  target_entity: string;
  current_value: string;
  recommended_value: string;
  projected_unit_lift_inr: number;
  projected_monthly_lift_inr: number | null;
  evidence_count: number;
  rationale: string;
}

export interface ProfitDecisionCall {
  recommended_partner_code: string | null;
  recommended_courier_name: string | null;
  recommended_service_name: string | null;
  predicted_delivery_summary: string;
  confidence_level: string;
  expected_net_profit_inr: number;
  expected_net_margin_pct: number;
  profit_delta_vs_second_best_inr: number;
  fastest_high_confidence_partner: string | null;
  pareto_tradeoff_note: string | null;
}

export interface ProfitDecisionFiltersApplied {
  origin_country: string;
  origin_country_code?: string | null;
  origin_postal_code?: string | null;
  country: string;
  destination_country_code?: string | null;
  postal_code: string | null;
  weight_kg: number;
  category: string;
  discount_percentage: number;
  period_days: number;
  period_start: string;
  period_end: string;
  partner_codes: string[] | null;
  route_supported?: boolean;
  route_message?: string | null;
  decision_cache_key?: string | null;
}

export interface ProfitDecisionOut {
  filters_applied: ProfitDecisionFiltersApplied;
  decision_call: ProfitDecisionCall;
  candidates: ProfitDecisionCandidate[];
  weight_sensitivity: WeightSensitivityPoint[];
  action_plan: ProfitActionRecommendation[];
  diagnostics: VendorConfigDiagnostic[];
  data_gaps: string[];
  per_awb_reconciliation_available: boolean;
  sla_data_available: boolean;
  read_only_guaranteed: boolean;
  generated_at: string;
}

export interface ProfitDecisionParams {
  origin_country?: string;
  origin_postal_code?: string;
  destination_country?: string;
  country?: string;
  postal_code?: string;
  weight_kg?: number;
  category?: 'DOC' | 'PARCEL';
  discount_percentage?: number;
  period_days?: number;
  partner_codes?: string[];
}

export interface ProfitDecisionMessageIn {
  message: string;
  origin_country?: string;
  origin_postal_code?: string;
  country?: string;
  postal_code?: string;
  weight_kg?: number;
  category?: 'DOC' | 'PARCEL';
  discount_percentage?: number;
  period_days?: number;
}

export interface ProfitDecisionMessageOut {
  reply: string;
  decision: ProfitDecisionOut;
}

function buildProfitDecisionQuery(params: ProfitDecisionParams = {}): string {
  const sp = new URLSearchParams();
  if (params.origin_country?.trim()) sp.set('origin_country', params.origin_country.trim());
  if (params.origin_postal_code?.trim()) sp.set('origin_postal_code', params.origin_postal_code.trim());
  const dest = params.destination_country?.trim() || params.country?.trim();
  if (dest) sp.set('country', dest);
  if (params.postal_code?.trim()) sp.set('postal_code', params.postal_code.trim());
  if (params.weight_kg !== undefined) sp.set('weight_kg', String(params.weight_kg));
  if (params.category) sp.set('category', params.category);
  if (params.discount_percentage !== undefined) {
    sp.set('discount_percentage', String(params.discount_percentage));
  }
  if (params.period_days !== undefined) sp.set('period_days', String(params.period_days));
  if (params.partner_codes?.length) {
    for (const code of params.partner_codes) sp.append('partner_codes', code);
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

function buildDashboardQuery(filters: FinanceDashboardFilters = {}): string {
  const sp = new URLSearchParams();
  if (filters.from_date) sp.set('from_date', filters.from_date);
  if (filters.to_date) sp.set('to_date', filters.to_date);
  if (filters.payment_status && filters.payment_status !== 'all') sp.set('payment_status', filters.payment_status);
  if (filters.vendor_code && filters.vendor_code !== 'ALL') sp.set('vendor_code', filters.vendor_code);
  if (filters.customer_id !== undefined) sp.set('customer_id', String(filters.customer_id));
  if (filters.category && filters.category !== 'all') sp.set('category', filters.category);
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const financeApi = {
  getDashboard: (filters: FinanceDashboardFilters = {}) =>
    request<FinanceDashboard>(`/api/finance/dashboard${buildDashboardQuery(filters)}`),
  getBudgets: (fiscal_period?: string) =>
    request<FinanceBudgetRow[]>(
      `/api/finance/budgets${fiscal_period ? `?fiscal_period=${encodeURIComponent(fiscal_period)}` : ''}`,
    ),
  upsertBudget: (payload: {
    category: string;
    fiscal_period: string;
    allocated_amount: number;
    warning_threshold_pct?: number;
    notes?: string;
  }) =>
    request<{ id: number; category: string; fiscal_period: string; allocated_amount: number; status: string }>(
      '/api/finance/budgets',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  getVendorProfitAnalysis: (params: VendorProfitAnalysisParams = {}) =>
    request<VendorProfitAnalysis>(
      `/api/finance/vendor-profit-analysis${buildVendorProfitQuery(params)}`,
    ),
  getProfitDecisions: (params: ProfitDecisionParams = {}) =>
    request<ProfitDecisionOut>(
      `/api/finance/profit-decisions${buildProfitDecisionQuery(params)}`,
    ),
  askProfitDecisionAgent: (payload: ProfitDecisionMessageIn) =>
    request<ProfitDecisionMessageOut>('/api/ai/profit-decision/message', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportVendorProfitCsv: async (params: VendorProfitAnalysisParams = {}): Promise<Blob> => {
    const tenantId = getTenantId();
    const tenantSlug = getTenantSlug();
    const headers: Record<string, string> = {};
    if (tenantId) headers['X-Tenant-ID'] = tenantId;
    if (tenantSlug) headers['x-tenant-slug'] = tenantSlug;
    const init = await withCookieAuth({ headers });
    const res = await fetch(
      `${getApiBaseUrl()}/api/finance/vendor-profit-analysis/export${buildVendorProfitQuery(params)}`,
      init,
    );
    if (!res.ok) {
      let detail = `Failed to export vendor profit CSV (HTTP ${res.status})`;
      try {
        const err = await res.json();
        if (err?.detail) detail = String(err.detail);
      } catch {}
      throw new Error(detail);
    }
    return res.blob();
  },
};
