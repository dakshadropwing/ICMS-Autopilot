/**
 * Type definitions for all API responses and requests
 */

// ---- Auth ----
export interface TokenResponse {
  access_token: string | null;
  refresh_token?: string | null;
  token_type: string;
  user_id: number;
  email: string;
  full_name: string | null;
  role: string;
  mfa_required?: boolean;
  mfa_token?: string | null;
  mfa_method?: 'totp' | 'email_otp' | string | null;
  dev_otp?: string | null;
  /** Cookie clients: the session's CSRF token (the tokens themselves are httpOnly cookies, not in the body). */
  csrf_token?: string | null;
}

export interface RegisterPayload {
  email: string;
  /** Omit for passwordless sign-up: the account is verified with an emailed code. */
  password?: string;
  full_name?: string;
  phone?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ProfileUpdate {
  full_name?: string | null;
  phone?: string | null;
  tracking_alerts?: boolean;
}

export interface UserOut {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  is_verified: boolean;
  tracking_alerts?: boolean;
  mfa_enabled?: boolean;
  hub_id?: number | null;
  created_at: string;
  credit_limit?: number;
  credit_used?: number;
  credit_balance?: number;
  credit_expiry?: string | null;
  is_credit_approved?: boolean;
}

export interface GoogleStatusResponse {
  enabled: boolean;
  client_id?: string | null;
}

export interface GoogleVerifyPayload {
  credential: string;
  app?: 'portal' | 'admin' | 'superadmin';
  tenant_id?: number;
}

export interface StaffCreatePayload {
  email: string;
  password: string;
  full_name?: string | null;
  phone?: string | null;
  role: string;
}

export interface StaffUpdatePayload {
  email?: string | null;
  password?: string | null;
  full_name?: string | null;
  phone?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  credit_limit?: number;
  credit_used?: number;
  credit_expiry?: string | null;
  is_credit_approved?: boolean;
}

// ---- Hubs ----
export interface HubStatsOut {
  total_shipments: number;
  pickups_today: number;
  inwarded_today: number;
  delivered_today: number;
  in_hub_count: number;
  pending_pickups: number;
  staff_count: number;
  active_staff_count: number;
  cash_collected_today: number;
  cash_pending: number;
}

export type HubType = 'mother_hub' | 'spoke' | 'micro_hub' | 'gateway';

export interface HubOut {
  id: number;
  tenant_id: number;
  name: string;
  code: string | null;
  hub_type?: HubType | string;
  manager_id?: number | null;
  manager_name?: string | null;
  merged_into_hub_id?: number | null;
  merged_at?: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string | null;
  serviceable_pincodes?: string | null;
  daily_capacity?: number | null;
  operating_hours?: string | null;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  staff_count?: number | null;
}

export interface HubDetailOut extends HubOut {
  staff: UserOut[];
  shipments: any[];
  stats?: HubStatsOut | null;
}

export interface HubCreatePayload {
  name: string;
  code?: string | null;
  hub_type?: HubType | string;
  manager_id?: number | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  serviceable_pincodes?: string | null;
  daily_capacity?: number | null;
  operating_hours?: string | null;
}

export interface HubUpdatePayload {
  name?: string;
  code?: string | null;
  hub_type?: HubType | string;
  manager_id?: number | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  serviceable_pincodes?: string | null;
  daily_capacity?: number | null;
  operating_hours?: string | null;
  is_active?: boolean;
}

export interface HubStaffCreatePayload {
  email: string;
  password: string;
  full_name?: string | null;
  phone?: string | null;
  role: string;
}

export interface HubBulkStaffPayload {
  user_ids: number[];
}

export interface HubShipmentAssignPayload {
  shipment_id?: number;
  booking_number?: string;
}

export interface HubBulkShipmentAssignPayload {
  shipment_ids?: number[];
  booking_numbers?: string[];
}

export interface HubMergePayload {
  target_hub_id: number;
  transfer_open_shipments?: boolean;
  preserve_closed_history?: boolean;
  transfer_staff?: boolean;
  merge_pincodes?: boolean;
  reason?: string;
  confirmation_token?: string;
}

export interface HubMergePreviewOut {
  source_hub_id: number;
  source_hub_name: string;
  source_hub_code?: string | null;
  target_hub_id: number;
  target_hub_name: string;
  target_hub_code?: string | null;
  can_merge: boolean;
  blockers: string[];
  warnings: string[];
  staff_to_transfer: number;
  open_shipments_to_transfer: number;
  closed_shipments_preserved: number;
  pending_pickups_count: number;
  open_manifests_count: number;
  pending_handovers_count: number;
  unreconciled_cash_count: number;
  pending_rider_apps_count: number;
  merged_pincodes_count: number;
  confirmation_token?: string | null;
  confirmation_expires_at?: string | null;
}

export interface HubMergeOut extends HubOut {
  merge_log_id?: number | null;
  staff_transferred: number;
  shipments_transferred: number;
  closed_shipments_preserved: number;
  rider_apps_transferred: number;
}

export interface HubMergeLogOut {
  id: number;
  source_hub_id: number;
  target_hub_id: number;
  merged_by_id?: number | null;
  reason?: string | null;
  summary_json: string;
  created_at: string;
}

export interface HubInventoryItemOut {
  id: number;
  hub_id: number;
  shipment_id: number;
  booking_number: string;
  awb_number?: string | null;
  shipment_status: string;
  receiver_country?: string | null;
  courier_name?: string | null;
  chargeable_weight: number;
  custody_state: string;
  bin_location?: string | null;
  bay_code?: string | null;
  bag_id?: number | null;
  condition_status: string;
  condition_notes?: string | null;
  arrived_at: string;
  last_scanned_at: string;
  age_hours: number;
  age_bucket: string;
}

export interface HubInventoryListOut {
  hub_id: number;
  total_items: number;
  damaged_count: number;
  missing_count: number;
  unscanned_attributed_count: number;
  aging_summary: { under_24h: number; '24_to_48h': number; over_48h: number };
  items: HubInventoryItemOut[];
}

export interface HubInventoryScanPayload {
  code: string;
  scan_type?: 'inward' | 'putaway' | 'cycle_count' | 'damage' | 'missing';
  bin_location?: string;
  bay_code?: string;
  condition_status?: 'good' | 'damaged' | 'tampered' | 'missing';
  condition_notes?: string;
}

export interface HubInventoryReconcileOut {
  hub_id: number;
  expected_count: number;
  matched_count: number;
  matched_bookings: string[];
  unexpected_codes: string[];
  missing_count: number;
  missing_bookings: string[];
  marked_missing: boolean;
}

export interface HubBagRecordOut {
  id: number;
  hub_id: number;
  bag_tag: string;
  destination_hub_id?: number | null;
  destination_hub_code: string;
  cage_id?: string | null;
  seal_number?: string | null;
  status: string;
  total_shipments: number;
  expected_weight_kg: number;
  scale_weight_kg: number;
  discrepancy_pct: number;
  weight_discrepancy_flag: boolean;
  sealed_at?: string | null;
}

export interface HubHandoverItemOut {
  id: number;
  handover_id: number;
  shipment_id: number;
  awb_number: string;
  bag_id?: number | null;
  status: string;
  expected_weight_kg?: number | null;
  received_weight_kg?: number | null;
  notes?: string | null;
  scanned_at?: string | null;
}

export interface HubInterHubHandoverOut {
  id: number;
  handover_no: string;
  handover_type: string;
  from_hub_id: number;
  from_hub_name?: string | null;
  from_hub_code?: string | null;
  to_hub_id?: number | null;
  to_hub_name?: string | null;
  to_hub_code?: string | null;
  manifest_id?: number | null;
  vehicle_no?: string | null;
  driver_id?: number | null;
  seal_number?: string | null;
  status: string;
  total_shipments: number;
  received_shipments: number;
  notes?: string | null;
  discrepancy_notes?: string | null;
  dispatched_at?: string | null;
  arrived_at?: string | null;
  acknowledged_at?: string | null;
  created_at?: string | null;
  items: HubHandoverItemOut[];
}

export interface HubDispatchHallOut {
  id: number;
  hub_id: number;
  name: string;
  code: string;
  carrier_focus?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface HubDispatchLaneOut {
  id: number;
  hub_id: number;
  hall_id?: number | null;
  lane_code: string;
  name: string;
  carrier_code?: string | null;
  destination_zone?: string | null;
  vehicle_no?: string | null;
  driver_id?: number | null;
  driver_name?: string | null;
  dock_door?: string | null;
  status: string;
  is_active: boolean;
  staged_count: number;
  created_at: string;
}

export interface HubDispatchFloorOut {
  hub_id: number;
  halls: HubDispatchHallOut[];
  lanes: HubDispatchLaneOut[];
}

export interface HubStaffShiftOut {
  id: number;
  hub_id: number;
  user_id: number;
  staff_name?: string | null;
  staff_role?: string | null;
  shift_date: string;
  shift_name: string;
  start_time: string;
  end_time: string;
  work_role?: string | null;
  status: string;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
  created_at: string;
}

export interface HubReportMetricsOut {
  hub_id: number;
  hub_name: string;
  hub_code?: string | null;
  hub_type: string;
  city?: string | null;
  state?: string | null;
  is_active: boolean;
  daily_capacity: number;
  window_days: number;
  inbound_shipments: number;
  inward_scans: number;
  outbound_shipments: number;
  manifests_dispatched: number;
  inventory_count: number;
  unscanned_attributed_count: number;
  damaged_count: number;
  missing_count: number;
  aging_under_24h: number;
  aging_24_to_48h: number;
  aging_over_48h: number;
  pending_incoming_handovers: number;
  pending_outgoing_handovers: number;
  discrepancy_handovers: number;
  acknowledged_handovers: number;
  total_lanes: number;
  active_lanes: number;
  dispatched_lanes: number;
  capacity_utilization_pct: number;
  staff_count: number;
  active_staff_count: number;
  on_duty_staff_count: number;
  total_scans: number;
  shifts_active: number;
  shifts_completed: number;
  open_exceptions_count: number;
  exceptions_breakdown: Record<string, number>;
  staff_productivity: { user_id: number; name: string; role: string; scans_count: number }[];
}

export interface HubNetworkReportsOut {
  window_days: number;
  total_hubs: number;
  active_hubs: number;
  total_inventory: number;
  total_inbound: number;
  total_outbound: number;
  total_pending_handovers: number;
  total_over_48h: number;
  total_open_exceptions: number;
  total_staff: number;
  total_on_duty_staff: number;
  total_daily_capacity: number;
  hubs: HubReportMetricsOut[];
}

export interface HubHandoverPayload {
  shipment_id?: number;
  booking_number?: string;
  verified_scale_weight: number;
  handover_photo_url?: string | null;
  package_photo_url?: string | null;
  seal_number?: string | null;
  hub_notes?: string | null;
  verify_pickup_photos?: boolean;
  discrepancy_action?: 'charge_customer' | 'ops_override' | string;
  discrepancy_reason?: string;
}

export interface HubDispatchPayload {
  shipment_ids: number[];
  dispatch_type: '3pl_carrier' | 'inter_hub' | 'last_mile';
  carrier_name?: string | null;
  carrier_awb?: string | null;
  destination_hub_id?: number | null;
  driver_id?: number | null;
  manifest_no?: string | null;
  vehicle_no?: string | null;
  dispatch_notes?: string | null;
}

export interface HubDispatchOut {
  success: boolean;
  dispatched_count: number;
  message: string;
  manifest_no?: string | null;
  shipments: ShipmentAdminOut[];
}

export interface HubStatusUpdatePayload {
  is_active: boolean;
  reason?: string;
}

export interface HubCapacityOut {
  hub_id: number;
  daily_capacity: number;
  active_inventory_count: number;
  open_shipments_count: number;
  current_load: number;
  utilization_pct: number;
  remaining_headroom?: number | null;
}

export interface HubOperationalSummaryOut extends HubCapacityOut {
  hub_name: string;
  hub_code?: string | null;
  hub_type: string;
  is_active: boolean;
  open_handovers: number;
  open_manifests: number;
  active_inventory: number;
  loading_lanes: number;
  staff_count: number;
}

export interface HubMergeValidationOut {
  valid: boolean;
  blockers: string[];
  warnings: string[];
  assessment: Record<string, any>;
}

export interface HubInventoryScanEventOut {
  id: number;
  scan_type: string;
  bin_location?: string | null;
  scanner_id?: number | null;
  notes?: string | null;
  scanned_at: string;
}

export interface HubInventoryDetailOut extends HubInventoryItemOut {
  scan_history: HubInventoryScanEventOut[];
}

export interface HubInventoryAgingReportOut {
  hub_id: number;
  total_items: number;
  aging_summary: Record<string, number>;
  over_48h_items: HubInventoryItemOut[];
}

export interface HubDispatchHallUpdatePayload {
  name?: string;
  carrier_focus?: string;
  is_active?: boolean;
}

export interface HubStaffAssignmentUpdatePayload {
  is_on_duty?: boolean;
  role?: string;
}

// ---- Pricing ----
export interface PricingRequest {
  destination_country: string;
  actual_weight: number;
  length?: number;
  width?: number;
  height?: number;
  boxes?: Array<{ actual_weight?: number; length?: number; width?: number; height?: number }>;
  category?: string;
  is_commercial?: boolean;
  is_food_herbal?: boolean;
  is_medicine?: boolean;
  is_fragile?: boolean;
  destination_postal_code?: string;
  [key: string]: any;
}

export interface CourierOption {
  courier_name: string;
  carrier_code?: string;
  courier_code?: string;
  service_name: string;
  estimated_days: string;
  service_tier?: string;
  service_tier_title?: string;
  recommended_vendor_code?: string;
  recommended_vendor_name?: string;
  vendor_options?: any[];
  zone?: string;
  zone_match_type?: string;
  zone_match_value?: string;
  zone_country?: string;
  actual_weight: number;
  volumetric_weight: number;
  chargeable_weight: number;
  base_rate: number;
  fuel_surcharge: number;
  special_surcharges?: Record<string, number> | any;
  total_before_gst: number;
  gst: number;
  gst_amount?: number;
  total: number;
  currency: string;
  is_recommended?: boolean;
  badge?: string | null;
  badges?: string[];
  rank?: number | null;
  internal_recommended?: boolean;
  benefit_callout?: string | null;
  profit_score?: number;
  floor_price_applied?: boolean;
}

export interface ZoneResolutionResult {
  partner_code: string;
  target_partner_code?: string;
  country: string;
  postal_code?: string | null;
  zone: string | null;
  match_type: 'POSTCODE_PREFIX' | 'POSTCODE_RANGE' | 'COUNTRY' | null;
  match_value?: string | null;
  service?: string | null;
  is_matched: boolean;
  message: string;
}

export interface ZonePreviewRow {
  row_index: number;
  country: string;
  match_type: string;
  match_value: string;
  zone: string;
  service: string;
  status: 'VALID' | 'CROSS_COUNTRY_SAFE' | 'DUPLICATE_CONFLICT' | 'INVALID_MISSING_COUNTRY';
  status_label: string;
  notes: string;
  conflict_detail?: string;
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
  service_tiers?: CourierOption[];
  recommended_tier?: string | null;
  recommended_carrier_id?: string | null;
}

export interface ReceiverAddressUpdate {
  receiver_name: string;
  receiver_phone?: string | null;
  receiver_email?: string | null;
  receiver_address: string;
  receiver_city: string;
  receiver_state?: string | null;
  receiver_pincode?: string | null;
  receiver_country?: string | null;
  receiver_address_locked?: boolean | null;
}

export interface SenderAddressUpdate {
  sender_name: string;
  sender_phone?: string | null;
  sender_email?: string | null;
  sender_address: string;
  sender_city: string;
  sender_state?: string | null;
  sender_pincode?: string | null;
  sender_address_locked?: boolean | null;
}

export interface AddressLockUpdate {
  address_type: 'sender' | 'receiver' | 'both';
  locked: boolean;
}

// ---- Shipments & Tracking ----
export interface ShipmentCreate {
  customer_id?: number;
  sender_name?: string;
  sender_phone?: string;
  sender_email?: string;
  sender_address?: string;
  sender_pincode?: string;
  sender_city?: string;
  sender_state?: string;
  sender_lat?: number;
  sender_lng?: number;
  sender_address_pending?: boolean;
  receiver_name?: string;
  receiver_phone?: string;
  receiver_email?: string;
  receiver_address?: string;
  receiver_city?: string;
  receiver_state?: string;
  receiver_pincode?: string;
  receiver_country: string;
  receiver_lat?: number;
  receiver_lng?: number;
  receiver_address_pending?: boolean;
  actual_weight?: number;
  /** True when the customer doesn't know the exact weight/dimensions at booking time — the backend charges a conservative advance estimate instead. */
  weight_pending?: boolean;
  length?: number;
  width?: number;
  height?: number;
  category?: string;
  item_description?: string;
  declared_value?: number;
  courier_name?: string;
  service_name?: string;
  service_tier?: string;
  carrier_code?: string;
  total_price?: number;
  estimated_days?: string;
  pickup_date?: string;
  pickup_slot?: string;
  coupon_code?: string;
  payment_mode?: string;
  special_instructions?: string;
  boxes_detail?: string;
  boxes?: Array<{ actual_weight?: number; length?: number; width?: number; height?: number }>;
}

export interface TrackingEvent {
  id: number;
  status: string;
  location: string | null;
  description: string | null;
  timestamp: string;
  /** Only on the response to adding a milestone: where the shipment's own status ended up. */
  shipment_status?: string | null;
  status_advanced?: boolean | null;
  status_note?: string | null;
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
  sender_lat?: number | null;
  sender_lng?: number | null;
  sender_address_pending?: boolean | null;
  sender_address_locked?: boolean | null;
  receiver_name: string;
  receiver_phone: string | null;
  receiver_email?: string | null;
  receiver_address: string | null;
  receiver_city: string | null;
  receiver_state?: string | null;
  receiver_pincode?: string | null;
  receiver_country: string;
  receiver_lat?: number | null;
  receiver_lng?: number | null;
  receiver_address_pending?: boolean | null;
  receiver_address_locked?: boolean | null;
  actual_weight: number;
  weight_pending?: boolean | null;
  advance_amount?: number | null;
  balance_due?: number | null;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  volumetric_weight: number | null;
  chargeable_weight: number | null;
  category: string | null;
  item_description?: string | null;
  declared_value?: number | null;
  special_instructions?: string | null;
  insurance?: boolean | null;
  insurance_value?: number | null;
  boxes_detail?: string | null;
  courier_name: string | null;
  service_name: string | null;
  service_tier?: string | null;
  carrier_code?: string | null;
  recommended_carrier_code?: string | null;
  recommended_courier_name?: string | null;
  carrier_assignment_status?: string | null;
  base_price?: number | null;
  fuel_surcharge?: number | null;
  remote_area_surcharge?: number | null;
  medicine_surcharge?: number | null;
  electronics_surcharge?: number | null;
  is_remote_area?: boolean | null;
  wallet_amount_used?: number | null;
  gst?: number | null;
  total_price: number | null;
  discount_amount?: number | null;
  coupon_code?: string | null;
  invoice_number?: string | null;
  estimated_days: string | null;
  estimated_delivery_date?: string | null;
  currency: string;
  status: string;
  awb_number: string | null;
  carrier_awb?: string | null;
  pickup_date: string | null;
  pickup_slot: string | null;
  payment_mode: string | null;
  payment_status: string | null;
  payment_id: string | null;
  payment_reference: string | null;
  razorpay_order_id: string | null;
  is_pickup_otp_verified?: boolean;
  pickup_verified_at?: string | null;
  whatsapp_pickup_status?: string | null;
  whatsapp_pickup_msg_id?: string | null;
  assigned_rider_id?: number | null;
  assigned_rider_name?: string | null;
  verified_scale_weight?: number | null;
  weight_mismatch_pct?: number | null;
  scale_photo_url?: string | null;
  package_photo_url?: string | null;
  handover_photo_url?: string | null;
  pickup_notes?: string | null;
  kyc_status?: string | null;
  is_address_pending?: boolean;
  is_kyc_completed?: boolean;
  is_payment_pending?: boolean;
  can_advance_status?: boolean;
  advancement_block_reasons?: string[];
  created_at: string;
  updated_at: string;
  tracking_events: TrackingEvent[];
}

export interface ShipmentAdminOut extends ShipmentOut {
  user_email?: string | null;
}

export type AdminShipment = ShipmentAdminOut;

export interface BoxDimensionIn {
  length: number;
  width: number;
  height: number;
  actual_weight: number;
}

export interface ShipmentMeasurementIn {
  actual_weight: number;
  volumetric_weight?: number | null;
  chargeable_weight?: number | null;
  boxes?: BoxDimensionIn[] | null;
  measured_at?: string | null;
  notes?: string | null;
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

export interface AdminStats {
  total_shipments: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  total_revenue: number;
}

export interface ReportsOverview {
  total_revenue: number;
  monthly_revenue: number;
  total_shipments: number;
  monthly_shipments: number;
  pending_count: number;
  picked_up_count?: number;
  in_transit_count: number;
  delivered_count: number;
  cancelled_count: number;
  total_users: number;
  active_users: number;
  top_countries: { country: string; count: number }[];
  revenue_by_status: { status: string; revenue: number }[];
}

export interface DayPickupItem {
  s_no: number;
  awb?: string;
  customer_name: string;
  phone_number: string;
  pickup_area: string;
  pickup_time: string;
  staff_name: string;
  staff_area: string;
  payment_cash: number;
  payment_bank: number;
  total_cash: number;
  total_bank: number;
  pending: number;
}

export interface DayEndReport {
  date: string;
  total_bookings: number;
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
  bank_collected?: number;
  pending_amount?: number;
  pickups?: DayPickupItem[];
  is_closed?: boolean;
}

// ---- Dispatch Manifest ----
export interface ManifestShipmentItem {
  id: number;
  awb: string;
  booking_number: string;
  awb_number?: string | null;
  carrier_awb?: string | null;
  consignee: string;
  phone?: string | null;
  city: string;
  postal_code: string;
  destination: string;
  service: string;
  actual_weight: number;
  chargeable_weight: number;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  pcs: number;
  amount?: number;
  status: string;
  created_at?: string | null;
}

export interface ManifestShipmentsResponse {
  hub_id?: number;
  hub_name?: string;
  shipments: ManifestShipmentItem[];
  total_count: number;
  total_pcs: number;
  total_weight: number;
  total_amount?: number;
}

export interface GenerateManifestPdfPayload {
  manifest_no?: string;
  date?: string;
  carrier_code?: string;
  company_name?: string;
  company_address?: string;
  shipment_ids?: number[];
  from_date?: string;
  to_date?: string;
  status_filter?: string;
  /** Required for every role except hub managers (whose assigned hub is used). */
  hub_id?: number;
  search?: string;
}

export interface DispatchManifestPayload {
  shipment_ids: number[];
  hub_id?: number;
  carrier_code?: string;
  manifest_no?: string;
  remarks?: string;
}

export interface DispatchManifestResponse {
  success: boolean;
  manifest_id?: number;
  dispatched_count: number;
  manifest_no: string;
  carrier_code?: string;
  hub_id?: number;
  hub_name?: string;
  hub_code?: string | null;
  message: string;
}

export interface ManifestHistoryItem {
  id: number;
  manifest_no: string;
  carrier_code: string;
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
  dispatch_date?: string | null;
  total_shipments: number;
  total_pcs: number;
  total_weight: number;
  total_amount: number;
  status: string;
  pdf_url?: string | null;
  remarks?: string | null;
  created_by?: string | null;
  created_at?: string | null;
}

export interface ManifestHistoryResponse {
  manifests: ManifestHistoryItem[];
  total_count: number;
  page: number;
  limit: number;
}

export interface ManifestItemDetail {
  id: number;
  shipment_id: number;
  awb_number: string;
  carrier_awb?: string | null;
  consignee_name?: string | null;
  destination_country?: string | null;
  service?: string | null;
  chargeable_weight: number;
  actual_weight: number;
  amount: number;
}

export interface ManifestDetailResponse extends ManifestHistoryItem {
  items: ManifestItemDetail[];
}

export interface GenerateManifestResponse {
  success: boolean;
  manifest_id: number;
  manifest_no: string;
  carrier_code: string;
  hub_id?: number;
  hub_name?: string;
  hub_code?: string | null;
  total_shipments: number;
  total_weight: number;
  total_amount: number;
  status: string;
  pdf_url?: string | null;
  created_at?: string | null;
}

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
  address_type?: 'sender' | 'receiver' | string;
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
  address_type?: 'sender' | 'receiver' | string;
}

export type AddressCreate = SavedAddressCreate;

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

// ---- KYC ----
export interface KYCDoc {
  id: number;
  user_id: number;
  user_email?: string | null;
  user_name?: string | null;
  user_role?: string | null;
  doc_type: string;
  file_url: string;
  file_name: string | null;
  status: string;
  rejection_reason: string | null;
  is_superseded?: boolean;
  created_at: string;
}

export interface KYCUpdateRequest {
  id: number;
  user_id: number;
  user_email?: string | null;
  user_name?: string | null;
  user_role?: string | null;
  existing_doc_id?: number | null;
  existing_doc_file_url?: string | null;
  existing_doc_file_name?: string | null;
  existing_doc_mime_type?: string | null;
  doc_type: string;
  reason: string;
  file_url: string;
  file_name?: string | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  status: string; // 'pending' | 'approved' | 'rejected'
  rejection_reason?: string | null;
  reviewed_by_id?: number | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

// ---- Support Tickets ----
export interface SupportTicket {
  id: number;
  ticket_number: string;
  user_id?: number | null;
  user_email?: string | null;
  user_name?: string | null;
  user_phone?: string | null;
  source?: string | null;
  subject: string;
  message: string;
  status: string;
  priority: string;
  category: string;
  shipment_id: number | null;
  assigned_to_id?: number | null;
  is_sla_breached?: boolean;
  created_at: string;
  updated_at: string;
  replies: Array<{
    id: number;
    message: string;
    is_staff_reply: number;
    created_at: string;
  }>;
}

// ---- Coupons ----
export interface CouponValidateRequest {
  code: string;
  order_amount: number;
  /** Customer-declared eligibility category (e.g. "student"). */
  customer_category?: string;
  /** Email address for eligibility checks (e.g. academic email for student promos). */
  email?: string;
  /** Student OTP verification code if already prompted. */
  student_otp?: string;
}

export interface CouponValidateResponse {
  valid: boolean;
  code: string;
  discount_type: string;
  discount_value: number;
  discount_amount: number;
  final_amount: number;
  message: string;
  /** Non-null when the coupon is restricted to certain customer categories. */
  eligible_for?: string | null;
  is_student_code?: boolean;
  requires_student_email?: boolean;
  requires_student_verification?: boolean;
  student_email?: string | null;
  is_student_email_valid?: boolean | null;
}

export interface StudentOtpSendRequest {
  code: string;
  email: string;
}

export interface StudentOtpSendResponse {
  message: string;
  email: string;
  dev_otp?: string;
}

export interface StudentOtpVerifyRequest {
  code: string;
  email: string;
  otp: string;
}

export interface StudentOtpVerifyResponse {
  verified: boolean;
  message: string;
  email: string;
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
  max_uses_per_user?: number | null;
  eligible_for?: string | null;
  valid_from?: string | null;
  valid_until?: string | null;
  created_at: string;
}

export interface CouponCreate {
  code: string;
  description?: string;
  discount_type?: string;
  discount_value: number;
  min_order_amount?: number;
  max_discount_amount?: number | null;
  is_active?: boolean;
  max_uses?: number | null;
  max_uses_per_user?: number | null;
  valid_from?: string | null;
  valid_until?: string | null;
  eligible_for?: string | null;
}

export interface CouponUpdate {
  description?: string;
  discount_type?: string;
  discount_value?: number;
  min_order_amount?: number;
  max_discount_amount?: number | null;
  is_active?: boolean;
  max_uses?: number | null;
  max_uses_per_user?: number | null;
  valid_from?: string | null;
  valid_until?: string | null;
  eligible_for?: string | null;
}

// ---- Pricing Admin ----
export interface PricingConfig {
  gst_percentage: number;
  fuel_surcharge_percentage: number;
  country_overrides: Array<{
    id: number;
    country_name: string;
    per_kg_rate: number;
    documents_base_rate: number;
    estimated_days: string;
    is_active: boolean;
  }>;
}

// ---- Field ----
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
  package_photo_url?: string | null;
  scale_photo_url?: string | null;
  handover_photo_url?: string | null;
  pickup_notes?: string | null;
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

export type NdrReason = (typeof NDR_REASONS)[number];
export type NdrAction = (typeof NDR_ACTIONS)[number];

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

export const NDR_ACTIONS = [
  'retry_delivery',
  'contact_customer',
  'reschedule',
  'hold',
  'return_to_origin',
  'escalate',
] as const;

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

export interface HubInwardPayload {
  booking_number: string;
  hub_id?: number | null;
  actual_weight?: number | null;
  hub_notes?: string | null;
  seal_number?: string | null;
  photo_data?: string | null;
  handover_photo_url?: string | null;
}

export interface HubInwardOut {
  success: boolean;
  shipment_id: number;
  status: string;
}

export interface FieldStatusUpdate {
  status: string;
  title?: string;
  description?: string;
  location?: string;
  source?: string;
}

// ---- CRM ----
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
  origin_country?: string | null;
  destination_country?: string | null;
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
  vendor_cost_estimate?: number | null;
  gross_margin_amount?: number | null;
  gross_margin_pct?: number | null;
  requires_margin_approval?: boolean;
  margin_floor_status?: string | null;
  version?: number;
  parent_quote_id?: number | null;
  verification_status?: string;
  approval_status?: string;
  approved_by_id?: number | null;
  approved_at?: string | null;
  override_reason?: string | null;
  commercial_terms?: string | null;
  shipment_frequency?: string | null;
  expected_monthly_volume?: number | null;
  valid_until?: string | null;
  lead_name?: string | null;
  customer_name?: string | null;
  verified_by_name?: string | null;
  approved_by_name?: string | null;
  created_at: string;
}

export interface PipelineHealth {
  total_leads: number;
  open_leads: number;
  won_leads: number;
  lost_leads: number;
  open_pipeline_value_inr: number;
  weighted_forecast_inr: number;
  due_or_overdue_followups: number;
  open_tasks: number;
  stuck_threshold_days: number;
  stuck_leads_count: number;
  stuck_leads: Array<{
    lead_id: number;
    full_name: string;
    company_name?: string | null;
    pipeline_stage: string;
    days_in_stage: number;
    estimated_monthly_value: number;
    assigned_user_name?: string | null;
  }>;
  stages: Array<{
    stage: string;
    count: number;
    total_value_inr: number;
    avg_days_in_stage: number;
  }>;
  stage_summary?: Record<string, number>;
  leads_by_priority?: Record<string, number>;
  leads_by_assignee?: Array<{
    assigned_user_id?: number | null;
    name: string;
    count: number;
    open_value_inr: number;
  }>;
  overdue_followup_items?: Array<{
    id: number;
    lead_id?: number | null;
    lead_name?: string | null;
    title: string;
    due_date?: string | null;
    priority: string;
    assigned_user_name?: string | null;
  }>;
  recent_updated_leads?: Array<{
    id: number;
    full_name: string;
    company_name?: string | null;
    pipeline_stage: string;
    priority: string;
    estimated_monthly_value: number;
    assigned_user_name?: string | null;
    updated_at?: string | null;
  }>;
}

export interface LeadDuplicateMatch {
  id: number;
  full_name: string;
  company_name?: string | null;
  phone: string;
  email?: string | null;
  pipeline_stage: string;
  match_reason: string;
}

export interface LeadDuplicateCheckResult {
  has_duplicates: boolean;
  matches: LeadDuplicateMatch[];
}

export interface CrmStaffMember {
  id: number;
  full_name: string;
  email: string;
  role: string;
}

export interface SalesCrmAnalyticsFilterParams {
  from_date?: string;
  to_date?: string;
  employee_id?: number;
  service?: string;
  customer_id?: number;
}

export interface SalesCrmAnalyticsSummary {
  period: string;
  total_leads: number;
  new_leads?: number;
  qualified_leads?: number;
  won_leads: number;
  lost_leads: number;
  open_leads: number;
  lead_conversion_rate_pct: number;
  avg_time_to_conversion_days?: number;
  overdue_followups?: number;
  estimated_pipeline_value_inr?: number;
  avg_lead_age_days?: number;
  total_quotes: number;
  sent_quotes: number;
  accepted_quotes: number;
  rejected_quotes?: number;
  pending_quotes?: number;
  rejected_or_expired_quotes: number;
  quote_win_rate_pct: number;
  total_quoted_value_inr: number;
  accepted_quote_value_inr: number;
  avg_quotation_value_inr?: number;
  avg_time_to_generate_quote_hours?: number;
  total_estimated_quote_cost_inr?: number;
  estimated_gross_profit_inr?: number;
  avg_gross_margin_pct: number;
  margin_approval_flagged_quotes: number;
  quotations_requiring_verification?: number;
  realised_revenue_inr?: number;
  realised_shipments_count?: number;
  total_customers?: number;
  active_customers?: number;
  newly_converted_customers?: number;
  repeat_customers_count?: number;
  customer_retention_rate_pct?: number;
  leads_by_stage: Array<{ stage: string; count: number; estimated_value_inr?: number; avg_age_days?: number }>;
  leads_by_source: Array<{ source: string; count: number }>;
  lead_source_performance?: Array<{ source: string; count: number; won: number; conversion_rate_pct: number }>;
  lost_reasons?: Array<{ reason: string; count: number }>;
  top_quoted_countries: Array<{ country: string; count: number; value_inr: number }>;
  salesperson_performance: Array<{ user_id?: number | null; salesperson: string; leads: number; won: number; conversion_rate_pct?: number; value: number }>;
  lead_acquisition_trend?: Array<{ bucket: string; leads: number; won: number; pipeline_value_inr: number }>;
  quotation_acceptance_trend?: Array<{ bucket: string; generated: number; accepted: number; value_inr: number }>;
  quotation_value_distribution?: Array<{ band: string; count: number; total_value_inr: number }>;
  customer_quoted_business?: Array<{ customer_id: number; customer_name: string; quotes_count: number; quoted_value_inr: number; avg_margin_pct: number }>;
  customer_acquisition_trend?: Array<{ bucket: string; new_customers: number }>;
  customer_activity_trend?: Array<{ bucket: string; activities: number }>;
  margin_by_service?: Array<{ service: string; count: number; total_cost_inr: number; selling_value_inr: number; avg_margin_pct: number }>;
  gross_margin_distribution?: Array<{ band: string; count: number }>;
  period_comparison?: {
    current_leads?: number;
    previous_leads?: number;
    leads_delta_pct?: number;
    current_quotes?: number;
    previous_quotes?: number;
    quotes_delta_pct?: number;
    current_realised_revenue_inr?: number;
    previous_realised_revenue_inr?: number;
    revenue_delta_pct?: number;
  };
}

export interface QuotationBreakdown {
  quote_id: number;
  quote_number: string;
  status: string;
  destination_country: string;
  actual_weight: number;
  volumetric_weight: number;
  chargeable_weight: number;
  courier_name: string;
  service_name: string;
  estimated_days: string;
  
  // Vendor Cost Details
  vendor_base_cost: number;
  fuel_surcharge: number;
  gst_amount: number;
  special_surcharges: number;
  total_vendor_cost: number;

  // Profit Margin & Protection Rules
  gross_margin_percentage: number;
  gross_margin_amount: number;
  requires_ceo_approval: boolean;
  margin_floor_status: string;
  pickup_executive_payout: number;

  // Customer Billing
  subtotal_before_discount: number;
  discount_amount: number;
  final_customer_price: number;
  currency: string;
  itemized_costs?: Array<{ component: string; amount: number; source: string }>;
  missing_cost_components?: string[];
  warnings?: string[];
  recommendations?: string[];
  verification_status?: string;
  approval_status?: string;
  min_margin_threshold_pct?: number;

  reference_rates?: Array<{
    provider: string;
    rate: number;
    estimated_days: string;
    currency: string;
  }>;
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

export interface CRMCustomerRow {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  hub_id?: number | null;
  is_active: boolean;
  is_verified: boolean;
  customer_status?: 'active' | 'inactive' | 'archived' | string;
  company_name?: string | null;
  business_type?: string | null;
  industry?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  address?: string | null;
  billing_info?: string | null;
  business_requirements?: string | null;
  customer_preferences?: string | null;
  commercial_terms?: string | null;
  internal_notes?: string | null;
  account_manager_id?: number | null;
  account_manager_name?: string | null;
  services_used?: string[];
  shipments_count?: number;
  active_quotes_count?: number;
  awaiting_acceptance_quotes_count?: number;
  total_business_value?: number;
  ongoing_business?: boolean;
  requires_followup?: boolean;
  last_contacted_at?: string | null;
  created_at: string;
  credit_limit?: number;
  credit_used?: number;
  credit_balance?: number;
  credit_expiry?: string | null;
  is_credit_approved?: boolean;
}

export interface CustomerDashboardSummary {
  total_customers: number;
  active_customers: number;
  inactive_customers: number;
  archived_customers: number;
  recently_added: number;
  with_active_quotations: number;
  with_ongoing_business: number;
  requiring_followup: number;
}

export interface CustomerDuplicateMatch {
  id: number;
  full_name: string | null;
  company_name?: string | null;
  email: string;
  phone?: string | null;
  city?: string | null;
  customer_status: string;
  matched_on: string[];
}

export interface CustomerDuplicateCheckResult {
  has_duplicates: boolean;
  matches: CustomerDuplicateMatch[];
}

export interface CustomerCreateInput {
  full_name: string;
  email: string;
  phone?: string;
  company_name?: string;
  business_type?: string;
  industry?: string;
  city?: string;
  state?: string;
  country?: string;
  address?: string;
  billing_info?: string;
  business_requirements?: string;
  customer_preferences?: string;
  commercial_terms?: string;
  internal_notes?: string;
  account_manager_id?: number | null;
  customer_status?: 'active' | 'inactive' | 'archived';
  is_credit_approved?: boolean;
  credit_limit?: number;
}

export type CustomerUpdateInput = Partial<CustomerCreateInput>;

export interface Customer360Data {
  customer: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    role: string;
    is_active: boolean;
    is_verified: boolean;
    customer_status?: string;
    company_name?: string | null;
    business_type?: string | null;
    industry?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    address?: string | null;
    billing_info?: string | null;
    business_requirements?: string | null;
    customer_preferences?: string | null;
    commercial_terms?: string | null;
    internal_notes?: string | null;
    account_manager_id?: number | null;
    account_manager_name?: string | null;
    credit_limit?: number;
    credit_used?: number;
    credit_balance?: number;
    credit_expiry?: string | null;
    is_credit_approved?: boolean;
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
  addresses?: any[];
  linked_leads?: any[];
}

// ---- SuperAdmin ----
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
  origin_country?: string | null;
  destination_country?: string | null;
  gst_number?: string | null;
  status: string;
  is_active: boolean;
  provisioning_status?: string;
  provisioning_error?: string | null;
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
  /** Business verification: not_started | incomplete | in_review | action_needed | verified */
  kyc_status?: string;
  rate_limit_rpm?: number;
  webhook_url?: string | null;
  features?: { id?: number; key: string; enabled: boolean; config?: string }[];
}

export interface TenantProvisioningEvent {
  step: string;
  outcome: string;
  message?: string | null;
  created_at: string;
}

export interface TenantProvisioningOut {
  tenant_id: number;
  provisioning_status: string;
  provisioning_error?: string | null;
  events: TenantProvisioningEvent[];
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

export interface PlatformFeatureItem {
  id: number;
  key: string;
  name: string;
  description?: string | null;
  category: string;
  badge?: string | null;
  default_enabled: boolean;
  is_active: boolean;
  /** Set for a sub-feature; the key of the module it belongs to. */
  parent_key?: string | null;
  sort_order?: number;
  created_at: string;
}

export interface TenantFeatureNode {
  key: string;
  name: string;
  description: string | null;
  category: string;
  badge: string | null;
  parent_key: string | null;
  default_enabled: boolean;
  /** The stored switch. */
  is_enabled: boolean;
  /** What the tenant actually gets — a sub-feature is off whenever its module is off. */
  effective: boolean;
  config: string;
  is_active: boolean;
  children?: TenantFeatureNode[];
}

export interface TenantFeatureMatrix {
  modules: TenantFeatureNode[];
  custom: TenantFeatureNode[];
  legacy: { feature_key: string; is_enabled: boolean }[];
  category_labels: Record<string, string>;
  totals: { enabled: number; total: number };
}

export interface TenantWebhookConfig {
  url: string | null;
  enabled: boolean;
  /** null = all events */
  events: string[] | null;
  all_events: { event: string; description: string }[];
  secret_masked: string | null;
  has_secret: boolean;
  /** Present only in the response that created or rotated the secret. */
  secret?: string;
  stats: { recent: number; succeeded: number; failed: number; last_delivery_at: string | null; last_status: string | null };
}

export interface WebhookDeliveryRow {
  id: number;
  event: string;
  url: string;
  status: 'success' | 'failed';
  http_status: number | null;
  attempts: number;
  duration_ms: number | null;
  error: string | null;
  request_body: string | null;
  response_snippet: string | null;
  created_at: string;
}

export interface TenantWebhookSendResult {
  status: 'success' | 'failed';
  http_status: number | null;
  attempts: number;
  duration_ms: number | null;
  error: string | null;
  response_snippet: string | null;
}

export interface DomainDnsInfo {
  domain: string;
  record_type: string;
  record_name: string;
  record_value: string;
  steps: string[];
}

export interface DomainVerifyResult {
  verified: boolean;
  domain: string;
  message: string;
  expected_record?: string;
  found_records?: string[];
  ssl_status?: string;
}

export interface DomainSslResult {
  domain: string;
  ok: boolean;
  message: string;
  expires_at: string | null;
  issuer: string | null;
  ssl_status: string;
}

export interface TenantUsageHistory {
  tenant_id: number;
  plan_name: string | null;
  month: string;
  limits: { shipments: number; customers: number; users: number };
  current: { month: string; shipments: number; customers: number; users: number };
  shipments_total: number;
  history: { month: string; shipments: number; customers: number; users: number }[];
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
  ip_address?: string | null;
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
  usage_by_tenant: {
    tenant_id: number;
    company_name: string;
    status: string;
    shipments: number;
    users: number;
  }[];
  expiring_tenants: ExpiringTenantInfo[];
}

export interface SystemHealthData {
  overall_status: string;
  database: { status: string; type: string; pool?: string; latency_ms?: number };
  api_server: { status: string; framework: string; version: string };
  monolith_service?: { status: string; reachable: boolean; detail?: any; error?: string };
  redis: { status: string; latency_ms?: number | null; url?: string; error?: string };
  disk: { status: string; used_pct?: number; free_gb?: number; total_gb?: number; error?: string };
  workers: { status: string; backend?: string };
  latency_ms: number;
  integrations: { provider: string; category: string; status: string; environment: string }[];
  memory_usage_mb: number;
  timestamp: string;
}

export interface MaintenanceSchedule {
  start: string | null;
  end: string | null;
  note: string;
  /** True while the window is in force (maintenance applies even if the manual switch is off). */
  active?: boolean;
}

export interface MaintenanceIpBypass {
  ip_list: string[];
}

// ---- SuperAdmin (extended) ----

export interface TenantUserOut {
  id: number;
  email: string;
  full_name?: string | null;
  phone?: string | null;
  role: string;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

export interface TenantUserInvite {
  email: string;
  full_name: string;
  role?: string;
  phone?: string;
  password?: string;
}

export interface TenantUserUpdate {
  role?: string;
  is_active?: boolean;
  full_name?: string;
  phone?: string;
  password?: string;
}

export interface TenantSubscription {
  id: number;
  tenant_id: number;
  plan_id: number;
  plan_name?: string | null;
  status: string;
  billing_cycle: string;
  duration_months: number;
  amount: number;
  currency: string;
  start_date?: string | null;
  renewal_date?: string | null;
  cancelled_at?: string | null;
}

export interface AuditLogPage {
  items: PlatformAuditLog[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface BusinessKycOverviewRow {
  tenant_id: number;
  tenant_name: string;
  slug: string;
  tenant_status: string;
  status: 'not_started' | 'incomplete' | 'in_review' | 'action_needed' | 'verified';
  required_total: number;
  required_approved: number;
  pending: number;
  rejected: number;
  last_submitted_at: string | null;
}

export interface TenantBusinessKyc extends Omit<BusinessKycOverviewRow, 'tenant_name' | 'slug' | 'tenant_status'> {
  tenant_name: string;
  tenant_email?: string | null;
  items: {
    doc_type: string;
    label: string;
    required: boolean;
    description: string;
    document: BusinessKycDocRow | null;
    history: BusinessKycDocRow[];
  }[];
}

export interface BusinessKycDocRow {
  id: number;
  doc_type: string;
  label: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  uploaded_at: string | null;
  reviewed_at: string | null;
  uploaded_by: string | null;
  reviewed_by: string | null;
}

export interface KYCDocOut {
  id: number;
  user_id: number;
  user_email?: string | null;
  doc_type: string;
  status: string;
  rejection_reason?: string | null;
  reviewed_at?: string | null;
  reviewed_by_email?: string | null;
  created_at: string;
  file_url?: string | null;
  mime_type?: string | null;
}

export interface SuperAdminSessionOut {
  /** One entry per signed-in device; `session_ids` holds every sign-in from that device. */
  id: string;
  session_ids: string[];
  session_count: number;
  is_current: boolean;
  user_id: number;
  user_email: string;
  user_name?: string | null;
  role: string;
  browser?: string | null;
  operating_system?: string | null;
  device_type?: string | null;
  ip_address?: string | null;
  created_at: string;
  last_seen_at: string;
}

export interface OperatorOut {
  id: number;
  email: string;
  full_name?: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface BillingSubscriptionRow {
  tenant_id: number;
  company_name: string;
  slug: string;
  plan_name?: string | null;
  status: string;
  amount: number;
  currency: string;
  billing_cycle: string;
  start_date?: string | null;
  renewal_date?: string | null;
  cancelled_at?: string | null;
}

export interface BillingSummaryOut {
  total_subscription_revenue_inr: number;
  active_subscriptions: number;
  trial_subscriptions: number;
  cancelled_subscriptions: number;
  expired_subscriptions: number;
  subscription_rows: BillingSubscriptionRow[];
}

// ---- Carriers ----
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
  message?: string;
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

export interface AfterShipRegisterResponse {
  success: boolean;
  shipment_id: number;
  booking_number: string;
  tracking_number: string;
  carrier_code: string;
  aftership_id?: string | null;
  tracking_url?: string | null;
  mode?: string;
  status: string;
  message?: string;
}

export interface AfterShipCheckpointEvent {
  carrier_code: string;
  carrier_awb: string;
  raw_status: string;
  canonical_status: string;
  title: string;
  description: string;
  location?: string | null;
  timestamp: string;
  event_hash: string;
}

export interface AfterShipTrackingResponse {
  tracking_number: string;
  carrier: string;
  events_count: number;
  events: AfterShipCheckpointEvent[];
}

// ---- Tenant Integration Overrides ----
export interface IntegrationField {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  help: string;
}

export interface IntegrationTestResult {
  success: boolean;
  provider_code: string;
  message: string;
  using: 'tenant' | 'platform';
  checks: { field: string; label: string; ok: boolean }[];
  latency_ms: number;
  simulated: boolean;
  /** False: only the configuration is checked, the provider is not contacted. */
  live_check: boolean;
}

export interface TenantIntegrationOverride {
  id: number | null;
  tenant_id: number;
  provider_code: string;
  provider_name: string | null;
  category?: string;
  is_enabled: boolean;
  environment: string;
  has_custom_credentials: boolean;
  platform_has_credentials?: boolean;
  fields?: IntegrationField[];
  credentials_masked: Record<string, string>;
  config_json: string | null;
  last_tested_at: string | null;
  last_test_success: boolean | null;
  created_at: string;
  updated_at: string;
}

// ---- Wallet ----
export interface WalletTransaction {
  id: number;
  wallet_id?: number | null;
  amount: number;
  credit_amount?: number;
  debit_amount?: number;
  transaction_type: string;
  status?: string;
  reference_id?: string | null;
  related_payment_id?: number | null;
  related_invoice_id?: number | null;
  description?: string | null;
  balance_after: number;
  created_at: string;
}

export interface WalletSummary {
  wallet_id?: number | null;
  wallet_code?: string | null;
  wallet_type?: string;
  user_id: number;
  balance: number;
  reserved_balance?: number;
  available_balance?: number;
  currency: string;
  is_active: boolean;
  last_transaction_date?: string | null;
  transactions: WalletTransaction[];
}

export interface AdminWalletLookup extends WalletSummary {
  full_name?: string | null;
  email: string;
  phone?: string | null;
  role: string;
}

export interface HubManagerOut {
  id: number;
  full_name?: string | null;
  email: string;
  role: string;
}

// ---- Incentives ----
export interface StaffIncentiveItem {
  id: number;
  user_id: number;
  staff_code?: string;
  staff_name: string;
  role: string;
  shipment_id?: number | null;
  booking_number?: string | null;
  event_type: string;
  amount: number;
  deduction_amount?: number;
  net_amount?: number;
  period_month?: string | null;
  policy_version?: number | null;
  status: string;
  payment_id?: number | null;
  scheduled_payment_date?: string | null;
  notes?: string | null;
  created_at: string;
  paid_at?: string | null;
}

export interface StaffIncentiveSummary {
  total_accrued: number;
  total_approved?: number;
  total_pending: number;
  total_awaiting_approval?: number;
  total_paid: number;
  total_amount: number;
  pickup_bonus_total?: number;
  delivery_bonus_total?: number;
  additional_bonus_total?: number;
  monthly_expenditure?: Array<{ month: string; amount: number }>;
  employee_breakdown?: Array<{
    user_id: number;
    staff_code: string;
    staff_name: string;
    role: string;
    accrued: number;
    approved: number;
    paid: number;
    outstanding: number;
    records_count: number;
  }>;
  total_pickups: number;
  total_deliveries: number;
  total_incentives_count: number;
  items: StaffIncentiveItem[];
}

// ---- Live Support ----
export interface LiveMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_name?: string | null;
  sender_email?: string | null;
  sender_role: string;
  is_staff: boolean;
  body: string;
  attachment_url?: string | null;
  read_at?: string | null;
  created_at: string;
}

export interface LiveConversation {
  id: number;
  tenant_id?: number | null;
  requester_id?: number | null;
  requester_email?: string | null;
  requester_name?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  subject?: string | null;
  status: string;
  priority: string;
  assigned_agent_id?: number | null;
  assigned_agent_email?: string | null;
  created_at: string;
  last_message_at: string;
  unread_count: number;
  last_message_preview?: string | null;
}

export interface LiveConversationDetail extends LiveConversation {
  messages: LiveMessage[];
}

// ---- Blog ----
export interface BlogPost {
  id: number;
  slug: string;
  title: string;
  excerpt?: string | null;
  content: string;
  cover_image_url?: string | null;
  author_name?: string | null;
  category?: string | null;
  tags?: string | null;
  is_published: boolean;
  published_at?: string | null;
  view_count: number;
  created_at: string;
  updated_at: string;
}

export interface BlogPostCreate {
  title: string;
  slug?: string;
  excerpt?: string;
  content: string;
  cover_image_url?: string;
  author_name?: string;
  category?: string;
  tags?: string;
  is_published?: boolean;
}

export interface BlogPostUpdate {
  title?: string;
  slug?: string;
  excerpt?: string;
  content?: string;
  cover_image_url?: string;
  author_name?: string;
  category?: string;
  tags?: string;
  is_published?: boolean;
}

// ---- System Announcements ----
export type AnnouncementSeverity = 'info' | 'warning' | 'critical' | 'maintenance';

export interface SystemAnnouncement {
  id: number;
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  target_tenant_id?: number | null;
  target_role?: string | null;
  is_active: boolean;
  is_dismissible: boolean;
  link_url?: string | null;
  link_label?: string | null;
  starts_at?: string | null;
  expires_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnnouncementCreate {
  title: string;
  message: string;
  severity?: AnnouncementSeverity;
  target_tenant_id?: number | null;
  target_role?: string | null;
  is_active?: boolean;
  is_dismissible?: boolean;
  link_url?: string | null;
  link_label?: string | null;
  starts_at?: string | null;
  expires_at?: string | null;
}

export interface AnnouncementPatch {
  title?: string;
  message?: string;
  severity?: AnnouncementSeverity;
  target_tenant_id?: number | null;
  target_role?: string | null;
  is_active?: boolean;
  is_dismissible?: boolean;
  link_url?: string | null;
  link_label?: string | null;
  starts_at?: string | null;
  expires_at?: string | null;
}

// ---- Tenant Data Takeout & Sessions ----
export interface TenantExportBundle {
  metadata: {
    export_timestamp: string;
    tenant_id: number;
    tenant_slug: string;
    company_name: string;
    counts: {
      users: number;
      addresses: number;
      shipments: number;
      invoices: number;
      claims: number;
      audit_records: number;
    };
  };
  tenant: Record<string, any>;
  users: Record<string, any>[];
  addresses: Record<string, any>[];
  shipments: Record<string, any>[];
  invoices: Record<string, any>[];
  claims: Record<string, any>[];
  audit_trail: Record<string, any>[];
}

export interface SessionRevocationResult {
  status: string;
  tenant_id: number;
  revoked_refresh_tokens: number;
  sessions_ended?: number;
  users_affected?: number;
  message?: string;
  timestamp: string;
}

export interface AIAssistantChatRequest {
  message: string;
  session_id?: string | null;
}

export interface AIAssistantToolResult {
  tool_name: string;
  success: boolean;
  data?: Record<string, unknown> | null;
}

export interface AIAssistantSource {
  title: string;
  category: string;
}

export interface AIAssistantChatResponse {
  session_id: string;
  response: string;
  // "pending_human": escalated/queued, no human has claimed it yet.
  // "human_assigned": a staff member has claimed it in the admin console —
  // either way the AI did not generate `response` itself; see
  // app/services/ai_assistant_service.py's human-takeover guard.
  status: 'ok' | 'escalated' | 'unavailable' | 'pending_human' | 'human_assigned';
  escalation_ticket_id?: string | null;
  tool_results: AIAssistantToolResult[];
  sources: AIAssistantSource[];
}

// ---- Lead Qualification Agent (AI) ----
export interface LeadQualifyRequest {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::LeadQualifyResponse exactly — do not
// add fields the backend doesn't send, and note lead_score/score_category/
// pipeline_stage/lead_id exist here for completeness but are NOT rendered
// to the public visitor (see WebsiteAssistantWidget.tsx) — internal CRM
// qualification metadata, not customer-facing content.
export interface LeadQualifyResponse {
  session_id: string;
  status: 'needs_more_info' | 'recorded' | 'invalid_input' | 'unavailable';
  reply: string;
  lead_id?: number | null;
  created: boolean;
  lead_score?: number | null;
  score_category?: string | null;
  pipeline_stage?: string | null;
  missing_fields: string[];
}

// ---- Sales & Quotation Agent (AI) ----
export interface QuotationRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::QuotationRequestResponse exactly.
// final_total/currency/courier_name/etc. are the backend's own computed,
// persisted values — this type deliberately has no field for a
// client-estimated price; there is no such thing in this flow.
export interface QuotationRequestResponse {
  session_id: string;
  status: 'needs_more_info' | 'recorded' | 'invalid_input' | 'unavailable';
  reply: string;
  quote_id?: number | null;
  quote_number?: string | null;
  final_total?: number | null;
  currency?: string | null;
  courier_name?: string | null;
  service_name?: string | null;
  estimated_days?: string | null;
  valid_until?: string | null;
  missing_fields: string[];
}

// ---- Pricing Agent (AI) ----
export interface PricingAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Customer-safe fields only — the backend's own _public_option() in
// app/ai/tools/pricing_tools.py is the single place that decides what
// belongs here, for every caller, staff included. Never a vendor cost,
// margin, or payout field.
export interface PricingOption {
  courier_name: string;
  service_name: string;
  estimated_days?: string | number | null;
  chargeable_weight?: number | null;
  gst?: number | null;
  total: number;
  currency: string;
}

// The real, unredacted per-courier admin breakdown (vendor cost, fuel,
// margin amount/percentage, pickup payout, margin_health_badge) — the
// backend populates this ONLY for an authenticated staff caller
// (app/services/ai_pricing_service.py::STAFF_ROLES), always [] otherwise.
// Deliberately loose-typed since this console-only shape isn't meant to be
// read field-by-field outside a staff view.
export type PricingStaffBreakdownRow = Record<string, unknown>;

// Matches backend/app/schemas/ai.py::PricingAgentResponse exactly.
export interface PricingAgentResponse {
  session_id: string;
  status: 'needs_more_info' | 'quoted' | 'invalid_input' | 'unavailable';
  reply: string;
  destination_country?: string | null;
  chargeable_weight?: number | null;
  options: PricingOption[];
  staff_breakdown: PricingStaffBreakdownRow[];
  requires_ceo_approval: boolean;
  missing_fields: string[];
}

// ---- Customer Support Agent (AI) ----
export interface SupportRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::SupportRequestResponse exactly. `reply`
// is the only customer-facing text — ticket_id/ticket_number are the real,
// persisted SupportTicket's own id/number, never invented here.
export interface SupportRequestResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'auth_required' | 'escalated' | 'invalid_input' | 'unavailable';
  reply: string;
  ticket_id?: number | null;
  ticket_number?: string | null;
  missing_fields: string[];
}

// ---- Pickup Agent (AI) — INTERNAL, STAFF-ONLY ----
// Never reachable anonymously (the backend route hard-requires OPS_ROLES —
// superadmin/admin/operations/hub_manager) and never surfaced on the
// customer-facing unified-portal widget — admin console only.
export interface PickupAgentRequestIn {
  message: string;
  session_id?: string | null;
  // Declared in the backend schema but NOT currently read by
  // app/api/ai_pickup.py or app/services/ai_pickup_service.py — the agent
  // extracts the shipment reference from `message` itself, the same way
  // every other conversational agent here does. Included for schema parity
  // only; always omit it rather than relying on it doing anything.
  shipment_reference?: string | null;
}

// Matches backend/app/schemas/ai.py::PickupAgentResponse exactly.
export interface PickupAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'needs_confirmation' | 'action_taken' | 'cancelled' | 'invalid_input' | 'unavailable';
  reply: string;
  shipment_id?: number | null;
  missing_fields: string[];
}

// ---- Payment Agent (AI) ----
// Reachable by both authenticated customers (their own shipments) and staff
// (any shipment in their tenant) — same dual-audience split as
// app/api/payments.py's own routes. `create_payment_order` is the one
// mutating action and is customer-only (a staff caller gets an honest
// explanation, never a silent failure); this agent has no tool that can
// mark a shipment paid — `mark_paid_request` always gets an honest refusal.
export interface PaymentAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::PaymentAgentResponse exactly.
// payment_status/total_price/order_id are real, persisted/gateway-returned
// values only — never guessed or computed by this layer.
export interface PaymentAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'needs_confirmation' | 'action_taken' | 'cancelled' | 'invalid_input' | 'unavailable';
  reply: string;
  shipment_id?: number | null;
  booking_number?: string | null;
  payment_status?: string | null;
  total_price?: number | null;
  order_id?: string | null;
  missing_fields: string[];
}

// ---- Accounts Agent (AI) — INTERNAL, STAFF-ONLY ----
// Read-only, no confirmation flow — there is nothing to mutate. Hard-gated
// server-side to the same ALLOWED_INVOICE_ROLES app/api/admin_invoices.py
// already uses.
export interface AccountsAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::AccountsAgentResponse exactly.
// is_general_ledger is always false — UniEx has no general ledger or
// double-entry accounting system; present explicitly so a client can never
// mistake its absence for "true".
export interface AccountsAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'invalid_input' | 'unavailable';
  reply: string;
  total_billed?: number | null;
  total_outstanding?: number | null;
  invoice_status?: string | null;
  is_general_ledger: boolean;
  missing_fields: string[];
}

// ---- Vendor/Carrier Performance Agent (AI) — INTERNAL, STAFF-ONLY ----
// Read-only, no confirmation flow — there is nothing to mutate. Hard-gated
// server-side to the same ALLOWED_ROLES app/api/vendor_bills.py already uses.
export interface VendorAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::VendorAgentResponse exactly. Nullable
// fields mean "insufficient evidence in this window," never a guessed rate —
// the agent is explicit in `reply` when it can't honestly report one.
export interface VendorAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'invalid_input' | 'unavailable';
  reply: string;
  vendor_code?: string | null;
  sla_on_time_rate?: number | null;
  sample_count?: number | null;
  scorecard_grade?: string | null;
}

// ---- QA / Exception Agent (AI) — INTERNAL, STAFF-ONLY ----
// Read-only list/detail/triage, plus three confirm-gated mutating intents
// (assign, escalate, resolve) — same propose-then-confirm session shape as
// PickupAgentResponse. Hard-gated server-side to the same
// EXCEPTION_STAFF_ROLES app/api/exceptions.py already uses.
export interface QAExceptionAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::QAExceptionAgentResponse exactly.
export interface QAExceptionAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'needs_confirmation' | 'action_taken' | 'cancelled' | 'invalid_input' | 'unavailable';
  reply: string;
  exception_id?: number | null;
  missing_fields: string[];
}

// ---- Marketing Agent (AI) — INTERNAL, STAFF-ONLY ----
// Read-only score_lead/list_campaigns/preview_audience, plus one
// confirm-gated mutating intent (draft_campaign) — same propose-then-confirm
// session shape as QAExceptionAgentResponse. Hard-gated server-side to the
// same MARKETING_STAFF_ROLES app/api/marketing.py already uses.
// draft_campaign only ever creates an inert "draft" row — real approval and
// sending stay a separate, human, REST-only action in the Marketing
// workspace (app/api/marketing.py); no tool this agent can call approves or
// sends a campaign.
export interface MarketingAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::MarketingAgentResponse exactly.
export interface MarketingAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'needs_confirmation' | 'action_taken' | 'cancelled' | 'invalid_input' | 'unavailable';
  reply: string;
  campaign_id?: number | null;
  missing_fields: string[];
}

// ---- Customer Retention Agent (AI) — INTERNAL, STAFF-ONLY ----
// Read-only, no confirmation flow — there is no mutating intent at all (no
// tool it can call creates a campaign, changes a setting, or notifies
// anyone). Hard-gated server-side to the same RETENTION_STAFF_ROLES
// app/api/retention.py already uses. Any actual follow-up always happens
// separately, by a human, through the Retention workspace's handoff action.
export interface RetentionAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::RetentionAgentResponse exactly.
export interface RetentionAgentResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'invalid_input' | 'unavailable';
  reply: string;
  missing_fields: string[];
}

// ---- Ops Concierge (AI) — INTERNAL, STAFF-ONLY ----
// The admin console's single entry point for the eight simple, standalone
// staff tools above (Pricing, Pickup, Payment, Accounts, Vendor
// Performance, QA & Exception, Marketing, Retention) — see
// backend/app/services/ai_ops_concierge_service.py and
// backend/app/ai/orchestrator/ops_orchestrator.py. `status: 'forbidden'` is
// unique to this response: it means the classified intent needs a staff
// role this caller doesn't have (see ops_orchestrator.py's
// ROLE_REQUIREMENTS), never returned by any of the eight agents themselves.
// Customer Assistant, Lead, Quotation, Customer Support, Operations, and
// Booking are NOT part of this — they keep their own dedicated console
// views.
export interface OpsConciergeMessageIn {
  message: string;
  session_id?: string | null;
}

export interface OpsConciergeMessageResponse {
  session_id: string;
  intent:
    | 'pricing'
    | 'pickup'
    | 'payment'
    | 'accounts'
    | 'vendor'
    | 'qa_exception'
    | 'marketing'
    | 'retention'
    | 'hub'
    | 'cash'
    | 'kyc_review'
    | 'crm'
    | 'coupon'
    | 'cms';
  status: string;
  reply: string;
  options: PricingOption[];
  staff_breakdown: PricingStaffBreakdownRow[];
  requires_ceo_approval: boolean;
  destination_country?: string | null;
  chargeable_weight?: number | null;
  shipment_id?: number | null;
  booking_number?: string | null;
  payment_status?: string | null;
  total_price?: number | null;
  order_id?: string | null;
  total_billed?: number | null;
  total_outstanding?: number | null;
  invoice_status?: string | null;
  is_general_ledger: boolean;
  vendor_code?: string | null;
  sla_on_time_rate?: number | null;
  sample_count?: number | null;
  scorecard_grade?: string | null;
  exception_id?: number | null;
  campaign_id?: number | null;
  lead_id?: number | null;
  coupon_id?: number | null;
  post_id?: number | null;
  section_id?: number | null;
  missing_fields: string[];
}

// ---- Operations & Shipment Agent (AI) — INTERNAL, STAFF-ONLY ----
// This flow is never reachable anonymously (the backend route hard-requires
// an authenticated staff role) and must never be surfaced through any
// customer-facing page — only the admin app's shipment-detail view.
export interface OperationsRequestIn {
  message: string;
  session_id?: string | null;
  // The shipment currently open in the admin UI, if any — a default the
  // agent falls back to when the message itself doesn't name one.
  shipment_reference?: string | null;
}

// Matches backend/app/schemas/ai.py::OperationsRequestResponse exactly.
export interface OperationsRequestResponse {
  session_id: string;
  status: 'ok' | 'needs_more_info' | 'action_taken' | 'invalid_input' | 'unavailable';
  reply: string;
  shipment_id?: number | null;
  missing_fields: string[];
}

// ---- Booking Agent (AI) ----
// Hard-authenticated only (no anonymous path) — mirrors shipmentsApi.create's
// own auth requirement exactly, since a real Shipment always needs a real
// customer_id.
export interface BookingAgentRequestIn {
  message: string;
  session_id?: string | null;
}

// Matches backend/app/schemas/ai.py::BookingAgentResponse exactly.
// booking_number/awb_number/total_price are the backend's own computed,
// persisted values from the real shipment_service.create_shipment — never a
// client-side guess, and only ever populated once status is 'booked' or
// 'already_booked'. `summary` is the human-readable, already-priced preview
// shown before a 'needs_confirmation' response is acted on.
export interface BookingAgentResponse {
  session_id: string;
  status:
    | 'needs_more_info'
    | 'needs_confirmation'
    | 'booked'
    | 'already_booked'
    | 'cancelled'
    | 'invalid_input'
    | 'unavailable';
  reply: string;
  summary?: string | null;
  shipment_id?: number | null;
  booking_number?: string | null;
  awb_number?: string | null;
  courier_name?: string | null;
  total_price?: number | null;
  currency?: string | null;
  estimated_days?: string | null;
  missing_fields: string[];
}

// ---- Concierge ----
// The single customer-facing entry point the unified-portal widget talks to
// instead of picking one of the seven agents above itself — see
// backend/app/services/ai_concierge_service.py and
// backend/app/ai/orchestrator/. `intent` says which of the seven agents
// actually handled this turn (drives which optional fields below are
// populated); `status` is that agent's own status value, passed through
// verbatim.
export interface ConciergeMessageIn {
  message: string;
  session_id?: string | null;
}

export interface ConciergeMessageResponse {
  session_id: string;
  intent: 'general' | 'lead' | 'quotation' | 'pricing' | 'support' | 'payment' | 'booking';
  status: string;
  reply: string;
  options: PricingOption[];
  summary?: string | null;
  booking_number?: string | null;
  awb_number?: string | null;
  courier_name?: string | null;
  total_price?: number | null;
  currency?: string | null;
  estimated_days?: string | null;
  shipment_id?: number | null;
  payment_status?: string | null;
  order_id?: string | null;
  ticket_number?: string | null;
  quote_number?: string | null;
  final_total?: number | null;
  missing_fields: string[];
}

// ---- Admin Agents 1 & 2 — shared AI Conversation Console ----
// Read-only staff view over agent conversations (Website Customer Assistant,
// Lead Qualification). Matches backend/app/schemas/ai.py::
// AIConversationListItemOut / AIConversationDetailOut exactly, including the
// real human-takeover fields added for the Website Assistant
// (responder_status/assigned_to_*) — see
// backend/app/services/ai_conversation_takeover_service.py for the only
// code that mutates them, and aiConversationsAdminApi.claim/transfer/
// release/reply below. Still no lead_score/score_category/pipeline_stage
// field: those live only on the real CRMLead row (see CRMLead below),
// fetched separately through crmApi.getLead — never recomputed or
// duplicated here.
export interface AIConversationHistoryMessage {
  role: 'user' | 'assistant' | 'staff';
  content: string;
  author_user_id?: number | null;
  author_name?: string | null;
  created_at: string;
}

export interface AIConversationListItem {
  id: number;
  session_id: string;
  agent_type: string;
  tenant_id?: number | null;
  user_id?: number | null;
  customer_name?: string | null;
  customer_email?: string | null;
  is_escalated: boolean;
  escalation_ticket_id?: string | null;
  // "ai" | "pending_human" | "human" — always "ai" for every agent type
  // except website_assistant, which is the only one human takeover is wired
  // into today.
  responder_status: string;
  assigned_to_id?: number | null;
  assigned_to_name?: string | null;
  // e.g. linked_entity_type="crm_lead" for the Lead Qualification agent;
  // both null for agent types that never link a business record.
  linked_entity_type?: string | null;
  linked_entity_id?: number | null;
  message_count: number;
  created_at: string;
  last_message_at: string;
}

export interface AIConversationDetail {
  id: number;
  session_id: string;
  agent_type: string;
  tenant_id?: number | null;
  user_id?: number | null;
  customer_name?: string | null;
  customer_email?: string | null;
  is_escalated: boolean;
  escalation_ticket_id?: string | null;
  // Recovered from a real audit-log row written at escalation time — may be
  // null even when is_escalated is true (e.g. the backend process restarted
  // since, and the in-memory ticket detail with it). Never fabricated.
  escalation_detail?: Record<string, unknown> | null;
  responder_status: string;
  assigned_to_id?: number | null;
  assigned_to_name?: string | null;
  linked_entity_type?: string | null;
  linked_entity_id?: number | null;
  // The Lead Qualification agent's accumulated name/phone/email/etc. — a
  // staging area, never itself a source of truth. Null for agent types with
  // no structured state (e.g. website_assistant).
  collected_fields?: Record<string, unknown> | null;
  // Derived server-side from the same required-fields rule the agent itself
  // enforces — always [] for agent types with no such concept.
  missing_fields: string[];
  created_at: string;
  last_message_at: string;
  messages: AIConversationHistoryMessage[];
}

export interface AIConversationAssignmentEvent {
  id: number;
  // "claimed" | "transferred" | "released_to_ai" | "released_to_queue" |
  // "auto_reclaimed_stale"
  event_type: string;
  actor_id?: number | null;
  actor_name?: string | null;
  from_user_id?: number | null;
  to_user_id?: number | null;
  reason?: string | null;
  created_at: string;
}

// ---- Blog ----
export interface BlogPost {
  id: number;
  slug: string;
  title: string;
  excerpt?: string | null;
  content: string;
  cover_image_url?: string | null;
  author_name?: string | null;
  category?: string | null;
  tags?: string | null;
  is_published: boolean;
  published_at?: string | null;
  view_count: number;
  created_at: string;
  updated_at: string;
}

export interface BlogPostCreate {
  title: string;
  slug?: string;
  excerpt?: string;
  content: string;
  cover_image_url?: string;
  author_name?: string;
  category?: string;
  tags?: string;
  is_published?: boolean;
}

export interface BlogPostUpdate {
  title?: string;
  slug?: string;
  excerpt?: string;
  content?: string;
  cover_image_url?: string;
  author_name?: string;
  category?: string;
  tags?: string;
  is_published?: boolean;
}

export interface DailyKPISnapshot {
  snapshot_date: string;
  total_bookings_24h: number;
  revenue_inr_24h: number;
  collected_inr_24h: number;
  pending_inr_24h: number;
  total_deliveries_24h: number;
  on_time_delivery_rate: number;
  sla_breaches_count: number;
  pickups_scheduled: number;
  pickups_completed: number;
  pickups_failed: number;
  pickup_success_rate: number;
  active_p1_incidents: number;
  top_destinations: { country: string; count: number }[];
  carrier_breakdown: { carrier: string; count: number; on_time_pct: number }[];
}

export interface DailyBriefReport {
  date: string;
  kpis: DailyKPISnapshot;
  executive_narrative: string;
  html_email: string;
  plain_text: string;
  whatsapp_summary: string;
}

export interface ConciergeStaffMessageOut {
  id: number;
  content: string;
  created_at?: string | null;
}

export interface ConciergeStatusResponse {
  status: string;
  staff_messages: ConciergeStaffMessageOut[];
}
