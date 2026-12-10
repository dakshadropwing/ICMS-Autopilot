export type BusinessKycStatus = 'not_started' | 'incomplete' | 'in_review' | 'action_needed' | 'verified';
export interface BusinessKycDocument {
    id: number;
    doc_type: string;
    label: string;
    status: 'pending' | 'approved' | 'rejected';
    rejection_reason: string | null;
    file_name: string | null;
    mime_type: string | null;
    size_bytes: number | null;
    uploaded_at: string | null;
    reviewed_at: string | null;
    uploaded_by: string | null;
    reviewed_by: string | null;
}
export interface BusinessKycItem {
    doc_type: string;
    label: string;
    required: boolean;
    description: string;
    document: BusinessKycDocument | null;
    /** Earlier attempts for this item (platform side only). */
    history?: BusinessKycDocument[];
}
export interface BusinessKycSummary {
    status: BusinessKycStatus;
    required_total: number;
    required_approved: number;
    pending: number;
    rejected: number;
    last_submitted_at: string | null;
}
export interface BusinessKycChecklist extends BusinessKycSummary {
    items: BusinessKycItem[];
}
export declare const businessKycApi: {
    get: () => Promise<BusinessKycChecklist>;
    upload: (docType: string, file: File) => Promise<BusinessKycDocument>;
    /** Review a business KYC document (approve or reject with reason). */
    review: (docId: number, status: "approved" | "rejected", rejectionReason?: string) => Promise<BusinessKycDocument>;
    /** The document file as a Blob (the endpoint needs the session cookie, so it cannot be a plain link). */
    fetchFile: (docId: number) => Promise<Blob>;
};
//# sourceMappingURL=business-kyc.d.ts.map