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
export interface KycOverviewMetrics {
    total_submissions: number;
    pending_verification: number;
    under_review: number;
    additional_info_required: number;
    approved: number;
    rejected: number;
    incomplete_submissions: number;
    expired_documents: number;
    expiring_soon_documents: number;
    requiring_manual_review: number;
}
export interface KycSubmissionSummary {
    id: number;
    tenant_id: number;
    kyc_code: string;
    entity_type: 'staff' | 'customer' | 'vendor' | 'carrier' | 'business' | string;
    entity_id: number | null;
    applicant_name: string;
    applicant_email: string | null;
    applicant_phone: string | null;
    applicant_code: string | null;
    status: string;
    document_categories: string[];
    document_count: number;
    total_history_count: number;
    missing_required_docs: string[];
    is_incomplete: boolean;
    assigned_reviewer_id: number | null;
    assigned_reviewer_name: string | null;
    submitted_at: string | null;
    reviewed_at: string | null;
    approved_at: string | null;
    rejected_at: string | null;
    earliest_expiry_at: string | null;
    has_expired_doc: boolean;
    has_expiring_soon_doc: boolean;
    requires_manual_review: boolean;
    manual_review_reason: string | null;
    rejection_reason: string | null;
    resubmission_count: number;
    created_at: string | null;
    updated_at: string | null;
}
export interface KycSubmissionDocument {
    id: number;
    submission_id: number | null;
    user_id: number;
    entity_type: string;
    entity_id: number;
    doc_category: string;
    doc_type: string;
    doc_number_masked: string | null;
    issuing_authority: string | null;
    issue_date: string | null;
    expires_at: string | null;
    is_expired: boolean;
    days_to_expiry: number | null;
    file_url: string;
    file_name: string | null;
    mime_type: string | null;
    size_bytes: number | null;
    status: string;
    is_valid: boolean | null;
    is_superseded: boolean;
    rejection_reason: string | null;
    reviewer_notes: string | null;
    reviewed_by_id: number | null;
    reviewed_at: string | null;
    created_at: string | null;
}
export interface KycSubmissionDetail {
    submission: KycSubmissionSummary;
    reviewer_notes: string | null;
    documents: KycSubmissionDocument[];
    historical_documents: KycSubmissionDocument[];
    audit_history: Array<{
        id: number;
        action: string;
        actor_email: string | null;
        actor_role: string | null;
        reason: string | null;
        old_value: string | null;
        new_value: string | null;
        created_at: string | null;
    }>;
}
export interface KycAgentQueryResponse {
    intent: string;
    reply: string;
    requires_human_review: boolean;
    data: Record<string, any>;
}
export declare const kycAdminApi: {
    getOverview: () => Promise<KycOverviewMetrics>;
    listSubmissions: (params?: {
        q?: string;
        entity_type?: string;
        doc_category?: string;
        status?: string;
        manual_review_only?: boolean;
        incomplete_only?: boolean;
        expiring_only?: boolean;
        sort_by?: string;
        sort_order?: "asc" | "desc";
        skip?: number;
        limit?: number;
    }) => Promise<{
        items: KycSubmissionSummary[];
        total: number;
        skip: number;
        limit: number;
    }>;
    exportCsvUrl: (params?: {
        entity_type?: string;
        status?: string;
    }) => string;
    uploadSubmissionDoc: (formData: FormData) => Promise<KycSubmissionDetail>;
    getSubmission: (submissionId: number) => Promise<KycSubmissionDetail>;
    assignReviewer: (submissionId: number, reviewer_id: number, notes?: string) => Promise<KycSubmissionDetail>;
    verifyDocument: (docId: number, is_valid: boolean, reviewer_notes?: string) => Promise<KycSubmissionDocument>;
    transitionLifecycle: (submissionId: number, status: "under_review" | "additional_info_required" | "approved" | "rejected" | "expired", reason?: string, reviewer_notes?: string) => Promise<KycSubmissionDetail>;
    runAutomationScan: () => Promise<{
        scanned_submissions: number;
        marked_expired: number;
        expiring_soon_count: number;
        notifications_sent: number;
    }>;
    queryAgent: (message: string, submission_id?: number) => Promise<KycAgentQueryResponse>;
};
//# sourceMappingURL=kyc.d.ts.map