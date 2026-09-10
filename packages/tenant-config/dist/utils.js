/**
 * Tenant configuration utilities
 *
 * Implements actual tenant API calls and resolution.
 */
// Use env var for API URL, defaulting to standard dev port
const API_BASE_URL = process.env['NEXT_PUBLIC_API_URL'] || 'http://localhost:8000';
export async function getTenantConfig(serverHost) {
    try {
        const host = serverHost || resolveTenant()?.domain;
        if (!host)
            return null;
        // We send the host in the header for the backend to resolve
        const response = await fetch(`${API_BASE_URL}/api/tenant/public/config`, {
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                // In browser, host header is set automatically, but origin might be used by backend
            },
        });
        if (!response.ok) {
            console.warn('Failed to fetch tenant config:', response.statusText);
            return null;
        }
        const data = await response.json();
        return {
            id: data.tenant_id,
            name: data.company_name,
            domain: host,
            status: 'active', // Derived or default
            tier: 'starter',
            branding: {
                name: data.company_name,
                logo_url: data.branding.logo_url,
                favicon_url: data.branding.favicon_url,
                primary_color: data.branding.primary_color,
                secondary_color: data.branding.secondary_color,
                contact_email: data.email || data.branding.contact_email,
                contact_phone: data.phone || data.branding.contact_phone,
                support_url: data.branding.support_url,
                custom_domain: data.branding.custom_domain,
            },
            features: {
                payment_mock_mode: data.payment_mock_mode,
                is_production: data.is_production
            },
            created_at: new Date().toISOString(),
        };
    }
    catch (error) {
        console.error('Error fetching tenant config:', error);
        return null;
    }
}
export function resolveTenant() {
    // Resolve tenant from window location
    if (typeof window === 'undefined')
        return null;
    const host = window.location.host;
    // Clean port if present to get just the domain
    const domain = host ? (host.split(':')[0] ?? '') : '';
    return { id: 0, domain }; // ID is resolved by backend, returning 0 as placeholder
}
export function cacheTenantConfig(tenant) {
    if (typeof window === 'undefined')
        return;
    // We can cache it globally for the domain
    sessionStorage.setItem(`tenant_config_${tenant.domain}`, JSON.stringify(tenant));
}
export function getCachedTenantConfig(domain) {
    if (typeof window === 'undefined')
        return null;
    const cached = sessionStorage.getItem(`tenant_config_${domain}`);
    return cached ? JSON.parse(cached) : null;
}
//# sourceMappingURL=utils.js.map