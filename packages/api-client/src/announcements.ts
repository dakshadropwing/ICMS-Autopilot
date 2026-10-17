/**
 * System announcements API (Tenant / Customer facing, served by main backend)
 */
import { request } from './core';
import type { SystemAnnouncement } from './types';

export const announcementsApi = {
  getActive: (tenantId?: string | number, role?: string) => {
    const params = new URLSearchParams();
    if (tenantId) params.set('tenant_id', String(tenantId));
    if (role) params.set('role', role);
    const qs = params.toString();
    return request<SystemAnnouncement[]>(`/api/announcements/active${qs ? `?${qs}` : ''}`);
  },
};
