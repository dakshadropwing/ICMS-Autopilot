/**
 * Customer Retention — real, persisted inactivity assessments and the
 * authorized inactivity-threshold setting. Mirrors
 * backend/app/schemas/retention.py and backend/app/api/retention.py exactly.
 */
import { request } from './core';
import type { MarketingCampaign } from './marketing';

export interface RetentionAssessment {
  id: number;
  tenant_id: number;
  customer_id: number;
  rule_id: string;
  evaluation_date: string;
  inactive_days: number;
  frequency_count: number;
  monetary_total_inr: number;
  avg_order_interval_days?: number | null;
  has_insufficient_history: boolean;
  churn_probability?: number | null;
  churn_risk_level?: string | null;
  action_recommendation: string;
  winback_discount_code?: string | null;
  retention_message_draft?: string | null;
  reasoning: string;
  consent_channel_eligible: boolean;
  eligible_channel?: string | null;
  is_notable_change: boolean;
  last_notified_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface RetentionSettings {
  tenant_id: number;
  inactivity_threshold_days: number;
  is_override: boolean;
}

export interface RetentionScanResult {
  tenant_id: number;
  assessed: number;
  notable: number;
  insufficient_history: number;
}

export const retentionApi = {
  listAssessments: (params?: { riskLevel?: string; action?: string; notableOnly?: boolean; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.riskLevel) q.set('risk_level', params.riskLevel);
    if (params?.action) q.set('action', params.action);
    if (params?.notableOnly) q.set('notable_only', 'true');
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<RetentionAssessment[]>(`/api/retention/assessments${qs ? `?${qs}` : ''}`);
  },

  getAssessment: (id: number) => request<RetentionAssessment>(`/api/retention/assessments/${id}`),

  handoff: (id: number) =>
    request<MarketingCampaign>(`/api/retention/assessments/${id}/handoff`, { method: 'POST' }),

  getSettings: () => request<RetentionSettings>('/api/retention/settings'),

  updateSettings: (inactivityThresholdDays: number) =>
    request<RetentionSettings>('/api/retention/settings', {
      method: 'PATCH',
      body: JSON.stringify({ inactivity_threshold_days: inactivityThresholdDays }),
    }),

  runScan: () => request<RetentionScanResult>('/api/retention/scan', { method: 'POST' }),
};
