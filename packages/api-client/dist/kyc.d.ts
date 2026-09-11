/**
 * KYC (Know Your Customer) document management APIs
 */
import type { KYCDoc } from './types';
export declare const kycApi: {
    upload: (input: {
        doc_type: string;
        file?: File | null;
        file_url?: string;
        file_name?: string;
    } | FormData) => Promise<KYCDoc>;
    list: () => Promise<KYCDoc[]>;
    status: () => Promise<{
        all_approved: boolean;
        documents: KYCDoc[];
    }>;
    adminPending: () => Promise<KYCDoc[]>;
    adminAll: (status?: string) => Promise<KYCDoc[]>;
    adminReview: (id: number, data: {
        status: string;
        rejection_reason?: string;
    }) => Promise<KYCDoc>;
    requestUpdate: (input: {
        doc_type: string;
        reason: string;
        file?: File | null;
        file_url?: string;
        file_name?: string;
    } | FormData) => Promise<import("./types").KYCUpdateRequest>;
    listUpdateRequests: () => Promise<import("./types").KYCUpdateRequest[]>;
    adminUpdateRequests: (status?: string) => Promise<import("./types").KYCUpdateRequest[]>;
    adminReviewUpdateRequest: (id: number, data: {
        status: string;
        rejection_reason?: string;
    }) => Promise<import("./types").KYCUpdateRequest>;
};
//# sourceMappingURL=kyc.d.ts.map