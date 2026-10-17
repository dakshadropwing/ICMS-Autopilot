export interface ClaimItem {
    id: number;
    tenant_id: number;
    claim_number: string;
    shipment_id: number;
    customer_id: number;
    claim_type: 'DAMAGED' | 'LOST' | 'DELAYED' | 'PILFERED' | 'WRONG_DELIVERY';
    status: 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SETTLED';
    amount_claimed: number;
    amount_approved: number | null;
    currency: string;
    description: string;
    evidence_urls?: string[];
    insurer_reference?: string | null;
    resolution_notes?: string | null;
    settlement_type?: 'WALLET_REFUND' | 'DIRECT_BANK' | 'CREDIT_NOTE' | null;
    refund_wallet_tx_id?: number | null;
    adjudicated_by_id?: number | null;
    adjudicated_at?: string | null;
    created_at: string;
    updated_at: string;
    booking_number?: string | null;
    customer_name?: string | null;
    customer_email?: string | null;
    customer_phone?: string | null;
    adjudicator_name?: string | null;
}
export interface ClaimListSummary {
    total_claims: number;
    open_pending: number;
    approved_count: number;
    rejected_count: number;
    settled_amount: number;
    claims: ClaimItem[];
}
export interface ClaimCreatePayload {
    shipment_id: number;
    claim_type: string;
    amount_claimed: number;
    currency?: string;
    description: string;
    evidence_urls?: string[];
}
export interface ClaimAdjudicatePayload {
    status: 'APPROVED' | 'REJECTED' | 'UNDER_REVIEW' | 'SETTLED';
    amount_approved?: number;
    resolution_notes?: string;
    insurer_reference?: string;
    settlement_type?: 'WALLET_REFUND' | 'DIRECT_BANK' | 'CREDIT_NOTE';
}
export declare const claimsApi: {
    fileClaim: (payload: ClaimCreatePayload) => Promise<ClaimItem>;
    getMyClaims: () => Promise<ClaimItem[]>;
    getClaimById: (id: number) => Promise<ClaimItem>;
    getAdminClaims: (params?: {
        status?: string;
        claim_type?: string;
        search?: string;
        skip?: number;
        limit?: number;
    }) => Promise<ClaimListSummary>;
    getAdminClaimDetail: (id: number) => Promise<ClaimItem>;
    adjudicate: (id: number, payload: ClaimAdjudicatePayload) => Promise<ClaimItem>;
};
//# sourceMappingURL=claims.d.ts.map