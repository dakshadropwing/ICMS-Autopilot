/**
 * Browser storage helpers.
 *
 * Authentication tokens are NOT stored in the browser: the backend issues them as httpOnly cookies and the
 * API client (@uniex/api-client) sends them. Only the non-secret tenant selection is kept here.
 */
export declare function getStoredTenantId(): string | null;
export declare function setStoredTenantId(tenantId: string | number): void;
/** Remove any token a previous release left in this browser's localStorage. */
export declare function clearLegacyStoredTokens(): void;
//# sourceMappingURL=storage.d.ts.map