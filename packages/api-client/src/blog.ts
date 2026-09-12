/**
 * Blog post CRUD — public reads (Redis-cached on the backend) and admin
 * management.
 */

import { request } from './core';
import type { BlogPost, BlogPostCreate, BlogPostUpdate } from './types';

/** Builds a query string, dropping undefined/null values instead of
 * stringifying them as the literal "undefined". */
function toQueryString(params: Record<string, unknown>): string {
  const usable: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') usable[key] = String(value);
  }
  const qs = new URLSearchParams(usable).toString();
  return qs ? `?${qs}` : '';
}

export const blogApi = {
  list: (params?: { category?: string; search?: string; limit?: number; skip?: number }) =>
    request<BlogPost[]>(`/api/blog/posts${toQueryString(params || {})}`),

  get: (slug: string) => request<BlogPost>(`/api/blog/posts/${encodeURIComponent(slug)}`),

  adminList: (params?: { search?: string }) =>
    request<BlogPost[]>(`/api/blog/admin/posts${toQueryString(params || {})}`),

  adminCreate: (data: BlogPostCreate) =>
    request<BlogPost>('/api/blog/admin/posts', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminUpdate: (id: number, data: BlogPostUpdate) =>
    request<BlogPost>(`/api/blog/admin/posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  adminDelete: (id: number) =>
    request<void>(`/api/blog/admin/posts/${id}`, { method: 'DELETE' }),
};
