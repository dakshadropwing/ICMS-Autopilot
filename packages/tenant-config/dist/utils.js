/**
 * Tenant configuration utilities
 *
 * Implements tenant resolution, API client synchronization, and branding application.
 */
import { setTenantId, setTenantSlug } from '@uniex/api-client';
import { setStoredTenantId } from '@uniex/auth';
const API_BASE_URL = process.env['NEXT_PUBLIC_API_URL'] || 'http://localhost:8000';
const RESERVED_SUBDOMAINS = new Set([
    'www',
    'api',
    'apiuniex',
    'admin',
    'superadmin',
    'super-admin',
    'portal',
    'app',
    'localhost',
    '127.0.0.1',
]);
/**
 * Extract tenant subdomain slug from host string (e.g., "acme.uniex.in" -> "acme").
 */
export function extractTenantSubdomain(host) {
    if (typeof window === 'undefined' && !host)
        return null;
    const targetHost = (host || (typeof window !== 'undefined' ? window.location.host : '')).toLowerCase();
    if (!targetHost)
        return null;
    const domain = targetHost.split(':')[0] || '';
    const parts = domain.split('.');
    // e.g. "acme.uniex.in" (3 parts) -> "acme"
    // e.g. "acme.localhost" (2 parts) -> "acme"
    if (parts.length >= 2) {
        const sub = parts[0];
        if (sub && !RESERVED_SUBDOMAINS.has(sub)) {
            return sub;
        }
    }
    return null;
}
export function resolveTenant() {
    if (typeof window === 'undefined')
        return null;
    const host = window.location.host;
    const domain = host ? (host.split(':')[0] ?? '') : '';
    const subSlug = extractTenantSubdomain(host);
    // Check query parameter override (?tenant=... or ?domain=...)
    try {
        const params = new URLSearchParams(window.location.search);
        const qTenant = params.get('tenant') || params.get('tenant_id') || params.get('tenant_slug');
        if (qTenant) {
            const isNum = /^\d+$/.test(qTenant);
            return {
                id: isNum ? parseInt(qTenant, 10) : 0,
                domain,
                slug: qTenant,
            };
        }
    }
    catch { }
    const envSlug = process.env['NEXT_PUBLIC_TENANT_SLUG'];
    const envId = process.env['NEXT_PUBLIC_TENANT_ID'];
    return {
        id: envId ? parseInt(envId, 10) : 0,
        domain,
        slug: subSlug || envSlug || undefined,
    };
}
export async function getTenantConfig(serverHost) {
    try {
        const resolved = resolveTenant();
        const host = serverHost || resolved?.domain;
        const slug = resolved?.slug || process.env['NEXT_PUBLIC_TENANT_SLUG'];
        const tenantId = resolved?.id || process.env['NEXT_PUBLIC_TENANT_ID'];
        const headers = {
            Accept: 'application/json',
        };
        if (tenantId && String(tenantId) !== '0') {
            headers['X-Tenant-ID'] = String(tenantId);
        }
        if (slug) {
            headers['x-tenant-slug'] = slug;
        }
        const queryDomain = host ? `?domain=${encodeURIComponent(host)}` : '';
        const response = await fetch(`${API_BASE_URL}/api/public/tenant/config${queryDomain}`, {
            method: 'GET',
            headers,
        });
        if (!response.ok) {
            // Fallback try legacy /api/tenant/public/config alias
            const altResponse = await fetch(`${API_BASE_URL}/api/tenant/public/config${queryDomain}`, {
                method: 'GET',
                headers,
            });
            if (!altResponse.ok) {
                return null;
            }
            return processConfigResponse(await altResponse.json(), host, slug);
        }
        return processConfigResponse(await response.json(), host, slug);
    }
    catch (error) {
        console.error('Error fetching tenant config:', error);
        return null;
    }
}
function processConfigResponse(data, host, requestedSlug) {
    const tenantId = data.tenant_id || 1;
    const tenantSlug = requestedSlug || data.slug || process.env['NEXT_PUBLIC_TENANT_SLUG'] || 'uniex';
    // Synchronize with API client and Auth storage immediately so all future calls attach X-Tenant-ID
    setTenantId(tenantId);
    setTenantSlug(tenantSlug);
    setStoredTenantId(tenantId);
    const config = {
        id: tenantId,
        name: data.company_name || 'ICMS-AUTOPILOT',
        slug: tenantSlug,
        domain: host || '',
        status: 'active',
        tier: 'starter',
        branding: {
            name: data.company_name,
            logo_url: data.branding?.logo_url,
            favicon_url: data.branding?.favicon_url,
            primary_color: data.branding?.primary_color || '#1F7A3D',
            secondary_color: data.branding?.secondary_color,
            contact_email: data.email || data.branding?.contact_email,
            contact_phone: data.phone || data.branding?.contact_phone,
            support_url: data.branding?.support_url,
            custom_domain: data.branding?.custom_domain,
            theme_css: data.branding?.theme_css,
            white_label_portal_name: data.branding?.white_label_portal_name,
        },
        features: {
            payment_mock_mode: Boolean(data.payment_mock_mode),
            is_production: Boolean(data.is_production),
        },
        created_at: new Date().toISOString(),
    };
    cacheTenantConfig(config);
    return config;
}
export function cacheTenantConfig(tenant) {
    if (typeof window === 'undefined')
        return;
    try {
        sessionStorage.setItem(`tenant_config_${tenant.id}`, JSON.stringify(tenant));
        if (tenant.domain) {
            sessionStorage.setItem(`tenant_config_${tenant.domain}`, JSON.stringify(tenant));
        }
    }
    catch { }
}
export function getCachedTenantConfig(domainOrId) {
    if (typeof window === 'undefined')
        return null;
    try {
        const cached = sessionStorage.getItem(`tenant_config_${domainOrId}`);
        return cached ? JSON.parse(cached) : null;
    }
    catch {
        return null;
    }
}
const SAFE_THEME_FORBIDDEN = [/</, />/, /url\s*\(/i, /expression\s*\(/i, /@import/i, /javascript:/i, /behaviou?r/i, /-moz-binding/i, /\\/];
const SAFE_THEME_DECLARATION = /^\s*(--(?:brand|color)-[a-z0-9-]+)\s*:\s*([^;{}<>"'\\]+?)\s*$/i;
export function sanitizeThemeCss(css) {
    if (!css)
        return '';
    const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
    if (SAFE_THEME_FORBIDDEN.some((re) => re.test(cleaned)))
        return '';
    const unwrapped = cleaned.replace(/:root\s*\{|\}/g, '');
    const decls = unwrapped
        .split(';')
        .map((decl) => SAFE_THEME_DECLARATION.exec(decl))
        .filter((m) => m !== null && !SAFE_THEME_FORBIDDEN.some((re) => re.test(m[2])))
        .map((m) => `${m[1]}: ${m[2]};`);
    return decls.length ? `:root { ${decls.join(' ')} }` : '';
}
export function applyBrandingToDocument(branding) {
    if (typeof document === 'undefined')
        return;
    if (branding.primary_color) {
        const primary = branding.primary_color;
        document.documentElement.style.setProperty('--brand-primary', primary);
        document.documentElement.style.setProperty('--brand-blue', primary);
        // Compute hover/darker shade (darken by 25%)
        const hex = primary.replace('#', '');
        if (hex.length === 6) {
            const r = Math.max(0, Math.round(parseInt(hex.slice(0, 2), 16) * 0.75));
            const g = Math.max(0, Math.round(parseInt(hex.slice(2, 4), 16) * 0.75));
            const b = Math.max(0, Math.round(parseInt(hex.slice(4, 6), 16) * 0.75));
            const darken = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
            document.documentElement.style.setProperty('--brand-hover', darken);
            document.documentElement.style.setProperty('--brand-blue-dark', darken);
            // Contrast text
            const lum = 0.299 * (r / 255) + 0.587 * (g / 255) + 0.114 * (b / 255);
            document.documentElement.style.setProperty('--brand-blue-text', lum > 0.55 ? '#0F2B13' : '#ffffff');
        }
    }
    if (branding.theme_css) {
        const safeCss = sanitizeThemeCss(branding.theme_css);
        if (safeCss) {
            let style = document.getElementById('tenant-dynamic-theme-css');
            if (!style) {
                style = document.createElement('style');
                style.id = 'tenant-dynamic-theme-css';
                document.head.appendChild(style);
            }
            style.textContent = safeCss;
        }
    }
    if (branding.favicon_url) {
        let link = document.querySelector("link[rel~='icon']");
        if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
        }
        link.href = branding.favicon_url;
    }
    if (branding.white_label_portal_name) {
        document.title = branding.white_label_portal_name;
    }
}
//# sourceMappingURL=utils.js.map