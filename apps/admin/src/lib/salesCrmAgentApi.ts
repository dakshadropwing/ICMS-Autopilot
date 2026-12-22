import { request } from '@uniex/api-client';

export type SalesCrmSection = 'pipeline' | 'leads' | 'quotations' | 'quotations_verify' | 'customers' | 'analytics';

export interface SalesCrmAgentMessageIn {
  section: SalesCrmSection;
  message: string;
  session_id?: string;
  context_id?: number;
  period?: '7d' | '30d' | '90d' | 'all';
  idempotency_key?: string;
}

export interface SalesCrmAgentConfirmIn {
  confirmation_token: string;
  section?: SalesCrmSection;
  idempotency_key?: string;
}

export interface SalesCrmAgentOut {
  reply: string;
  session_id: string;
  section: SalesCrmSection;
  intent: string;
  status:
    | 'ok'
    | 'needs_more_info'
    | 'needs_confirmation'
    | 'action_taken'
    | 'invalid_input'
    | 'unavailable'
    | 'forbidden';
  missing_fields: string[];
  pending_confirmation: boolean;
  confirmation_token?: string | null;
  confirmation_expires_at?: string | null;
  preview?: Record<string, any> | null;
  action_result?: Record<string, any> | null;
}

export interface SalesCrmOverviewOut {
  section: SalesCrmSection;
  tenant_id: number;
  metrics: Record<string, any>;
  highlights: string[];
}

export const salesCrmAgentApi = {
  sendMessage: (payload: SalesCrmAgentMessageIn) =>
    request<SalesCrmAgentOut>('/api/ai/sales-crm/message', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmAction: (payload: SalesCrmAgentConfirmIn) =>
    request<SalesCrmAgentOut>('/api/ai/sales-crm/confirm', {
      method: 'POST',
      headers: payload.idempotency_key ? { 'Idempotency-Key': payload.idempotency_key } : undefined,
      body: JSON.stringify(payload),
    }),

  getOverview: (section: SalesCrmSection, period = '30d') =>
    request<SalesCrmOverviewOut>(
      `/api/ai/sales-crm/overview?section=${encodeURIComponent(section)}&period=${encodeURIComponent(period)}`,
    ),
};
