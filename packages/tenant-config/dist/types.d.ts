/**
 * Tenant configuration types
 */
export type TenantBranding = {
    name: string;
    logo_url?: string | null;
    favicon_url?: string | null;
    primary_color?: string | null;
    secondary_color?: string | null;
    contact_email?: string | null;
    contact_phone?: string | null;
    support_url?: string | null;
    custom_domain?: string | null;
    theme_css?: string | null;
    white_label_portal_name?: string | null;
};
export type TenantFeatureFlags = {
    [key: string]: boolean | string | number;
};
export type TenantConfig = {
    id: number;
    name: string;
    slug?: string;
    domain: string;
    status: 'active' | 'paused' | 'suspended';
    tier: 'starter' | 'pro' | 'enterprise';
    branding: TenantBranding;
    features: TenantFeatureFlags;
    created_at: string;
    expires_at?: string;
};
export type PublicTenantConfig = {
    tenant_id: number;
    company_name: string;
    slug?: string;
    email?: string | null;
    phone?: string | null;
    branding: TenantBranding;
    payment_mock_mode: boolean;
    is_production: boolean;
};
export type TenantContextValue = {
    tenant: TenantConfig | null;
    tenantId: number | null;
    tenantSlug: string | null;
    config: PublicTenantConfig | null;
    isLoading: boolean;
    error: Error | null;
    refresh: () => Promise<void>;
};
export type TenantContext = TenantContextValue;
//# sourceMappingURL=types.d.ts.map