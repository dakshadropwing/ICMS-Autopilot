/**
 * Tenant configuration utilities
 *
 * Implements tenant resolution, API client synchronization, and branding application.
 */
import type { TenantConfig, TenantBranding } from './types';
/**
 * Extract tenant subdomain slug from host string (e.g., "acme.uniex.in" -> "acme").
 */
export declare function extractTenantSubdomain(host?: string): string | null;
export declare function resolveTenant(): {
    id: number;
    domain: string;
    slug?: string;
} | null;
export declare function getTenantConfig(serverHost?: string): Promise<TenantConfig | null>;
export declare function cacheTenantConfig(tenant: TenantConfig): void;
export declare function getCachedTenantConfig(domainOrId: string | number): TenantConfig | null;
export declare function sanitizeThemeCss(css: string | null | undefined): string;
export declare function applyBrandingToDocument(branding: TenantBranding): void;
//# sourceMappingURL=utils.d.ts.map