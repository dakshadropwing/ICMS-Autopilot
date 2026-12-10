/**
 * @uniex/tenant-config
 *
 * Shared tenant configuration and metadata.
 * Fetched from backend and cached by all apps.
 */

export type {
  TenantConfig,
  TenantBranding,
  TenantFeatureFlags,
  TenantContext,
  TenantContextValue,
  PublicTenantConfig,
} from './types';

export {
  getTenantConfig,
  resolveTenant,
  extractTenantSubdomain,
  cacheTenantConfig,
  getCachedTenantConfig,
  sanitizeThemeCss,
  applyBrandingToDocument,
} from './utils';

export {
  TenantProvider,
  useTenant,
  useTenantConfig,
  type TenantProviderProps,
} from './provider';
