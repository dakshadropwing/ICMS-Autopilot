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
    autoValidate: (docId: number) => Promise<KYCValidationResult>;
    autoApprove: (docId: number) => Promise<{
        success: boolean;
        document: KYCDoc;
        validation: KYCValidationResult;
    }>;
    batchAutoValidate: () => Promise<{
        total_scanned: number;
        auto_approvable_count: number;
        results: KYCValidationResult[];
    }>;
};
export interface KYCValidationResult {
    doc_id: number;
    doc_type: string;
    user_id: number;
    confidence_score: number;
    risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
    recommendation: 'AUTO_APPROVE' | 'MANUAL_INSPECTION_REQUIRED' | 'REJECT';
    reasons: string[];
    is_auto_approvable: boolean;
}
//# sourceMappingURL=kyc.d.ts.map