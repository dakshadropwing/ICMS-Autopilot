/** Business verification (KYC) — an agency's administrators submit documents about the business. */
import { request, withCookieAuth, getApiBaseUrl, getTenantId } from './core';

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

export const businessKycApi = {
  get: () => request<BusinessKycChecklist>('/api/business-kyc'),

  upload: (docType: string, file: File) => {
    const form = new FormData();
    form.append('file', file, file.name);
    return request<BusinessKycDocument>(`/api/business-kyc/${docType}`, { method: 'POST', body: form });
  },

  /** Review a business KYC document (approve or reject with reason). */
  review: (docId: number, status: 'approved' | 'rejected', rejectionReason?: string) =>
    request<BusinessKycDocument>(`/api/business-kyc/${docId}/review`, {
      method: 'POST',
      body: JSON.stringify({ status, rejection_reason: rejectionReason }),
    }),

  /** The document file as a Blob (the endpoint needs the session cookie, so it cannot be a plain link). */
  fetchFile: async (docId: number): Promise<Blob> => {
    const headers: Record<string, string> = {};
    const tenantId = getTenantId();
    if (tenantId) headers['X-Tenant-ID'] = tenantId;
    const res = await fetch(`${getApiBaseUrl()}/api/business-kyc/${docId}/file`, await withCookieAuth({ method: 'GET', headers }));
    if (!res.ok) {
      let detail = 'The document could not be opened.';
      try { detail = (await res.json()).detail || detail; } catch { /* keep default */ }
      throw new Error(detail);
    }
    return res.blob();
  },
};
