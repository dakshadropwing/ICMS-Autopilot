/**
 * Browser storage helpers.
 *
 * Authentication tokens are NOT stored in the browser: the backend issues them as httpOnly cookies and the
 * API client (@uniex/api-client) sends them. Only the non-secret tenant selection is kept here.
 */
const TENANT_KEY = 'icms_tenant_id';
export function getStoredTenantId() {
    if (typeof window === 'undefined')
        return null;
    return sessionStorage.getItem(TENANT_KEY) || localStorage.getItem(TENANT_KEY);
}
export function setStoredTenantId(tenantId) {
    if (typeof window === 'undefined')
        return;
    const val = String(tenantId);
    sessionStorage.setItem(TENANT_KEY, val);
    localStorage.setItem(TENANT_KEY, val);
}
/** Remove any token a previous release left in this browser's localStorage. */
export function clearLegacyStoredTokens() {
    if (typeof window === 'undefined')
        return;
    try {
        localStorage.removeItem('icms_token');
        localStorage.removeItem('icms_refresh_token');
    }
    catch {
        /* storage unavailable */
    }
}
//# sourceMappingURL=storage.js.map