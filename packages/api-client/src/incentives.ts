/**
 * Staff incentive management APIs
 */

import { request } from './core';
import type { StaffIncentiveSummary } from './types';

export const incentivesApi = {
  getMyIncentives: () =>
    request<StaffIncentiveSummary>('/api/incentives/my-incentives'),

  getAdminSummary: (staffId?: number) =>
    request<StaffIncentiveSummary>(
      `/api/incentives/admin/summary${staffId ? `?staff_id=${staffId}` : ''}`
    ),

  settleIncentive: (id: number) =>
    request<{ success: boolean; id: number; status: string }>(
      `/api/incentives/admin/${id}/settle`,
      {
        method: 'POST',
      }
    ),
};
