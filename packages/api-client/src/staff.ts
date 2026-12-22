/**
 * Staff Management & Staff AI Agent APIs (Administration & Tools Prompt 2)
 */
import { request } from './core';

export interface StaffOverviewStats {
  total_staff: number;
  active_staff: number;
  inactive_staff: number;
  pending_onboarding: number;
  suspended_staff: number;
  archived_staff: number;
  recently_added: number;
  requiring_profile_updates: number;
  by_role: Record<string, number>;
  by_department: Record<string, number>;
}

export interface StaffRecord {
  id: number;
  tenant_id: number;
  employee_code: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  role: string;
  department: string | null;
  designation: string | null;
  employment_type: string | null;
  employment_status: 'active' | 'inactive' | 'pending_onboarding' | 'suspended' | 'archived' | string;
  is_active: boolean;
  is_on_duty: boolean;
  is_verified: boolean;
  hub_id: number | null;
  hub_name: string | null;
  hub_code: string | null;
  reporting_manager_id: number | null;
  reporting_manager_name: string | null;
  joining_date: string | null;
  profile_image_url: string | null;
  identification_ref: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  vehicle_type: string | null;
  vehicle_number: string | null;
  licence_number: string | null;
  archived_at: string | null;
  suspended_reason: string | null;
  last_active_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  open_pickups_count: number;
  profile_missing_fields: string[];
  requires_profile_update: boolean;
}

export interface StaffDirectoryResponse {
  items: StaffRecord[];
  total: number;
  skip: number;
  limit: number;
}

export interface StaffProfileDetail {
  staff: StaffRecord;
  permissions: string[];
  assigned_hub: { id: number; name: string; code: string | null; city: string | null; state: string | null } | null;
  reporting_manager: { id: number; full_name: string | null; email: string; designation: string | null; role: string } | null;
  direct_reports_count: number;
  operational_assignments: {
    open_pickups_count: number;
    total_shipments_assigned: number;
    open_tickets_assigned: number;
  };
  kyc_summary: {
    total_docs: number;
    approved: number;
    pending: number;
    rejected: number;
    latest_status: string;
    docs: Array<{ id: number; doc_type: string; status: string; expires_at: string | null; created_at: string | null }>;
  };
  linked_records_summary: {
    shipments: number;
    incentives: number;
    audit_logs: number;
    wallet_transactions: number;
    support_tickets: number;
    kyc_documents: number;
  };
  can_hard_delete: boolean;
  activity_history: Array<{
    id: number;
    action: string;
    actor_email: string | null;
    actor_role: string | null;
    reason: string | null;
    old_value: string | null;
    new_value: string | null;
    created_at: string | null;
  }>;
}

export interface StaffAgentMessageResponse {
  intent: string;
  reply: string;
  requires_confirmation: boolean;
  confirmation_token?: string;
  expires_at?: string;
  preview?: {
    operation: string;
    title: string;
    payload: Record<string, any>;
    hub_name?: string | null;
    duplicates?: string[];
    target_name?: string;
    target_email?: string;
    target_role?: string;
  };
  data: Record<string, any>;
  session_id: string;
}

export const staffAdminApi = {
  getOverview: () => request<StaffOverviewStats>('/api/admin/staff/overview'),

  listStaff: (params?: {
    q?: string;
    role?: string;
    department?: string;
    employment_status?: string;
    employment_type?: string;
    hub_id?: number;
    incomplete_only?: boolean;
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
    skip?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
      });
    }
    const qs = q.toString();
    return request<StaffDirectoryResponse>(`/api/admin/staff${qs ? `?${qs}` : ''}`);
  },

  exportCsvUrl: (params?: { q?: string; role?: string; employment_status?: string }) => {
    const q = new URLSearchParams();
    if (params?.q) q.set('q', params.q);
    if (params?.role) q.set('role', params.role);
    if (params?.employment_status) q.set('employment_status', params.employment_status);
    const qs = q.toString();
    return `/api/admin/staff/export${qs ? `?${qs}` : ''}`;
  },

  getProfile: (userId: number) =>
    request<StaffProfileDetail>(`/api/admin/staff/${userId}/profile`),

  createStaff: (payload: Record<string, unknown>) =>
    request<{ staff: StaffRecord; invitation_mode: boolean; onboarding_notification_sent: boolean }>(
      '/api/admin/staff',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateStaff: (userId: number, payload: Record<string, unknown>) =>
    request<StaffRecord>(`/api/admin/staff/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  applyLifecycle: (
    userId: number,
    payload: {
      action: 'activate' | 'deactivate' | 'suspend' | 'reinstate' | 'archive' | 'delete';
      reason?: string;
      deactivation_resolution?: string;
      reassign_to_executive_id?: number;
    }
  ) =>
    request<{ action: string; deleted: boolean; revoked_sessions?: number; staff?: StaffRecord }>(
      `/api/admin/staff/${userId}/lifecycle`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  deleteStaff: (userId: number, reason?: string) =>
    request<{ action: string; deleted: boolean; user_id: number }>(
      `/api/admin/staff/${userId}${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`,
      { method: 'DELETE' }
    ),

  runAutomationScan: () =>
    request<{
      scanned: number;
      incomplete_count: number;
      pending_onboarding_stale_count: number;
      reminders_sent: number;
    }>('/api/admin/staff/automation/scan', { method: 'POST', body: JSON.stringify({}) }),

  sendAgentMessage: (message: string, sessionId?: string) =>
    request<StaffAgentMessageResponse>('/api/admin/staff/agent/message', {
      method: 'POST',
      body: JSON.stringify({ message, session_id: sessionId }),
    }),

  confirmAgentAction: (
    confirmation_token: string,
    opts?: {
      deactivation_resolution?: string;
      reassign_to_executive_id?: number;
      reason?: string;
    }
  ) =>
    request<{ executed: boolean; operation: string; message: string; result: Record<string, any> }>(
      '/api/admin/staff/agent/confirm',
      {
        method: 'POST',
        body: JSON.stringify({ confirmation_token, ...(opts || {}) }),
      }
    ),

  listRoles: () =>
    request<
      Array<{
        id: number;
        name: string;
        description: string | null;
        is_system: boolean;
        tenant_id: number | null;
        permissions: string[];
      }>
    >('/api/rbac/roles'),

  listPermissions: () =>
    request<Array<{ id: number; code: string; description: string; category: string }>>(
      '/api/rbac/permissions'
    ),
};
