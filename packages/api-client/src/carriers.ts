/**
 * Carrier integration and management APIs
 */

import { request } from './core';
import type {
  CarrierRegistryItem,
  CarrierEligibleOptionsResponse,
  CarrierAllocateResponse,
  CarrierCreateShipmentResponse,
  CarrierLabelResponse,
  CarrierTrackingSyncResponse,
  CarrierHealthResponse,
  CarrierTrackingTelemetry,
  CarrierShipmentTrackingStatus,
  AfterShipRegisterResponse,
  AfterShipTrackingResponse,
} from './types';

export const carrierApi = {
  getRegistry: () =>
    request<{ carriers: CarrierRegistryItem[] }>('/api/carriers/registry'),

  getEligibleOptions: (shipmentId: number) =>
    request<CarrierEligibleOptionsResponse>(
      `/api/carriers/shipments/${shipmentId}/eligible-options`
    ),

  allocate: (
    shipmentId: number,
    data: {
      carrier_code: string;
      service_code?: string;
      idempotency_key?: string;
    }
  ) =>
    request<CarrierAllocateResponse>(
      `/api/carriers/shipments/${shipmentId}/allocate`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  createShipment: (
    shipmentId: number,
    data?: string | { carrier_code?: string; service_code?: string; idempotency_key?: string }
  ) => {
    const body =
      typeof data === 'string'
        ? { idempotency_key: data }
        : data || {};
    return request<CarrierCreateShipmentResponse>(
      `/api/carriers/shipments/${shipmentId}/create-shipment`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );
  },

  getLabel: (shipmentId: number, format = 'pdf') =>
    request<CarrierLabelResponse>(
      `/api/carriers/shipments/${shipmentId}/label?format=${format}`
    ),

  syncTracking: (shipmentId: number) =>
    request<CarrierTrackingSyncResponse>(
      `/api/carriers/shipments/${shipmentId}/sync-tracking`,
      {
        method: 'POST',
      }
    ),

  getTrackingStatus: (shipmentId: number) =>
    request<CarrierShipmentTrackingStatus>(
      `/api/carriers/shipments/${shipmentId}/tracking-status`
    ),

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

  getTelemetry: () =>
    request<CarrierTrackingTelemetry>('/api/carriers/tracking/telemetry'),

  testConnection: (carrierCode: string) =>
    request<CarrierHealthResponse>(
      `/api/carriers/${carrierCode}/test-connection`,
      {
        method: 'POST',
      }
    ),

  registerAfterShip: (shipmentId: number) =>
    request<AfterShipRegisterResponse>(
      `/api/carriers/aftership/register/${shipmentId}`,
      {
        method: 'POST',
      }
    ),

  getAfterShipTracking: (trackingNumber: string) =>
    request<AfterShipTrackingResponse>(
      `/api/carriers/aftership/track/${encodeURIComponent(trackingNumber)}`
    ),
};
