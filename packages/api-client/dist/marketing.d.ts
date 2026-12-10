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
    sample: Array<{
        identifier: string;
        display_name?: string | null;
        segment?: string | null;
        consent_verified: boolean;
    }>;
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
export declare const marketingApi: {
    optIn: (data: {
        channel: "email" | "whatsapp";
        identifier?: string;
        lead_id?: number;
        reason?: string;
    }) => Promise<MarketingConsentRecord>;
    optOut: (data: {
        channel: "email" | "whatsapp";
        identifier?: string;
        lead_id?: number;
        reason?: string;
    }) => Promise<MarketingConsentRecord>;
    listConsents: (params?: {
        channel?: string;
        status?: string;
        limit?: number;
        offset?: number;
    }) => Promise<MarketingConsentRecord[]>;
    createCampaign: (data: MarketingCampaignCreate) => Promise<MarketingCampaign>;
    listCampaigns: (params?: {
        status?: string;
        channel?: string;
        limit?: number;
        offset?: number;
    }) => Promise<MarketingCampaign[]>;
    getCampaign: (id: number) => Promise<MarketingCampaign>;
    previewCampaign: (id: number) => Promise<MarketingCampaignPreview>;
    approveCampaign: (id: number) => Promise<MarketingCampaign>;
    cancelCampaign: (id: number) => Promise<MarketingCampaign>;
    sendCampaign: (id: number) => Promise<MarketingCampaignSendResult>;
    listRecipients: (id: number, params?: {
        status?: string;
        limit?: number;
        offset?: number;
    }) => Promise<MarketingCampaignRecipient[]>;
};
//# sourceMappingURL=marketing.d.ts.map