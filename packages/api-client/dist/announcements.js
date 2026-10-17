/**
 * System announcements API (Tenant / Customer facing, served by main backend)
 */
import { request } from './core';
export const announcementsApi = {
    getActive: (tenantId, role) => {
        const params = new URLSearchParams();
        if (tenantId)
            params.set('tenant_id', String(tenantId));
        if (role)
            params.set('role', role);
        const qs = params.toString();
        return request(`/api/announcements/active${qs ? `?${qs}` : ''}`);
    },
};
//# sourceMappingURL=announcements.js.map