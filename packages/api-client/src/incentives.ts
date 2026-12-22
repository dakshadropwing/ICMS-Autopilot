/**
 * Staff incentive management APIs
 */

import { request } from './core';
import type { StaffIncentiveSummary } from './types';

export const incentivesApi = {
  getMyIncentives: () =>
    request<StaffIncentiveSummary>('/api/incentives/my-incentives'),

  getAdminSummary: (staffId?: number, periodMonth?: string) => {
    const q = new URLSearchParams();
    if (staffId) q.set('staff_id', String(staffId));
    if (periodMonth) q.set('period_month', periodMonth);
    const qs = q.toString();
    return request<StaffIncentiveSummary>(`/api/incentives/admin/summary${qs ? `?${qs}` : ''}`);
  },

  listPolicies: () => request<any[]>('/api/incentives/admin/policies'),

  createPolicy: (payload: Record<string, unknown>) =>
    request<any>('/api/incentives/admin/policies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  calculatePeriod: (period_month: string | undefined, dry_run = true) =>
    request<any>('/api/incentives/admin/calculate', {
      method: 'POST',
      body: JSON.stringify({ period_month, dry_run }),
    }),

  queryAgent: (message: string, period_month?: string) =>
    request<{ intent: string; reply: string; data: any }>('/api/incentives/admin/agent/query', {
      method: 'POST',
      body: JSON.stringify({ message, period_month }),
    }),

  transitionWorkflow: (id: number, action: string, reason?: string) =>
    request<{ success: boolean; id: number; status: string; payment_id?: number | null }>(
      `/api/incentives/admin/${id}/workflow`,
      {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      }
    ),

  adjustIncentive: (id: number, deduction_amount: number, reason: string) =>
    request<{ success: boolean; id: number; deduction_amount: number }>(
      `/api/incentives/admin/${id}/adjust`,
      {
        method: 'POST',
        body: JSON.stringify({ deduction_amount, reason }),
      }
    ),

  settleIncentive: (id: number) =>
    request<{ success: boolean; id: number; status: string }>(
      `/api/incentives/admin/${id}/settle`,
      {
        method: 'POST',
      }
    ),
};
