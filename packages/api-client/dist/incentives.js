/**
 * Staff incentive management APIs
 */
import { request } from './core';
export const incentivesApi = {
    getMyIncentives: () => request('/api/incentives/my-incentives'),
    getAdminSummary: (staffId) => request(`/api/incentives/admin/summary${staffId ? `?staff_id=${staffId}` : ''}`),
    settleIncentive: (id) => request(`/api/incentives/admin/${id}/settle`, {
        method: 'POST',
    }),
};
//# sourceMappingURL=incentives.js.map