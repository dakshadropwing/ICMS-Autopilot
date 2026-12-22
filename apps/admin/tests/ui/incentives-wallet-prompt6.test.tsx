import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import IncentivesMasterSection from '../../src/app/(portal)/components/IncentivesMasterSection';
import WalletMasterSection from '../../src/app/(portal)/components/WalletMasterSection';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBeTruthy(): void;
};

function installMockFetch(handler: (url: string, init?: RequestInit) => { ok?: boolean; status?: number; data: unknown }) {
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const res = handler(url, init);
    return {
      ok: res.ok ?? true,
      status: res.status ?? 200,
      statusText: 'OK',
      json: async () => res.data,
    } as Response;
  }) as typeof fetch;
}

test('IncentivesMasterSection renders overview, calculation engine, policies, and read-only Incentives Agent', async () => {
  installMockFetch((url) => {
    if (url.includes('/api/incentives/admin/summary')) {
      return {
        data: {
          total_accrued: 600,
          total_approved: 150,
          total_pending: 450,
          total_paid: 300,
          total_amount: 900,
          pickup_bonus_total: 400,
          delivery_bonus_total: 500,
          total_pickups: 4,
          total_deliveries: 4,
          total_incentives_count: 2,
          items: [
            {
              id: 11,
              user_id: 2,
              staff_code: 'E-102',
              staff_name: 'Ravi Kumar',
              role: 'pickup_executive',
              booking_number: 'BK-100',
              event_type: 'pickup_completed',
              amount: 60,
              status: 'accrued',
              created_at: '2026-12-22T00:00:00Z',
            },
          ],
        },
      };
    }
    if (url.includes('/api/incentives/admin/calculate')) {
      return {
        data: {
          dry_run: true,
          period_month: '2026-12',
          policy: { name: 'Standard', version: 2 },
          records_created: 0,
          employees: [
            {
              user_id: 2,
              staff_code: 'E-102',
              employee_name: 'Ravi Kumar',
              role: 'pickup_executive',
              total_pickups: 3,
              successful_pickups: 3,
              total_deliveries: 2,
              successful_deliveries: 2,
              failed_pickups: 0,
              failed_deliveries: 0,
              rto_cases: 0,
              pickup_bonus: 180,
              delivery_bonus: 180,
              additional_performance_bonus: 50,
              calculated_total: 410,
              paid_incentive: 0,
              outstanding_incentive: 410,
            },
          ],
        },
      };
    }
    if (url.includes('/api/incentives/admin/agent/query')) {
      return {
        data: {
          intent: 'explain_employee_incentive',
          reply: 'E-102 (Ravi Kumar): 3 pickups + 2 deliveries.',
          data: {},
        },
      };
    }
    return { data: [] };
  });

  const view = render(<IncentivesMasterSection initialTab="team" />);
  await waitFor(() => expect(view.getByText('Ravi Kumar')).toBeTruthy());

  fireEvent.click(view.getByRole('button', { name: /Calculate & Metrics/i }));
  fireEvent.click(view.getByRole('button', { name: /Preview Calculation/i }));
  await waitFor(() => expect(view.getByText('E-102')).toBeTruthy());

  fireEvent.click(view.getByRole('button', { name: /Incentives Agent/i }));
  fireEvent.click(view.getByText(/Calculate this month's pickup bonuses/i));
  await waitFor(() => expect(view.getByText(/E-102 \(Ravi Kumar\)/)).toBeTruthy());
});

test('WalletMasterSection supports wallet lookup + Budget Management & Alerts workspace', async () => {
  installMockFetch((url) => {
    if (url.includes('/api/wallet/admin/lookup')) {
      return {
        data: {
          wallet_id: 5,
          wallet_code: 'W-5',
          wallet_type: 'staff',
          user_id: 2,
          full_name: 'Ravi Kumar',
          email: 'ravi@uniex.in',
          role: 'pickup_executive',
          balance: 1500,
          reserved_balance: 200,
          available_balance: 1300,
          currency: 'INR',
          is_active: true,
          last_transaction_date: '2026-12-22T00:00:00Z',
          transactions: [],
        },
      };
    }
    if (url.includes('/api/wallet/admin/budgets/alerts')) {
      return {
        data: [
          { id: 1, budget_id: 1, alert_type: 'nearing_limit', severity: 'medium', title: 'Budget Nearing Limit (85%): Field Ops', message: 'Threshold reached' },
        ],
      };
    }
    if (url.includes('/api/wallet/admin/budgets/requests')) {
      return { data: [] };
    }
    if (url.includes('/api/wallet/admin/budgets/scan')) {
      return { data: { alerts_created: 1, scanned_at: '2026-12-22T00:00:00Z' } };
    }
    if (url.includes('/api/wallet/admin/budgets')) {
      return {
        data: [
          {
            id: 1,
            budget_name: 'Field Bonuses Q4',
            category: 'incentives',
            department: 'Field Ops',
            fiscal_period: '2026-12',
            currency: 'INR',
            allocated_amount: 10000,
            utilised_amount: 8500,
            remaining_amount: 1500,
            utilisation_pct: 85,
            status: 'active',
          },
        ],
      };
    }
    return { data: [] };
  });

  const view = render(<WalletMasterSection initialTab="lookup" />);
  fireEvent.change(view.getByLabelText(/User ID, email or phone/i), { target: { value: 'W-5' } });
  fireEvent.click(view.getByRole('button', { name: /^Lookup$/i }));
  await waitFor(() => expect(view.getAllByText('Ravi Kumar').length).toBeTruthy());
  expect(view.getByText(/Available Balance/i)).toBeTruthy();

  fireEvent.click(view.getByRole('button', { name: /Budget Management & Alerts/i }));
  await waitFor(() => expect(view.getByText('Field Bonuses Q4')).toBeTruthy());
  fireEvent.click(view.getByRole('button', { name: /Scan Controls/i }));
  await waitFor(() => expect(view.getByText(/Budget controls scan complete/i)).toBeTruthy());
});
