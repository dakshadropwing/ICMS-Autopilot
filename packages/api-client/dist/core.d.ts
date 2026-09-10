/**
 * Core API utilities: request configuration, URL resolution, token management
 */
export declare function getApiBaseUrl(): string;
/**
 * Returns the base URL for the superadmin-backend service.
 * Reads NEXT_PUBLIC_SUPERADMIN_API_URL first (most explicit),
 * then falls back to NEXT_PUBLIC_API_URL, then localhost:8100.
 * This ensures the super-admin panel never accidentally calls the
 * main backend (port 8000 / apiuniex.santhoshv.xyz).
 */
export declare function getSuperadminApiBaseUrl(): string;
export declare const BASE_URL: string;
export declare const SUPERADMIN_BASE_URL: string;
export declare function isDevelopmentEnvironment(): boolean;
export declare function request<T>(path: string, options?: RequestInit): Promise<T>;
//# sourceMappingURL=core.d.ts.map