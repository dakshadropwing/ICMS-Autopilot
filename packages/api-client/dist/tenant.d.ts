export interface TenantSubscriptionOverview {
    tenant_id: number;
    company_name: string;
    status: string;
    is_active: boolean;
    plan_id?: number | null;
    plan_name: string;
    plan_code: string;
    price_monthly: number;
    billing_cycle: string;
    subscription_ends_at?: string | null;
    days_remaining?: number | null;
    grace_period_days: number;
    max_users: number;
    current_users_count: number;
    max_shipments_per_month: number;
    current_month_shipments: number;
    max_customers: number;
    current_customers_count: number;
    features: Record<string, boolean>;
}
export interface UpgradeRequestPayload {
    target_plan_code: string;
    contact_phone?: string;
    notes?: string;
}
export interface TenantBranding {
    id?: number;
    tenant_id?: number;
    logo_url?: string | null;
    favicon_url?: string | null;
    primary_color?: string;
    secondary_color?: string;
    theme_css?: string | null;
    white_label_portal_name?: string | null;
}
export interface TenantDomain {
    id: number;
    domain: string;
    is_primary: boolean;
    is_verified: boolean;
    ssl_status: string;
}
export interface SmtpConfigOut {
    is_enabled: boolean;
    host?: string | null;
    port: number;
    user?: string | null;
    from_email?: string | null;
    from_name?: string | null;
    password_set: boolean;
    last_tested_at?: string | null;
    last_test_success?: boolean | null;
}
export interface SmtpConfigIn {
    is_enabled?: boolean;
    host: string;
    port?: number;
    user: string;
    password?: string;
    from_email?: string;
    from_name?: string;
}
export interface RazorpayConfigOut {
    is_enabled: boolean;
    key_id?: string | null;
    key_secret_set: boolean;
    webhook_secret_set: boolean;
    last_tested_at?: string | null;
    last_test_success?: boolean | null;
}
export interface RazorpayConfigIn {
    is_enabled?: boolean;
    key_id: string;
    key_secret?: string;
    webhook_secret?: string;
}
export interface SubscriptionPlanItem {
    id: number;
    name: string;
    code: string;
    price_monthly: number;
    price_annual: number;
    max_users: number;
    max_shipments_per_month: number;
    max_customers: number;
    features: Record<string, any>;
    is_active: boolean;
}
export interface PluginItem {
    code: string;
    key: string;
    name: string;
    description: string;
    category: string;
    price_monthly: number;
    currency: string;
    icon: string;
    features: string[];
    default_config: Record<string, any>;
    config: Record<string, any>;
    is_enabled: boolean;
    included_in_plan: boolean;
    is_addon: boolean;
    requires_setup: boolean;
    setup_route?: string | null;
    plugin_type?: string;
    parent_key?: string | null;
    blocked_reason?: string | null;
}
export declare const tenantApi: {
    getSubscription: () => Promise<TenantSubscriptionOverview>;
    getPlans: () => Promise<SubscriptionPlanItem[]>;
    requestUpgrade: (payload: UpgradeRequestPayload) => Promise<{
        success: boolean;
        message: string;
    }>;
    getPlugins: () => Promise<PluginItem[]>;
    getPlugin: (pluginKey: string) => Promise<PluginItem>;
    togglePlugin: (pluginKey: string, enabled: boolean, config?: Record<string, any>) => Promise<{
        success: boolean;
        key: string;
        name: string;
        is_enabled: boolean;
        message: string;
    }>;
    updatePluginConfig: (pluginKey: string, config: Record<string, any>) => Promise<{
        success: boolean;
        key: string;
        config: Record<string, any>;
        message: string;
    }>;
    getBranding: () => Promise<TenantBranding>;
    updateBranding: (data: Partial<TenantBranding>) => Promise<TenantBranding>;
    getDomains: () => Promise<TenantDomain[]>;
    addDomain: (data: {
        domain: string;
        is_primary?: boolean;
    }) => Promise<TenantDomain>;
    deleteDomain: (domainId: number) => Promise<void>;
    getSmtpConfig: () => Promise<SmtpConfigOut>;
    updateSmtpConfig: (data: SmtpConfigIn) => Promise<SmtpConfigOut>;
    testSmtpConfig: (testEmail: string) => Promise<{
        success: boolean;
        message: string;
        detail?: string;
    }>;
    getRazorpayConfig: () => Promise<RazorpayConfigOut>;
    updateRazorpayConfig: (data: RazorpayConfigIn) => Promise<RazorpayConfigOut>;
    testRazorpayConfig: () => Promise<{
        success: boolean;
        message: string;
    }>;
};
//# sourceMappingURL=tenant.d.ts.map