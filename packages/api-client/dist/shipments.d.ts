/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */
import type { ShipmentCreate, ShipmentOut, ShipmentAdminOut, TrackingEventCreate, StatusUpdate, AWBUpdate, AdminStats, ReportsOverview, DayEndReport, SavedAddress, SavedAddressCreate, RunSheet, FieldSummary, PodPayload, PodOut, CashOtpPayload, CashTxnOut, CompletePickupOut, NdrPayload, NdrOut, PickupOtpRequestOut, PickupOtpOut, CashOtpRequestOut, RetryNotificationOut, FieldStatusUpdate } from './types';
export declare const shipmentsApi: {
    create: (data: ShipmentCreate) => Promise<ShipmentOut>;
    list: (params?: {
        status?: string;
        search?: string;
        limit?: number;
        skip?: number;
        date_from?: string;
        date_to?: string;
    }) => Promise<ShipmentOut[]>;
    get: (id: number) => Promise<ShipmentOut>;
    getByBooking: (bookingNumber: string) => Promise<ShipmentOut>;
};
export declare const trackingApi: {
    get: (bookingNumber: string) => Promise<ShipmentOut>;
};
export declare const addressesApi: {
    list: () => Promise<SavedAddress[]>;
    create: (data: SavedAddressCreate) => Promise<SavedAddress>;
    delete: (id: number) => Promise<void>;
};
export declare const adminApi: {
    getStats: () => Promise<AdminStats>;
    getShipments: (skip?: number, limit?: number, status?: string) => Promise<ShipmentAdminOut[]>;
    updateStatus: (id: number, data: StatusUpdate) => Promise<ShipmentOut>;
    addTracking: (id: number, data: TrackingEventCreate) => Promise<{
        id: number;
        status: string;
        location: string | null;
        description: string | null;
        timestamp: string;
    }>;
    setAWB: (id: number, data: AWBUpdate) => Promise<ShipmentOut>;
    getUsers: (skip?: number, limit?: number, kyc_status?: string) => Promise<any[]>;
    getAddresses: (skip?: number, limit?: number) => Promise<SavedAddress[]>;
    getReportsOverview: () => Promise<ReportsOverview>;
    getDayEndReport: (date: string) => Promise<DayEndReport>;
};
export declare const operationsApi: {
    getStats: () => Promise<AdminStats>;
};
export declare const fieldApi: {
    runSheet: (limit?: number) => Promise<RunSheet>;
    summary: () => Promise<FieldSummary>;
    setStatus: (id: number, data: FieldStatusUpdate) => Promise<ShipmentOut>;
    requestPickupOtp: (id: number) => Promise<PickupOtpRequestOut>;
    verifyPickupOtp: (id: number, otp: string) => Promise<PickupOtpOut>;
    requestCashOtp: (id: number) => Promise<CashOtpRequestOut>;
    verifyCashOtp: (id: number, data: CashOtpPayload) => Promise<CashTxnOut>;
    completePickup: (id: number) => Promise<CompletePickupOut>;
    retryNotification: (id: number) => Promise<RetryNotificationOut>;
    recordPod: (id: number, data: PodPayload) => Promise<PodOut>;
    getPod: (id: number) => Promise<PodOut>;
    logNdr: (id: number, data: NdrPayload) => Promise<NdrOut>;
    listNdr: (id: number) => Promise<NdrOut[]>;
};
//# sourceMappingURL=shipments.d.ts.map