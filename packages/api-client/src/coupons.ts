/**
 * Coupon and discount code APIs
 */

import { request } from './core';
import type {
  CouponValidateRequest,
  CouponValidateResponse,
  Coupon,
  CouponCreate,
  StudentOtpSendRequest,
  StudentOtpSendResponse,
  StudentOtpVerifyRequest,
  StudentOtpVerifyResponse,
} from './types';

export const couponsApi = {
  validate: (data: CouponValidateRequest) =>
    request<CouponValidateResponse>('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  sendStudentOtp: (data: StudentOtpSendRequest) =>
    request<StudentOtpSendResponse>('/api/coupons/student/send-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  verifyStudentOtp: (data: StudentOtpVerifyRequest) =>
    request<StudentOtpVerifyResponse>('/api/coupons/student/verify-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminList: () => request<Coupon[]>('/api/coupons/admin'),

  adminCreate: (data: CouponCreate) =>
    request<Coupon>('/api/coupons/admin', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminUpdate: (id: number, data: Partial<Omit<CouponCreate, 'max_discount_amount'>> & { max_discount_amount?: number | null; is_active?: boolean }) =>
    request<Coupon>(`/api/coupons/admin/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  adminDelete: (id: number) =>
    request<void>(`/api/coupons/admin/${id}`, { method: 'DELETE' }),
};

export interface PromoOverviewMetrics {
  total_promo_codes: number;
  active_promo_codes: number;
  inactive_promo_codes: number;
  scheduled_promo_codes: number;
  expired_promo_codes: number;
  exhausted_promo_codes: number;
  pending_coupon_campaigns: number;
  total_redemptions: number;
  total_discount_redeemed: number;
}

export interface PromoCampaignItem {
  id: number;
  tenant_id: number | null;
  code: string;
  campaign_name: string;
  description: string | null;
  discount_type: 'percentage' | 'fixed' | string;
  discount_value: number;
  max_discount_amount: number | null;
  min_order_amount: number;
  eligible_for: string | null;
  customer_eligibility_type: string;
  applicable_service: string;
  applicable_shipment_type: string;
  origin_restriction: string | null;
  destination_restriction: string | null;
  valid_from: string | null;
  valid_until: string | null;
  max_uses: number | null;
  max_uses_per_user: number | null;
  usage_count: number;
  remaining_uses: number | null;
  campaign_budget: number | null;
  budget_spent: number;
  remaining_budget: number | null;
  total_discount_redeemed: number;
  currency: string;
  is_active: boolean;
  lifecycle_status: string;
  status: string;
  created_by_name: string;
  approved_by_name: string | null;
  approved_at: string | null;
  archived_at: string | null;
  created_at: string | null;
}

export interface PromoCampaignDetail {
  coupon: PromoCampaignItem;
  redemptions: Array<{
    id: number;
    user_id: number | null;
    shipment_id: number | null;
    discount_amount: number;
    created_at: string | null;
  }>;
  audit_history: Array<{
    id: number;
    action: string;
    actor_email: string | null;
    reason: string | null;
    old_value: string | null;
    new_value: string | null;
    created_at: string | null;
  }>;
}

export interface PromoAnalyticsData {
  most_used: PromoCampaignItem[];
  status_breakdown: Record<string, number>;
  redemption_trend: Array<{ date: string; redemptions: number; discount_amount: number }>;
  total_redemptions: number;
  total_discount_redeemed: number;
}

export interface PromoAgentResponse {
  intent: string;
  reply: string;
  requires_confirmation: boolean;
  confirmation_token?: string;
  expires_at?: string;
  preview?: {
    operation: string;
    title: string;
    timezone: string;
    projected_status: string;
    payload: Record<string, any>;
  };
  data: Record<string, any>;
  session_id: string;
}

export const promoAdminApi = {
  getOverview: () => request<PromoOverviewMetrics>('/api/coupons/admin/overview'),

  listDirectory: (params?: {
    q?: string;
    status?: string;
    discount_type?: string;
    applicable_service?: string;
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
    skip?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
      });
    }
    const qs = q.toString();
    return request<{ items: PromoCampaignItem[]; total: number; skip: number; limit: number }>(
      `/api/coupons/admin/directory${qs ? `?${qs}` : ''}`
    );
  },

  exportCsvUrl: (status?: string) =>
    `/api/coupons/admin/export${status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''}`,

  createCampaign: (payload: Record<string, unknown>) =>
    request<PromoCampaignItem>('/api/coupons/admin/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDetail: (id: number) =>
    request<PromoCampaignDetail>(`/api/coupons/admin/campaigns/${id}`),

  transitionLifecycle: (
    id: number,
    payload: {
      action:
        | 'submit_for_approval'
        | 'approve'
        | 'activate'
        | 'deactivate'
        | 'extend_expiry'
        | 'update_limits'
        | 'archive';
      valid_until?: string;
      max_uses?: number;
      max_uses_per_user?: number;
      campaign_budget?: number;
      reason?: string;
    }
  ) =>
    request<PromoCampaignDetail>(`/api/coupons/admin/campaigns/${id}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  validateRedemption: (payload: {
    code: string;
    order_amount: number;
    customer_id?: number;
    customer_category?: string;
    service_type?: string;
    shipment_type?: string;
    origin?: string;
    destination?: string;
    commit_redemption?: boolean;
  }) =>
    request<{
      valid: boolean;
      code: string;
      discount_amount: number;
      final_amount: number;
      reason: string;
    }>('/api/coupons/admin/validate-redemption', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAnalytics: () => request<PromoAnalyticsData>('/api/coupons/admin/analytics'),

  sendAgentMessage: (message: string, session_id?: string) =>
    request<PromoAgentResponse>('/api/coupons/admin/agent/message', {
      method: 'POST',
      body: JSON.stringify({ message, session_id }),
    }),

  confirmAgentAction: (confirmation_token: string) =>
    request<{ executed: boolean; operation: string; message: string; result: { coupon: PromoCampaignItem } }>(
      '/api/coupons/admin/agent/confirm',
      { method: 'POST', body: JSON.stringify({ confirmation_token }) }
    ),
};
