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
export declare function isDevelopmentEnvironment(): boolean;
export interface MaintenanceNotice {
    active: boolean;
    message: string;
    scheduled_start?: string | null;
    scheduled_end?: string | null;
    note?: string | null;
}
/** Subscribe to "the platform is in maintenance" signals raised by any API call that gets a maintenance 503. */
export declare function onMaintenance(listener: (notice: MaintenanceNotice) => void): () => void;
export interface TenantLock {
    /** suspended | expired | cancelled */
    status: string;
    message: string;
}
/** Subscribe to "this organisation has been locked" (suspended / expired / cancelled) signals. */
export declare function onTenantLocked(listener: (lock: TenantLock) => void): () => void;
/** Current maintenance status (public, always reachable). Returns null when it cannot be read. */
export declare function fetchMaintenanceStatus(): Promise<MaintenanceNotice | null>;
export declare function request<T>(path: string, options?: RequestInit): Promise<T>;
//# sourceMappingURL=core.d.ts.map