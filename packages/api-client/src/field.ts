/**
 * Field operation constants
 */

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

import { request } from './core';

export interface NdrQueueItem {
  shipment_id: number;
  booking_number: string;
  awb_number?: string | null;
  receiver_name: string;
  receiver_phone?: string | null;
  receiver_address: string;
  receiver_city: string;
  receiver_country: string;
  courier_name?: string | null;
  status: string;
  total_attempts: number;
  latest_reason: string;
  latest_action: string;
  rider_remarks?: string | null;
  rescheduled_date?: string | null;
  last_attempt_at: string;
}

export interface NdrResolvePayload {
  action: 'reschedule' | 'update_address' | 'reattempt' | 'return_to_origin';
  rescheduled_date?: string;
  alternate_phone?: string;
  alternate_address?: string;
  remarks?: string;
}

export const ndrApi = {
  getQueue: () => request<NdrQueueItem[]>('/api/shipments/ndr-queue'),

  resolve: (shipmentId: number, data: NdrResolvePayload) =>
    request<{ success: boolean; message: string; status: string }>(
      `/api/shipments/${shipmentId}/ndr/resolve`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  publicAction: (bookingNumber: string, data: NdrResolvePayload) =>
    request<{ success: boolean; message: string; status: string }>(
      `/api/tracking/${encodeURIComponent(bookingNumber)}/ndr-action`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
};

