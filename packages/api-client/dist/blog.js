/**
 * Blog post CRUD — public reads (Redis-cached on the backend) and admin
 * management.
 */
import { request } from './core';
/** Builds a query string, dropping undefined/null values instead of
 * stringifying them as the literal "undefined". */
function toQueryString(params) {
    const usable = {};
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '')
            usable[key] = String(value);
    }
    const qs = new URLSearchParams(usable).toString();
    return qs ? `?${qs}` : '';
}
export const blogApi = {
    list: (params) => request(`/api/blog/posts${toQueryString(params || {})}`),
    get: (slug) => request(`/api/blog/posts/${encodeURIComponent(slug)}`),
    adminList: (params) => request(`/api/blog/admin/posts${toQueryString(params || {})}`),
    adminCreate: (data) => request('/api/blog/admin/posts', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    adminUpdate: (id, data) => request(`/api/blog/admin/posts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    adminDelete: (id) => request(`/api/blog/admin/posts/${id}`, { method: 'DELETE' }),
};
//# sourceMappingURL=blog.js.map