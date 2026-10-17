/**
 * Storage utilities for authentication tokens
 *
 * Phase 1: localStorage (temporary)
 * Phase 7: httpOnly cookies (production)
 */

const TOKEN_KEY = 'icms_token';
const REFRESH_KEY = 'icms_refresh_token';
const TENANT_KEY = 'icms_tenant_id';

export function getAuthHeader(): Record<string, string> {
  const token = getStoredToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

export function setAuthCookie(token: string, refreshToken?: string): void {
  setStoredToken(token);
  if (refreshToken) {
    setStoredRefreshToken(refreshToken);
  }
}

export function clearAuthCookie(): void {
  clearStoredTokens();
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_KEY);
}

export function setStoredRefreshToken(refreshToken: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function getStoredTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(TENANT_KEY) || localStorage.getItem(TENANT_KEY);
}

export function setStoredTenantId(tenantId: string | number): void {
  if (typeof window === 'undefined') return;
  const val = String(tenantId);
  sessionStorage.setItem(TENANT_KEY, val);
  localStorage.setItem(TENANT_KEY, val);
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

