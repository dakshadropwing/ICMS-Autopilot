/**
 * Tenant configuration utilities
 *
 * To be implemented with actual tenant API calls.
 */

import type { TenantConfig } from './types';

export async function getTenantConfig(tenantId: number): Promise<TenantConfig | null> {
  // TODO: Implement actual API call to fetch tenant config
  // GET /api/superadmin/tenants/{tenantId}
  console.warn('getTenantConfig not yet implemented in @uniex/tenant-config');
  return null;
}

export function resolveTenant(): { id: number; domain: string } | null {
  // TODO: Implement tenant resolution from:
  // 1. Host header (request context)
  // 2. URL path parameter
  // 3. Cookie
  // 4. Window location (for browser)
  if (typeof window === 'undefined') return null;

  const host = window.location.host;
  console.warn(`resolveTenant from host: ${host} - not yet implemented`);
  return null;
}

export function cacheTenantConfig(tenant: TenantConfig): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(`tenant_${tenant.id}`, JSON.stringify(tenant));
}

export function getCachedTenantConfig(tenantId: number): TenantConfig | null {
  if (typeof window === 'undefined') return null;
  const cached = sessionStorage.getItem(`tenant_${tenantId}`);
  return cached ? JSON.parse(cached) : null;
}
