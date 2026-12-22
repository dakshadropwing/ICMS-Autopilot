/**
 * Staff incentive management APIs
 */
import type { StaffIncentiveSummary } from './types';
export declare const incentivesApi: {
    getMyIncentives: () => Promise<StaffIncentiveSummary>;
    getAdminSummary: (staffId?: number, periodMonth?: string) => Promise<StaffIncentiveSummary>;
    listPolicies: () => Promise<any[]>;
    createPolicy: (payload: Record<string, unknown>) => Promise<any>;
    calculatePeriod: (period_month: string | undefined, dry_run?: boolean) => Promise<any>;
    queryAgent: (message: string, period_month?: string) => Promise<{
        intent: string;
        reply: string;
        data: any;
    }>;
    transitionWorkflow: (id: number, action: string, reason?: string) => Promise<{
        success: boolean;
        id: number;
        status: string;
        payment_id?: number | null;
    }>;
    adjustIncentive: (id: number, deduction_amount: number, reason: string) => Promise<{
        success: boolean;
        id: number;
        deduction_amount: number;
    }>;
    settleIncentive: (id: number) => Promise<{
        success: boolean;
        id: number;
        status: string;
    }>;
};
//# sourceMappingURL=incentives.d.ts.map