export function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL && process.env.NEXT_PUBLIC_API_URL !== 'http://localhost:8000') {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const protocol = window.location.protocol;
    if (host.includes('santhoshv.xyz')) {
      return `${protocol}//apiuniex.santhoshv.xyz`;
    }
    if (host !== 'localhost' && host !== '127.0.0.1' && !host.startsWith('192.168.') && !host.startsWith('10.')) {
      const parts = host.split('.');
      if (parts.length >= 2) {
        const rootDomain = parts.slice(-2).join('.');
        return `${protocol}//apiuniex.${rootDomain}`;
      }
    }
  }
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
}

export const BASE_URL = getApiBaseUrl();


function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('icms_token');
}

export function isDevelopmentEnvironment(): boolean {
  if (process.env.NODE_ENV === 'development') return true;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.')) {
      return true;
    }
  }
  return false;
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const primaryBaseUrl = getApiBaseUrl();
  const method = (options.method || 'GET').toUpperCase();
  const isSafeMethod = method === 'GET';

  let res: Response;
  try {
    res = await fetch(`${primaryBaseUrl}${path}`, {
      ...options,
      headers,
    });
  } catch (primaryErr: any) {
    if (isSafeMethod && isDevelopmentEnvironment() && primaryBaseUrl !== 'http://localhost:8000') {
      try {
        res = await fetch(`http://localhost:8000${path}`, {
          ...options,
          headers,
        });
      } catch {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === 'TypeError') {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
      throw primaryErr;
    }
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((e: any) => e.msg || JSON.stringify(e)).join(', ');
      } else if (typeof err.detail === 'object' && err.detail !== null) {
        detail = JSON.stringify(err.detail);
      } else if (err.message) {
        detail = err.message;
      }
    } catch {}
    throw new Error(detail);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ---- Auth ----
export interface TokenResponse {
  access_token: string;
  token_type: string;
  user_id: number;
  email: string;
  full_name: string | null;
  role: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name?: string;
  phone?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export const authApi = {
  register: (data: RegisterPayload) =>
    request<TokenResponse>('/api/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: (data: LoginPayload) =>
    request<TokenResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  phoneOtpSend: (phone: string) =>
    request<{ message: string; expires_in_seconds: number; dev_otp?: string }>('/api/auth/phone/otp/send', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  phoneOtpVerify: (phone: string, otp: string) =>
    request<TokenResponse>('/api/auth/phone/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    }),
  me: () => request<UserOut>('/api/auth/me'),
  changePassword: (data: { current_password: string; new_password: string }) =>
    request<void>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export interface ProfileUpdate {
  full_name?: string | null;
  phone?: string | null;
  tracking_alerts?: boolean;
}

export const usersApi = {
  me: () => request<UserOut>('/api/users/me'),
  updateMe: (data: ProfileUpdate) =>
    request<UserOut>('/api/users/me', { method: 'PATCH', body: JSON.stringify(data) }),
};

// ---- Users ----
export interface UserOut {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  is_verified: boolean;
  tracking_alerts?: boolean;
  created_at: string;
}

// ---- Pricing ----
export interface PricingRequest {
  destination_country: string;
  actual_weight: number;
  length?: number;
  width?: number;
  height?: number;
  category?: string;
}

export interface CourierOption {
  courier_name: string;
  service_name: string;
  estimated_days: string;
  actual_weight: number;
  volumetric_weight: number;
  chargeable_weight: number;
  base_rate: number;
  fuel_surcharge: number;
  total_before_gst: number;
  gst: number;
  total: number;
  currency: string;
}

export interface PricingResponse {
  destination_country: string;
  destination_postal_code?: string;
  is_remote?: boolean;
  remote_area_surcharge?: number;
  postal_verification_status?: string;
  postal_verification_message?: string;
  actual_weight: number;
  volumetric_weight: number;
  chargeable_weight: number;
  options: CourierOption[];
}

export const pricingApi = {
  calculate: (data: PricingRequest) =>
    request<PricingResponse>('/api/pricing/calculate', { method: 'POST', body: JSON.stringify(data) }),
};

// ---- Shipments ----
export interface ShipmentCreate {
  sender_name: string;
  sender_phone?: string;
  sender_email?: string;
  sender_address?: string;
  sender_pincode?: string;
  sender_city?: string;
  sender_state?: string;
  sender_lat?: number;
  sender_lng?: number;
  receiver_name: string;
  receiver_phone?: string;
  receiver_email?: string;
  receiver_address?: string;
  receiver_city?: string;
  receiver_state?: string;
  receiver_pincode?: string;
  receiver_country: string;
  receiver_lat?: number;
  receiver_lng?: number;
  actual_weight: number;
  length?: number;
  width?: number;
  height?: number;
  category?: string;
  item_description?: string;
  declared_value?: number;
  courier_name?: string;
  service_name?: string;
  total_price?: number;
  estimated_days?: string;
  pickup_date?: string;
  pickup_slot?: string;
  coupon_code?: string;
  payment_mode?: string;
}

export interface TrackingEvent {
  id: number;
  status: string;
  location: string | null;
  description: string | null;
  timestamp: string;
}

export interface ShipmentOut {
  id: number;
  booking_number: string;
  customer_id: number;
  sender_name: string;
  sender_phone: string | null;
  sender_email: string | null;
  sender_address: string | null;
  sender_pincode: string | null;
  sender_city: string | null;
  sender_state: string | null;
  receiver_name: string;
  receiver_phone: string | null;
  receiver_address: string | null;
  receiver_city: string | null;
  receiver_country: string;
  actual_weight: number;
  volumetric_weight: number | null;
  chargeable_weight: number | null;
  category: string | null;
  courier_name: string | null;
  service_name: string | null;
  total_price: number | null;
  estimated_days: string | null;
  currency: string;
  status: string;
  awb_number: string | null;
  carrier_awb?: string | null;
  pickup_date: string | null;
  pickup_slot: string | null;

  // The API has always returned these (backend ShipmentOut); the interface
  // just never declared them, which broke `next build` on PaymentsSection.
  payment_mode: string | null;
  payment_status: string | null;
  payment_id: string | null;
  payment_reference: string | null;
  razorpay_order_id: string | null;

  // Pickup OTP & WhatsApp tracking
  is_pickup_otp_verified?: boolean;
  pickup_verified_at?: string | null;
  whatsapp_pickup_status?: string | null;
  whatsapp_pickup_msg_id?: string | null;

  created_at: string;
  updated_at: string;
  tracking_events: TrackingEvent[];
}

export const shipmentsApi = {
  create: (data: ShipmentCreate) =>
    request<ShipmentOut>('/api/shipments', { method: 'POST', body: JSON.stringify(data) }),
  list: () => request<ShipmentOut[]>('/api/shipments'),
  get: (id: number) => request<ShipmentOut>(`/api/shipments/${id}`),
  // Use trackingApi.get() for public booking lookups — this alias keeps old call sites working
  getByBooking: (bookingNumber: string) =>
    request<ShipmentOut>(`/api/tracking/${encodeURIComponent(bookingNumber)}`),
};

export const trackingApi = {
  // /api/tracking/ has existed from day-1 — use it everywhere
  get: (bookingNumber: string) =>
    request<ShipmentOut>(`/api/tracking/${encodeURIComponent(bookingNumber)}`),
};

// ---- Addresses ----
export interface SavedAddress {
  id: number;
  user_id?: number;
  label?: string | null;
  full_name: string;
  phone?: string | null;
  address_line1: string;
  city: string;
  state?: string | null;
  pincode?: string | null;
  country: string;
  is_default: boolean;
}
export type AddressOut = SavedAddress;

export interface SavedAddressCreate {
  label?: string;
  full_name: string;
  phone?: string;
  address_line1: string;
  city: string;
  state?: string;
  pincode?: string;
  country?: string;
  is_default?: boolean;
}
export type AddressCreate = SavedAddressCreate;

export const addressesApi = {
  list: () => request<SavedAddress[]>('/api/users/addresses'),
  create: (data: SavedAddressCreate) =>
    request<SavedAddress>('/api/users/addresses', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: number) =>
    request<void>(`/api/users/addresses/${id}`, { method: 'DELETE' }),
};

// ---- Admin ----
export interface AdminStats {
  total_shipments: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  total_revenue: number;
}

export interface ShipmentAdminOut extends ShipmentOut {
  user_email: string | null;
}

export interface StatusUpdate {
  status: string;
  description?: string;
  location?: string;
}

export interface TrackingEventCreate {
  status: string;
  location?: string;
  description?: string;
}

export interface AWBUpdate {
  awb_number: string;
}

export const adminApi = {
  getStats: () => request<AdminStats>('/api/admin/stats'),
  getShipments: (skip = 0, limit = 50) =>
    request<ShipmentAdminOut[]>(`/api/admin/shipments?skip=${skip}&limit=${limit}`),
  updateStatus: (id: number, data: StatusUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/status`, { method: 'PATCH', body: JSON.stringify(data) }),
  addTracking: (id: number, data: TrackingEventCreate) =>
    request<TrackingEvent>(`/api/shipments/${id}/tracking`, { method: 'POST', body: JSON.stringify(data) }),
  setAWB: (id: number, data: AWBUpdate) =>
    request<ShipmentOut>(`/api/shipments/${id}/awb`, { method: 'PATCH', body: JSON.stringify(data) }),
  getUsers: (skip = 0, limit = 50) =>
    request<UserOut[]>(`/api/admin/users?skip=${skip}&limit=${limit}`),
  getAddresses: (skip = 0, limit = 100) =>
    request<SavedAddress[]>(`/api/admin/addresses?skip=${skip}&limit=${limit}`),
  getReportsOverview: () =>
    request<ReportsOverview>('/api/admin/reports/overview'),
  getDayEndReport: (date: string) =>
    request<DayEndReport>(`/api/admin/reports/day-end?date=${encodeURIComponent(date)}`),
};

export interface ReportsOverview {
  total_revenue: number;
  monthly_revenue: number;
  total_shipments: number;
  monthly_shipments: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  cancelled_count: number;
  total_users: number;
  active_users: number;
  top_countries: { country: string; count: number }[];
  revenue_by_status: { status: string; revenue: number }[];
}

/** One IST calendar day. Bookings/revenue are shipments CREATED that day;
 *  the movement counts are shipments that ENTERED that status that day. */
export interface DayEndReport {
  date: string;
  total_bookings: number;
  /** Of that day's bookings, how many are still uncollected (as of now). */
  pending: number;
  total_revenue: number;
  net_revenue?: number;
  gst_collected?: number;
  carrier_costs?: number;
  gross_profit?: number;
  gross_margin_percentage?: number;
  staff_incentives?: number;
  picked_up: number;
  in_transit: number;
  delivered: number;
  cancelled: number;
  ndr: number;
  cash_collected: number;
  cash_unreconciled: number;
}

// ---- Payments ----
export interface CreateOrderResponse {
  order_id: string;
  amount: number;
  currency: string;
  key_id: string;
  booking_number: string;
  mock: boolean;
}

export interface VerifyPaymentPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export const paymentsApi = {
  createOrder: (shipment_id: number) =>
    request<CreateOrderResponse>('/api/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ shipment_id }),
    }),
  verify: (data: VerifyPaymentPayload) =>
    request<{ message: string; booking_number: string; payment_status: string; payment_id: string }>(
      '/api/payments/verify',
      { method: 'POST', body: JSON.stringify(data) }
    ),
};

// ---- Documents ----
export const documentsApi = {
  awbUrl: (shipmentId: number) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/awb${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },
  invoiceUrl: (shipmentId: number) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    return `${BASE_URL}/api/shipments/${shipmentId}/invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },
  downloadInvoice: async (shipmentId: number, bookingNumber?: string) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/invoice`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let detail = 'Failed to download invoice';
      try { const err = await res.json(); detail = err.detail || detail; } catch {}
      throw new Error(detail);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Invoice_${bookingNumber || shipmentId}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
  downloadAwb: async (shipmentId: number, bookingNumber?: string) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const res = await fetch(`${BASE_URL}/api/shipments/${shipmentId}/awb`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let detail = 'Failed to download AWB';
      try { const err = await res.json(); detail = err.detail || detail; } catch {}
      throw new Error(detail);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AWB_${bookingNumber || shipmentId}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};

// ---- KYC ----
export interface KYCDoc {
  id: number;
  user_id: number;
  user_email?: string | null;
  user_name?: string | null;
  doc_type: string;
  file_url: string;
  file_name: string | null;
  status: string;
  rejection_reason: string | null;
  created_at: string;
}

export const kycApi = {
  upload: async (input: { doc_type: string; file?: File | null; file_url?: string; file_name?: string } | FormData) => {
    let formData: FormData;
    if (input instanceof FormData) {
      formData = input;
    } else {
      formData = new FormData();
      formData.append('doc_type', input.doc_type);
      if (input.file) {
        formData.append('file', input.file, input.file_name || input.file.name);
      } else if (input.file_url && input.file_url.startsWith('data:')) {
        const res = await fetch(input.file_url);
        const blob = await res.blob();
        formData.append('file', blob, input.file_name || `${input.doc_type}_document`);
      } else {
        throw new Error('Please select a valid document file.');
      }
    }
    return request<KYCDoc>('/api/kyc/upload', {
      method: 'POST',
      body: formData,
    });
  },
  list: () => request<KYCDoc[]>('/api/kyc/'),
  status: () => request<{ all_approved: boolean; documents: KYCDoc[] }>('/api/kyc/status'),
  adminPending: () => request<KYCDoc[]>('/api/kyc/admin/pending'),
  adminAll: (status?: string) =>
    request<KYCDoc[]>(`/api/kyc/admin/all${status ? `?status=${status}` : ''}`),
  adminReview: (id: number, data: { status: string; rejection_reason?: string }) =>
    request<KYCDoc>(`/api/kyc/admin/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
};

// ---- Support Tickets ----
export interface SupportTicket {
  id: number;
  ticket_number: string;
  user_id: number;
  user_email?: string | null;
  user_name?: string | null;
  subject: string;
  message: string;
  status: string;
  priority: string;
  category: string;
  shipment_id: number | null;
  created_at: string;
  updated_at: string;
  replies: Array<{
    id: number;
    message: string;
    is_staff_reply: number;
    created_at: string;
  }>;
}

export const supportApi = {
  createTicket: (data: { subject: string; message: string; shipment_id?: number; category?: string; priority?: string }) =>
    request<SupportTicket>('/api/support/tickets', { method: 'POST', body: JSON.stringify(data) }),
  listTickets: () => request<SupportTicket[]>('/api/support/tickets'),
  getTicket: (id: number) => request<SupportTicket>(`/api/support/tickets/${id}`),
  reply: (id: number, message: string) =>
    request<{ id: number; message: string; is_staff_reply: number; created_at: string }>(
      `/api/support/tickets/${id}/reply`,
      { method: 'POST', body: JSON.stringify({ message }) }
    ),
  adminAll: (status?: string, category?: string, priority?: string) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (category) params.set('category', category);
    if (priority) params.set('priority', priority);
    const qs = params.toString();
    return request<SupportTicket[]>(`/api/support/admin/all${qs ? `?${qs}` : ''}`);
  },
  adminUpdateStatus: (id: number, status: string) =>
    request<SupportTicket>(`/api/support/admin/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

// ---- Coupons ----
export interface CouponValidateRequest {
  code: string;
  order_amount: number;
}

export interface CouponValidateResponse {
  valid: boolean;
  code: string;
  discount_type: string;
  discount_value: number;
  discount_amount: number;
  final_amount: number;
  message: string;
}

export interface Coupon {
  id: number;
  code: string;
  description?: string | null;
  discount_type: string;
  discount_value: number;
  min_order_amount: number;
  max_discount_amount?: number | null;
  is_active: boolean;
  usage_count: number;
  max_uses?: number | null;
  valid_until?: string | null;
  created_at: string;
}

export interface CouponCreate {
  code: string;
  description?: string;
  discount_type?: string;
  discount_value: number;
  min_order_amount?: number;
  max_discount_amount?: number;
  is_active?: boolean;
  max_uses?: number;
  valid_until?: string;
}

export const couponsApi = {
  validate: (data: CouponValidateRequest) =>
    request<CouponValidateResponse>('/api/coupons/validate', { method: 'POST', body: JSON.stringify(data) }),
  adminList: () => request<Coupon[]>('/api/coupons/admin'),
  adminCreate: (data: CouponCreate) =>
    request<Coupon>('/api/coupons/admin', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdate: (id: number, data: Partial<CouponCreate>) =>
    request<Coupon>(`/api/coupons/admin/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminDelete: (id: number) =>
    request<void>(`/api/coupons/admin/${id}`, { method: 'DELETE' }),
};

// ---- Pricing Admin ----
export interface PricingConfig {
  gst_percentage: number;
  fuel_surcharge_percentage: number;
  dhl_multiplier: number;
  fedex_multiplier: number;
  ups_multiplier: number;
  aramex_multiplier: number;
  country_overrides: Array<{
    id: number;
    country_name: string;
    per_kg_rate: number;
    documents_base_rate: number;
    estimated_days: string;
    is_active: boolean;
  }>;
}

export const pricingAdminApi = {
  getConfig: () => request<PricingConfig>('/api/pricing/config'),
  updateConfig: (data: Partial<PricingConfig>) =>
    request<PricingConfig>('/api/pricing/config', { method: 'PATCH', body: JSON.stringify(data) }),
  createOverride: (data: { country_name: string; per_kg_rate: number; documents_base_rate?: number; estimated_days?: string; is_active?: boolean }) =>
    request<any>('/api/pricing/rate-override', { method: 'POST', body: JSON.stringify(data) }),
};



// ---- Field Executive (delivery executive portal) ----

export type RunSheetLeg = 'pickup' | 'handover' | 'delivery';

export interface RunSheetJob {
  id: number;
  booking_number: string;
  awb_number: string | null;
  status: string;
  leg: RunSheetLeg;

  contact_name: string;
  contact_phone: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  counterparty_name: string | null;

  pickup_date: string | null;
  pickup_slot: string | null;
  actual_weight: number | null;
  chargeable_weight: number | null;
  category: string | null;
  special_instructions: string | null;

  // Pickup OTP Authorization
  is_pickup_otp_verified?: boolean;
  whatsapp_pickup_status?: string | null;

  is_cash: boolean;
  amount_due: number | null;
  is_cash_collected: boolean;
  currency: string;

  payment_mode: string | null;
  payment_status: string | null;

  is_pod_recorded: boolean;
  ndr_attempts: number;
  last_ndr_reason: string | null;
  rescheduled_date: string | null;

  created_at: string | null;
  updated_at: string | null;
}

export interface RunSheet {
  pickups: RunSheetJob[];
  handovers: RunSheetJob[];
  deliveries: RunSheetJob[];
  generated_at: string;
}

export interface FieldSummary {
  pending_pickups: number;
  awaiting_handover: number;
  pending_deliveries: number;
  cash_to_collect: number;
  cash_collected_today: number;
  delivered_today: number;
  ndr_open: number;
}

export interface PodPayload {
  receiver_name: string;
  receiver_phone?: string | null;
  receiver_relationship?: string | null;
  signature_url?: string | null;
  photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  vendor_name?: string | null;
  remarks?: string | null;
  delivery_otp?: string | null;
}

export interface PodOut {
  shipment_id: number;
  awb_number: string | null;
  receiver_name: string;
  receiver_phone: string | null;
  receiver_relationship: string | null;
  signature_url: string | null;
  photo_url: string | null;
  latitude: number | null;
  longitude: number | null;
  gps_status: string;
  remarks: string | null;
  delivered_at: string;
}

// Mirrors NdrReason in backend/app/models/delivery.py — the eight reasons in spec 5.7.
export const NDR_REASONS = [
  'customer_unavailable',
  'wrong_address',
  'phone_unreachable',
  'customer_refused',
  'payment_issue',
  'customs_issue',
  'restricted_item',
  'other',
] as const;
export type NdrReason = (typeof NDR_REASONS)[number];

// Mirrors NdrAction — the six actions in spec 5.7.
export const NDR_ACTIONS = [
  'retry_delivery',
  'contact_customer',
  'reschedule',
  'hold',
  'return_to_origin',
  'escalate',
] as const;
export type NdrAction = (typeof NDR_ACTIONS)[number];

export interface NdrPayload {
  reason: NdrReason;
  action_taken: NdrAction;
  location?: string | null;
  rider_remarks?: string | null;
  vendor_name?: string | null;
  rescheduled_date?: string | null;
}

export interface NdrOut {
  id: number;
  shipment_id: number;
  awb_number: string | null;
  attempt_number: number;
  reason: string;
  action_taken: string;
  location: string | null;
  rider_remarks: string | null;
  rescheduled_date: string | null;
  logged_at: string;
}

export interface PickupOtpRequestOut {
  booking_number: string;
  status: string;
  channel: string;
  expires_in_seconds: number;
  resends_remaining: number;
}

export interface PickupOtpOut {
  booking_number: string;
  is_pickup_otp_verified: boolean;
  verified_at?: string | null;
  message: string;
}

export interface CashOtpRequestOut {
  booking_number: string;
  amount_due: number;
  status: string;
  channel: string;
  expires_in_seconds: number;
  resends_remaining: number;
}

export interface CashOtpPayload {
  otp: string;
  amount?: number | null;
  branch?: string | null;
  receipt_number?: string | null;
  remarks?: string | null;
}

export interface CashTxnOut {
  id: number;
  transaction_ref: string;
  shipment_id: number;
  booking_number: string | null;
  amount: number;
  is_otp_verified: boolean;
  is_reconciled: boolean;
  collected_at: string;
}

export interface CompletePickupOut {
  shipment_id: number;
  booking_number: string;
  status: string;
  is_pickup_otp_verified: boolean;
  payment_status: string;
  picked_up_at: string;
  whatsapp_status: string;
  message: string;
}

export interface RetryNotificationOut {
  shipment_id: number;
  booking_number: string;
  whatsapp_status: string;
  channel: string;
  message_id?: string | null;
  error?: string | null;
}

// The shared StatusUpdate omits title/source, which the backend StatusUpdate
// schema does accept and which the portal uses to stamp events as rider-sourced.
export interface FieldStatusUpdate {
  status: string;
  title?: string;
  description?: string;
  location?: string;
  source?: string;
}

export const fieldApi = {
  runSheet: (limit = 100) => request<RunSheet>(`/api/field/run-sheet?limit=${limit}`),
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
  listNdr: (id: number) => request<NdrOut[]>(`/api/shipments/${id}/ndr`),
};

// ─── CRM Types & API ─────────────────────────────────────────────────────────

export interface CRMLead {
  id: number;
  tenant_id: number;
  full_name: string;
  phone: string;
  alternate_phone?: string | null;
  email?: string | null;
  company_name?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string;
  customer_type?: string;
  business_type?: string | null;
  shipment_category?: string;
  expected_shipment_volume?: number;
  expected_monthly_shipments?: number;
  preferred_destination_countries?: string | null;
  preferred_service?: string;
  estimated_monthly_value?: number;
  source: string;
  assigned_user_id?: number | null;
  assigned_user_name?: string | null;
  pipeline_stage: string;
  status: string;
  priority: string;
  lead_score: number;
  score_category: string;
  expected_conversion_date?: string | null;
  last_contacted_at?: string | null;
  next_follow_up_at?: string | null;
  tags?: string | null;
  notes?: string | null;
  lost_reason?: string | null;
  converted_customer_id?: number | null;
  converted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CRMFollowUp {
  id: number;
  tenant_id: number;
  lead_id?: number | null;
  lead_name?: string | null;
  lead_phone?: string | null;
  customer_id?: number | null;
  title: string;
  type: string;
  assigned_user_id?: number | null;
  assigned_user_name?: string | null;
  due_date: string;
  due_time?: string | null;
  priority: string;
  status: string;
  notes?: string | null;
  outcome?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface CRMTask {
  id: number;
  tenant_id: number;
  lead_id?: number | null;
  lead_name?: string | null;
  customer_id?: number | null;
  title: string;
  description?: string | null;
  assigned_user_id?: number | null;
  assigned_user_name?: string | null;
  priority: string;
  due_date?: string | null;
  status: string;
  completed_at?: string | null;
  created_at: string;
}

export interface CRMActivity {
  id: number;
  tenant_id: number;
  lead_id?: number | null;
  customer_id?: number | null;
  user_id?: number | null;
  user_name?: string | null;
  activity_type: string;
  notes: string;
  outcome?: string | null;
  next_action?: string | null;
  channel: string;
  direction: string;
  created_at: string;
}

export interface CRMQuotation {
  id: number;
  tenant_id: number;
  quote_number: string;
  lead_id?: number | null;
  customer_id?: number | null;
  origin_country: string;
  destination_country: string;
  actual_weight: number;
  length: number;
  width: number;
  height: number;
  chargeable_weight: number;
  category: string;
  courier_name?: string | null;
  service_name: string;
  estimated_days: string;
  base_rate: number;
  fuel_surcharge: number;
  gst_amount: number;
  insurance_amount: number;
  discount_amount: number;
  final_total: number;
  currency: string;
  status: string;
  notes?: string | null;
  converted_shipment_id?: number | null;
  created_at: string;
}

export interface CRMDashboardStats {
  total_leads: number;
  new_leads: number;
  qualified_leads: number;
  followups_today: number;
  overdue_followups: number;
  converted_leads: number;
  lost_leads: number;
  conversion_rate_pct: number;
  pipeline_value_inr: number;
  expected_revenue_inr: number;
  leads_by_source: { source: string; count: number }[];
  leads_by_stage: { stage: string; count: number }[];
  conversion_trend: { month: string; leads: number; converted: number }[];
  salesperson_performance: { salesperson: string; leads: number; won: number; value: number }[];
}

export interface Customer360Data {
  customer: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    role: string;
    is_active: boolean;
    is_verified: boolean;
    created_at: string;
  };
  shipments: any[];
  payments_summary: {
    total_shipments: number;
    delivered_shipments: number;
    total_spent_inr: number;
    outstanding_inr: number;
  };
  crm_activities: any[];
  followups: any[];
  tasks: any[];
  quotes: any[];
  kyc_documents: any[];
  support_tickets: any[];
  timeline: { timestamp: string; type: string; title: string; description: string }[];
}

export const crmApi = {
  getDashboard: () => request<CRMDashboardStats>('/api/crm/dashboard'),
  listLeads: (params?: { query?: string; stage?: string; source?: string; assigned_id?: number }) => {
    const q = new URLSearchParams();
    if (params?.query) q.set('query', params.query);
    if (params?.stage) q.set('stage', params.stage);
    if (params?.source) q.set('source', params.source);
    if (params?.assigned_id) q.set('assigned_id', String(params.assigned_id));
    return request<CRMLead[]>(`/api/crm/leads?${q.toString()}`);
  },
  createLead: (data: Partial<CRMLead>) => request<CRMLead>('/api/crm/leads', { method: 'POST', body: JSON.stringify(data) }),
  getLead: (id: number) => request<CRMLead>(`/api/crm/leads/${id}`),
  updateLead: (id: number, data: Partial<CRMLead>) => request<CRMLead>(`/api/crm/leads/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateLeadStage: (id: number, data: { pipeline_stage: string; notes?: string; lost_reason?: string }) =>
    request<CRMLead>(`/api/crm/leads/${id}/stage`, { method: 'PATCH', body: JSON.stringify(data) }),
  convertLead: (id: number, data: { create_new_customer?: boolean; existing_customer_id?: number; customer_name?: string; customer_email?: string; customer_phone?: string; password?: string }) =>
    request<{ success: boolean; message: string; customer_id: number }>(`/api/crm/leads/${id}/convert`, { method: 'POST', body: JSON.stringify(data) }),
  
  getPipeline: () => request<Record<string, { stage: string; count: number; total_value: number; leads: any[] }>>('/api/crm/pipeline'),
  
  listFollowups: (status?: string) => request<CRMFollowUp[]>(`/api/crm/followups${status ? `?status=${status}` : ''}`),
  createFollowup: (data: Partial<CRMFollowUp>) => request<CRMFollowUp>('/api/crm/followups', { method: 'POST', body: JSON.stringify(data) }),
  updateFollowup: (id: number, data: Partial<CRMFollowUp>) => request<CRMFollowUp>(`/api/crm/followups/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  
  listTasks: (status?: string) => request<CRMTask[]>(`/api/crm/tasks${status ? `?status=${status}` : ''}`),
  createTask: (data: Partial<CRMTask>) => request<CRMTask>('/api/crm/tasks', { method: 'POST', body: JSON.stringify(data) }),
  updateTask: (id: number, data: Partial<CRMTask>) => request<CRMTask>(`/api/crm/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  
  listActivities: (params?: { lead_id?: number; customer_id?: number }) => {
    const q = new URLSearchParams();
    if (params?.lead_id) q.set('lead_id', String(params.lead_id));
    if (params?.customer_id) q.set('customer_id', String(params.customer_id));
    return request<CRMActivity[]>(`/api/crm/activities?${q.toString()}`);
  },
  createActivity: (data: Partial<CRMActivity>) => request<CRMActivity>('/api/crm/activities', { method: 'POST', body: JSON.stringify(data) }),
  
  createQuote: (data: any) => request<CRMQuotation>('/api/crm/quotes', { method: 'POST', body: JSON.stringify(data) }),
  acceptQuote: (id: number, data: any) => request<{ success: boolean; booking_number: string; shipment_id: number }>(`/api/crm/quotes/${id}/accept`, { method: 'POST', body: JSON.stringify(data) }),
  
  getCustomer360: (customerId: number) => request<Customer360Data>(`/api/crm/customers/${customerId}/360`),
};

// ─── Super Admin Types & API ───────────────────────────────────────────────────

export interface TenantInfo {
  id: number;
  company_name: string;
  slug: string;
  legal_name?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string;
  gst_number?: string | null;
  status: string;
  is_active: boolean;
  plan_id?: number | null;
  plan_name?: string;
  created_at: string;
  activation_date?: string | null;
  subscription_ends_at?: string | null;
  last_payment_date?: string | null;
  is_expired?: boolean;
  days_until_expiration?: number | null;
  users_count: number;
  shipments_count: number;
  customers_count: number;
  features?: { id?: number; key: string; enabled: boolean; config?: string }[];
}

export interface SaaSPlan {
  id: number;
  name: string;
  code: string;
  price_monthly: number;
  price_annual: number;
  max_users: number;
  max_shipments_per_month: number;
  max_customers: number;
  features: string;
  is_active: boolean;
  created_at: string;
}

export interface GlobalIntegrationItem {
  id: number;
  provider_code: string;
  name: string;
  category: string;
  is_enabled: boolean;
  environment: string;
  credentials_json?: string;
  supported_services: string;
  supported_countries: string;
  updated_at: string;
}

export interface MasterDataItem {
  id: number;
  category: string;
  code: string;
  name: string;
  parent_code?: string | null;
  metadata_json: string;
  is_active: boolean;
}

export interface PlatformAuditLog {
  id: number;
  tenant_id?: number | null;
  actor_id?: number | null;
  actor_email?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  reason?: string | null;
  created_at: string;
}

export interface ExpiringTenantInfo {
  tenant_id: number;
  company_name: string;
  slug: string;
  email?: string | null;
  phone?: string | null;
  status: string;
  plan_name: string;
  subscription_ends_at?: string | null;
  days_remaining: number;
  is_expired: boolean;
  reminder_sent_at?: string | null;
}

export interface SuperAdminDashboardData {
  total_tenants: number;
  active_tenants: number;
  trial_tenants: number;
  suspended_tenants: number;
  expired_tenants: number;
  expiring_soon_tenants: number;
  total_users: number;
  total_customers: number;
  total_shipments: number;
  today_shipments: number;
  monthly_shipments: number;
  platform_revenue_inr: number;
  active_integrations: number;
  system_health_status: string;
  tenant_growth: { month: string; tenants: number }[];
  usage_by_tenant: { tenant_id: number; company_name: string; status: string; shipments: number; users: number }[];
  expiring_tenants: ExpiringTenantInfo[];
}

export interface SystemHealthData {
  overall_status: string;
  database: { status: string; type: string; pool: string };
  api_server: { status: string; framework: string; version: string };
  integrations: { provider: string; category: string; status: string; environment: string }[];
  memory_usage_mb: number;
  timestamp: string;
}

export const superadminApi = {
  getDashboard: () => request<SuperAdminDashboardData>('/api/superadmin/dashboard'),
  listTenants: (status?: string) => request<TenantInfo[]>(`/api/superadmin/tenants${status ? `?status=${status}` : ''}`),
  createTenant: (data: any) => request<{ success: boolean; tenant_id: number; slug: string; subscription_ends_at?: string }>('/api/superadmin/tenants', { method: 'POST', body: JSON.stringify(data) }),
  getTenant: (id: number) => request<TenantInfo>(`/api/superadmin/tenants/${id}`),
  updateTenant: (id: number, data: Partial<TenantInfo>) => request<{ success: boolean }>(`/api/superadmin/tenants/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateTenantStatus: (id: number, status: string) => request<{ success: boolean }>(`/api/superadmin/tenants/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
  
  listFeatures: (tenantId: number) => request<{ id: number; feature_key: string; is_enabled: boolean; config?: string }[]>(`/api/superadmin/tenants/${tenantId}/features`),
  updateFeature: (tenantId: number, data: { feature_key: string; is_enabled: boolean; config?: string }) =>
    request<{ success: boolean; feature_key: string; is_enabled: boolean }>(`/api/superadmin/tenants/${tenantId}/features`, { method: 'POST', body: JSON.stringify(data) }),
  batchUpdateFeatures: (tenantId: number, flags: { feature_key: string; is_enabled: boolean; config?: string }[]) =>
    request<{ success: boolean; features: { feature_key: string; is_enabled: boolean; config?: string }[] }>(`/api/superadmin/tenants/${tenantId}/features/batch`, { method: 'POST', body: JSON.stringify(flags) }),
  
  listPlans: () => request<SaaSPlan[]>('/api/superadmin/plans'),
  createPlan: (data: Partial<SaaSPlan>) => request<SaaSPlan>('/api/superadmin/plans', { method: 'POST', body: JSON.stringify(data) }),
  updatePlan: (id: number, data: Partial<SaaSPlan>) => request<SaaSPlan>(`/api/superadmin/plans/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  
  listIntegrations: () => request<GlobalIntegrationItem[]>('/api/superadmin/integrations'),
  updateIntegration: (providerCode: string, data: any) =>
    request<GlobalIntegrationItem>(`/api/superadmin/integrations/${providerCode}`, { method: 'PATCH', body: JSON.stringify(data) }),
  testIntegration: (providerCode: string, data: any) =>
    request<{ success: boolean; provider_code: string; message: string; latency_ms: number; details: any }>(`/api/superadmin/integrations/${providerCode}/test`, { method: 'POST', body: JSON.stringify(data) }),
  
  getExpiringTenants: () => request<ExpiringTenantInfo[]>('/api/superadmin/expiring-tenants'),
  triggerExpirationScan: () => request<{ success: boolean; locked_count: number; message: string }>('/api/superadmin/maintenance/check-expirations', { method: 'POST' }),
  sendAIReminder: (data: { tenant_id: number; channel?: string; custom_message?: string; offer_discount_pct?: number }) =>
    request<{ success: boolean; tenant_name: string; channel: string; message: string; sent_at: string }>('/api/superadmin/reminders/send', { method: 'POST', body: JSON.stringify(data) }),
  
  listMasterData: (category?: string) => request<MasterDataItem[]>(`/api/superadmin/master-data${category ? `?category=${category}` : ''}`),
  createMasterData: (data: Partial<MasterDataItem>) => request<MasterDataItem>('/api/superadmin/master-data', { method: 'POST', body: JSON.stringify(data) }),
  
  listAuditLogs: (tenantId?: number) => request<PlatformAuditLog[]>(`/api/superadmin/audit-logs${tenantId ? `?tenant_id=${tenantId}` : ''}`),
  getSystemHealth: () => request<SystemHealthData>('/api/superadmin/system-health'),
  
  impersonateTenant: (tenantId: number) =>
    request<{ access_token: string; tenant_id: number; tenant_name: string; email: string; role: string }>(`/api/superadmin/impersonate/${tenantId}`, { method: 'POST' }),
};

export const notificationsApi = {
  list: (limit = 50) => request<{ unread_count: number; total_count: number; notifications: any[] }>(`/api/notifications?limit=${limit}`),
  markRead: (id: number) => request<any>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => request<{ message: string; count: number }>('/api/notifications/read-all', { method: 'POST' }),
  sendAIReminder: (data: { tenant_id: number; channel?: string; custom_message?: string; offer_discount_pct?: number }) =>
    request<{ success: boolean; tenant_name: string; message: string; sent_at: string }>('/api/notifications/ai-reminder', { method: 'POST', body: JSON.stringify(data) }),
};

// ---- Universal Carrier Layer ----
export interface CarrierCapabilities {
  quote: boolean;
  create_shipment: boolean;
  generate_label: boolean;
  tracking: boolean;
  webhook: boolean;
  schedule_pickup: boolean;
  cancel_shipment: boolean;
  health_check: boolean;
}

export interface CarrierRegistryItem {
  carrier_code: string;
  display_name: string;
  enabled: boolean;
  credential_status: 'LIVE' | 'IMPLEMENTED' | 'CREDENTIAL_REQUIRED' | 'RATE_CARD_ONLY' | 'UNSUPPORTED';
  is_live_api_active: boolean;
  capabilities: CarrierCapabilities;
}

export interface CarrierQuoteOption {
  carrier_code: string;
  carrier_name: string;
  service_code: string;
  service_name: string;
  base_rate: number;
  fuel_surcharge: number;
  gst: number;
  total_rate: number;
  currency: string;
  estimated_days: string;
  source: 'RATE_CARD' | 'LIVE_API';
  capabilities: CarrierCapabilities;
}

export interface CarrierEligibleOptionsResponse {
  shipment_id: number;
  booking_number: string;
  current_status: string;
  master_awb?: string | null;
  carrier_awb?: string | null;
  selected_carrier?: string | null;
  carrier_shipment?: {
    carrier_code: string;
    carrier_service?: string | null;
    carrier_tracking_number: string;
    status: string;
    label_format?: string | null;
    label_url?: string | null;
  } | null;
  options: CarrierQuoteOption[];
}

export interface CarrierAllocateResponse {
  success: boolean;
  shipment_id: number;
  courier_name: string;
  service_name?: string | null;
  status: string;
}

export interface CarrierCreateShipmentResponse {
  success: boolean;
  carrier_code: string;
  carrier_awb: string;
  carrier_shipment_id?: string | null;
  status: string;
  label_url?: string | null;
  message?: string;
  note?: string;
}

export interface CarrierLabelResponse {
  shipment_id: number;
  carrier_code: string;
  carrier_awb: string;
  format: string;
  content?: string | null;
  url?: string | null;
}

export interface CarrierTrackingSyncResponse {
  success: boolean;
  carrier_code: string;
  carrier_awb: string;
  checkpoints_synced: number;
  new_events_added: number;
  current_status: string;
}

export interface CarrierHealthResponse {
  carrier_code: string;
  display_name: string;
  status: string;
  is_live_api_active: boolean;
  last_checked_at: string;
  details?: string | null;
}

export interface CarrierTrackingTelemetry {
  total_tracked_shipments: number;
  active_tracked_shipments: number;
  healthy_active: number;
  degraded_active: number;
  credential_required: number;
  carriers: Record<string, { total: number; active: number }>;
  telemetry_timestamp: string;
}

export interface CarrierShipmentTrackingStatus {
  shipment_id: number;
  booking_number: string;
  master_awb: string | null;
  uniex_status: string;
  carrier_code: string | null;
  carrier_name: string | null;
  carrier_awb: string | null;
  carrier_raw_status: string | null;
  last_sync_at: string | null;
  last_successful_sync_at: string | null;
  sync_status: string;
  sync_error: string | null;
  is_terminal: boolean;
  next_sync_at: string | null;
  timeline_events_count: number;
  latest_checkpoint?: {
    status: string;
    title: string;
    location: string | null;
    timestamp: string;
    source: string;
    raw_status?: string | null;
  } | null;
}

export const carrierApi = {
  getRegistry: () => request<{ carriers: CarrierRegistryItem[] }>('/api/carriers/registry'),
  getEligibleOptions: (shipmentId: number) =>
    request<CarrierEligibleOptionsResponse>(`/api/carriers/shipments/${shipmentId}/eligible-options`),
  allocate: (shipmentId: number, data: { carrier_code: string; service_code?: string; idempotency_key?: string }) =>
    request<CarrierAllocateResponse>(`/api/carriers/shipments/${shipmentId}/allocate`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createShipment: (shipmentId: number, idempotencyKey?: string) =>
    request<CarrierCreateShipmentResponse>(`/api/carriers/shipments/${shipmentId}/create-shipment`, {
      method: 'POST',
      body: JSON.stringify(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    }),
  getLabel: (shipmentId: number, format = 'pdf') =>
    request<CarrierLabelResponse>(`/api/carriers/shipments/${shipmentId}/label?format=${format}`),
  syncTracking: (shipmentId: number) =>
    request<CarrierTrackingSyncResponse>(`/api/carriers/shipments/${shipmentId}/sync-tracking`, {
      method: 'POST',
    }),
  getTrackingStatus: (shipmentId: number) =>
    request<CarrierShipmentTrackingStatus>(`/api/carriers/shipments/${shipmentId}/tracking-status`),
  pollActiveBatch: (limit = 50) =>
    request<{
      timestamp: string;
      total_polled: number;
      success_count: number;
      degraded_count: number;
      new_events_total: number;
    }>(`/api/carriers/tracking/poll-active?limit=${limit}`, {
      method: 'POST',
    }),
  getTelemetry: () => request<CarrierTrackingTelemetry>('/api/carriers/tracking/telemetry'),
  testConnection: (carrierCode: string) =>
    request<CarrierHealthResponse>(`/api/carriers/${carrierCode}/test-connection`, {
      method: 'POST',
    }),
};

// ---- Wallet API ----
export interface WalletTransaction {
  id: number;
  amount: number;
  transaction_type: string;
  reference_id?: string | null;
  description?: string | null;
  balance_after: number;
  created_at: string;
}

export interface WalletSummary {
  user_id: number;
  balance: number;
  currency: string;
  is_active: boolean;
  transactions: WalletTransaction[];
}

export const walletApi = {
  getBalance: () => request<WalletSummary>('/api/wallet/balance'),
  getTransactions: (limit = 50) => request<WalletTransaction[]>(`/api/wallet/transactions?limit=${limit}`),
  topup: (amount: number, payment_reference?: string) =>
    request<WalletSummary>('/api/wallet/topup', {
      method: 'POST',
      body: JSON.stringify({ amount, payment_reference }),
    }),
  payWithWallet: (shipment_id: number, amount: number) =>
    request<{
      success: boolean;
      shipment_id: number;
      booking_number: string;
      wallet_debited: number;
      wallet_balance_after: number;
      payment_status: string;
    }>('/api/wallet/pay', {
      method: 'POST',
      body: JSON.stringify({ shipment_id, amount }),
    }),
};

// ---- Incentives API ----
export interface StaffIncentiveItem {
  id: number;
  user_id: number;
  staff_name: string;
  role: string;
  shipment_id?: number | null;
  booking_number?: string | null;
  event_type: string;
  amount: number;
  status: string;
  notes?: string | null;
  created_at: string;
  paid_at?: string | null;
}

export interface StaffIncentiveSummary {
  total_accrued: number;
  total_paid: number;
  total_incentives_count: number;
  items: StaffIncentiveItem[];
}

export const incentivesApi = {
  getMyIncentives: () => request<StaffIncentiveSummary>('/api/incentives/my-incentives'),
  getAdminSummary: (staffId?: number) =>
    request<StaffIncentiveSummary>(`/api/incentives/admin/summary${staffId ? `?staff_id=${staffId}` : ''}`),
  settleIncentive: (id: number) =>
    request<{ success: boolean; id: number; status: string }>(`/api/incentives/admin/${id}/settle`, {
      method: 'POST',
    }),
};




