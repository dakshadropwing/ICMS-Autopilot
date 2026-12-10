/**
 * Marketing — persistent consent/opt-out and campaign drafting/approval/
 * sending. Mirrors backend/app/schemas/marketing.py and
 * backend/app/api/marketing.py exactly.
 */
import { request } from './core';

export interface MarketingConsentRecord {
  id: number;
  tenant_id: number;
  channel: string;
  identifier: string;
  user_id?: number | null;
  lead_id?: number | null;
  status: string;
  source: string;
  consented_at?: string | null;
  withdrawn_at?: string | null;
  withdrawal_reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface MarketingCampaign {
  id: number;
  tenant_id: number;
  name: string;
  channel: string;
  segment_filter: string;
  subject?: string | null;
  body_template: string;
  discount_code?: string | null;
  status: string;
  scheduled_at?: string | null;
  created_by_id?: number | null;
  approved_by_id?: number | null;
  approved_at?: string | null;
  sent_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  total_recipients: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface MarketingCampaignCreate {
  name: string;
  channel: 'email' | 'whatsapp';
  body_template: string;
  audience_type?: 'customers' | 'leads';
  rfm_segments?: string[];
  pipeline_stages?: string[];
  min_lead_score?: number;
  subject?: string;
  discount_code?: string;
  scheduled_at?: string;
}

export interface MarketingCampaignPreview {
  campaign_id: number;
  total_candidates: number;
  eligible_count: number;
  sample: Array<{ identifier: string; display_name?: string | null; segment?: string | null; consent_verified: boolean }>;
}

export interface MarketingCampaignRecipient {
  id: number;
  campaign_id: number;
  user_id?: number | null;
  lead_id?: number | null;
  identifier: string;
  display_name?: string | null;
  status: string;
  provider_message_id?: string | null;
  failure_reason?: string | null;
  attempted_at?: string | null;
}

export interface MarketingCampaignSendResult {
  processed: number;
  sent: number;
  failed: number;
  skipped_consent: number;
  remaining: number;
  campaign_status: string;
}

export const marketingApi = {
  optIn: (data: { channel: 'email' | 'whatsapp'; identifier?: string; lead_id?: number; reason?: string }) =>
    request<MarketingConsentRecord>('/api/marketing/consents/opt-in', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  optOut: (data: { channel: 'email' | 'whatsapp'; identifier?: string; lead_id?: number; reason?: string }) =>
    request<MarketingConsentRecord>('/api/marketing/consents/opt-out', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listConsents: (params?: { channel?: string; status?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.channel) q.set('channel', params.channel);
    if (params?.status) q.set('status', params.status);
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<MarketingConsentRecord[]>(`/api/marketing/consents${qs ? `?${qs}` : ''}`);
  },

  createCampaign: (data: MarketingCampaignCreate) =>
    request<MarketingCampaign>('/api/marketing/campaigns', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listCampaigns: (params?: { status?: string; channel?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.channel) q.set('channel', params.channel);
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<MarketingCampaign[]>(`/api/marketing/campaigns${qs ? `?${qs}` : ''}`);
  },

  getCampaign: (id: number) => request<MarketingCampaign>(`/api/marketing/campaigns/${id}`),

  previewCampaign: (id: number) => request<MarketingCampaignPreview>(`/api/marketing/campaigns/${id}/preview`),

  approveCampaign: (id: number) =>
    request<MarketingCampaign>(`/api/marketing/campaigns/${id}/approve`, { method: 'POST' }),

  cancelCampaign: (id: number) =>
    request<MarketingCampaign>(`/api/marketing/campaigns/${id}/cancel`, { method: 'POST' }),

  sendCampaign: (id: number) =>
    request<MarketingCampaignSendResult>(`/api/marketing/campaigns/${id}/send`, { method: 'POST' }),

  listRecipients: (id: number, params?: { status?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<MarketingCampaignRecipient[]>(`/api/marketing/campaigns/${id}/recipients${qs ? `?${qs}` : ''}`);
  },
};
