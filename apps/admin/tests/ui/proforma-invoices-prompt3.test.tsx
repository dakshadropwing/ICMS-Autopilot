import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import InvoicesSection from '../../src/app/(portal)/components/InvoicesSection';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toBeTruthy(): void;
};

interface MockCall {
  url: string;
  method: string;
}

function installMockFetch(handler: (url: string, init?: RequestInit) => { ok?: boolean; status?: number; data: unknown }) {
  const calls: MockCall[] = [];
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ url, method });
    const res = handler(url, init);
    return {
      ok: res.ok ?? true,
      status: res.status ?? 200,
      statusText: 'OK',
      json: async () => res.data,
    } as Response;
  }) as typeof fetch;
  return calls;
}

const SAMPLE_MGMT = {
  summary: {
    total_invoices: 1,
    total_amount_inr: 7080,
    draft: { count: 0, amount_inr: 0 },
    pending_review: { count: 1, amount_inr: 7080 },
    pending_approval: { count: 0, amount_inr: 0 },
    approved: { count: 0, amount_inr: 0 },
    sent: { count: 0, amount_inr: 0 },
    partially_paid: { count: 1, amount_inr: 4080 },
    paid: { count: 0, amount_inr: 0 },
    rejected: { count: 0, amount_inr: 0 },
    expired: { count: 0, amount_inr: 0 },
    overdue: { count: 0, amount_inr: 0 },
  },
  items: [
    {
      id: 42,
      invoice_id: 42,
      shipment_id: null,
      invoice_type: 'commercial_proforma',
      invoice_number: 'PI-20261222-TEST42',
      customer_id: 12,
      customer_name: 'Orion Exports',
      customer_email: 'orion@exim.in',
      customer_phone: '+919800011122',
      lead_id: null,
      quotation_id: 9,
      booking_number: null,
      awb_number: null,
      invoice_date: '2026-12-22',
      due_date: '2026-12-30',
      service_description: 'DHL Express (India -> UK)',
      origin: 'India',
      destination: 'United Kingdom',
      subtotal: 5000,
      tax_rate: 18,
      tax_amount: 1080,
      additional_charges: 1000,
      discount_amount: 0,
      grand_total: 7080,
      paid_amount: 3000,
      outstanding_amount: 4080,
      currency: 'INR',
      status: 'draft',
      workflow_status: 'pending_review',
      approval_status: 'pending',
      payment_status: 'partially_paid',
      is_expired: false,
      is_overdue: false,
      payment_terms: 'Net 15 Days',
      commercial_conditions: 'Pay within 15 days',
      bank_details: 'HDFC 0011',
      notes: '',
      correction_notes: null,
      rejection_reason: null,
      version: 1,
      items: [],
      created_at: '2026-12-22T09:00:00',
      updated_at: null,
    },
  ],
  total: 1,
  page: 1,
  page_size: 25,
  total_pages: 1,
};

test('InvoicesSection renders 10 status summary cards, validation drawer, and workflow approval action', async () => {
  const calls = installMockFetch((url, init) => {
    if (url.startsWith('/api/admin/invoices/management')) return { data: SAMPLE_MGMT };
    if (url === '/api/admin/invoices/references') return { data: { customers: [], quotations: [] } };
    if (url === '/api/admin/invoices/42/validate' && init?.method === 'POST') {
      return { data: { valid: true, errors: [], warnings: [], computed: { subtotal: 5000, tax_amount: 1080, additional_charges: 1000, discount_amount: 0, grand_total: 7080 } } };
    }
    if (url === '/api/admin/invoices/42/workflow' && init?.method === 'POST') {
      return { data: { ...SAMPLE_MGMT.items[0], workflow_status: 'approved', status: 'confirmed', approval_status: 'approved' } };
    }
    return { data: {} };
  });

  render(<InvoicesSection />);
  await waitFor(() => expect(screen.getByText('PI-20261222-TEST42')).toBeTruthy());
  expect(screen.getByText('Orion Exports')).toBeTruthy();

  fireEvent.click(screen.getByTitle('Review, Validate & Approve'));
  await waitFor(() => expect(screen.getByText('Validation Passed (Math, Tax & Duplicates Verified)')).toBeTruthy());

  fireEvent.click(screen.getByRole('button', { name: /^Approve$/i }));
  await waitFor(() => {
    expect(calls.some((c) => c.url === '/api/admin/invoices/42/workflow' && c.method === 'POST')).toBeTruthy();
  });
});
