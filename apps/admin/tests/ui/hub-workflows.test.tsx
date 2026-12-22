import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import HubsPage from '../../src/app/(portal)/hubs/page';
import HubReportsPage from '../../src/app/(portal)/hub-reports/page';
import {
  HubCustodyAndCyclePanel,
  HubInterHubTransfersTab,
  HubOverviewTab,
  HubReportsTab,
  HubSettingsTab,
  HubHistoryTab,
} from '../../src/components/hub/HubExtendedTabs';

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
  body?: string;
}

function installMockFetch(
  handler: (
    url: string,
    init?: RequestInit,
  ) =>
    | Promise<{ ok?: boolean; status?: number; data: unknown }>
    | { ok?: boolean; status?: number; data: unknown },
) {
  const calls: MockFetchCall[] = [];
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ url, method, body: init?.body ? String(init.body) : undefined });
    const res = await handler(url, init);
    const ok = res.ok !== false;
    return {
      ok,
      status: res.status ?? (ok ? 200 : 400),
      statusText: ok ? 'OK' : 'Error',
      json: async () => res.data,
    } as Response;
  }) as typeof fetch;
  return calls;
}

const HUBS = [
  {
    id: 1,
    tenant_id: 1,
    name: 'Chennai Central',
    code: 'CHN-01',
    hub_type: 'mother_hub',
    manager_id: 5,
    manager_name: 'Vikram Ops',
    address: 'Guindy',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600032',
    phone: '+919876543210',
    serviceable_pincodes: '600032,600001',
    daily_capacity: 5000,
    operating_hours: '08:00 AM - 08:00 PM',
    is_active: true,
    staff_count: 6,
  },
  {
    id: 2,
    tenant_id: 1,
    name: 'Old Anna Nagar',
    code: 'CHN-02',
    hub_type: 'spoke',
    manager_id: 6,
    manager_name: 'Karthik Hub',
    address: 'Anna Nagar',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600040',
    phone: '+919876543211',
    serviceable_pincodes: '600040',
    daily_capacity: 1500,
    operating_hours: '08:00 AM - 08:00 PM',
    is_active: true,
    staff_count: 2,
  },
];

const NET_REPORT = {
  window_days: 7,
  total_hubs: 2,
  active_hubs: 2,
  total_inventory: 45,
  total_inbound: 120,
  total_outbound: 95,
  total_pending_handovers: 3,
  total_over_48h: 4,
  total_open_exceptions: 1,
  total_staff: 8,
  total_on_duty_staff: 6,
  total_daily_capacity: 6500,
  hubs: [
    {
      hub_id: 1,
      hub_name: 'Chennai Central',
      hub_code: 'CHN-01',
      hub_type: 'mother_hub',
      city: 'Chennai',
      state: 'Tamil Nadu',
      is_active: true,
      daily_capacity: 5000,
      window_days: 7,
      inbound_shipments: 100,
      inward_scans: 98,
      outbound_shipments: 80,
      manifests_dispatched: 10,
      inventory_count: 35,
      unscanned_attributed_count: 2,
      damaged_count: 1,
      missing_count: 0,
      aging_under_24h: 25,
      aging_24_to_48h: 6,
      aging_over_48h: 4,
      pending_incoming_handovers: 2,
      pending_outgoing_handovers: 1,
      discrepancy_handovers: 0,
      acknowledged_handovers: 8,
      total_lanes: 4,
      active_lanes: 3,
      dispatched_lanes: 1,
      capacity_utilization_pct: 12,
      staff_count: 6,
      active_staff_count: 6,
      on_duty_staff_count: 5,
      total_scans: 140,
      shifts_active: 2,
      shifts_completed: 5,
      open_exceptions_count: 1,
      exceptions_breakdown: { damaged: 1 },
      staff_productivity: [],
    },
  ],
};

test('HubsPage displays network telemetry strip, filters, Hub Creation preview/confirm receipt, and Merge Wizard result', async () => {
  cleanup();
  const calls = installMockFetch((url, init) => {
    if (url === '/api/hubs' && (!init?.method || init.method === 'GET')) {
      return { data: HUBS };
    }
    if (url.startsWith('/api/hubs/reports/network')) {
      return { data: NET_REPORT };
    }
    if (url === '/api/hubs/1' || url === '/api/hubs/2') {
      const id = Number(url.split('/').pop());
      return { data: { ...HUBS[id - 1], staff: [], shipments: [] } };
    }
    if (url === '/api/admin/users') {
      return {
        data: [{ id: 5, full_name: 'Vikram Ops', email: 'vikram@uniex.in', role: 'hub_manager', is_active: true }],
      };
    }
    if (url === '/api/hubs' && init?.method === 'POST') {
      return {
        data: {
          ...HUBS[0],
          id: 99,
          name: 'Coimbatore Hub',
          code: 'CBE-01',
          city: 'Coimbatore',
          daily_capacity: 2500,
        },
      };
    }
    if (url === '/api/hubs/2/merge/preview') {
      return {
        data: {
          source_hub_id: 2,
          source_hub_name: 'Old Anna Nagar',
          target_hub_id: 1,
          target_hub_name: 'Chennai Central',
          can_merge: true,
          blockers: [],
          warnings: ['2 open shipments will transfer'],
          staff_to_transfer: 2,
          open_shipments_to_transfer: 4,
          closed_shipments_preserved: 50,
          pending_pickups_count: 0,
          open_manifests_count: 0,
          pending_handovers_count: 0,
          unreconciled_cash_count: 0,
          pending_rider_apps_count: 0,
          merged_pincodes_count: 3,
          confirmation_token: 'tok_merge_123456',
        },
      };
    }
    if (url === '/api/hubs/2/merge') {
      return {
        data: {
          ...HUBS[1],
          is_active: false,
          merge_log_id: 41,
          staff_transferred: 2,
          shipments_transferred: 4,
          closed_shipments_preserved: 50,
          rider_apps_transferred: 1,
        },
      };
    }
    return { data: {} };
  });

  render(<HubsPage />);

  await waitFor(() => {
    expect(screen.getByTestId('hub-network-telemetry-strip')).toBeTruthy();
    expect(document.body.textContent).toContain('Chennai Central');
    expect(document.body.textContent).toContain('Old Anna Nagar');
  });

  // Type filter excludes spoke when mother_hub selected
  expect(screen.getByTestId('hub-card-1')).toBeTruthy();
  expect(screen.getByTestId('hub-card-2')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Filter by hub type'), { target: { value: 'mother_hub' } });
  expect(screen.getByTestId('hub-card-1')).toBeTruthy();
  expect(screen.queryByTestId('hub-card-2')).toBeFalsy();
  fireEvent.change(screen.getByLabelText('Filter by hub type'), { target: { value: 'all' } });

  // Open New Hub modal -> validate -> preview -> confirm -> receipt
  fireEvent.click(screen.getByRole('button', { name: /New Hub/i }));
  fireEvent.change(screen.getByPlaceholderText(/Chennai Central Distribution Center/i), {
    target: { value: 'Coimbatore Hub' },
  });
  fireEvent.change(screen.getByPlaceholderText('CHN-01'), { target: { value: 'CBE01' } });
  fireEvent.change(screen.getByPlaceholderText('9876543210'), { target: { value: '9840012345' } });
  fireEvent.change(screen.getByPlaceholderText('600032'), { target: { value: '641001' } });

  fireEvent.click(screen.getByRole('button', { name: /Preview & Validate Hub/i }));
  await waitFor(() => {
    expect(screen.getByTestId('hub-create-modal-preview')).toBeTruthy();
  });

  fireEvent.click(screen.getByRole('button', { name: /Confirm & Register Hub/i }));
  await waitFor(() => {
    expect(screen.getByTestId('hub-create-modal-receipt')).toBeTruthy();
    expect(document.body.textContent).toContain('ID #99');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  // Open Merge Hubs Wizard
  fireEvent.click(screen.getByRole('button', { name: /Merge Hubs/i }));
  const selects = screen.getAllByRole('combobox');
  const mergeSelects = selects.slice(-2);
  fireEvent.change(mergeSelects[0], { target: { value: '2' } });
  fireEvent.change(mergeSelects[1], { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: /Preview Merge Impact/i }));

  await waitFor(() => {
    expect(document.body.textContent).toContain('Impact Preview: Old Anna Nagar');
  });

  // Explicit confirmation checkbox required
  const confirmMergeBtn = screen.getByRole('button', { name: /Confirm Consolidation/i }) as HTMLButtonElement;
  expect(confirmMergeBtn.disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox'));
  expect(confirmMergeBtn.disabled).toBe(false);
  fireEvent.click(confirmMergeBtn);

  await waitFor(() => {
    expect(screen.getByTestId('hub-merge-result-card')).toBeTruthy();
    expect(document.body.textContent).toContain('Log #41');
  });

  expect(calls.some((c) => c.url === '/api/hubs/2/merge' && c.method === 'POST')).toBe(true);
});

test('HubExtendedTabs supports handover confirmation/discrepancy, reconciliation output, overview, reports, settings, and history', async () => {
  cleanup();
  installMockFetch((url, init) => {
    if (url.startsWith('/api/hubs/1/handovers?')) {
      return {
        data: [
          {
            id: 11,
            handover_no: 'HO-1011',
            handover_type: 'inter_hub',
            from_hub_id: 2,
            from_hub_name: 'Old Anna Nagar',
            to_hub_id: 1,
            to_hub_name: 'Chennai Central',
            status: 'arrived',
            total_shipments: 2,
            received_shipments: 0,
            items: [
              { id: 1, handover_id: 11, shipment_id: 50, awb_number: 'AWB50', status: 'in_transit' },
            ],
          },
        ],
      };
    }
    if (url === '/api/hubs/1/handovers/11/discrepancy' && init?.method === 'POST') {
      return { data: { id: 11, handover_no: 'HO-1011', status: 'discrepancy' } };
    }
    if (url === '/api/hubs/1/inventory') {
      return {
        data: {
          hub_id: 1,
          total_items: 1,
          damaged_count: 0,
          missing_count: 1,
          unscanned_attributed_count: 3,
          aging_summary: { under_24h: 1, '24_to_48h': 0, over_48h: 0 },
          items: [
            {
              id: 3,
              hub_id: 1,
              shipment_id: 50,
              booking_number: 'UNI-50',
              awb_number: 'AWB50',
              shipment_status: 'at_hub',
              chargeable_weight: 2,
              custody_state: 'in_stock',
              condition_status: 'good',
              arrived_at: '2026-12-15T10:00:00Z',
              last_scanned_at: '2026-12-15T10:00:00Z',
              age_hours: 2,
              age_bucket: 'under_24h',
            },
          ],
        },
      };
    }
    if (url === '/api/hubs/1/inventory/reconcile') {
      return {
        data: {
          hub_id: 1,
          expected_count: 2,
          matched_count: 1,
          matched_bookings: ['UNI-50'],
          unexpected_codes: ['AWB999'],
          missing_count: 1,
          missing_bookings: ['UNI-51'],
          marked_missing: false,
        },
      };
    }
    if (url === '/api/hubs/1/operational-summary') {
      return {
        data: {
          hub_id: 1,
          hub_name: 'Chennai Central',
          hub_type: 'mother_hub',
          is_active: true,
          daily_capacity: 5000,
          active_inventory_count: 35,
          open_shipments_count: 40,
          current_load: 40,
          utilization_pct: 1,
          remaining_headroom: 4960,
          open_handovers: 3,
          open_manifests: 1,
          active_inventory: 35,
          loading_lanes: 2,
          staff_count: 6,
        },
      };
    }
    if (url.startsWith('/api/hubs/1/reports')) {
      return { data: NET_REPORT.hubs[0] };
    }
    if (url === '/api/hubs/1/merge/history') {
      return {
        data: [{ id: 41, source_hub_id: 2, target_hub_id: 1, reason: 'Q4 consolidation', summary_json: '{}', created_at: '2026-12-15T12:00:00Z' }],
      };
    }
    if (url.startsWith('/api/hubs/1/handovers/history')) {
      return { data: [] };
    }
    return { data: {} };
  });

  render(
    <div>
      <HubCustodyAndCyclePanel hubId={1} />
      <HubInterHubTransfersTab hubId={1} allHubs={HUBS} />
      <HubOverviewTab hub={{ ...HUBS[0], staff: [], shipments: [] }} />
      <HubReportsTab hubId={1} />
      <HubSettingsTab hub={{ ...HUBS[0], staff: [], shipments: [] }} canManage={true} />
      <HubHistoryTab hubId={1} />
    </div>,
  );

  await waitFor(() => {
    expect(document.body.textContent).toContain('Unscanned Attributed (Logical Only): 3');
    expect(document.body.textContent).toContain('HO-1011');
    expect(screen.getByTestId('hub-overview-tab')).toBeTruthy();
    expect(screen.getByTestId('hub-reports-tab')).toBeTruthy();
    expect(screen.getByTestId('hub-settings-tab')).toBeTruthy();
    expect(document.body.textContent).toContain('Merge #41: Hub #2 → Hub #1');
  });

  // Trigger handover discrepancy modal
  fireEvent.click(screen.getByRole('button', { name: /Discrepancy/i }));
  expect(screen.getByTestId('handover-action-confirm-box')).toBeTruthy();

  // Trigger reconciliation and verify missing & unexpected lists
  fireEvent.change(screen.getByPlaceholderText(/Cycle count batch/i), {
    target: { value: 'AWB50, AWB999' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Reconcile' }));
  await waitFor(() => {
    expect(document.body.textContent).toContain('Missing: UNI-51');
    expect(document.body.textContent).toContain('Unexpected: AWB999');
  });
});

test('HubReportsPage loads network analytics and drills into per-hub section breakdown', async () => {
  cleanup();
  installMockFetch((url) => {
    if (url.startsWith('/api/hubs/reports/network')) {
      return { data: NET_REPORT };
    }
    if (url.startsWith('/api/hubs/1/reports/operational')) {
      return { data: { inbound_shipments: 100, outbound_shipments: 80, inventory_count: 35 } };
    }
    return { data: {} };
  });

  render(<HubReportsPage />);

  await waitFor(() => {
    expect(document.body.textContent).toContain('Hub Operations Analytics');
    expect(document.body.textContent).toContain('Chennai Central');
  });

  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[1], { target: { value: '1' } });
  await waitFor(() => {
    expect(screen.getByTestId('hub-report-section-panel')).toBeTruthy();
    expect(document.body.textContent).toContain('Section Breakdown');
  });
});
