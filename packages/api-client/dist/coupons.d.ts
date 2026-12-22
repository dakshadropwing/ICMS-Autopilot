/**
 * Coupon and discount code APIs
 */
import type { CouponValidateRequest, CouponValidateResponse, Coupon, CouponCreate, StudentOtpSendRequest, StudentOtpSendResponse, StudentOtpVerifyRequest, StudentOtpVerifyResponse } from './types';
export declare const couponsApi: {
    validate: (data: CouponValidateRequest) => Promise<CouponValidateResponse>;
    sendStudentOtp: (data: StudentOtpSendRequest) => Promise<StudentOtpSendResponse>;
    verifyStudentOtp: (data: StudentOtpVerifyRequest) => Promise<StudentOtpVerifyResponse>;
    adminList: () => Promise<Coupon[]>;
    adminCreate: (data: CouponCreate) => Promise<Coupon>;
    adminUpdate: (id: number, data: Partial<Omit<CouponCreate, "max_discount_amount">> & {
        max_discount_amount?: number | null;
        is_active?: boolean;
    }) => Promise<Coupon>;
    adminDelete: (id: number) => Promise<void>;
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
    redemption_trend: Array<{
        date: string;
        redemptions: number;
        discount_amount: number;
    }>;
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
export declare const promoAdminApi: {
    getOverview: () => Promise<PromoOverviewMetrics>;
    listDirectory: (params?: {
        q?: string;
        status?: string;
        discount_type?: string;
        applicable_service?: string;
        sort_by?: string;
        sort_order?: "asc" | "desc";
        skip?: number;
        limit?: number;
    }) => Promise<{
        items: PromoCampaignItem[];
        total: number;
        skip: number;
        limit: number;
    }>;
    exportCsvUrl: (status?: string) => string;
    createCampaign: (payload: Record<string, unknown>) => Promise<PromoCampaignItem>;
    getDetail: (id: number) => Promise<PromoCampaignDetail>;
    transitionLifecycle: (id: number, payload: {
        action: "submit_for_approval" | "approve" | "activate" | "deactivate" | "extend_expiry" | "update_limits" | "archive";
        valid_until?: string;
        max_uses?: number;
        max_uses_per_user?: number;
        campaign_budget?: number;
        reason?: string;
    }) => Promise<PromoCampaignDetail>;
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
    }) => Promise<{
        valid: boolean;
        code: string;
        discount_amount: number;
        final_amount: number;
        reason: string;
    }>;
    getAnalytics: () => Promise<PromoAnalyticsData>;
    sendAgentMessage: (message: string, session_id?: string) => Promise<PromoAgentResponse>;
    confirmAgentAction: (confirmation_token: string) => Promise<{
        executed: boolean;
        operation: string;
        message: string;
        result: {
            coupon: PromoCampaignItem;
        };
    }>;
};
//# sourceMappingURL=coupons.d.ts.map