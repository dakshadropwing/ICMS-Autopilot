import { request } from './core';

export interface OpsCustomerSummary {
  id: number;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  is_credit_approved?: boolean;
  credit_limit?: number | null;
  credit_used?: number | null;
}

export interface OpsPartyAddress {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  country?: string | null;
}

export interface OpsCarrierQuoteOption {
  courier_name: string;
  carrier_code?: string | null;
  service_name: string;
  service_tier?: string | null;
  estimated_days?: string | number | null;
  base_rate?: number | null;
  fuel_surcharge?: number | null;
  gst?: number | null;
  total_inr?: number | null;
}

export interface OpsCarrierQuote {
  courier_name: string;
  carrier_code?: string | null;
  service_name: string;
  service_tier?: string | null;
  estimated_days?: string | number | null;
  base_price?: number | null;
  base_rate?: number | null;
  fuel_surcharge?: number | null;
  remote_surcharge?: number | null;
  medicine_surcharge?: number | null;
  electronics_surcharge?: number | null;
  gst?: number | null;
  total_price: number;
}

export interface BookingPreview {
  type: 'ops_booking' | 'staff_booking';
  customer: OpsCustomerSummary;
  sender: OpsPartyAddress;
  receiver: OpsPartyAddress;
  weight_kg: number;
  chargeable_weight_kg: number;
  package_description?: string | null;
  payment_mode: string;
  quote: OpsCarrierQuote;
  available_options?: OpsCarrierQuoteOption[];
  auto_assign_pickup: boolean;
  quote_expires_at: string;
}

export interface OpsExecutiveProfile {
  id: number;
  tenant_id?: number | null;
  full_name?: string | null;
  email: string;
  phone?: string | null;
  role: string;
  is_active: boolean;
  is_on_duty: boolean;
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
  vehicle_type?: string | null;
  vehicle_number?: string | null;
  open_pickups_count?: number;
}

export interface OpsOpenPickupJob {
  shipment_id: number;
  booking_number: string;
  awb_number?: string | null;
  status: string;
  sender_name?: string | null;
  sender_city?: string | null;
  sender_pincode?: string | null;
  pickup_date?: string | null;
  pickup_slot?: string | null;
}

export interface ExecutiveStatusPreview {
  type: 'toggle_executive' | 'executive_status';
  executive: OpsExecutiveProfile;
  requested_is_active: boolean;
  requested_is_on_duty: boolean;
  open_pickups_count: number;
  open_pickups: OpsOpenPickupJob[];
  requires_impact_resolution: boolean;
  resolution?: 'unassign' | 'reassign' | 'keep_manual' | null;
  reassign_to_executive_id?: number | null;
  impact_warning?: string | null;
}

export interface DayEndReportPickupRow {
  rider_id?: number | null;
  rider_name: string;
  assigned: number;
  picked: number;
  pending: number;
  payment_cash: number;
  payment_bank: number;
  pending_amount?: number;
}

export interface DayEndClosureBlocker {
  code: string;
  severity: string;
  amount?: number | null;
  count?: number | null;
  message: string;
}

export interface DayEndHistoryEntry {
  date: string;
  closed_at?: string | null;
  closed_by?: string | null;
  total_bookings: number;
  total_revenue: number;
  gross_profit: number;
  health_score: number;
  flags_count?: number;
  notes?: string | null;
}

export interface DayEndSummaryMetrics {
  date: string;
  total_bookings: number;
  pending: number;
  total_revenue: number;
  net_revenue: number;
  gst_collected: number;
  carrier_costs: number;
  gross_profit: number;
  gross_margin_percentage: number;
  staff_incentives?: number;
  picked_up?: number;
  in_transit?: number;
  delivered?: number;
  cancelled?: number;
  ndr: number;
  cash_collected: number;
  cash_unreconciled: number;
  bank_collected: number;
  pending_amount: number;
  pickups?: DayEndReportPickupRow[];
  is_closed: boolean;
}

export interface DayEndReport {
  type: 'day_end_report';
  report: DayEndSummaryMetrics;
  health_score: number;
  flags: string[];
  blockers: DayEndClosureBlocker[];
  history?: DayEndHistoryEntry[];
}

export interface ClosurePreview {
  type: 'close_day_end' | 'close_day_end_report';
  date: string;
  is_closed: boolean;
  health_score: number;
  flags: string[];
  blockers: DayEndClosureBlocker[];
  report: DayEndSummaryMetrics;
}

export type OpsLogisticsPreview =
  | BookingPreview
  | ExecutiveStatusPreview
  | DayEndReport
  | ClosurePreview;

export interface OpsActionResult {
  success?: boolean;
  idempotent_replay?: boolean;
  error?: string | null;
  // Booking action fields
  shipment_id?: number;
  booking_number?: string;
  awb_number?: string;
  customer_id?: number;
  courier_name?: string;
  service_name?: string;
  total_price?: number;
  payment_mode?: string;
  status?: string;
  assigned_rider_id?: number | null;
  assigned_rider_name?: string | null;
  hub_id?: number | null;
  assignment_pending_reason?: string | null;
  // Executive action fields
  executive?: OpsExecutiveProfile;
  is_active?: boolean;
  is_on_duty?: boolean;
  impact_summary?: {
    resolution?: string | null;
    affected_shipments?: number;
    reassign_to_executive_id?: number | null;
    sessions_revoked?: number;
  };
  executives?: OpsExecutiveProfile[];
  // Day-end / closure fields
  date?: string;
  is_closed?: boolean;
  already_closed?: boolean;
  health_score?: number;
  flags?: string[];
  blockers?: DayEndClosureBlocker[];
  closed_at?: string | null;
  closed_by?: string | null;
  message?: string | null;
  report?: DayEndSummaryMetrics;
  history?: DayEndHistoryEntry[];
  today?: DayEndSummaryMetrics;
}

export interface AgentMessageResponse {
  session_id: string;
  status: string;
  intent: string;
  reply: string;
  pending_confirmation: boolean;
  confirmation_token?: string | null;
  confirmation_expires_at?: string | null;
  preview?: OpsLogisticsPreview | null;
  action_result?: OpsActionResult | null;
  draft_summary?: Record<string, unknown> | null;
  missing_fields: string[];
}

export type ConfirmationResponse = AgentMessageResponse;

export interface OperationalOverview {
  tenant_id: number;
  unassigned_pickup_count: number;
  active_executive_count: number;
  inactive_executive_count: number;
  on_duty_executive_count: number;
  day_end_date: string;
  day_end_is_closed: boolean;
  eod_health_score: number;
  eod_flags_count: number;
}

export interface OpsLogisticsMessageIn {
  message: string;
  session_id?: string;
  idempotency_key?: string;
}

export interface OpsLogisticsConfirmIn {
  confirmation_token: string;
  idempotency_key?: string;
}

export interface OpsLogisticsCapabilities {
  role: string;
  tenant_id: number;
  agent_name: string;
  allowed_actions: string[];
  booking_enabled: boolean;
  fleet_enabled: boolean;
  day_end_enabled: boolean;
  eod_closure_enabled: boolean;
}

export interface OpsLogisticsConversationItem {
  session_id: string;
  title: string;
  last_message_at: string;
  message_count: number;
  last_intent?: string | null;
  last_preview?: string | null;
  pending_confirmation: boolean;
}

export interface OpsLogisticsConversationDetail {
  session_id: string;
  last_intent?: string | null;
  pending_confirmation: boolean;
  messages: Array<{
    role: string;
    content: string;
    created_at?: string | null;
    tool_calls?: Record<string, unknown> | null;
  }>;
}

export function sendOpsLogisticsMessage(
  payload: OpsLogisticsMessageIn,
): Promise<AgentMessageResponse> {
  return request<AgentMessageResponse>('/api/ai/ops-logistics/message', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function confirmOpsLogisticsAction(
  payload: OpsLogisticsConfirmIn,
): Promise<ConfirmationResponse> {
  const headers: Record<string, string> = {};
  if (payload.idempotency_key) {
    headers['Idempotency-Key'] = payload.idempotency_key;
  }
  return request<ConfirmationResponse>('/api/ai/ops-logistics/confirm', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export function getOpsLogisticsOverview(): Promise<OperationalOverview> {
  return request<OperationalOverview>('/api/ai/ops-logistics/overview');
}

export function getOpsLogisticsCapabilities(): Promise<OpsLogisticsCapabilities> {
  return request<OpsLogisticsCapabilities>('/api/ai/ops-logistics/capabilities');
}

export function getOpsLogisticsHistory(limit = 20): Promise<OpsLogisticsConversationItem[]> {
  return request<OpsLogisticsConversationItem[]>(
    `/api/ai/ops-logistics/history?limit=${limit}`,
  );
}

export function getOpsLogisticsConversation(
  sessionId: string,
): Promise<OpsLogisticsConversationDetail> {
  return request<OpsLogisticsConversationDetail>(
    `/api/ai/ops-logistics/conversations/${encodeURIComponent(sessionId)}`,
  );
}

export const opsLogisticsApi = {
  sendMessage: sendOpsLogisticsMessage,
  confirmAction: confirmOpsLogisticsAction,
  getOverview: getOpsLogisticsOverview,
  getCapabilities: getOpsLogisticsCapabilities,
  getHistory: getOpsLogisticsHistory,
  getConversation: getOpsLogisticsConversation,
};
