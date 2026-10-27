/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */

import { request, getApiBaseUrl } from './core';

export interface BulkImportItem {
  row: number;
  id?: number | null;
  booking_number?: string | null;
  awb_number?: string | null;
  receiver_name?: string | null;
  receiver_country?: string | null;
  actual_weight?: number | null;
  total_price?: number | null;
  courier_name?: string | null;
  status?: string | null;
}

export interface BulkImportError {
  row: number;
  error: string;
  data?: Record<string, any>;
}

export interface BulkImportSummary {
  total_rows: number;
  success_count: number;
  error_count: number;
  created_shipments: BulkImportItem[];
  errors: BulkImportError[];
}

import type {
  ShipmentCreate,
  ShipmentOut,
  ShipmentAdminOut,
  ShipmentMeasurementIn,
  ReceiverAddressUpdate,
  SenderAddressUpdate,
  AddressLockUpdate,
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
  HubInwardPayload,
  HubInwardOut,
  HubManagerOut,
  UserOut,
  StaffCreatePayload,
  StaffUpdatePayload,
} from './types';

export const shipmentsApi = {
  create: (data: ShipmentCreate, idempotencyKey?: string) =>
    request<ShipmentOut>('/api/shipments', {
      method: 'POST',
      body: JSON.stringify(data),
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }),

  updateReceiverAddress: (shipmentId: number, data: ReceiverAddressUpdate) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/receiver-address`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  updateSenderAddress: (shipmentId: number, data: SenderAddressUpdate) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/sender-address`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  lockAddress: (shipmentId: number, data: AddressLockUpdate) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/lock-address`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  /** Customer: keep an unpaid booking by choosing Cash on Pickup after an online payment failed. */
  switchToCod: (shipmentId: number) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/switch-to-cod`, { method: 'POST' }),

  getVendorOptions: (shipmentId: number) =>
    request<any>(`/api/shipments/${shipmentId}/vendor-options`),

  confirmVendor: (
    shipmentId: number,
    data: { carrier_code: string; service_name: string; reviewed_vendor_cost?: number | null; acknowledge_stale?: boolean },
  ) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/confirm-vendor`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  assignCarrier: (shipmentId: number, data: { carrier_code: string; courier_name?: string; service_name?: string }) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/assign-carrier`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateMeasurements: (shipmentId: number, data: ShipmentMeasurementIn) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/measurements`, {
      method: 'PATCH',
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

  /** Clone a shipment — creates a new booking with the same sender/receiver/package details. */
  clone: (shipmentId: number) =>
    request<ShipmentOut>(`/api/shipments/${shipmentId}/clone`, { method: 'POST' }),

  /** Generate (or retrieve) the Aero Bill for a shipment. Auto-allocates AWB if missing. */
  generateAeroBill: async (shipmentId: number): Promise<AeroBillData> => {
    try {
      return await request<AeroBillData>(`/api/shipments/${shipmentId}/generate-aero-bill`, {
        method: 'POST',
      });
    } catch (primaryErr: any) {
      try {
        const s = await request<ShipmentOut>(`/api/shipments/${shipmentId}`);
        const chargeableWeight = s.chargeable_weight || s.actual_weight || 0;
        let volumetricWeight = s.volumetric_weight;
        if (!volumetricWeight && s.length && s.width && s.height) {
          volumetricWeight = Math.round(((s.length * s.width * s.height) / 5000) * 1000) / 1000;
        }
        return {
          id: s.id,
          awb_number: s.awb_number || s.booking_number,
          booking_number: s.booking_number,
          status: s.status,
          created_at: (s as any).created_at || null,
          estimated_days: s.estimated_days || null,
          estimated_delivery_date: s.estimated_delivery_date || null,
          pickup_date: s.pickup_date || null,
          pickup_slot: s.pickup_slot || null,
          carrier_name: s.courier_name || null,
          service_name: s.service_name || null,
          carrier_awb: s.carrier_awb || null,
          sender: {
            name: s.sender_name,
            phone: s.sender_phone || null,
            email: s.sender_email || null,
            address: s.sender_address || null,
            city: s.sender_city || null,
            state: s.sender_state || null,
            pincode: s.sender_pincode || null,
            country: 'India',
          },
          receiver: {
            name: s.receiver_name,
            phone: s.receiver_phone || null,
            email: s.receiver_email || null,
            address: s.receiver_address || null,
            city: s.receiver_city || null,
            state: s.receiver_state || null,
            pincode: s.receiver_pincode || null,
            country: s.receiver_country,
          },
          package: {
            actual_weight_kg: s.actual_weight,
            volumetric_weight_kg: volumetricWeight || null,
            chargeable_weight_kg: chargeableWeight,
            length_cm: s.length || null,
            width_cm: s.width || null,
            height_cm: s.height || null,
            category: s.category || null,
            description: (s as any).description || s.item_description || null,
            declared_value_inr: s.declared_value || null,
            insurance: Boolean(s.insurance),
            insurance_value_inr: s.insurance_value || null,
          },
          pricing: {
            base_price: s.base_price || null,
            fuel_surcharge: s.fuel_surcharge || null,
            remote_area_surcharge: s.remote_area_surcharge || null,
            medicine_surcharge: s.medicine_surcharge || null,
            electronics_surcharge: s.electronics_surcharge || null,
            gst: s.gst || null,
            total_price: s.total_price || null,
            currency: s.currency || 'INR',
            payment_mode: s.payment_mode || null,
            payment_status: s.payment_status || null,
            invoice_number: s.invoice_number || null,
          },
        };
      } catch {
        throw primaryErr;
      }
    }
  },

  /** Bulk import shipments via CSV file. */
  bulkImport: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<BulkImportSummary>('/api/shipments/bulk-import', {
      method: 'POST',
      body: formData,
    });
  },

  /** URL to download the bulk import CSV template. */
  getBulkTemplateUrl: () => `${getApiBaseUrl()}/api/shipments/bulk-template`,

  /** Generate and download a consolidated 4x6 thermal PDF roll for multiple selected shipments. */
  batchLabels: async (shipmentIds: number[]): Promise<Blob> => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(`${getApiBaseUrl()}/api/shipments/batch-labels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ shipment_ids: shipmentIds }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to generate batch labels' }));
      throw new Error(err.detail || 'Failed to generate batch labels');
    }
    return res.blob();
  },
};

export interface AeroBillData {
  id?: number;
  awb_number: string;
  booking_number: string;
  status: string;
  created_at: string | null;
  estimated_days: string | null;
  estimated_delivery_date: string | null;
  pickup_date?: string | null;
  pickup_slot?: string | null;
  carrier_name: string | null;
  service_name: string | null;
  service_tier?: string | null;
  service_tier_title?: string | null;
  carrier_awb: string | null;
  sender: {
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    country: string;
  };
  receiver: {
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    country: string;
  };
  package: {
    actual_weight_kg: number | null;
    volumetric_weight_kg: number | null;
    chargeable_weight_kg: number | null;
    length_cm: number | null;
    width_cm: number | null;
    height_cm: number | null;
    category: string | null;
    description: string | null;
    declared_value_inr: number | null;
    insurance: boolean;
    insurance_value_inr: number | null;
  };
  pricing: {
    base_price: number | null;
    fuel_surcharge: number | null;
    remote_area_surcharge: number | null;
    medicine_surcharge: number | null;
    electronics_surcharge: number | null;
    gst: number | null;
    total_price: number | null;
    currency: string;
    payment_mode: string | null;
    payment_status: string | null;
    invoice_number: string | null;
  };
}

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

  updateTracking: (shipmentId: number, eventId: number, data: Partial<TrackingEventCreate> & { timestamp?: string }) =>
    request<any>(`/api/shipments/${shipmentId}/tracking/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteTracking: (shipmentId: number, eventId: number) =>
    request<void>(`/api/shipments/${shipmentId}/tracking/${eventId}`, {
      method: 'DELETE',
    }),

  setAWB: (id: number, data: AWBUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/awb`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  updateReceiverAddress: (id: number, data: ReceiverAddressUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/receiver-address`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  updateSenderAddress: (id: number, data: SenderAddressUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/sender-address`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  lockAddress: (id: number, data: AddressLockUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/lock-address`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),


  getPackageCategories: (admin_only = false) =>
    request<any[]>(`/api/package-categories${admin_only ? '?all=true' : ''}`),

  createPackageCategory: (data: any) =>
    request<any>(`/api/package-categories`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updatePackageCategory: (id: number, data: any) =>
    request<any>(`/api/package-categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deletePackageCategory: (id: number) =>
    request<void>(`/api/package-categories/${id}`, {
      method: 'DELETE',
    }),

  getUsers: (skip = 0, limit = 50, kyc_status?: string) =>
    request<UserOut[]>(`/api/admin/users?skip=${skip}&limit=${limit}${kyc_status ? `&kyc_status=${kyc_status}` : ''}`),

  createStaffUser: (data: StaffCreatePayload) =>
    request<UserOut>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateUser: (id: number, data: StaffUpdatePayload) =>
    request<UserOut>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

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

  closeDayEndReport: (date: string, notes?: string) =>
    request<{
      success: boolean;
      date: string;
      is_closed: boolean;
      health_score: number;
      flags: string[];
      closed_at: string;
      closed_by: string;
      report: DayEndReport;
      message: string;
    }>(`/api/admin/reports/day-end/close?date=${encodeURIComponent(date)}${notes ? `&notes=${encodeURIComponent(notes)}` : ''}`, {
      method: 'POST',
    }),

  getEodHistory: (limit = 30, skip = 0) =>
    request<Array<{
      id: number;
      date: string;
      closed_at: string | null;
      closed_by: string | null;
      health_score: number | null;
      flags: string[];
      total_bookings: number | null;
      total_revenue: number | null;
      gross_profit: number | null;
      cash_collected: number | null;
      cash_unreconciled: number | null;
      carrier_costs: number | null;
      reason: string | null;
    }>>(`/api/admin/reports/day-end/history?limit=${limit}&skip=${skip}`),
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

  hubInward: (data: HubInwardPayload) =>
    request<HubInwardOut>('/api/field/hub-inward', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  /** Hub managers in the current tenant, for the "hand over cash to" picker. */
  hubManagers: () => request<HubManagerOut[]>('/api/field/hub-managers'),

  /** Bulk import shipments via CSV file. */
  bulkImport: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<BulkImportSummary>('/api/shipments/bulk-import', {
      method: 'POST',
      body: formData,
    });
  },

  /** URL to download the bulk import CSV template. */
  getBulkTemplateUrl: () => `${getApiBaseUrl()}/api/shipments/bulk-template`,

  /** Generate and download a consolidated 4x6 thermal PDF roll for multiple selected shipments. */
  batchLabels: async (shipmentIds: number[]): Promise<Blob> => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(`${getApiBaseUrl()}/api/shipments/batch-labels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ shipment_ids: shipmentIds }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to generate batch labels' }));
      throw new Error(err.detail || 'Failed to generate batch labels');
    }
    return res.blob();
  },
};

