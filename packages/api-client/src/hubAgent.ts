import { request } from './core';

export type HubAgentIntentType =
  | 'hub_create'
  | 'hub_update'
  | 'hub_status'
  | 'hub_merge'
  | 'hub_list'
  | 'handover_queue'
  | 'handover_dispatch'
  | 'handover_accept'
  | 'handover_reject'
  | 'inventory_status'
  | 'inventory_reconcile'
  | 'dispatch_hall_management'
  | 'dispatch_lane_management'
  | 'hub_staff_management'
  | 'hub_staff_transfer'
  | 'hub_report'
  | 'hub_performance'
  | 'unknown';

export type HubAgentStatusType =
  | 'ok'
  | 'needs_more_info'
  | 'needs_confirmation'
  | 'action_taken'
  | 'cancelled'
  | 'invalid_input'
  | 'unavailable'
  | 'forbidden';

export interface HubAgentMessageIn {
  message: string;
  session_id?: string;
  hub_id?: number;
  idempotency_key?: string;
}

export interface HubAgentConfirmIn {
  confirmation_token: string;
  idempotency_key?: string;
}

export interface HubAgentPreview {
  hub_id?: number;
  hub_name?: string;
  name?: string;
  code?: string;
  hub_type?: string;
  city?: string;
  daily_capacity?: number;
  manager_name?: string | null;
  updates?: Record<string, unknown>;
  current_is_active?: boolean;
  requested_is_active?: boolean;
  // Merge preview fields
  source_hub_id?: number;
  source_hub_name?: string;
  target_hub_id?: number;
  target_hub_name?: string;
  open_shipments_to_transfer?: number;
  closed_shipments_preserved?: number;
  current_inventory_count?: number;
  staff_to_transfer?: number;
  projected_target_load?: number;
  target_daily_capacity?: number;
  merged_pincodes_count?: number;
  // Handover preview fields
  handover_id?: number;
  handover_no?: string;
  status?: string;
  total_shipments?: number;
  action?: string;
  // Generic preview payloads for inventory / dispatch / staff / reports
  [key: string]: unknown;
}

export interface HubAgentActionResult {
  success?: boolean;
  idempotent_replay?: boolean;
  error?: string | null;
  hub_id?: number;
  name?: string;
  code?: string;
  is_active?: boolean;
  handover_id?: number;
  handover_no?: string;
  hall_id?: number;
  lane_id?: number;
  manifest_no?: string;
  user_id?: number;
  transferred_shipments?: number;
  transferred_staff?: number;
  [key: string]: unknown;
}

export interface HubAgentMessageOut {
  session_id: string;
  status: HubAgentStatusType | string;
  intent: HubAgentIntentType | string;
  reply: string;
  pending_confirmation: boolean;
  confirmation_token?: string | null;
  confirmation_expires_at?: string | null;
  preview?: HubAgentPreview | null;
  action_result?: HubAgentActionResult | null;
  missing_fields: string[];
}

export interface HubAgentCapabilitiesOut {
  role: string;
  tenant_id: number;
  allowed_intents: string[];
  can_manage_hubs: boolean;
  can_operate_floor: boolean;
  can_manage_staff: boolean;
}

export interface HubAgentOverviewHubItem {
  id: number;
  name: string;
  code?: string | null;
  city?: string | null;
  hub_type?: string | null;
  is_active: boolean;
  daily_capacity?: number;
  inventory_count?: number;
  over_48h_count?: number;
  pending_handovers?: number;
  open_exceptions?: number;
  staff_count?: number;
  on_duty_staff_count?: number;
}

export interface HubAgentOverviewOut {
  total_hubs: number;
  active_hubs: number;
  total_inventory: number;
  total_over_48h: number;
  total_pending_handovers: number;
  total_open_exceptions: number;
  total_staff: number;
  total_on_duty_staff: number;
  total_daily_capacity: number;
  hubs: HubAgentOverviewHubItem[];
}

export interface HubAgentContextOut {
  hub_id: number;
  hub_name: string;
  hub_code?: string | null;
  hub_type: string;
  is_active: boolean;
  capacity: Record<string, unknown>;
  operational_summary: Record<string, unknown>;
  aging_summary: Record<string, unknown>;
  report_snapshot: Record<string, unknown>;
  timestamp: string;
}

export function sendHubAgentMessage(payload: HubAgentMessageIn): Promise<HubAgentMessageOut> {
  return request<HubAgentMessageOut>('/api/ai/hub/message', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function confirmHubAgentAction(payload: HubAgentConfirmIn): Promise<HubAgentMessageOut> {
  const headers: Record<string, string> = {};
  if (payload.idempotency_key) {
    headers['Idempotency-Key'] = payload.idempotency_key;
  }
  return request<HubAgentMessageOut>('/api/ai/hub/confirm', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export function getHubAgentOverview(): Promise<HubAgentOverviewOut> {
  return request<HubAgentOverviewOut>('/api/ai/hub/overview');
}

export function getHubAgentCapabilities(): Promise<HubAgentCapabilitiesOut> {
  return request<HubAgentCapabilitiesOut>('/api/ai/hub/capabilities');
}

export function getHubAgentContext(hubId: number): Promise<HubAgentContextOut> {
  return request<HubAgentContextOut>(`/api/ai/hub/${hubId}/context`);
}

export const hubAgentApi = {
  sendMessage: sendHubAgentMessage,
  confirmAction: confirmHubAgentAction,
  getOverview: getHubAgentOverview,
  getCapabilities: getHubAgentCapabilities,
  getContext: getHubAgentContext,
};
