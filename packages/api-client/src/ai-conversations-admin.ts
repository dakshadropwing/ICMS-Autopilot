/**
 * Admin Agents 1-5 — shared AI Conversation Console.
 * Read-only staff view over agent conversations (Website Customer Assistant,
 * Lead Qualification, Sales & Quotation, Customer Support,
 * Operations & Shipment) (backend/app/api/ai_conversations_admin.py).
 * INTERNAL, STAFF-ONLY — the backend route hard-requires a staff role;
 * `request()` already attaches the bearer token the same way every other
 * admin-app call does.
 *
 * `agentType` must match ALLOWED_AGENT_TYPES on the backend
 * ("website_assistant" | "lead_agent" | "quotation_agent" |
 * "customer_support_agent" | "operations_agent" | "pricing_agent" |
 * "booking_agent" | "pickup_agent" | "payment_agent" | "accounts_agent" |
 * "vendor_agent" | "qa_exception_agent" | "marketing_agent" |
 * "retention_agent" today) — the backend
 * rejects anything else with 400 rather than silently returning an
 * empty/wrong list, so a future agent mode added to the UI dropdown before
 * its backend support lands fails loudly instead of looking broken.
 *
 * Human takeover (claim/transfer/release/reply/assignment-history below) is
 * the one real mutation surface here, scoped to agent_type="website_assistant"
 * only — see the route module's docstring. Every call returns the fresh
 * AIConversationDetail re-fetched server-side after the mutation, never an
 * optimistic local patch: callers must only update UI state from the
 * resolved response (or leave it untouched on a thrown error), since
 * `request()` throws on any non-2xx (403/404/400/409) with the backend's own
 * `detail` message — there is no successful-looking result for a rejected
 * takeover action.
 */
import { request } from './core';
import type {
  AIConversationListItem,
  AIConversationDetail,
  AIConversationAssignmentEvent,
} from './types';

export type AIConsoleAgentType =
  | 'website_assistant'
  | 'lead_agent'
  | 'quotation_agent'
  | 'customer_support_agent'
  | 'operations_agent'
  | 'pricing_agent'
  | 'booking_agent'
  | 'pickup_agent'
  | 'payment_agent'
  | 'accounts_agent'
  | 'vendor_agent'
  | 'qa_exception_agent'
  | 'marketing_agent'
  | 'retention_agent';

export const aiConversationsAdminApi = {
  list: (params?: {
    agentType?: AIConsoleAgentType;
    escalatedOnly?: boolean;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.agentType) q.set('agent_type', params.agentType);
    if (params?.escalatedOnly) q.set('escalated_only', 'true');
    if (params?.search) q.set('search', params.search);
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<AIConversationListItem[]>(`/api/admin/ai-conversations${qs ? `?${qs}` : ''}`);
  },

  get: (id: number, agentType?: AIConsoleAgentType) => {
    const q = new URLSearchParams();
    if (agentType) q.set('agent_type', agentType);
    const qs = q.toString();
    return request<AIConversationDetail>(`/api/admin/ai-conversations/${id}${qs ? `?${qs}` : ''}`);
  },

  // --- Human takeover (website_assistant conversations only) ---------------
  // Each call throws (via core.request) on a rejected claim/transfer/release/
  // reply — 404 not_found, 403 forbidden, 400 invalid_input, 409
  // conflict/stale_state — with the backend's own message as Error.message.
  // Callers must only treat the resolved AIConversationDetail as success.

  claim: (id: number) =>
    request<AIConversationDetail>(`/api/admin/ai-conversations/${id}/claim`, {
      method: 'POST',
    }),

  transfer: (id: number, body: { to_user_id: number; reason?: string }) =>
    request<AIConversationDetail>(`/api/admin/ai-conversations/${id}/transfer`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  release: (id: number, body: { target: 'ai' | 'queue'; reason?: string }) =>
    request<AIConversationDetail>(`/api/admin/ai-conversations/${id}/release`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  reply: (id: number, body: { message: string }) =>
    request<AIConversationDetail>(`/api/admin/ai-conversations/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getAssignmentHistory: (id: number) =>
    request<AIConversationAssignmentEvent[]>(`/api/admin/ai-conversations/${id}/assignment-history`),
};
