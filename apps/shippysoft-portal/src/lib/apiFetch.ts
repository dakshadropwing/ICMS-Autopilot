/**
 * @deprecated Use @uniex/api-client instead.
 * This file is kept for backward compatibility.
 */

import { request } from '@uniex/api-client';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('icms_token');
}

/**
 * @deprecated Use request from @uniex/api-client instead
 */
export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  return request<T>(path, options);
}
