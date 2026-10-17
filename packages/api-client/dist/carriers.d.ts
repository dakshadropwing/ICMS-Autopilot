/**
 * Carrier integration and management APIs
 */
import type { CarrierRegistryItem, CarrierEligibleOptionsResponse, CarrierAllocateResponse, CarrierCreateShipmentResponse, CarrierLabelResponse, CarrierTrackingSyncResponse, CarrierHealthResponse, CarrierTrackingTelemetry, CarrierShipmentTrackingStatus, AfterShipRegisterResponse, AfterShipTrackingResponse } from './types';
export declare const carrierApi: {
    getRegistry: () => Promise<{
        carriers: CarrierRegistryItem[];
    }>;
    getEligibleOptions: (shipmentId: number) => Promise<CarrierEligibleOptionsResponse>;
    allocate: (shipmentId: number, data: {
        carrier_code: string;
        service_code?: string;
        idempotency_key?: string;
    }) => Promise<CarrierAllocateResponse>;
    createShipment: (shipmentId: number, data?: string | {
        carrier_code?: string;
        service_code?: string;
        idempotency_key?: string;
    }) => Promise<CarrierCreateShipmentResponse>;
    getLabel: (shipmentId: number, format?: string) => Promise<CarrierLabelResponse>;
    syncTracking: (shipmentId: number) => Promise<CarrierTrackingSyncResponse>;
    getTrackingStatus: (shipmentId: number) => Promise<CarrierShipmentTrackingStatus>;
    pollActiveBatch: (limit?: number) => Promise<{
        timestamp: string;
        total_polled: number;
        success_count: number;
        degraded_count: number;
        new_events_total: number;
    }>;
    getTelemetry: () => Promise<CarrierTrackingTelemetry>;
    testConnection: (carrierCode: string) => Promise<CarrierHealthResponse>;
    registerAfterShip: (shipmentId: number) => Promise<AfterShipRegisterResponse>;
    getAfterShipTracking: (trackingNumber: string) => Promise<AfterShipTrackingResponse>;
};
//# sourceMappingURL=carriers.d.ts.map