/**
 * @uniex/tenant-config
 *
 * Shared tenant configuration and metadata.
 * Fetched from backend and cached by all apps.
 */
export { getTenantConfig, resolveTenant, extractTenantSubdomain, cacheTenantConfig, getCachedTenantConfig, sanitizeThemeCss, applyBrandingToDocument, } from './utils';
export { TenantProvider, useTenant, useTenantConfig, } from './provider';
//# sourceMappingURL=index.js.map