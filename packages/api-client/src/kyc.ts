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

