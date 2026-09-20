/**
 * Hub management APIs
 */

import { request } from './core';
import type {
  HubOut,
  HubDetailOut,
  HubCreatePayload,
  HubUpdatePayload,
  HubStaffCreatePayload,
  UserOut,
} from './types';

export const hubsApi = {
  list: () => request<HubOut[]>('/api/hubs'),

  get: (id: number) => request<HubDetailOut>(`/api/hubs/${id}`),

  assignableStaff: (id: number) => request<UserOut[]>(`/api/hubs/${id}/assignable-staff`),

  create: (data: HubCreatePayload) =>
    request<HubOut>('/api/hubs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: HubUpdatePayload) =>
    request<HubOut>(`/api/hubs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  remove: (id: number) =>
    request<void>(`/api/hubs/${id}`, {
      method: 'DELETE',
    }),

  assignStaff: (hubId: number, userId: number) =>
    request<UserOut>(`/api/hubs/${hubId}/staff`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    }),

  unassignStaff: (hubId: number, userId: number) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/${userId}`, {
      method: 'DELETE',
    }),

  createStaff: (hubId: number, data: HubStaffCreatePayload) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/create`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
