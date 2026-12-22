/**
 * Hub management APIs
 */
import type { HubOut, HubDetailOut, HubStatsOut, HubCreatePayload, HubUpdatePayload, HubStaffCreatePayload, HubBulkStaffPayload, HubShipmentAssignPayload, HubBulkShipmentAssignPayload, HubMergePayload, HubMergePreviewOut, HubMergeOut, HubMergeLogOut, HubInventoryListOut, HubInventoryItemOut, HubInventoryScanPayload, HubInventoryReconcileOut, HubBagRecordOut, HubInterHubHandoverOut, HubDispatchHallOut, HubDispatchLaneOut, HubDispatchFloorOut, HubStaffShiftOut, HubReportMetricsOut, HubNetworkReportsOut, HubStatusUpdatePayload, HubCapacityOut, HubOperationalSummaryOut, HubMergeValidationOut, HubInventoryDetailOut, HubInventoryAgingReportOut, HubDispatchHallUpdatePayload, HubStaffAssignmentUpdatePayload, HubHandoverPayload, HubDispatchPayload, HubDispatchOut, ShipmentAdminOut, UserOut } from './types';
export declare const hubsApi: {
    list: (params?: {
        is_active?: boolean;
        hub_type?: string;
        city?: string;
        search?: string;
        skip?: number;
        limit?: number;
    }) => Promise<HubOut[]>;
    get: (id: number) => Promise<HubDetailOut>;
    stats: (id: number) => Promise<HubStatsOut>;
    assignableStaff: (id: number) => Promise<UserOut[]>;
    assignableShipments: (id: number) => Promise<ShipmentAdminOut[]>;
    create: (data: HubCreatePayload) => Promise<HubOut>;
    update: (id: number, data: HubUpdatePayload) => Promise<HubOut>;
    remove: (id: number) => Promise<void>;
    changeStatus: (id: number, data: HubStatusUpdatePayload) => Promise<HubOut>;
    getCapacity: (id: number) => Promise<HubCapacityOut>;
    getOperationalSummary: (id: number) => Promise<HubOperationalSummaryOut>;
    validateMerge: (hubId: number, data: HubMergePayload) => Promise<HubMergeValidationOut>;
    previewMerge: (hubId: number, data: HubMergePayload) => Promise<HubMergePreviewOut>;
    merge: (hubId: number, data: HubMergePayload) => Promise<HubMergeOut>;
    mergeHistory: (hubId: number) => Promise<HubMergeLogOut[]>;
    assignStaff: (hubId: number, userId: number) => Promise<UserOut>;
    bulkAssignStaff: (hubId: number, data: HubBulkStaffPayload) => Promise<UserOut[]>;
    unassignStaff: (hubId: number, userId: number) => Promise<UserOut>;
    bulkUnassignStaff: (hubId: number, data: HubBulkStaffPayload) => Promise<UserOut[]>;
    createStaff: (hubId: number, data: HubStaffCreatePayload) => Promise<UserOut>;
    transferStaff: (hubId: number, userId: number, data: {
        target_hub_id: number;
        reason?: string;
    }) => Promise<UserOut>;
    assignShipment: (hubId: number, data: HubShipmentAssignPayload) => Promise<ShipmentAdminOut>;
    bulkAssignShipments: (hubId: number, data: HubBulkShipmentAssignPayload) => Promise<ShipmentAdminOut[]>;
    unassignShipment: (hubId: number, shipmentId: number) => Promise<ShipmentAdminOut>;
    listUnassignedQueue: (hubId: number) => Promise<ShipmentAdminOut[]>;
    inwardHandover: (hubId: number, data: HubHandoverPayload) => Promise<ShipmentAdminOut>;
    dispatchShipments: (hubId: number, data: HubDispatchPayload) => Promise<HubDispatchOut>;
    listInventory: (hubId: number, params?: {
        custody_state?: string;
        condition_status?: string;
        min_age_hours?: number;
        search?: string;
    }) => Promise<HubInventoryListOut>;
    scanInventory: (hubId: number, data: HubInventoryScanPayload) => Promise<HubInventoryItemOut>;
    reconcileInventory: (hubId: number, data: {
        scanned_codes: string[];
        bin_location?: string;
        mark_unseen_missing?: boolean;
    }) => Promise<HubInventoryReconcileOut>;
    getInventoryAging: (hubId: number) => Promise<HubInventoryAgingReportOut>;
    getInventoryDetails: (hubId: number, shipmentId: number) => Promise<HubInventoryDetailOut>;
    flagInventoryException: (hubId: number, data: {
        shipment_id: number;
        condition_status: "damaged" | "tampered" | "missing";
        notes?: string;
    }) => Promise<HubInventoryItemOut>;
    listBags: (hubId: number) => Promise<HubBagRecordOut[]>;
    listHandovers: (hubId: number, direction?: "all" | "incoming" | "outgoing", status?: string) => Promise<HubInterHubHandoverOut[]>;
    getHandoverHistory: (hubId: number, skip?: number, limit?: number) => Promise<HubInterHubHandoverOut[]>;
    getHandoverDetails: (hubId: number, handoverId: number) => Promise<HubInterHubHandoverOut>;
    createHandover: (hubId: number, data: {
        destination_hub_id: number;
        shipment_ids: number[];
        initial_status?: "draft" | "in_transit";
        vehicle_no?: string;
        seal_number?: string;
        notes?: string;
    }) => Promise<HubInterHubHandoverOut>;
    dispatchHandover: (hubId: number, handoverId: number, data?: {
        vehicle_no?: string;
        driver_id?: number;
        seal_number?: string;
    }) => Promise<HubInterHubHandoverOut>;
    markHandoverArrived: (hubId: number, handoverId: number) => Promise<HubInterHubHandoverOut>;
    acknowledgeHandover: (hubId: number, handoverId: number, data: {
        scanned_codes?: string[];
        discrepancy_notes?: string;
    }) => Promise<HubInterHubHandoverOut>;
    rejectHandover: (hubId: number, handoverId: number, reason: string) => Promise<HubInterHubHandoverOut>;
    recordHandoverDiscrepancy: (hubId: number, handoverId: number, data: {
        discrepancy_notes: string;
        missing_codes?: string[];
        damaged_codes?: string[];
    }) => Promise<HubInterHubHandoverOut>;
    getDispatchFloor: (hubId: number) => Promise<HubDispatchFloorOut>;
    listDispatchHalls: (hubId: number) => Promise<HubDispatchHallOut[]>;
    createDispatchHall: (hubId: number, data: {
        name: string;
        code: string;
        carrier_focus?: string;
    }) => Promise<HubDispatchHallOut>;
    updateDispatchHall: (hubId: number, hallId: number, data: HubDispatchHallUpdatePayload) => Promise<HubDispatchHallOut>;
    getDispatchStagingQueue: (hubId: number, laneId?: number) => Promise<Record<string, unknown>[]>;
    prepareDispatchManifest: (hubId: number, laneId: number) => Promise<{
        hub_id: number;
        lane_id: number;
        lane_code: string;
        carrier_code: string;
        total_shipments: number;
        total_weight: number;
        shipment_ids: number[];
        ready: boolean;
    }>;
    createDispatchLane: (hubId: number, data: {
        lane_code: string;
        name: string;
        hall_id?: number;
        carrier_code?: string;
        destination_zone?: string;
        vehicle_no?: string;
        driver_id?: number;
        dock_door?: string;
    }) => Promise<HubDispatchLaneOut>;
    stageLane: (hubId: number, laneId: number, shipmentIds: number[]) => Promise<{
        lane_id: number;
        lane_code: string;
        staged_count: number;
        staged_bookings: string[];
    }>;
    confirmLaneDispatch: (hubId: number, laneId: number, dispatchNotes?: string) => Promise<HubDispatchOut>;
    listShifts: (hubId: number) => Promise<HubStaffShiftOut[]>;
    createShift: (hubId: number, data: {
        user_id: number;
        shift_date: string;
        shift_name: string;
        start_time: string;
        end_time: string;
        work_role?: string;
    }) => Promise<HubStaffShiftOut>;
    updateShiftAttendance: (hubId: number, shiftId: number, action: "check_in" | "check_out" | "absent") => Promise<HubStaffShiftOut>;
    listStaff: (hubId: number, params?: {
        role?: string;
        is_active?: boolean;
    }) => Promise<UserOut[]>;
    getStaffDetails: (hubId: number, userId: number) => Promise<UserOut>;
    updateStaffAssignment: (hubId: number, userId: number, data: HubStaffAssignmentUpdatePayload) => Promise<UserOut>;
    networkReports: (days?: number) => Promise<HubNetworkReportsOut>;
    hubReport: (hubId: number, days?: number) => Promise<HubReportMetricsOut>;
    hubReportSection: (hubId: number, section: "dashboard" | "operational" | "inventory" | "handover" | "dispatch" | "staff" | "performance", days?: number) => Promise<Record<string, unknown>>;
};
//# sourceMappingURL=hubs.d.ts.map