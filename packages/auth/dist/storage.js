/**
 * Storage utilities for authentication tokens
 *
 * Phase 1: localStorage (temporary)
 * Phase 7: httpOnly cookies (production)
 */
const TOKEN_KEY = 'icms_token';
const REFRESH_KEY = 'icms_refresh_token';
const TENANT_KEY = 'icms_tenant_id';
export function getAuthHeader() {
    const token = getStoredToken();
    if (!token)
        return {};
    return { Authorization: `Bearer ${token}` };
}
export function setAuthCookie(token, refreshToken) {
    setStoredToken(token);
    if (refreshToken) {
        setStoredRefreshToken(refreshToken);
    }
}
export function clearAuthCookie() {
    clearStoredTokens();
}
export function getStoredToken() {
    if (typeof window === 'undefined')
        return null;
    return localStorage.getItem(TOKEN_KEY);
}
export function setStoredToken(token) {
    if (typeof window === 'undefined')
        return;
    localStorage.setItem(TOKEN_KEY, token);
}
export function getStoredRefreshToken() {
    if (typeof window === 'undefined')
        return null;
    return localStorage.getItem(REFRESH_KEY);
}
export function setStoredRefreshToken(refreshToken) {
    if (typeof window === 'undefined')
        return;
    localStorage.setItem(REFRESH_KEY, refreshToken);
}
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
export function clearStoredTokens() {
    if (typeof window === 'undefined')
        return;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
}
//# sourceMappingURL=storage.js.map