/**
 * Storage utilities for authentication tokens
 *
 * Phase 1: localStorage (temporary)
 * Phase 7: httpOnly cookies (production)
 */
export declare function getAuthHeader(): Record<string, string>;
export declare function setAuthCookie(token: string, refreshToken?: string): void;
export declare function clearAuthCookie(): void;
export declare function getStoredToken(): string | null;
export declare function setStoredToken(token: string): void;
export declare function getStoredRefreshToken(): string | null;
export declare function setStoredRefreshToken(refreshToken: string): void;
export declare function getStoredTenantId(): string | null;
export declare function setStoredTenantId(tenantId: string | number): void;
export declare function clearStoredTokens(): void;
//# sourceMappingURL=storage.d.ts.map