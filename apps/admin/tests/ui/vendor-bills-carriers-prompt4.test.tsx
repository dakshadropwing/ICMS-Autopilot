import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CarrierOnboardingWorkspace from '../../src/app/(portal)/components/CarrierOnboardingWorkspace';
import VendorBillsPage from '../../src/app/(portal)/vendor-bills/page';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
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

test('VendorBillsPage renders workflow stage strip and Verify/Workflow verification modal', async () => {
  const calls = installMockFetch((url, init) => {
    if (url === '/api/vendor-bills/summary') {
      return {
        data: {
          total_bills: 1,
          total_billed_amount: 4720,
          total_paid_amount: 0,
          total_outstanding_due: 4720,
          total_overdue_amount: 0,
          unpaid_count: 1,
          partially_paid_count: 0,
          paid_count: 0,
          overdue_count: 0,
          draft_count: 1,
          pending_review_count: 0,
          pending_approval_count: 0,
          approved_count: 0,
          scheduled_payment_count: 0,
          rejected_count: 0,
          vendor_breakdown: [],
        },
      };
    }
    if (url.startsWith('/api/vendor-bills') && !url.includes('/verify') && !url.includes('/audit-history') && !url.includes('/workflow')) {
      return {
        data: {
          items: [
            {
              id: 51,
              tenant_id: 1,
              vendor_code: 'FEDEX',
              vendor_name: 'FedEx Express',
              bill_number: 'FDX-51',
              bill_date: '2026-12-22',
              due_date: '2026-12-30',
              currency: 'INR',
              subtotal: 4000,
              tax_amount: 720,
              other_charges: 0,
              total_amount: 4720,
              paid_amount: 0,
              balance_amount: 4720,
              payment_status: 'unpaid',
              workflow_status: 'pending_review',
              approval_status: 'pending',
              awb_count: 2,
              created_at: '2026-12-22T09:00:00',
              updated_at: '2026-12-22T09:00:00',
              payments: [],
            },
          ],
          total: 1,
          page: 1,
          page_size: 25,
          pages: 1,
        },
      };
    }
    if (url === '/api/vendor-bills/51/verify' && init?.method === 'POST') {
      return { data: { valid: true, verification_status: 'verified', flags: [], warnings: [] } };
    }
    if (url === '/api/vendor-bills/51/audit-history') {
      return { data: { items: [] } };
    }
    if (url === '/api/vendor-bills/51/workflow' && init?.method === 'POST') {
      return { data: { id: 51, bill_number: 'FDX-51', vendor_name: 'FedEx Express', workflow_status: 'approved' } };
    }
    return { data: [] };
  });

  render(<VendorBillsPage />);
  await waitFor(() => expect(screen.getByText('FDX-51')).toBeTruthy());
  expect(screen.getByText('Draft Bills')).toBeTruthy();

  fireEvent.click(screen.getByTitle('Verify, Approve & Schedule Bill'));
  await waitFor(() => expect(screen.getByText('Verification Status: VERIFIED')).toBeTruthy());

  fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
  await waitFor(() => {
    expect(calls.some((c) => c.url === '/api/vendor-bills/51/workflow' && c.method === 'POST')).toBeTruthy();
  });
});

test('CarrierOnboardingWorkspace renders masked banking state and advances onboarding pipeline', async () => {
  const carrierObj = {
    id: 9,
    tenant_id: 1,
    partner_id: null,
    code: 'BLU',
    name: 'BlueAir Cargo',
    carrier_type: 'freight',
    contact_person: 'Ravi',
    phone: '+919900011223',
    email: 'ops@blueair.in',
    registered_address: 'Mumbai',
    operating_regions: ['India', 'UAE'],
    services_provided: ['Air Freight'],
    transport_modes: ['Air'],
    tax_id: '****1Z5',
    registration_number: null,
    bank_account_name: null,
    bank_account_number: '****9012',
    bank_ifsc_swift: '****234',
    bank_name: 'HDFC',
    sensitive_masked: true,
    contract_ref: 'CNT-BLU',
    contract_start_date: null,
    contract_end_date: null,
    default_payment_terms: 'Net 15 Days',
    documents: [],
    checklist: { registered: true, info_validated: false, duplicate_checked: false, docs_collected: false, docs_reviewed: false, approved: false, active: false },
    pending_requirements: ['info_validated', 'duplicate_checked', 'docs_collected', 'docs_reviewed', 'approved', 'active'],
    onboarding_status: 'registered',
    status: 'pending',
    is_active: false,
  };

  const calls = installMockFetch((url, init) => {
    if (url.startsWith('/api/vendor-bills/carriers/9/onboarding') && init?.method === 'POST') {
      return { data: { ...carrierObj, onboarding_status: 'info_validated', checklist: { ...carrierObj.checklist, info_validated: true } } };
    }
    if (url.startsWith('/api/vendor-bills/carriers/9')) {
      return {
        data: {
          carrier: carrierObj,
          rate_sheet: { partner_code: 'BLU', zone_count: 0, slab_count: 0 },
          financial_summary: { total_bills: 0, total_billed_inr: 0, total_paid_inr: 0, total_outstanding_inr: 0 },
          vendor_bills: [],
          payment_history: [],
          audit_logs: [],
        },
      };
    }
    if (url.startsWith('/api/vendor-bills/carriers')) return { data: [carrierObj] };
    if (url.startsWith('/api/vendor-bills/automation/alerts')) return { data: [] };
    return { data: {} };
  });

  render(<CarrierOnboardingWorkspace mode="carriers" />);
  await waitFor(() => expect(screen.getByText('BlueAir Cargo')).toBeTruthy());
  expect(screen.getByText(/Bank: \*\*\*\*9012/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Profile & Onboard/i }));
  await waitFor(() => expect(screen.getByText(/1\. Validate Info/)).toBeTruthy());

  fireEvent.click(screen.getByRole('button', { name: /1\. Validate Info/i }));
  await waitFor(() => {
    expect(calls.some((c) => c.url === '/api/vendor-bills/carriers/9/onboarding' && c.method === 'POST')).toBeTruthy();
  });
});
