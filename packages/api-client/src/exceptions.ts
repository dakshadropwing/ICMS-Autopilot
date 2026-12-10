/**
 * Operational Exceptions — admin workspace client.
 * Mirrors backend/app/schemas/exceptions.py and backend/app/api/exceptions.py
 * exactly — every mutation goes through the real, persisted Exception_
 * lifecycle, the same service the QA/Exception Agent's tools call.
 */
import { request } from './core';

export interface ExceptionRecord {
  id: number;
  exception_type: string;
  severity?: string | null;
  status?: string | null;
  shipment_id?: number | null;
  cash_transaction_id?: number | null;
  title: string;
  detail?: string | null;
  resolved_by_id?: number | null;
  resolved_at?: string | null;
  resolution_note?: string | null;
  assigned_to_id?: number | null;
  assigned_at?: string | null;
  escalated_to_id?: number | null;
  escalated_at?: string | null;
  escalation_reason?: string | null;
  created_at?: string | null;
}

export interface ExceptionResolveResult {
  exception: ExceptionRecord;
  already_resolved: boolean;
  release_gate_ready?: boolean | null;
}

export const exceptionsApi = {
  list: (params?: {
    status?: string;
    severity?: string;
    exceptionType?: string;
    assignedToId?: number;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.severity) q.set('severity', params.severity);
    if (params?.exceptionType) q.set('exception_type', params.exceptionType);
    if (params?.assignedToId != null) q.set('assigned_to_id', String(params.assignedToId));
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return request<ExceptionRecord[]>(`/api/exceptions${qs ? `?${qs}` : ''}`);
  },

  get: (id: number) => request<ExceptionRecord>(`/api/exceptions/${id}`),

  assign: (id: number, assigneeReference: string) =>
    request<ExceptionRecord>(`/api/exceptions/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ assignee_reference: assigneeReference }),
    }),

  escalate: (id: number, escalateToReference: string, reason: string) =>
    request<ExceptionRecord>(`/api/exceptions/${id}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ escalate_to_reference: escalateToReference, reason }),
    }),

  resolve: (id: number, resolutionNote: string) =>
    request<ExceptionResolveResult>(`/api/exceptions/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolution_note: resolutionNote }),
    }),
};
