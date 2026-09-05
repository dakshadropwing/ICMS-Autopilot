/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */

import { request } from './core';
import type {
  ShipmentCreate,
  ShipmentOut,
  ShipmentAdminOut,
  TrackingEventCreate,
  StatusUpdate,
  AWBUpdate,
  AdminStats,
  ReportsOverview,
  DayEndReport,
  SavedAddress,
  SavedAddressCreate,
  RunSheet,
  FieldSummary,
  PodPayload,
  PodOut,
  CashOtpPayload,
  CashTxnOut,
  CompletePickupOut,
  NdrPayload,
  NdrOut,
  PickupOtpRequestOut,
  PickupOtpOut,
  CashOtpRequestOut,
  RetryNotificationOut,
  FieldStatusUpdate,
} from './types';

export const shipmentsApi = {
  create: (data: ShipmentCreate) =>
    request<ShipmentOut>('/api/shipments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  list: (params?: {
    status?: string;
    search?: string;
    limit?: number;
    skip?: number;
    date_from?: string;
    date_to?: string;
  }) => {
    if (!params) return request<ShipmentOut[]>('/api/shipments');
    const q = new URLSearchParams();
    if (params.status) q.append('status', params.status);
    if (params.search) q.append('search', params.search);
    if (params.limit !== undefined) q.append('limit', String(params.limit));
    if (params.skip !== undefined) q.append('skip', String(params.skip));
    if (params.date_from) q.append('date_from', params.date_from);
    if (params.date_to) q.append('date_to', params.date_to);
    const qs = q.toString();
    return request<ShipmentOut[]>(`/api/shipments${qs ? `?${qs}` : ''}`);
  },

  get: (id: number) => request<ShipmentOut>(`/api/shipments/${id}`),

  getByBooking: (bookingNumber: string) =>
    request<ShipmentOut>(`/api/tracking/${encodeURIComponent(bookingNumber)}`),
};

export const trackingApi = {
  get: (bookingNumber: string) =>
    request<ShipmentOut>(`/api/tracking/${encodeURIComponent(bookingNumber)}`),
};

export const addressesApi = {
  list: () => request<SavedAddress[]>('/api/users/addresses'),

  create: (data: SavedAddressCreate) =>
    request<SavedAddress>('/api/users/addresses', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<void>(`/api/users/addresses/${id}`, { method: 'DELETE' }),
};

export const adminApi = {
  getStats: () => request<AdminStats>('/api/admin/stats'),

  getShipments: (skip = 0, limit = 50, status?: string) =>
    request<ShipmentAdminOut[]>(
      `/api/admin/shipments?skip=${skip}&limit=${limit}${status ? `&status=${status}` : ''}`
    ),

  updateStatus: (id: number, data: StatusUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  addTracking: (id: number, data: TrackingEventCreate) =>
    request<{ id: number; status: string; location: string | null; description: string | null; timestamp: string }>(
      `/api/shipments/${id}/tracking`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  setAWB: (id: number, data: AWBUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/awb`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getUsers: (skip = 0, limit = 50, kyc_status?: string) =>
    request<any[]>(`/api/admin/users?skip=${skip}&limit=${limit}${kyc_status ? `&kyc_status=${kyc_status}` : ''}`),

  getAddresses: (skip = 0, limit = 100) =>
    request<SavedAddress[]>(
      `/api/admin/addresses?skip=${skip}&limit=${limit}`
    ),

  getReportsOverview: () =>
    request<ReportsOverview>('/api/admin/reports/overview'),

  getDayEndReport: (date: string) =>
    request<DayEndReport>(
      `/api/admin/reports/day-end?date=${encodeURIComponent(date)}`
    ),
};

export const operationsApi = {
  // Alias for backward compatibility
  getStats: () => adminApi.getStats(),
};

export const fieldApi = {
  runSheet: (limit = 100) =>
    request<RunSheet>(`/api/field/run-sheet?limit=${limit}`),

  summary: () => request<FieldSummary>('/api/field/summary'),

  setStatus: (id: number, data: FieldStatusUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  requestPickupOtp: (id: number) =>
    request<PickupOtpRequestOut>(`/api/shipments/${id}/pickup-otp`, {
      method: 'POST',
    }),

  verifyPickupOtp: (id: number, otp: string) =>
    request<PickupOtpOut>(`/api/shipments/${id}/verify-pickup-otp`, {
      method: 'POST',
      body: JSON.stringify({ otp }),
    }),

  requestCashOtp: (id: number) =>
    request<CashOtpRequestOut>(`/api/shipments/${id}/cash-otp`, {
      method: 'POST',
    }),

  verifyCashOtp: (id: number, data: CashOtpPayload) =>
    request<CashTxnOut>(`/api/shipments/${id}/verify-cash-otp`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  completePickup: (id: number) =>
    request<CompletePickupOut>(`/api/shipments/${id}/complete-pickup`, {
      method: 'POST',
    }),

  retryNotification: (id: number) =>
    request<RetryNotificationOut>(`/api/shipments/${id}/retry-notification`, {
      method: 'POST',
    }),

  recordPod: (id: number, data: PodPayload) =>
    request<PodOut>(`/api/shipments/${id}/pod`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getPod: (id: number) => request<PodOut>(`/api/shipments/${id}/pod`),

  logNdr: (id: number, data: NdrPayload) =>
    request<NdrOut>(`/api/shipments/${id}/ndr`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listNdr: (id: number) =>
    request<NdrOut[]>(`/api/shipments/${id}/ndr`),
};
