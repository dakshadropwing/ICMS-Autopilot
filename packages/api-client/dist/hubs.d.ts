/**
 * Hub management APIs
 */
import type { HubOut, HubDetailOut, HubCreatePayload, HubUpdatePayload, HubStaffCreatePayload, UserOut } from './types';
export declare const hubsApi: {
    list: () => Promise<HubOut[]>;
    get: (id: number) => Promise<HubDetailOut>;
    assignableStaff: (id: number) => Promise<UserOut[]>;
    create: (data: HubCreatePayload) => Promise<HubOut>;
    update: (id: number, data: HubUpdatePayload) => Promise<HubOut>;
    remove: (id: number) => Promise<void>;
    assignStaff: (hubId: number, userId: number) => Promise<UserOut>;
    unassignStaff: (hubId: number, userId: number) => Promise<UserOut>;
    createStaff: (hubId: number, data: HubStaffCreatePayload) => Promise<UserOut>;
};
//# sourceMappingURL=hubs.d.ts.map