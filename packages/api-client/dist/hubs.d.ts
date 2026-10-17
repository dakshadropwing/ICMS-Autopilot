/**
 * Hub management APIs
 */
import type { HubOut, HubDetailOut, HubStatsOut, HubCreatePayload, HubUpdatePayload, HubStaffCreatePayload, HubBulkStaffPayload, HubShipmentAssignPayload, HubBulkShipmentAssignPayload, HubMergePayload, HubHandoverPayload, HubDispatchPayload, HubDispatchOut, UserOut } from './types';
export declare const hubsApi: {
    list: () => Promise<HubOut[]>;
    get: (id: number) => Promise<HubDetailOut>;
    stats: (id: number) => Promise<HubStatsOut>;
    assignableStaff: (id: number) => Promise<UserOut[]>;
    assignableShipments: (id: number) => Promise<any[]>;
    create: (data: HubCreatePayload) => Promise<HubOut>;
    update: (id: number, data: HubUpdatePayload) => Promise<HubOut>;
    remove: (id: number) => Promise<void>;
    merge: (hubId: number, data: HubMergePayload) => Promise<HubOut>;
    assignStaff: (hubId: number, userId: number) => Promise<UserOut>;
    bulkAssignStaff: (hubId: number, data: HubBulkStaffPayload) => Promise<UserOut[]>;
    unassignStaff: (hubId: number, userId: number) => Promise<UserOut>;
    bulkUnassignStaff: (hubId: number, data: HubBulkStaffPayload) => Promise<UserOut[]>;
    createStaff: (hubId: number, data: HubStaffCreatePayload) => Promise<UserOut>;
    assignShipment: (hubId: number, data: HubShipmentAssignPayload) => Promise<any>;
    bulkAssignShipments: (hubId: number, data: HubBulkShipmentAssignPayload) => Promise<any[]>;
    unassignShipment: (hubId: number, shipmentId: number) => Promise<any>;
    inwardHandover: (hubId: number, data: HubHandoverPayload) => Promise<any>;
    dispatchShipments: (hubId: number, data: HubDispatchPayload) => Promise<HubDispatchOut>;
};
//# sourceMappingURL=hubs.d.ts.map