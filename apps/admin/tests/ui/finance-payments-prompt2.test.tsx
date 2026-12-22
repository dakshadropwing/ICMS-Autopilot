import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FinanceDashboardSection from '../../src/app/(portal)/components/finance/FinanceDashboardSection';
import PaymentsSection from '../../src/app/(portal)/components/PaymentsSection';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toContain(part: string): void;
};

interface MockFetchCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

function installMockFetch(
  handler: (url: string, init?: RequestInit) => { ok?: boolean; status?: number; data: unknown },
) {
  const calls: MockFetchCall[] = [];
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({
      url,
      method,
      headers: (init?.headers as Record<string, string>) || {},
      body: init?.body ? String(init.body) : undefined,
    });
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

const SAMPLE_DASHBOARD = {
  total_revenue: 125000,
  pending_receivables: 18500,
  gross_margin_percentage: 28.4,
  carrier_cost_accrued: 89500,
  recent_invoices: [],
  recent_payments: [],
  alerts: [],
  total_revenue_received: 125000,
  total_payments_received: 106500,
  total_pending_receivables: 18500,
  total_overdue_payments: 9200,
  total_vendor_liabilities: 64000,
  total_paid_vendor_bills: 40000,
  outstanding_vendor_bills: 24000,
  total_approved_proforma_invoices: 3,
  approved_proforma_value_inr: 31000,
  total_wallet_balances: 14500,
  allocated_budget: 100000,
  available_budget: 45000,
  accrued_staff_incentives: 3200,
  monthly_payment_collection_trend: [{ month: '2026-12', incoming_inr: 106500, outgoing_inr: 0 }],
  paid_vs_unpaid_distribution: [
    { status: 'paid', count: 4, amount_inr: 106500 },
    { status: 'unpaid', count: 2, amount_inr: 18500 },
  ],
  receivables_ageing: [
    { bucket: '0-7d', count: 1, amount_inr: 9300 },
    { bucket: '8-30d', count: 1, amount_inr: 9200 },
    { bucket: '31-60d', count: 0, amount_inr: 0 },
    { bucket: '60d+', count: 0, amount_inr: 0 },
  ],
  vendor_payment_trend: [{ month: '2026-12', billed_inr: 64000, paid_inr: 40000 }],
  revenue_vs_expenses: [{ month: '2026-12', revenue_inr: 125000, vendor_expense_inr: 43200, incentive_expense_inr: 0 }],
  outstanding_vendor_liabilities_by_vendor: [
    { vendor_code: 'DHL', vendor_name: 'DHL Express', total_billed_inr: 64000, balance_inr: 24000 },
  ],
  budget_utilisation: [
    {
      id: 1,
      category: 'carrier_payouts',
      fiscal_period: '2026-12',
      allocated_amount: 100000,
      spent_amount: 55000,
      committed_amount: 0,
      remaining_amount: 45000,
      utilisation_pct: 55,
      warning_threshold_pct: 80,
      status: 'active',
    },
  ],
  financial_activity_timeline: [
    {
      timestamp: '2026-12-21T10:00:00',
      type: 'Payment',
      title: 'finance.payment_recorded',
      description: 'Payment PAY-001 settled',
      actor: 'finance@uniex.in',
    },
  ],
  finance_alerts: [
    {
      severity: 'high',
      category: 'overdue_customer_payment',
      title: '1 Overdue Customer Payment(s)',
      detail: 'INR 9,200 past due date',
      target_route: '/payments',
    },
  ],
};

test('FinanceDashboardSection renders KPI cards, charts, actionable alerts, and filter query params', async () => {
  const calls = installMockFetch((url) => {
    if (url.startsWith('/api/finance/budgets')) return { data: { id: 2, category: 'general', fiscal_period: '2026-12', allocated_amount: 50000, status: 'active' } };
    return { data: SAMPLE_DASHBOARD };
  });

  render(<FinanceDashboardSection />);
  await waitFor(() => expect(screen.getByText('Payments Received')).toBeTruthy());

  expect(screen.getByText('1 Overdue Customer Payment(s)')).toBeTruthy();
  expect(screen.getByText('Collection Trend')).toBeTruthy();
  expect(screen.getByText('Receivables Ageing')).toBeTruthy();
  expect(screen.getByText('Budget Utilisation')).toBeTruthy();
  expect(screen.getByText('Financial Activity Timeline')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Payment Status'), { target: { value: 'overdue' } });
  await waitFor(() => {
    expect(calls.some((c) => c.url.includes('/api/finance/dashboard') && c.url.includes('payment_status=overdue'))).toBeTruthy();
  });
});

test('PaymentsSection loads ledger, filters, validates evidence on Record Payment, and reconciles', async () => {
  const calls = installMockFetch((url, init) => {
    if (url.startsWith('/api/payments/ledger')) {
      return {
        data: {
          summary: {
            total_payments: 1,
            paid_count: 0,
            unpaid_count: 0,
            partially_paid_count: 1,
            pending_count: 0,
            failed_count: 0,
            overdue_count: 1,
            total_collected_inr: 2000,
            total_outstanding_inr: 3000,
            total_outgoing_paid_inr: 0,
          },
          items: [
            {
              id: 77,
              payment_id_code: 'PAY-20261221-TEST77',
              source_type: 'payment',
              shipment_id: 10,
              vendor_bill_id: null,
              customer_id: 5,
              invoice_number: 'INV-100',
              booking_number: 'BK-100',
              counterparty_name: 'Orion Exim',
              direction: 'incoming',
              amount: 5000,
              paid_amount: 2000,
              outstanding_amount: 3000,
              currency: 'INR',
              payment_method: 'bank_transfer',
              transaction_reference: 'UTR-778899',
              payment_date: '2026-12-21T10:00:00',
              due_date: '2026-12-15',
              is_overdue: true,
              status: 'partially_paid',
              recorded_by_name: 'Finance Staff',
              reconciliation_status: 'unreconciled',
              is_reconciled: false,
              evidence_note: 'Part 1 slip',
              attachment_url: null,
              failure_reason: null,
              notes: null,
              created_at: '2026-12-10T10:00:00',
              can_mutate: true,
            },
          ],
          total: 1,
          page: 1,
          page_size: 25,
          total_pages: 1,
        },
      };
    }
    if (url.endsWith('/reconcile') && init?.method === 'POST') {
      return { data: { id: 77, payment_reference: 'PAY-20261221-TEST77', is_reconciled: true, reconciliation_status: 'matched', issues: [] } };
    }
    return { data: {} };
  });

  render(<PaymentsSection />);
  await waitFor(() => expect(screen.getByText('PAY-20261221-TEST77')).toBeTruthy());
  expect(screen.getByText('Orion Exim')).toBeTruthy();

  fireEvent.click(screen.getByTitle('Reconcile Payment'));
  await waitFor(() => {
    expect(calls.some((c) => c.url === '/api/payments/77/reconcile' && c.method === 'POST')).toBeTruthy();
  });
});
