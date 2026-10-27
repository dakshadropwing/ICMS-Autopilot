/**
 * Core API utilities: request configuration, URL resolution, token management
 */
export declare function getApiBaseUrl(): string;
/**
 * Returns the base URL for the superadmin-backend service.
 * Reads NEXT_PUBLIC_SUPERADMIN_API_URL first (most explicit),
 * then falls back to NEXT_PUBLIC_API_URL, then 127.0.0.1:8100.
 */
export declare function getSuperadminApiBaseUrl(): string;
export declare const BASE_URL: string;
export declare const SUPERADMIN_BASE_URL: string;
export declare function setTenantId(id: number | string | null): void;
export declare function getTenantId(): string | null;
export declare function setTenantSlug(slug: string | null): void;
export declare function getTenantSlug(): string | null;
export declare function initApiClient(options?: {
    tenantId?: number | string;
    tenantSlug?: string;
}): void;
export declare function getToken(): string | null;
export declare function setToken(token: string | null): void;
export declare function getRefreshToken(): string | null;
export declare function setRefreshToken(refreshToken: string | null): void;
export interface MaintenanceInfo {
    message: string;
    scope: 'global' | 'tenant';
    /** ISO-8601 UTC time the maintenance is expected to end, when the server knows it. */
    expiresAt: string | null;
    retryAfterSeconds: number;
}
export declare class MaintenanceError extends Error {
    readonly maintenance = true;
    readonly info: MaintenanceInfo;
    constructor(info: MaintenanceInfo);
}
export declare const MAINTENANCE_EVENT = "uniex:maintenance";
export declare const MAINTENANCE_CLEARED_EVENT = "uniex:maintenance-cleared";
export declare function isMaintenanceError(err: unknown): err is MaintenanceError;
export declare function isDevelopmentEnvironment(): boolean;
export declare function request<T>(path: string, options?: RequestInit): Promise<T>;
//# sourceMappingURL=core.d.ts.map