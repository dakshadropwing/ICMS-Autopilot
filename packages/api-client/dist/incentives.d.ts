/**
 * Staff incentive management APIs
 */
import type { StaffIncentiveSummary } from './types';
export declare const incentivesApi: {
    getMyIncentives: () => Promise<StaffIncentiveSummary>;
    getAdminSummary: (staffId?: number) => Promise<StaffIncentiveSummary>;
    settleIncentive: (id: number) => Promise<{
        success: boolean;
        id: number;
        status: string;
    }>;
};
//# sourceMappingURL=incentives.d.ts.map