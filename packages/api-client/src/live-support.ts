/**
 * Tenant / Customer Live Support API
 */

import { request, getApiBaseUrl } from './core';
import type { LiveConversation, LiveMessage, LiveConversationDetail } from './types';

export const tenantLiveSupportApi = {
  listConversations: (status?: string) =>
    request<LiveConversation[]>(
      `/api/support/live/conversations${status ? `?status=${status}` : ''}`
    ),

  inbox: () =>
    request<LiveConversation[]>('/api/support/live/inbox'),

  getConversation: (id: number) =>
    request<LiveConversationDetail>(`/api/support/live/conversations/${id}`),

  sendMessage: (id: number, body: string, attachment_url?: string) =>
    request<LiveMessage>(`/api/support/live/conversations/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, attachment_url }),
    }),

  setStatus: (id: number, status: 'open' | 'pending' | 'resolved' | 'closed') =>
    request<LiveConversation>(`/api/support/live/conversations/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  createConversation: (data: { subject?: string; message: string; priority?: string }) =>
    request<LiveConversationDetail>('/api/support/live/conversations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  assignAgent: (id: number, agent_id: number) =>
    request<LiveConversation>(`/api/support/live/conversations/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ agent_id }),
    }),
};

/**
 * Build the WebSocket URL for a live-support conversation room (Tenant/Customer),
 * carrying the caller's JWT as a query param.
 */
export function tenantSupportWsUrl(conversationId: number): string {
  const httpBase = getApiBaseUrl();
  const wsBase = httpBase.replace(/^http/i, 'ws');
  let token = '';
  if (typeof window !== 'undefined') {
    // Both admin and customer portal use icms_token for auth
    token = localStorage.getItem('icms_token') || '';
  }
  return `${wsBase}/api/support/live/ws/${conversationId}?token=${encodeURIComponent(token)}`;
}
