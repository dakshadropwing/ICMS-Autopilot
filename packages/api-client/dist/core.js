/**
 * Core API utilities: request configuration, URL resolution, token management
 */
export function getApiBaseUrl() {
    if (typeof window !== 'undefined' && window.location) {
        const host = (window.location.hostname || '').toLowerCase();
        const protocol = window.location.protocol || 'http:';
        if (process.env['NEXT_PUBLIC_API_URL']) {
            return process.env['NEXT_PUBLIC_API_URL'];
        }
        if (host === 'localhost' ||
            host === '127.0.0.1' ||
            host.startsWith('192.168.') ||
            host.startsWith('10.') ||
            host.startsWith('100.') ||
            host.endsWith('.local') ||
            /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
            return `${protocol}//${window.location.hostname}:8000`;
        }
        const parts = host.split('.');
        if (parts.length >= 2) {
            const rootDomain = parts.slice(-2).join('.');
            if (rootDomain === 'santhoshv.xyz') {
                return `${protocol}//apiuniex.${rootDomain}`;
            }
            const apiSub = process.env['NEXT_PUBLIC_API_SUBDOMAIN'] || 'apiuniex';
            return `${protocol}//${apiSub}.${rootDomain}`;
        }
    }
    if (process.env['NEXT_PUBLIC_API_URL']) {
        return process.env['NEXT_PUBLIC_API_URL'];
    }
    if (process.env['API_URL']) {
        return process.env['API_URL'];
    }
    return 'http://127.0.0.1:8000';
}
/**
 * Returns the base URL for the superadmin-backend service.
 * Reads NEXT_PUBLIC_SUPERADMIN_API_URL first (most explicit),
 * then falls back to NEXT_PUBLIC_API_URL, then 127.0.0.1:8100.
 */
export function getSuperadminApiBaseUrl() {
    if (typeof window !== 'undefined') {
        const host = window.location.hostname.toLowerCase();
        const protocol = window.location.protocol;
        if (host === 'localhost' ||
            host === '127.0.0.1' ||
            host.startsWith('192.168.') ||
            host.startsWith('10.') ||
            host.startsWith('100.') ||
            host.endsWith('.local') ||
            /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
            return `${protocol}//${window.location.hostname}:8100`;
        }
        if (process.env['NEXT_PUBLIC_SUPERADMIN_API_URL']) {
            return process.env['NEXT_PUBLIC_SUPERADMIN_API_URL'];
        }
    }
    if (process.env['NEXT_PUBLIC_SUPERADMIN_API_URL']) {
        return process.env['NEXT_PUBLIC_SUPERADMIN_API_URL'];
    }
    if (process.env['NEXT_PUBLIC_API_URL']) {
        return process.env['NEXT_PUBLIC_API_URL'];
    }
    return 'http://127.0.0.1:8100';
}
export const BASE_URL = getApiBaseUrl();
export const SUPERADMIN_BASE_URL = getSuperadminApiBaseUrl();
// ─── Tenant Context Management ───────────────────────────────────────────────
let activeTenantId = null;
let activeTenantSlug = null;
export function setTenantId(id) {
    activeTenantId = id !== null && id !== undefined ? String(id) : null;
    if (typeof window !== 'undefined') {
        if (activeTenantId) {
            if (typeof sessionStorage !== 'undefined')
                sessionStorage.setItem('icms_tenant_id', activeTenantId);
            if (typeof localStorage !== 'undefined')
                localStorage.setItem('icms_tenant_id', activeTenantId);
        }
        else {
            if (typeof sessionStorage !== 'undefined')
                sessionStorage.removeItem('icms_tenant_id');
            if (typeof localStorage !== 'undefined')
                localStorage.removeItem('icms_tenant_id');
        }
    }
}
export function getTenantId() {
    if (activeTenantId)
        return activeTenantId;
    if (typeof window !== 'undefined') {
        if (typeof sessionStorage !== 'undefined') {
            const fromSession = sessionStorage.getItem('icms_tenant_id');
            if (fromSession) {
                activeTenantId = fromSession;
                return activeTenantId;
            }
        }
        if (typeof localStorage !== 'undefined') {
            const fromLocal = localStorage.getItem('icms_tenant_id');
            if (fromLocal) {
                activeTenantId = fromLocal;
                return activeTenantId;
            }
        }
    }
    if (process.env['NEXT_PUBLIC_TENANT_ID']) {
        activeTenantId = String(process.env['NEXT_PUBLIC_TENANT_ID']);
        return activeTenantId;
    }
    return null;
}
export function setTenantSlug(slug) {
    activeTenantSlug = slug;
    if (typeof window !== 'undefined') {
        if (slug) {
            if (typeof sessionStorage !== 'undefined')
                sessionStorage.setItem('icms_tenant_slug', slug);
            if (typeof localStorage !== 'undefined')
                localStorage.setItem('icms_tenant_slug', slug);
        }
        else {
            if (typeof sessionStorage !== 'undefined')
                sessionStorage.removeItem('icms_tenant_slug');
            if (typeof localStorage !== 'undefined')
                localStorage.removeItem('icms_tenant_slug');
        }
    }
}
export function getTenantSlug() {
    if (activeTenantSlug)
        return activeTenantSlug;
    if (typeof window !== 'undefined') {
        if (typeof sessionStorage !== 'undefined') {
            const fromSession = sessionStorage.getItem('icms_tenant_slug');
            if (fromSession) {
                activeTenantSlug = fromSession;
                return activeTenantSlug;
            }
        }
        if (typeof localStorage !== 'undefined') {
            const fromLocal = localStorage.getItem('icms_tenant_slug');
            if (fromLocal) {
                activeTenantSlug = fromLocal;
                return activeTenantSlug;
            }
        }
    }
    return process.env['NEXT_PUBLIC_TENANT_SLUG'] || null;
}
export function initApiClient(options) {
    if (options?.tenantId !== undefined && options?.tenantId !== null) {
        setTenantId(options.tenantId);
    }
    if (options?.tenantSlug !== undefined && options?.tenantSlug !== null) {
        setTenantSlug(options.tenantSlug);
    }
}
// ─── Token Management ────────────────────────────────────────────────────────
let activeToken = null;
let activeRefreshToken = null;
export function getToken() {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        return localStorage.getItem('icms_token') || activeToken;
    }
    return activeToken;
}
export function setToken(token) {
    activeToken = token;
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        if (token)
            localStorage.setItem('icms_token', token);
        else
            localStorage.removeItem('icms_token');
    }
}
export function getRefreshToken() {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        return localStorage.getItem('icms_refresh_token') || activeRefreshToken;
    }
    return activeRefreshToken;
}
export function setRefreshToken(refreshToken) {
    activeRefreshToken = refreshToken;
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        if (refreshToken)
            localStorage.setItem('icms_refresh_token', refreshToken);
        else
            localStorage.removeItem('icms_refresh_token');
    }
}
// In-flight refresh promise to prevent multiple concurrent token rotation calls
let refreshPromise = null;
async function attemptTokenRefresh() {
    if (refreshPromise) {
        return refreshPromise;
    }
    const refreshToken = getRefreshToken();
    if (!refreshToken) {
        return null;
    }
    refreshPromise = (async () => {
        try {
            const primaryBaseUrl = getApiBaseUrl();
            const currentTenantId = getTenantId();
            const currentTenantSlug = getTenantSlug();
            const refreshHeaders = {
                'Content-Type': 'application/json',
            };
            if (currentTenantId) {
                refreshHeaders['X-Tenant-ID'] = currentTenantId;
            }
            if (currentTenantSlug) {
                refreshHeaders['x-tenant-slug'] = currentTenantSlug;
            }
            const res = await fetch(`${primaryBaseUrl}/api/auth/refresh`, {
                method: 'POST',
                headers: refreshHeaders,
                body: JSON.stringify({ refresh_token: refreshToken }),
            });
            if (!res.ok) {
                if (res.status === 503) {
                    // Maintenance, not a bad session: keep the user signed in and tell the app.
                    refreshBlockedByMaintenance = true;
                    try {
                        const body = await res.json();
                        raiseMaintenance(typeof body?.detail === 'string' ? body.detail : 'The platform is under maintenance.');
                    }
                    catch {
                        raiseMaintenance('The platform is under maintenance.');
                    }
                }
                return null;
            }
            const data = await res.json();
            if (data && data.access_token) {
                setToken(data.access_token);
                if (data.refresh_token) {
                    setRefreshToken(data.refresh_token);
                }
                return data.access_token;
            }
            return null;
        }
        catch {
            return null;
        }
        finally {
            refreshPromise = null;
        }
    })();
    return refreshPromise;
}
function handleAuthFailure() {
    setToken(null);
    setRefreshToken(null);
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('uniex:unauthorized'));
        const pathname = window.location.pathname;
        if (!pathname.includes('/login') && !pathname.includes('/register')) {
            const search = window.location.search;
            const redirectTarget = pathname + search;
            const loginUrl = `/login?redirect=${encodeURIComponent(redirectTarget)}`;
            window.location.href = loginUrl;
        }
    }
}
export function isDevelopmentEnvironment() {
    if (process.env['NODE_ENV'] === 'development')
        return true;
    if (typeof window !== 'undefined') {
        const host = window.location.hostname.toLowerCase();
        if (host === 'localhost' ||
            host === '127.0.0.1' ||
            host.startsWith('192.168.') ||
            host.startsWith('10.') ||
            host.startsWith('100.') ||
            /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
            return true;
        }
    }
    return false;
}
let refreshBlockedByMaintenance = false;
const maintenanceListeners = new Set();
/** Subscribe to "the platform is in maintenance" signals raised by any API call that gets a maintenance 503. */
export function onMaintenance(listener) {
    maintenanceListeners.add(listener);
    return () => { maintenanceListeners.delete(listener); };
}
const lockListeners = new Set();
/** Subscribe to "this organisation has been locked" (suspended / expired / cancelled) signals. */
export function onTenantLocked(listener) {
    lockListeners.add(listener);
    return () => { lockListeners.delete(listener); };
}
function raiseLocked(lock) {
    lockListeners.forEach(l => { try {
        l(lock);
    }
    catch { /* listener errors must not break requests */ } });
}
function raiseMaintenance(message) {
    maintenanceListeners.forEach(l => { try {
        l({ active: true, message });
    }
    catch { /* listener errors must not break requests */ } });
}
/** Current maintenance status (public, always reachable). Returns null when it cannot be read. */
export async function fetchMaintenanceStatus() {
    try {
        const res = await fetch(`${getApiBaseUrl()}/api/public/tenant/maintenance`, { cache: 'no-store' });
        if (!res.ok)
            return null;
        return (await res.json());
    }
    catch {
        return null;
    }
}
export async function request(path, options = {}) {
    const token = getToken();
    const tenantId = getTenantId();
    const tenantSlug = getTenantSlug();
    const headers = {
        ...(tenantSlug ? { 'x-tenant-slug': tenantSlug } : {}),
        ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}),
        ...options.headers,
    };
    if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    }
    if (token) {
        headers['Authorization'] = headers['Authorization'] || `Bearer ${token}`;
    }
    const primaryBaseUrl = getApiBaseUrl();
    let res;
    try {
        res = await fetch(`${primaryBaseUrl}${path}`, {
            ...options,
            headers,
        });
    }
    catch (primaryErr) {
        if (isDevelopmentEnvironment()) {
            const altBaseUrl = primaryBaseUrl.includes('localhost')
                ? primaryBaseUrl.replace('localhost', '127.0.0.1')
                : primaryBaseUrl.includes('127.0.0.1')
                    ? primaryBaseUrl.replace('127.0.0.1', 'localhost')
                    : null;
            if (altBaseUrl) {
                try {
                    res = await fetch(`${altBaseUrl}${path}`, {
                        ...options,
                        headers,
                    });
                }
                catch {
                    throw new Error('Unable to connect to server. Please check your network connection or try again.');
                }
            }
            else {
                throw new Error('Unable to connect to server. Please check your network connection or try again.');
            }
        }
        else {
            if (primaryErr instanceof TypeError || primaryErr?.name === 'TypeError') {
                throw new Error('Unable to connect to server. Please check your network connection or try again.');
            }
            throw primaryErr;
        }
    }
    // Handle 401 Unauthorized with token auto-refresh and redirect
    if (res.status === 401) {
        const isAuthEndpoint = path.includes('/api/auth/login') ||
            path.includes('/api/auth/refresh') ||
            path.includes('/api/auth/phone/otp/verify') ||
            path.includes('/api/auth/register');
        if (!isAuthEndpoint) {
            refreshBlockedByMaintenance = false;
            const newAccessToken = await attemptTokenRefresh();
            if (!newAccessToken && refreshBlockedByMaintenance) {
                throw new Error('The platform is under maintenance. Please try again shortly.');
            }
            if (newAccessToken) {
                const retryHeaders = {
                    ...headers,
                    Authorization: `Bearer ${newAccessToken}`,
                };
                const retryRes = await fetch(`${primaryBaseUrl}${path}`, {
                    ...options,
                    headers: retryHeaders,
                });
                if (retryRes.ok) {
                    if (retryRes.status === 204)
                        return undefined;
                    return retryRes.json();
                }
                res = retryRes;
            }
            else {
                handleAuthFailure();
            }
        }
        else {
            handleAuthFailure();
        }
    }
    if (res.status === 403) {
        const locked = res.headers.get('x-tenant-locked');
        if (locked) {
            let message = 'Access to this organisation is currently blocked.';
            try {
                const body = await res.clone().json();
                if (typeof body?.detail === 'string')
                    message = body.detail;
            }
            catch { /* keep default */ }
            raiseLocked({ status: locked, message });
        }
    }
    if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
            const text = await res.text();
            try {
                const err = JSON.parse(text);
                if (res.status === 503 && err && err.maintenance === true) {
                    raiseMaintenance(typeof err.detail === 'string' ? err.detail : 'The platform is under maintenance.');
                }
                if (typeof err.detail === 'string') {
                    detail = err.detail;
                }
                else if (Array.isArray(err.detail)) {
                    detail = err.detail.map((e) => e.msg || JSON.stringify(e)).join(', ');
                }
                else if (typeof err.detail === 'object' && err.detail !== null) {
                    detail = JSON.stringify(err.detail);
                }
                else if (err.message) {
                    detail = err.message;
                }
            }
            catch {
                if (text && !text.includes('<!DOCTYPE') && !text.includes('<html')) {
                    detail = text.slice(0, 150);
                }
            }
        }
        catch { }
        throw new Error(detail);
    }
    if (res.status === 204)
        return undefined;
    const text = await res.text();
    try {
        return JSON.parse(text);
    }
    catch {
        throw new Error(`Invalid response format from server (${res.status})`);
    }
}
//# sourceMappingURL=core.js.map