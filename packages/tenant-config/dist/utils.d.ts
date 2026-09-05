/**
 * Tenant configuration utilities
 *
 * Implements actual tenant API calls and resolution.
 */
import type { TenantConfig } from './types';
export declare function getTenantConfig(serverHost?: string): Promise<TenantConfig | null>;
export declare function resolveTenant(): {
    id: number;
    domain: string;
} | null;
export declare function cacheTenantConfig(tenant: TenantConfig): void;
export declare function getCachedTenantConfig(domain: string): TenantConfig | null;
//# sourceMappingURL=utils.d.ts.map