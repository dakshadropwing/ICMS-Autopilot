/**
 * Hub management APIs
 */

import { request } from './core';
import type {
  HubOut,
  HubDetailOut,
  HubStatsOut,
  HubCreatePayload,
  HubUpdatePayload,
  HubStaffCreatePayload,
  HubBulkStaffPayload,
  HubShipmentAssignPayload,
  HubBulkShipmentAssignPayload,
  HubMergePayload,
  HubHandoverPayload,
  HubDispatchPayload,
  HubDispatchOut,
  UserOut,
} from './types';

export const hubsApi = {
  list: () => request<HubOut[]>('/api/hubs'),

  get: (id: number) => request<HubDetailOut>(`/api/hubs/${id}`),

  stats: (id: number) => request<HubStatsOut>(`/api/hubs/${id}/stats`),

  assignableStaff: (id: number) => request<UserOut[]>(`/api/hubs/${id}/assignable-staff`),

  assignableShipments: (id: number) => request<any[]>(`/api/hubs/${id}/assignable-shipments`),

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

  merge: (hubId: number, data: HubMergePayload) =>
    request<HubOut>(`/api/hubs/${hubId}/merge`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  assignStaff: (hubId: number, userId: number) =>
    request<UserOut>(`/api/hubs/${hubId}/staff`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    }),

  bulkAssignStaff: (hubId: number, data: HubBulkStaffPayload) =>
    request<UserOut[]>(`/api/hubs/${hubId}/staff/bulk-assign`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  unassignStaff: (hubId: number, userId: number) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/${userId}`, {
      method: 'DELETE',
    }),

  bulkUnassignStaff: (hubId: number, data: HubBulkStaffPayload) =>
    request<UserOut[]>(`/api/hubs/${hubId}/staff/bulk-unassign`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  createStaff: (hubId: number, data: HubStaffCreatePayload) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/create`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  assignShipment: (hubId: number, data: HubShipmentAssignPayload) =>
    request<any>(`/api/hubs/${hubId}/shipments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  bulkAssignShipments: (hubId: number, data: HubBulkShipmentAssignPayload) =>
    request<any[]>(`/api/hubs/${hubId}/shipments/bulk-assign`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  unassignShipment: (hubId: number, shipmentId: number) =>
    request<any>(`/api/hubs/${hubId}/shipments/${shipmentId}`, {
      method: 'DELETE',
    }),

  inwardHandover: (hubId: number, data: HubHandoverPayload) =>
    request<any>(`/api/hubs/${hubId}/handover`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  dispatchShipments: (hubId: number, data: HubDispatchPayload) =>
    request<HubDispatchOut>(`/api/hubs/${hubId}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
