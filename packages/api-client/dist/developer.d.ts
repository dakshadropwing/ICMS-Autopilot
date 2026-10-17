export interface ApiKeyItem {
    id: number;
    name: str;
    key_prefix: string;
    scopes: string[];
    is_active: boolean;
    last_used_at?: string | null;
    expires_at?: string | null;
    created_at: string;
}
export interface ApiKeyCreatedItem extends ApiKeyItem {
    raw_key: string;
}
export interface ApiKeyCreatePayload {
    name: string;
    scopes: string[];
    expires_in_days?: number;
}
export interface WebhookItem {
    id: number;
    tenant_id: number;
    url: string;
    secret: string;
    description?: string | null;
    events: string[];
    is_active: boolean;
    failure_count: number;
    last_delivery_at?: string | null;
    created_at: string;
    updated_at: string;
}
export interface WebhookCreatePayload {
    url: string;
    description?: string;
    events: string[];
}
export interface WebhookUpdatePayload {
    url?: string;
    description?: string;
    events?: string[];
    is_active?: boolean;
}
export interface WebhookDeliveryLogItem {
    id: number;
    subscription_id: number;
    event_type: string;
    payload: Record<string, any>;
    response_status_code?: number | null;
    response_body?: string | null;
    execution_duration_ms?: number | null;
    status: 'SUCCESS' | 'FAILED' | 'RETRYING';
    attempt_number: number;
    error_message?: string | null;
    created_at: string;
}
export interface DeveloperOverview {
    api_keys: ApiKeyItem[];
    webhooks: WebhookItem[];
    available_scopes: string[];
    supported_events: string[];
}
type str = string;
export declare const developerApi: {
    getOverview: () => Promise<DeveloperOverview>;
    listApiKeys: () => Promise<ApiKeyItem[]>;
    createApiKey: (payload: ApiKeyCreatePayload) => Promise<ApiKeyCreatedItem>;
    revokeApiKey: (id: number) => Promise<void>;
    toggleApiKey: (id: number) => Promise<ApiKeyItem>;
    listWebhooks: () => Promise<WebhookItem[]>;
    createWebhook: (payload: WebhookCreatePayload) => Promise<WebhookItem>;
    updateWebhook: (id: number, payload: WebhookUpdatePayload) => Promise<WebhookItem>;
    deleteWebhook: (id: number) => Promise<void>;
    getWebhookLogs: (id: number) => Promise<WebhookDeliveryLogItem[]>;
    testWebhookPing: (id: number) => Promise<WebhookDeliveryLogItem[]>;
};
export {};
//# sourceMappingURL=developer.d.ts.map