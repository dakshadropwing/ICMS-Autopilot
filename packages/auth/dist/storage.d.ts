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
export declare function clearStoredToken(): void;
//# sourceMappingURL=storage.d.ts.map