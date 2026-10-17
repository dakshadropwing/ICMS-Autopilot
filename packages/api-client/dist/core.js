/**
 * Core API utilities: request configuration, URL resolution, token management
 */
export function getApiBaseUrl() {
    if (typeof window !== 'undefined') {
        const host = window.location.hostname.toLowerCase();
        const protocol = window.location.protocol;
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
function getToken() {
    if (typeof window === 'undefined')
        return null;
    return localStorage.getItem('icms_token');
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
export async function request(path, options = {}) {
    const token = getToken();
    const headers = {
        'x-tenant-slug': process.env['NEXT_PUBLIC_TENANT_SLUG'] || 'uniex',
        ...options.headers,
    };
    if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
    }
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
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
    if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
            const text = await res.text();
            try {
                const err = JSON.parse(text);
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