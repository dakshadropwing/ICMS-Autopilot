/**
 * Tenant configuration types
 */
export type TenantBranding = {
    name: string;
    logo_url?: string;
    favicon_url?: string;
    primary_color?: string;
    secondary_color?: string;
    contact_email?: string;
    contact_phone?: string;
    support_url?: string;
    custom_domain?: string;
};
export type TenantFeatureFlags = {
    [key: string]: boolean | string | number;
};
export type TenantConfig = {
    id: number;
    name: string;
    domain: string;
    status: 'active' | 'paused' | 'suspended';
    tier: 'starter' | 'pro' | 'enterprise';
    branding: TenantBranding;
    features: TenantFeatureFlags;
    created_at: string;
    expires_at?: string;
};
export type TenantContext = {
    tenant: TenantConfig | null;
    isLoading: boolean;
    error: Error | null;
    refresh: () => Promise<void>;
};
//# sourceMappingURL=types.d.ts.map