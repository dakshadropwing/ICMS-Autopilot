/**
 * KYC (Know Your Customer) document management APIs
 */

import { request } from './core';
import type { KYCDoc } from './types';

export const kycApi = {
  upload: async (
    input:
      | {
          doc_type: string;
          file?: File | null;
          file_url?: string;
          file_name?: string;
        }
      | FormData
  ) => {
    let formData: FormData;
    if (input instanceof FormData) {
      formData = input;
    } else {
      formData = new FormData();
      formData.append('doc_type', input.doc_type);
      if (input.file) {
        formData.append('file', input.file, input.file_name || input.file.name);
      } else if (input.file_url && input.file_url.startsWith('data:')) {
        const res = await fetch(input.file_url);
        const blob = await res.blob();
        formData.append(
          'file',
          blob,
          input.file_name || `${input.doc_type}_document`
        );
      } else {
        throw new Error('Please select a valid document file.');
      }
    }
    return request<KYCDoc>('/api/kyc/upload', {
      method: 'POST',
      body: formData,
    });
  },

  list: () => request<KYCDoc[]>('/api/kyc/'),

  status: () =>
    request<{ all_approved: boolean; documents: KYCDoc[] }>(
      '/api/kyc/status'
    ),

  adminPending: () => request<KYCDoc[]>('/api/kyc/admin/pending'),

  adminAll: (status?: string) =>
    request<KYCDoc[]>(
      `/api/kyc/admin/all${status ? `?status=${status}` : ''}`
    ),

  adminReview: (id: number, data: { status: string; rejection_reason?: string }) =>
    request<KYCDoc>(`/api/kyc/admin/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  requestUpdate: async (
    input:
      | {
          doc_type: string;
          reason: string;
          file?: File | null;
          file_url?: string;
          file_name?: string;
        }
      | FormData
  ) => {
    let formData: FormData;
    if (input instanceof FormData) {
      formData = input;
    } else {
      formData = new FormData();
      formData.append('doc_type', input.doc_type);
      formData.append('reason', input.reason);
      if (input.file) {
        formData.append('file', input.file, input.file_name || input.file.name);
      } else if (input.file_url && input.file_url.startsWith('data:')) {
        const res = await fetch(input.file_url);
        const blob = await res.blob();
        formData.append(
          'file',
          blob,
          input.file_name || `${input.doc_type}_update_document`
        );
      } else {
        throw new Error('Please select a valid document file.');
      }
    }
    return request<import('./types').KYCUpdateRequest>('/api/kyc/update-request', {
      method: 'POST',
      body: formData,
    });
  },

  listUpdateRequests: () =>
    request<import('./types').KYCUpdateRequest[]>('/api/kyc/update-requests'),

  adminUpdateRequests: (status?: string) =>
    request<import('./types').KYCUpdateRequest[]>(
      `/api/kyc/admin/update-requests${status ? `?status=${status}` : ''}`
    ),

  adminReviewUpdateRequest: (
    id: number,
    data: { status: string; rejection_reason?: string }
  ) =>
    request<import('./types').KYCUpdateRequest>(
      `/api/kyc/admin/update-requests/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    ),

  autoValidate: (docId: number) =>
    request<KYCValidationResult>(`/api/kyc/admin/${docId}/auto-validate`, {
      method: 'POST',
    }),

  autoApprove: (docId: number) =>
    request<{
      success: boolean;
      document: KYCDoc;
      validation: KYCValidationResult;
    }>(`/api/kyc/admin/${docId}/auto-approve`, {
      method: 'POST',
    }),

  batchAutoValidate: () =>
    request<{
      total_scanned: number;
      auto_approvable_count: number;
      results: KYCValidationResult[];
    }>('/api/kyc/admin/batch-auto-validate', {
      method: 'POST',
    }),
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

export const kycAdminApi = {
  getOverview: () => request<KycOverviewMetrics>('/api/kyc/admin/overview'),

  listSubmissions: (params?: {
    q?: string;
    entity_type?: string;
    doc_category?: string;
    status?: string;
    manual_review_only?: boolean;
    incomplete_only?: boolean;
    expiring_only?: boolean;
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
    skip?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
      });
    }
    const qs = q.toString();
    return request<{ items: KycSubmissionSummary[]; total: number; skip: number; limit: number }>(
      `/api/kyc/admin/submissions${qs ? `?${qs}` : ''}`
    );
  },

  exportCsvUrl: (params?: { entity_type?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.entity_type) q.set('entity_type', params.entity_type);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return `/api/kyc/admin/submissions/export${qs ? `?${qs}` : ''}`;
  },

  uploadSubmissionDoc: (formData: FormData) =>
    request<KycSubmissionDetail>('/api/kyc/admin/submissions/upload', {
      method: 'POST',
      body: formData,
    }),

  getSubmission: (submissionId: number) =>
    request<KycSubmissionDetail>(`/api/kyc/admin/submissions/${submissionId}`),

  assignReviewer: (submissionId: number, reviewer_id: number, notes?: string) =>
    request<KycSubmissionDetail>(`/api/kyc/admin/submissions/${submissionId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ reviewer_id, notes }),
    }),

  verifyDocument: (docId: number, is_valid: boolean, reviewer_notes?: string) =>
    request<KycSubmissionDocument>(`/api/kyc/admin/documents/${docId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ is_valid, reviewer_notes }),
    }),

  transitionLifecycle: (
    submissionId: number,
    status: 'under_review' | 'additional_info_required' | 'approved' | 'rejected' | 'expired',
    reason?: string,
    reviewer_notes?: string
  ) =>
    request<KycSubmissionDetail>(`/api/kyc/admin/submissions/${submissionId}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ status, reason, reviewer_notes }),
    }),

  runAutomationScan: () =>
    request<{
      scanned_submissions: number;
      marked_expired: number;
      expiring_soon_count: number;
      notifications_sent: number;
    }>('/api/kyc/admin/automation/scan', { method: 'POST', body: '{}' }),

  queryAgent: (message: string, submission_id?: number) =>
    request<KycAgentQueryResponse>('/api/kyc/admin/agent/query', {
      method: 'POST',
      body: JSON.stringify({ message, submission_id }),
    }),
};

