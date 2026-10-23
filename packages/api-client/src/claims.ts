import { request } from './core';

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

export const claimsApi = {
  // Customer endpoints
  fileClaim: (payload: ClaimCreatePayload) =>
    request<ClaimItem>('/api/claims', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyClaims: () =>
    request<ClaimItem[]>('/api/claims/my-claims'),

  getClaimById: (id: number) =>
    request<ClaimItem>(`/api/claims/${id}`),

  // Admin endpoints
  getAdminClaims: (params?: {
    status?: string;
    claim_type?: string;
    search?: string;
    skip?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.claim_type) sp.set('claim_type', params.claim_type);
    if (params?.search) sp.set('search', params.search);
    if (params?.skip !== undefined) sp.set('skip', String(params.skip));
    if (params?.limit !== undefined) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return request<ClaimListSummary>(`/api/admin/claims${qs ? `?${qs}` : ''}`);
  },

  getAdminClaimDetail: (id: number) =>
    request<ClaimItem>(`/api/admin/claims/${id}`),

  adjudicate: (id: number, payload: ClaimAdjudicatePayload) =>
    request<ClaimItem>(`/api/admin/claims/${id}/adjudicate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
