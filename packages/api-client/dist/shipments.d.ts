/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */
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
import type { ShipmentCreate, ShipmentOut, ShipmentAdminOut, ShipmentMeasurementIn, ReceiverAddressUpdate, SenderAddressUpdate, AddressLockUpdate, TrackingEventCreate, StatusUpdate, AWBUpdate, AdminStats, ReportsOverview, DayEndReport, SavedAddress, SavedAddressCreate, RunSheet, FieldSummary, PodPayload, PodOut, CashOtpPayload, CashTxnOut, CompletePickupOut, NdrPayload, NdrOut, PickupOtpRequestOut, PickupOtpOut, CashOtpRequestOut, RetryNotificationOut, FieldStatusUpdate, HubInwardPayload, HubInwardOut, HubManagerOut, UserOut, StaffCreatePayload, StaffUpdatePayload } from './types';
export declare const shipmentsApi: {
    create: (data: ShipmentCreate, idempotencyKey?: string) => Promise<ShipmentOut>;
    updateReceiverAddress: (shipmentId: number, data: ReceiverAddressUpdate) => Promise<ShipmentOut>;
    updateSenderAddress: (shipmentId: number, data: SenderAddressUpdate) => Promise<ShipmentOut>;
    lockAddress: (shipmentId: number, data: AddressLockUpdate) => Promise<ShipmentOut>;
    /** Customer: keep an unpaid booking by choosing Cash on Pickup after an online payment failed. */
    switchToCod: (shipmentId: number) => Promise<ShipmentOut>;
    getVendorOptions: (shipmentId: number) => Promise<any>;
    confirmVendor: (shipmentId: number, data: {
        carrier_code: string;
        service_name: string;
        reviewed_vendor_cost?: number | null;
        acknowledge_stale?: boolean;
    }) => Promise<ShipmentOut>;
    assignCarrier: (shipmentId: number, data: {
        carrier_code: string;
        courier_name?: string;
        service_name?: string;
    }) => Promise<ShipmentOut>;
    updateMeasurements: (shipmentId: number, data: ShipmentMeasurementIn) => Promise<ShipmentOut>;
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
    /** Clone a shipment — creates a new booking with the same sender/receiver/package details. */
    clone: (shipmentId: number) => Promise<ShipmentOut>;
    /** Generate (or retrieve) the Aero Bill for a shipment. Auto-allocates AWB if missing. */
    generateAeroBill: (shipmentId: number) => Promise<AeroBillData>;
    /** Bulk import shipments via CSV file. */
    bulkImport: (file: File) => Promise<BulkImportSummary>;
    /** URL to download the bulk import CSV template. */
    getBulkTemplateUrl: () => string;
    /** Generate and download a consolidated 4x6 thermal PDF roll for multiple selected shipments. */
    batchLabels: (shipmentIds: number[]) => Promise<Blob>;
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
    updateTracking: (shipmentId: number, eventId: number, data: Partial<TrackingEventCreate> & {
        timestamp?: string;
    }) => Promise<any>;
    deleteTracking: (shipmentId: number, eventId: number) => Promise<void>;
    setAWB: (id: number, data: AWBUpdate) => Promise<ShipmentOut>;
    updateReceiverAddress: (id: number, data: ReceiverAddressUpdate) => Promise<ShipmentOut>;
    updateSenderAddress: (id: number, data: SenderAddressUpdate) => Promise<ShipmentOut>;
    lockAddress: (id: number, data: AddressLockUpdate) => Promise<ShipmentOut>;
    getPackageCategories: (admin_only?: boolean) => Promise<any[]>;
    createPackageCategory: (data: any) => Promise<any>;
    updatePackageCategory: (id: number, data: any) => Promise<any>;
    deletePackageCategory: (id: number) => Promise<void>;
    getUsers: (skip?: number, limit?: number, kyc_status?: string) => Promise<UserOut[]>;
    createStaffUser: (data: StaffCreatePayload) => Promise<UserOut>;
    updateUser: (id: number, data: StaffUpdatePayload) => Promise<UserOut>;
    getAddresses: (skip?: number, limit?: number) => Promise<SavedAddress[]>;
    getReportsOverview: () => Promise<ReportsOverview>;
    getDayEndReport: (date: string) => Promise<DayEndReport>;
    closeDayEndReport: (date: string, notes?: string) => Promise<{
        success: boolean;
        date: string;
        is_closed: boolean;
        health_score: number;
        flags: string[];
        closed_at: string;
        closed_by: string;
        report: DayEndReport;
        message: string;
    }>;
    getEodHistory: (limit?: number, skip?: number) => Promise<{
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
    }[]>;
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
    hubInward: (data: HubInwardPayload) => Promise<HubInwardOut>;
    /** Hub managers in the current tenant, for the "hand over cash to" picker. */
    hubManagers: () => Promise<HubManagerOut[]>;
    /** Bulk import shipments via CSV file. */
    bulkImport: (file: File) => Promise<BulkImportSummary>;
    /** URL to download the bulk import CSV template. */
    getBulkTemplateUrl: () => string;
    /** Generate and download a consolidated 4x6 thermal PDF roll for multiple selected shipments. */
    batchLabels: (shipmentIds: number[]) => Promise<Blob>;
};
//# sourceMappingURL=shipments.d.ts.map