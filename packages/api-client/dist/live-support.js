/**
 * Tenant / Customer Live Support API
 */
import { request, getApiBaseUrl } from './core';
export const tenantLiveSupportApi = {
    listConversations: (status) => request(`/api/support/live/conversations${status ? `?status=${status}` : ''}`),
    inbox: () => request('/api/support/live/inbox'),
    getConversation: (id) => request(`/api/support/live/conversations/${id}`),
    sendMessage: (id, body, attachment_url) => request(`/api/support/live/conversations/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, attachment_url }),
    }),
    setStatus: (id, status) => request(`/api/support/live/conversations/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
    }),
    createConversation: (data) => request('/api/support/live/conversations', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    assignAgent: (id, agent_id) => request(`/api/support/live/conversations/${id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ agent_id }),
    }),
};
/**
 * Build the WebSocket URL for a live-support conversation room (Tenant/Customer),
 * carrying the caller's JWT as a query param.
 */
export function tenantSupportWsUrl(conversationId) {
    const httpBase = getApiBaseUrl();
    const wsBase = httpBase.replace(/^http/i, 'ws');
    let token = '';
    if (typeof window !== 'undefined') {
        // Both admin and customer portal use icms_token for auth
        token = localStorage.getItem('icms_token') || '';
    }
    return `${wsBase}/api/support/live/ws/${conversationId}?token=${encodeURIComponent(token)}`;
}
//# sourceMappingURL=live-support.js.map