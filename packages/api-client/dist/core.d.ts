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
export type AppId = 'portal' | 'admin' | 'super-admin';
/** Declare which app this is (call once at start-up). Also routes the app's raw `fetch` calls to the API through the cookie rules. */
export declare function setAppId(id: AppId): void;
export declare function getAppId(): AppId | null;
/** True when this browser has signed in (cookie session marker); the httpOnly cookies themselves are not readable. */
export declare function hasSession(): boolean;
export declare function setCsrfToken(token: string | null): void;
export declare function getCsrfToken(): string | null;
/** Forget the in-memory CSRF token (sign-out / auth failure). The cookies themselves are cleared by the backend. */
export declare function clearSession(): void;
/** The CSRF token for the signed-in session, fetched from the backend when this page does not have one yet. */
export declare function ensureCsrfToken(): Promise<string | null>;
/** Apply the cookie-auth rules to a request: credentials, app id, CSRF token; never an Authorization header. */
export declare function withCookieAuth(init?: RequestInit, options?: {
    csrf?: boolean;
}): Promise<RequestInit>;
/**
 * Restore the signed-in user after a page load. Never redirects: anonymous visitors simply get null.
 * Skips the network entirely when this browser has no session marker.
 */
export declare function restoreSession<T = unknown>(): Promise<{
    user: T;
    csrf_token: string | null;
} | null>;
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
/** Fired when the API rejects a request because a tenant module is switched off. */
export declare const FEATURE_DISABLED_EVENT = "uniex:feature-disabled";
export declare function isMaintenanceError(err: unknown): err is MaintenanceError;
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
export type ClientErrorKind = 'error' | 'unhandledrejection' | 'render';
export interface ClientErrorReport {
    app: AppId;
    kind: ClientErrorKind;
    release: string;
    message: string;
    stack: string;
    route: string;
}
/** Remove credentials, personal data and URL query strings from text and cap its length. */
export declare function sanitizeClientText(value: unknown, limit: number): string;
/** Send one report. Never throws, never recurses, drops duplicates and anything over the per-page budget. */
export declare function reportClientError(kind: ClientErrorKind, error: unknown, release?: string): Promise<boolean>;
/** Install window-level handlers once per page. Call after setAppId(). */
export declare function installErrorReporting(options?: {
    release?: string;
}): void;
/** Test hook. */
export declare function _resetErrorReportingForTests(): void;
//# sourceMappingURL=core.d.ts.map