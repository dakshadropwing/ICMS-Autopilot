/**
 * Unified Customer AI Booking Assistant, Live Recommendation, Quote & Synchronized Order API Client.
 */
import { request } from './core';

export interface BookingCountryItem {
  code: string;
  name: string;
  flag: string;
  region: string;
  currency: string;
  aliases: string[];
  postal_example: string;
  supported_origin: boolean;
  supported_destination: boolean;
  popular: boolean;
}

export interface BookingCategoryItem {
  code: string;
  label: string;
  description: string;
  is_med: boolean;
  is_elec: boolean;
}

export interface ValidationIssueOut {
  field: string;
  step: number;
  message: string;
  example?: string | null;
}

export interface PackageDetailsData {
  origin_country?: string | null;
  origin_country_code?: string | null;
  origin_city?: string | null;
  origin_state?: string | null;
  origin_pincode?: string | null;
  destination_country?: string | null;
  destination_country_code?: string | null;
  destination_city?: string | null;
  destination_state?: string | null;
  destination_pincode?: string | null;
  shipment_type?: string | null;
  category?: string | null;
  actual_weight?: number | null;
  weight_pending?: boolean;
  dimensions_skipped?: boolean;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  num_packages?: number;
  item_description?: string | null;
  declared_value?: number | null;
  declared_currency?: string;
  special_instructions?: string | null;
  volumetric_weight?: number | null;
  chargeable_weight?: number | null;
}

export interface SenderDetailsData {
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  address_line2_skipped?: boolean;
  address_pending?: boolean;
  house_no?: string | null;
  street?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pincode?: string | null;
  landmark?: string | null;
  lat?: number | null;
  lng?: number | null;
  pickup_date?: string | null;
  pickup_slot?: string | null;
}

export interface ReceiverDetailsData {
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  email_skipped?: boolean;
  address_pending?: boolean;
  address?: string | null;
  house_no?: string | null;
  street?: string | null;
  locality?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postal_code?: string | null;
  landmark?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface CustomsComplianceData {
  shipment_purpose?: string | null;
  goods_description?: string | null;
  item_quantity?: number | null;
  declared_value?: number | null;
  currency?: string;
  country_of_origin?: string | null;
  hs_code?: string | null;
  compliance_status?: string | null;
  compliance_notes?: string | null;
  declaration_accepted?: boolean;
}

export interface CustomerCourierOptionOut {
  courier_name: string;
  service_name: string;
  estimated_days?: string | null;
  freight_and_fuel: number;
  base_charge: number;
  fuel_surcharge: number;
  remote_area_surcharge: number;
  medicine_surcharge: number;
  electronics_surcharge: number;
  gst: number;
  total_payable: number;
  currency: string;
  is_recommended: boolean;
  recommendation_label?: string | null;
  availability_status: string;
}

export interface QuoteStateOut {
  quote_ref?: string | null;
  origin_country?: string | null;
  origin_country_code?: string | null;
  destination_country?: string | null;
  destination_country_code?: string | null;
  route_supported?: boolean;
  route_message?: string | null;
  expires_at?: string | null;
  is_expired?: boolean;
  is_remote?: boolean;
  remote_area_surcharge?: number;
  postal_verification_message?: string | null;
  recommended_courier?: string | null;
  recommended_service?: string | null;
  decision_reference?: string | null;
  selected_courier?: string | null;
  selected_service?: string | null;
  selection_timestamp?: string | null;
  freight_and_fuel?: number;
  gst?: number;
  coupon_code?: string | null;
  discount_amount?: number;
  wallet_amount_used?: number;
  final_payable?: number;
  estimated_days?: string | null;
  options?: CustomerCourierOptionOut[];
}

export interface OrderSummaryOut {
  order_id: number;
  order_number: string;
  status: string;
  origin_country_code?: string | null;
  origin_country_name?: string | null;
  destination_country_code?: string | null;
  destination_country_name?: string | null;
  booking_number?: string | null;
  awb_number?: string | null;
  courier_name?: string | null;
  service_name?: string | null;
  final_amount: number;
  currency: string;
  payment_mode: string;
  payment_reference?: string | null;
  razorpay_order_id?: string | null;
  shipment_id?: number | null;
}

export interface CustomerBookingSessionOut {
  session_id: string;
  tenant_id: number;
  customer_id?: number | null;
  conversation_session_id?: string | null;
  version: number;
  state: string;
  current_step: number;
  origin_country_code?: string | null;
  origin_country_name?: string | null;
  destination_country_code?: string | null;
  destination_country_name?: string | null;
  route_supported?: boolean;
  route_error?: string | null;
  package_data: PackageDetailsData;
  sender_data: SenderDetailsData;
  receiver_data: ReceiverDetailsData;
  customs_data: CustomsComplianceData;
  quote_data: QuoteStateOut;
  payment_data: Record<string, any>;
  validation_errors: ValidationIssueOut[];
  missing_fields: string[];
  crm_lead_id?: number | null;
  order?: OrderSummaryOut | null;
  shipment_id?: number | null;
  booking_number?: string | null;
  awb_number?: string | null;
  requires_login: boolean;
  requires_confirmation: boolean;
  is_prohibited_blocked: boolean;
  last_error?: string | null;
  updated_at: string;
}

export interface BookingSessionCreateIn {
  session_id?: string | null;
  conversation_session_id?: string | null;
  force_new?: boolean;
}

export interface BookingSessionPatchIn {
  expected_version?: number;
  current_step?: number;
  package_data?: Partial<PackageDetailsData>;
  sender_data?: Partial<SenderDetailsData>;
  receiver_data?: Partial<ReceiverDetailsData>;
  customs_data?: Partial<CustomsComplianceData>;
  payment_mode?: string | null;
  coupon_code?: string | null;
  use_wallet?: boolean;
  selected_courier?: string | null;
  selected_service?: string | null;
}

export interface BookingSessionMessageIn {
  message: string;
  conversation_session_id?: string | null;
  idempotency_key?: string | null;
}

export interface BookingSessionConfirmIn {
  confirm?: boolean;
  payment_mode?: string | null;
  use_wallet?: boolean;
  coupon_code?: string | null;
  idempotency_key?: string | null;
}

export interface AutocorrectionOut {
  field: string;
  original: string;
  corrected: string;
  note: string;
}

export interface RejectedFieldOut {
  field: string;
  label: string;
  submitted_value: string;
  reason: string;
  expected_format: string;
  example?: string | null;
}

export interface BookingMessageTurnOut {
  reply: string;
  intent: string;
  action_type:
    | 'collect'
    | 'validation_error'
    | 'quoted'
    | 'recommend'
    | 'review'
    | 'payment_ready'
    | 'booked'
    | 'tracking'
    | 'history'
    | 'blocked'
    | 'auth_required'
    | string;
  session: CustomerBookingSessionOut;
  autocorrections?: AutocorrectionOut[];
  rejected_fields?: RejectedFieldOut[];
  payment_checkout?: Record<string, any> | null;
  tracking_summary?: Record<string, any> | null;
  history_items?: Record<string, any>[];
}

export interface BookingConfirmResponse {
  reused: boolean;
  session: CustomerBookingSessionOut;
  shipment_id: number;
  booking_number: string;
  awb_number?: string | null;
  payment_status: string;
  payment_checkout?: Record<string, any> | null;
}

export const bookingAssistantApi = {
  getCountries: () =>
    request<{ countries: BookingCountryItem[] }>('/api/booking-assistant/countries'),

  getCategories: () =>
    request<{ categories: BookingCategoryItem[] }>('/api/booking-assistant/categories'),

  createOrResumeSession: (payload: BookingSessionCreateIn = {}) =>
    request<CustomerBookingSessionOut>('/api/booking-assistant/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSession: (sessionId: string) =>
    request<CustomerBookingSessionOut>(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}`),

  patchSession: (sessionId: string, payload: BookingSessionPatchIn) =>
    request<CustomerBookingSessionOut>(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  sendMessage: (sessionId: string, payload: BookingSessionMessageIn) =>
    request<BookingMessageTurnOut>(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}/message`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmSession: (sessionId: string, payload: BookingSessionConfirmIn = { confirm: true }, idempotencyKey?: string) =>
    request<BookingConfirmResponse>(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ confirm: true, ...payload }),
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }),

  listOrders: () => request<OrderSummaryOut[]>('/api/booking-assistant/orders'),
};
