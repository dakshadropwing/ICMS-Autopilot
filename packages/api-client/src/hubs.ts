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
  HubMergePreviewOut,
  HubMergeOut,
  HubMergeLogOut,
  HubInventoryListOut,
  HubInventoryItemOut,
  HubInventoryScanPayload,
  HubInventoryReconcileOut,
  HubBagRecordOut,
  HubInterHubHandoverOut,
  HubDispatchHallOut,
  HubDispatchLaneOut,
  HubDispatchFloorOut,
  HubStaffShiftOut,
  HubReportMetricsOut,
  HubNetworkReportsOut,
  HubStatusUpdatePayload,
  HubCapacityOut,
  HubOperationalSummaryOut,
  HubMergeValidationOut,
  HubInventoryDetailOut,
  HubInventoryAgingReportOut,
  HubDispatchHallUpdatePayload,
  HubStaffAssignmentUpdatePayload,
  HubHandoverPayload,
  HubDispatchPayload,
  HubDispatchOut,
  ShipmentAdminOut,
  UserOut,
} from './types';

export const hubsApi = {
  list: (params?: { is_active?: boolean; hub_type?: string; city?: string; search?: string; skip?: number; limit?: number }) => {
    if (!params) return request<HubOut[]>('/api/hubs');
    const qs = new URLSearchParams();
    if (params.is_active !== undefined) qs.set('is_active', String(params.is_active));
    if (params.hub_type) qs.set('hub_type', params.hub_type);
    if (params.city) qs.set('city', params.city);
    if (params.search) qs.set('search', params.search);
    if (params.skip !== undefined) qs.set('skip', String(params.skip));
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<HubOut[]>(`/api/hubs${q ? `?${q}` : ''}`);
  },

  get: (id: number) => request<HubDetailOut>(`/api/hubs/${id}`),

  stats: (id: number) => request<HubStatsOut>(`/api/hubs/${id}/stats`),

  assignableStaff: (id: number) => request<UserOut[]>(`/api/hubs/${id}/assignable-staff`),

  assignableShipments: (id: number) => request<ShipmentAdminOut[]>(`/api/hubs/${id}/assignable-shipments`),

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

  changeStatus: (id: number, data: HubStatusUpdatePayload) =>
    request<HubOut>(`/api/hubs/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getCapacity: (id: number) => request<HubCapacityOut>(`/api/hubs/${id}/capacity`),

  getOperationalSummary: (id: number) =>
    request<HubOperationalSummaryOut>(`/api/hubs/${id}/operational-summary`),

  validateMerge: (hubId: number, data: HubMergePayload) =>
    request<HubMergeValidationOut>(`/api/hubs/${hubId}/merge/validate`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  previewMerge: (hubId: number, data: HubMergePayload) =>
    request<HubMergePreviewOut>(`/api/hubs/${hubId}/merge/preview`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  merge: (hubId: number, data: HubMergePayload) =>
    request<HubMergeOut>(`/api/hubs/${hubId}/merge`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  mergeHistory: (hubId: number) => request<HubMergeLogOut[]>(`/api/hubs/${hubId}/merge/history`),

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

  transferStaff: (hubId: number, userId: number, data: { target_hub_id: number; reason?: string }) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/${userId}/transfer`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  assignShipment: (hubId: number, data: HubShipmentAssignPayload) =>
    request<ShipmentAdminOut>(`/api/hubs/${hubId}/shipments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  bulkAssignShipments: (hubId: number, data: HubBulkShipmentAssignPayload) =>
    request<ShipmentAdminOut[]>(`/api/hubs/${hubId}/shipments/bulk-assign`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  unassignShipment: (hubId: number, shipmentId: number) =>
    request<ShipmentAdminOut>(`/api/hubs/${hubId}/shipments/${shipmentId}`, {
      method: 'DELETE',
    }),

  listUnassignedQueue: (hubId: number) =>
    request<ShipmentAdminOut[]>(`/api/hubs/${hubId}/queue/unassigned`),

  inwardHandover: (hubId: number, data: HubHandoverPayload) =>
    request<ShipmentAdminOut>(`/api/hubs/${hubId}/handover`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  dispatchShipments: (hubId: number, data: HubDispatchPayload) =>
    request<HubDispatchOut>(`/api/hubs/${hubId}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listInventory: (hubId: number, params?: { custody_state?: string; condition_status?: string; min_age_hours?: number; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.custody_state) qs.set('custody_state', params.custody_state);
    if (params?.condition_status) qs.set('condition_status', params.condition_status);
    if (params?.min_age_hours !== undefined) qs.set('min_age_hours', String(params.min_age_hours));
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<HubInventoryListOut>(`/api/hubs/${hubId}/inventory${q ? `?${q}` : ''}`);
  },

  scanInventory: (hubId: number, data: HubInventoryScanPayload) =>
    request<HubInventoryItemOut>(`/api/hubs/${hubId}/inventory/scan`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  reconcileInventory: (
    hubId: number,
    data: { scanned_codes: string[]; bin_location?: string; mark_unseen_missing?: boolean }
  ) =>
    request<HubInventoryReconcileOut>(`/api/hubs/${hubId}/inventory/reconcile`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getInventoryAging: (hubId: number) =>
    request<HubInventoryAgingReportOut>(`/api/hubs/${hubId}/inventory/aging`),

  getInventoryDetails: (hubId: number, shipmentId: number) =>
    request<HubInventoryDetailOut>(`/api/hubs/${hubId}/inventory/${shipmentId}`),

  flagInventoryException: (
    hubId: number,
    data: { shipment_id: number; condition_status: 'damaged' | 'tampered' | 'missing'; notes?: string }
  ) =>
    request<HubInventoryItemOut>(`/api/hubs/${hubId}/inventory/exception`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listBags: (hubId: number) => request<HubBagRecordOut[]>(`/api/hubs/${hubId}/bags`),

  listHandovers: (hubId: number, direction: 'all' | 'incoming' | 'outgoing' = 'all', status?: string) => {
    const qs = new URLSearchParams({ direction });
    if (status) qs.set('status', status);
    return request<HubInterHubHandoverOut[]>(`/api/hubs/${hubId}/handovers?${qs.toString()}`);
  },

  getHandoverHistory: (hubId: number, skip: number = 0, limit: number = 50) =>
    request<HubInterHubHandoverOut[]>(`/api/hubs/${hubId}/handovers/history?skip=${skip}&limit=${limit}`),

  getHandoverDetails: (hubId: number, handoverId: number) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers/${handoverId}`),

  createHandover: (
    hubId: number,
    data: {
      destination_hub_id: number;
      shipment_ids: number[];
      initial_status?: 'draft' | 'in_transit';
      vehicle_no?: string;
      seal_number?: string;
      notes?: string;
    }
  ) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  dispatchHandover: (
    hubId: number,
    handoverId: number,
    data?: { vehicle_no?: string; driver_id?: number; seal_number?: string }
  ) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers/${handoverId}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),

  markHandoverArrived: (hubId: number, handoverId: number) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers/${handoverId}/arrive`, {
      method: 'POST',
    }),

  acknowledgeHandover: (
    hubId: number,
    handoverId: number,
    data: { scanned_codes?: string[]; discrepancy_notes?: string }
  ) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers/${handoverId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  rejectHandover: (hubId: number, handoverId: number, reason: string) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers/${handoverId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  recordHandoverDiscrepancy: (
    hubId: number,
    handoverId: number,
    data: { discrepancy_notes: string; missing_codes?: string[]; damaged_codes?: string[] }
  ) =>
    request<HubInterHubHandoverOut>(`/api/hubs/${hubId}/handovers/${handoverId}/discrepancy`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getDispatchFloor: (hubId: number) => request<HubDispatchFloorOut>(`/api/hubs/${hubId}/dispatch-floor`),

  listDispatchHalls: (hubId: number) => request<HubDispatchHallOut[]>(`/api/hubs/${hubId}/dispatch-halls`),

  createDispatchHall: (hubId: number, data: { name: string; code: string; carrier_focus?: string }) =>
    request<HubDispatchHallOut>(`/api/hubs/${hubId}/dispatch-halls`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateDispatchHall: (hubId: number, hallId: number, data: HubDispatchHallUpdatePayload) =>
    request<HubDispatchHallOut>(`/api/hubs/${hubId}/dispatch-halls/${hallId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getDispatchStagingQueue: (hubId: number, laneId?: number) =>
    request<Array<Record<string, unknown>>>(
      `/api/hubs/${hubId}/dispatch-lanes/staging${laneId !== undefined ? `?lane_id=${laneId}` : ''}`
    ),

  prepareDispatchManifest: (hubId: number, laneId: number) =>
    request<{
      hub_id: number;
      lane_id: number;
      lane_code: string;
      carrier_code: string;
      total_shipments: number;
      total_weight: number;
      shipment_ids: number[];
      ready: boolean;
    }>(`/api/hubs/${hubId}/dispatch-lanes/${laneId}/prepare-manifest`, {
      method: 'POST',
    }),

  createDispatchLane: (
    hubId: number,
    data: {
      lane_code: string;
      name: string;
      hall_id?: number;
      carrier_code?: string;
      destination_zone?: string;
      vehicle_no?: string;
      driver_id?: number;
      dock_door?: string;
    }
  ) =>
    request<HubDispatchLaneOut>(`/api/hubs/${hubId}/dispatch-lanes`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  stageLane: (hubId: number, laneId: number, shipmentIds: number[]) =>
    request<{ lane_id: number; lane_code: string; staged_count: number; staged_bookings: string[] }>(
      `/api/hubs/${hubId}/dispatch-lanes/${laneId}/stage`,
      {
        method: 'POST',
        body: JSON.stringify({ shipment_ids: shipmentIds }),
      }
    ),

  confirmLaneDispatch: (hubId: number, laneId: number, dispatchNotes?: string) =>
    request<HubDispatchOut>(`/api/hubs/${hubId}/dispatch-lanes/${laneId}/dispatch`, {
      method: 'POST',
      body: JSON.stringify({ dispatch_notes: dispatchNotes }),
    }),

  listShifts: (hubId: number) => request<HubStaffShiftOut[]>(`/api/hubs/${hubId}/shifts`),

  createShift: (
    hubId: number,
    data: { user_id: number; shift_date: string; shift_name: string; start_time: string; end_time: string; work_role?: string }
  ) =>
    request<HubStaffShiftOut>(`/api/hubs/${hubId}/shifts`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateShiftAttendance: (hubId: number, shiftId: number, action: 'check_in' | 'check_out' | 'absent') =>
    request<HubStaffShiftOut>(`/api/hubs/${hubId}/shifts/${shiftId}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  listStaff: (hubId: number, params?: { role?: string; is_active?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.role) qs.set('role', params.role);
    if (params?.is_active !== undefined) qs.set('is_active', String(params.is_active));
    const q = qs.toString();
    return request<UserOut[]>(`/api/hubs/${hubId}/staff${q ? `?${q}` : ''}`);
  },

  getStaffDetails: (hubId: number, userId: number) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/${userId}`),

  updateStaffAssignment: (hubId: number, userId: number, data: HubStaffAssignmentUpdatePayload) =>
    request<UserOut>(`/api/hubs/${hubId}/staff/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  networkReports: (days: number = 7) => request<HubNetworkReportsOut>(`/api/hubs/reports/network?days=${days}`),

  hubReport: (hubId: number, days: number = 7) => request<HubReportMetricsOut>(`/api/hubs/${hubId}/reports?days=${days}`),

  hubReportSection: (
    hubId: number,
    section: 'dashboard' | 'operational' | 'inventory' | 'handover' | 'dispatch' | 'staff' | 'performance',
    days: number = 7
  ) => request<Record<string, unknown>>(`/api/hubs/${hubId}/reports/${section}?days=${days}`),
};
