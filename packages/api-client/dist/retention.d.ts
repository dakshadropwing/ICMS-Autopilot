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
export declare const retentionApi: {
    listAssessments: (params?: {
        riskLevel?: string;
        action?: string;
        notableOnly?: boolean;
        limit?: number;
        offset?: number;
    }) => Promise<RetentionAssessment[]>;
    getAssessment: (id: number) => Promise<RetentionAssessment>;
    handoff: (id: number) => Promise<MarketingCampaign>;
    getSettings: () => Promise<RetentionSettings>;
    updateSettings: (inactivityThresholdDays: number) => Promise<RetentionSettings>;
    runScan: () => Promise<RetentionScanResult>;
};
//# sourceMappingURL=retention.d.ts.map