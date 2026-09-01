/**
 * Storage utilities for authentication tokens
 *
 * Phase 1: localStorage (temporary)
 * Phase 7: httpOnly cookies (production)
 */

const TOKEN_KEY = 'icms_token';
const REFRESH_KEY = 'icms_refresh_token';

export function getAuthHeader(): Record<string, string> {
  // TODO: Implement based on storage mechanism
  // Phase 1: read from localStorage
  // Phase 7: read from cookies (automatic in requests)
  console.warn('getAuthHeader not yet implemented in @uniex/auth');
  return {};
}

export function setAuthCookie(token: string, refreshToken?: string): void {
  // TODO: Implement based on Phase 7 requirements
  // Set httpOnly, Secure, SameSite flags
  console.warn('setAuthCookie not yet implemented in @uniex/auth');
}

export function clearAuthCookie(): void {
  // TODO: Implement cookie clearing
  console.warn('clearAuthCookie not yet implemented in @uniex/auth');
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}
