/**
 * Dispatch Manifest API client
 */
import { request, getApiBaseUrl } from './core';
import {
  ManifestShipmentsResponse,
  GenerateManifestPdfPayload,
  DispatchManifestPayload,
  DispatchManifestResponse,
} from './types';

export const manifestApi = {
  getShipments: (params?: {
    carrier_code?: string;
    status?: string;
    from_date?: string;
    to_date?: string;
    hub_id?: number;
    search?: string;
  }): Promise<ManifestShipmentsResponse> => {
    const q = new URLSearchParams();
    if (params?.carrier_code && params.carrier_code !== 'ALL') q.append('carrier_code', params.carrier_code);
    if (params?.status && params.status !== 'ALL') q.append('status', params.status);
    if (params?.from_date) q.append('from_date', params.from_date);
    if (params?.to_date) q.append('to_date', params.to_date);
    if (params?.hub_id) q.append('hub_id', String(params.hub_id));
    if (params?.search?.trim()) q.append('search', params.search.trim());
    return request<ManifestShipmentsResponse>(`/api/manifest/shipments?${q.toString()}`);
  },

  generatePdf: async (payload: GenerateManifestPdfPayload): Promise<Blob> => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') || localStorage.getItem('token') : null;
    const baseUrl = getApiBaseUrl();
    const res = await fetch(`${baseUrl}/api/manifest/pdf`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to generate manifest PDF');
    }
    return res.blob();
  },

  dispatch: (payload: DispatchManifestPayload): Promise<DispatchManifestResponse> => {
    return request<DispatchManifestResponse>('/api/manifest/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
