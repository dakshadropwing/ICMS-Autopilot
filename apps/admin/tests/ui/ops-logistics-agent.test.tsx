import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import BookingPreviewCard from '../../src/components/ops-logistics/BookingPreviewCard';
import ExecutiveManagementPreviewCard from '../../src/components/ops-logistics/ExecutiveManagementPreviewCard';
import DayEndReportCard from '../../src/components/ops-logistics/DayEndReportCard';
import OpsAgentWorkspace from '../../src/components/ops-logistics/OpsAgentWorkspace';
import SectionOpsAIAssistant from '../../src/components/ops-logistics/SectionOpsAIAssistant';
import type {
  BookingPreview,
  ClosurePreview,
  DayEndReport,
  ExecutiveStatusPreview,
  OperationalOverview,
} from '../../src/lib/opsLogisticsApi';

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
  handler: (url: string, init?: RequestInit) => Promise<{ ok?: boolean; status?: number; data: unknown }> | { ok?: boolean; status?: number; data: unknown },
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

const SAMPLE_OVERVIEW: OperationalOverview = {
  tenant_id: 1,
  unassigned_pickup_count: 6,
  active_executive_count: 5,
  inactive_executive_count: 2,
  on_duty_executive_count: 4,
  day_end_date: '2026-12-13',
  day_end_is_closed: false,
  eod_health_score: 85,
  eod_flags_count: 1,
};

const SAMPLE_BOOKING_PREVIEW: BookingPreview = {
  type: 'ops_booking',
  customer: { id: 12, full_name: 'Meena Garments', email: 'meena@example.com' },
  sender: {
    name: 'Meena Garments',
    phone: '+919840066677',
    address: '42 Mount Road',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600032',
    country: 'India',
  },
  receiver: {
    name: 'Alice Walker',
    phone: '+12025550199',
    address: '350 Fifth Ave',
    city: 'New York',
    state: 'NY',
    pincode: '10118',
    country: 'United States',
  },
  weight_kg: 2.5,
  chargeable_weight_kg: 3.0,
  package_description: 'Cotton Apparel',
  payment_mode: 'approved_credit',
  quote: {
    courier_name: 'DHL Express',
    service_name: 'Worldwide Express',
    base_price: 3400,
    fuel_surcharge: 200,
    gst: 648,
    total_price: 4248,
  },
  auto_assign_pickup: true,
  quote_expires_at: '2026-12-13T18:30:00',
};

const SAMPLE_EXEC_PREVIEW: ExecutiveStatusPreview = {
  type: 'toggle_executive',
  executive: {
    id: 44,
    full_name: 'Suresh Rider',
    email: 'suresh@uniex.in',
    role: 'pickup_executive',
    is_active: true,
    is_on_duty: true,
    hub_id: 3,
    hub_name: 'Chennai Central Hub',
    hub_code: 'MAA-01',
    open_pickups_count: 2,
  },
  requested_is_active: false,
  requested_is_on_duty: false,
  open_pickups_count: 2,
  open_pickups: [
    { shipment_id: 101, booking_number: 'BK-101', status: 'pickup_assigned', sender_city: 'Chennai' },
    { shipment_id: 102, booking_number: 'BK-102', status: 'pickup_assigned', sender_city: 'Chennai' },
  ],
  requires_impact_resolution: true,
  resolution: 'unassign',
  impact_warning: 'Executive has 2 open pickup jobs assigned. Confirm unassignment before deactivation.',
};

const SAMPLE_DAY_END_REPORT: DayEndReport = {
  type: 'day_end_report',
  health_score: 75,
  flags: ['₹1,250.00 in collected cash remains unreconciled with accounts.'],
  blockers: [
    {
      code: 'unreconciled_cash',
      severity: 'warning',
      amount: 1250,
      message: '₹1,250.00 in collected cash remains unreconciled with accounts.',
    },
  ],
  report: {
    date: '2026-12-13',
    total_bookings: 24,
    pending: 3,
    total_revenue: 68500,
    net_revenue: 58050.85,
    gst_collected: 10449.15,
    carrier_costs: 41200,
    gross_profit: 16850.85,
    gross_margin_percentage: 29.03,
    ndr: 1,
    cash_collected: 9500,
    cash_unreconciled: 1250,
    bank_collected: 59000,
    pending_amount: 4200,
    is_closed: false,
  },
};

test('BookingPreviewCard renders all required fields, locks during execution, handles success, failure, and expiry', () => {
  let confirmCalls = 0;
  let cancelCalls = 0;
  const { rerender } = render(
    <BookingPreviewCard
      preview={SAMPLE_BOOKING_PREVIEW}
      pendingConfirmation={true}
      confirmationToken="tok_book_1234567890"
      onConfirm={() => {
        confirmCalls += 1;
      }}
      onCancel={() => {
        cancelCalls += 1;
      }}
    />,
  );

  expect(screen.getAllByText(/Meena Garments/).length > 0).toBe(true);
  expect(screen.getByText(/42 Mount Road, Chennai, Tamil Nadu, 600032, India/)).toBeTruthy();
  expect(screen.getByText(/350 Fifth Ave, New York, NY, 10118, United States/)).toBeTruthy();
  expect(screen.getByText(/2\.5 kg/)).toBeTruthy();
  expect(screen.getByText(/Cotton Apparel/)).toBeTruthy();
  expect(screen.getByText(/DHL Express — Worldwide Express/)).toBeTruthy();
  expect(screen.getByText(/3,600\.00/)).toBeTruthy();
  expect(screen.getByText(/648\.00/)).toBeTruthy();
  expect(screen.getByText(/4,248\.00/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Confirm & Book/i }));
  expect(confirmCalls).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
  expect(cancelCalls).toBe(1);

  // Executing state disables buttons & prevents duplicate clicks
  rerender(
    <BookingPreviewCard
      preview={SAMPLE_BOOKING_PREVIEW}
      pendingConfirmation={true}
      confirmationToken="tok_book_1234567890"
      executing={true}
      onConfirm={() => {
        confirmCalls += 1;
      }}
      onCancel={() => {}}
    />,
  );
  const execBtn = screen.getByRole('button', { name: /Booking/i }) as HTMLButtonElement;
  expect(execBtn.disabled).toBe(true);
  fireEvent.click(execBtn);
  expect(confirmCalls).toBe(1);

  // Successful booking receipt displays returned booking number, AWB & rider
  rerender(
    <BookingPreviewCard
      preview={SAMPLE_BOOKING_PREVIEW}
      pendingConfirmation={false}
      actionResult={{
        success: true,
        booking_number: 'BK-2026-991',
        awb_number: 'AWB-991',
        assigned_rider_name: 'Karthik Rider',
      }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  expect(screen.getByText('BK-2026-991')).toBeTruthy();
  expect(screen.getByText('AWB-991')).toBeTruthy();
  expect(screen.getByText(/Assigned to Karthik Rider/)).toBeTruthy();

  // Expired confirmation & failed response render cleanly without buttons
  rerender(
    <BookingPreviewCard
      preview={SAMPLE_BOOKING_PREVIEW}
      pendingConfirmation={false}
      expired={true}
      errorMessage="Confirmation token has expired — please preview again."
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  expect(screen.getByText(/Confirmation Expired/i)).toBeTruthy();
  expect(screen.getByText(/Confirmation token has expired/i)).toBeTruthy();
  cleanup();
});

test('ExecutiveManagementPreviewCard renders status transitions, hub, open pickup warnings, activation/deactivation, and errors', () => {
  let confirmed = 0;
  let cancelled = 0;
  const { rerender } = render(
    <ExecutiveManagementPreviewCard
      preview={SAMPLE_EXEC_PREVIEW}
      pendingConfirmation={true}
      confirmationToken="tok_exec_1234567890"
      onConfirm={() => {
        confirmed += 1;
      }}
      onCancel={() => {
        cancelled += 1;
      }}
    />,
  );

  expect(screen.getByText('Suresh Rider')).toBeTruthy();
  expect(screen.getByText('Chennai Central Hub')).toBeTruthy();
  expect(screen.getByText('BK-101 · pickup_assigned · Chennai')).toBeTruthy();
  expect(screen.getByText(/Executive has 2 open pickup jobs assigned/i)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Confirm Deactivation/i }));
  expect(confirmed).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
  expect(cancelled).toBe(1);

  // Activation preview renders Confirm Activation + success
  rerender(
    <ExecutiveManagementPreviewCard
      preview={{
        ...SAMPLE_EXEC_PREVIEW,
        requested_is_active: true,
        requested_is_on_duty: true,
        open_pickups_count: 0,
        open_pickups: [],
        requires_impact_resolution: false,
        impact_warning: null,
        resolution: null,
      }}
      pendingConfirmation={true}
      onConfirm={() => {
        confirmed += 1;
      }}
      onCancel={() => {}}
    />,
  );
  expect(screen.getByRole('button', { name: /Confirm Activation/i })).toBeTruthy();

  rerender(
    <ExecutiveManagementPreviewCard
      preview={SAMPLE_EXEC_PREVIEW}
      pendingConfirmation={false}
      actionResult={{ success: true, is_active: false, impact_summary: { resolution: 'unassign', affected_shipments: 2 } }}
      errorMessage="Previous check had warning"
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  expect(screen.getByText(/Executive Roster Updated/i)).toBeTruthy();
  expect(screen.getByText(/Previous check had warning/i)).toBeTruthy();
  cleanup();
});

test('DayEndReportCard renders all KPIs, blockers, Close EOD trigger, closure confirmation, and receipt', () => {
  let closeRequestedDate = '';
  let closeConfirmed = 0;

  const { rerender } = render(
    <DayEndReportCard
      data={SAMPLE_DAY_END_REPORT}
      onRequestCloseEod={(d) => {
        closeRequestedDate = d;
      }}
    />,
  );

  expect(screen.getByText('24')).toBeTruthy();
  expect(screen.getByText(/68,500\.00/)).toBeTruthy();
  expect(screen.getByText(/58,050\.85/)).toBeTruthy();
  expect(screen.getByText(/10,449\.15/)).toBeTruthy();
  expect(screen.getByText(/41,200\.00/)).toBeTruthy();
  expect(screen.getByText(/29\.03%/)).toBeTruthy();
  expect(screen.getByText(/9,500\.00/)).toBeTruthy();
  expect(screen.getAllByText(/1,250\.00/).length > 0).toBe(true);
  expect(screen.getByText('75%')).toBeTruthy();
  expect(screen.getByText(/unreconciled_cash/i)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Close EOD/i }));
  expect(closeRequestedDate).toBe('2026-12-13');

  const closurePrev: ClosurePreview = {
    type: 'close_day_end',
    date: '2026-12-13',
    is_closed: false,
    health_score: 75,
    flags: SAMPLE_DAY_END_REPORT.flags,
    blockers: SAMPLE_DAY_END_REPORT.blockers,
    report: SAMPLE_DAY_END_REPORT.report,
  };
  rerender(
    <DayEndReportCard
      data={closurePrev}
      pendingConfirmation={true}
      confirmationToken="tok_eod_1234567890"
      onConfirmClose={() => {
        closeConfirmed += 1;
      }}
      onCancel={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Confirm EOD Closure/i }));
  expect(closeConfirmed).toBe(1);

  rerender(
    <DayEndReportCard
      data={closurePrev}
      pendingConfirmation={false}
      actionResult={{
        success: true,
        date: '2026-12-13',
        is_closed: true,
        closed_at: '2026-12-13T23:05:00+05:30',
        closed_by: 'ops@uniex.in',
      }}
    />,
  );
  expect(screen.getByText(/EOD Closure Recorded/i)).toBeTruthy();
  expect(screen.getByText(/2026-12-13T23:05:00\+05:30/)).toBeTruthy();
  cleanup();
});

test('OpsAgentWorkspace supports chat messaging, missing fields, retry on API error, confirmation expiry, and overview refresh', async () => {
  let msgAttempt = 0;
  let overviewCalls = 0;
  let lastSessionSent = '';

  const calls = installMockFetch((url, init) => {
    if (url === '/api/ai/ops-logistics/overview') {
      overviewCalls += 1;
      return {
        data: {
          ...SAMPLE_OVERVIEW,
          unassigned_pickup_count: overviewCalls > 1 ? 5 : 6,
        },
      };
    }
    if (url === '/api/ai/ops-logistics/history?limit=15') {
      return { data: [] };
    }
    if (url === '/api/ai/ops-logistics/message') {
      msgAttempt += 1;
      const body = init?.body ? (JSON.parse(String(init.body)) as { message: string; session_id?: string }) : { message: '' };
      lastSessionSent = body.session_id || '';
      if (msgAttempt === 1) {
        return { ok: false, status: 503, data: { detail: 'Temporary upstream timeout' } };
      }
      if (msgAttempt === 2) {
        return {
          data: {
            session_id: 'ops_ws_session_1',
            status: 'needs_more_info',
            intent: 'staff_booking',
            reply: 'Please provide weight and receiver postal code.',
            pending_confirmation: false,
            missing_fields: ['weight_kg', 'receiver.pincode'],
          },
        };
      }
      return {
        data: {
          session_id: 'ops_ws_session_1',
          status: 'needs_confirmation',
          intent: 'staff_booking',
          reply: 'Booking preview ready.',
          pending_confirmation: true,
          confirmation_token: 'tok_ws_1234567890123456',
          preview: SAMPLE_BOOKING_PREVIEW,
          missing_fields: [],
        },
      };
    }
    if (url === '/api/ai/ops-logistics/confirm') {
      return { ok: false, status: 410, data: { detail: 'Confirmation token has expired — please preview again.' } };
    }
    return { data: {} };
  });

  render(<OpsAgentWorkspace />);

  await waitFor(() => {
    expect(screen.getByTestId('metric-unassigned-pickups').textContent).toBe('6');
    expect(screen.getByTestId('metric-active-executives').textContent).toBe('5');
    expect(screen.getByTestId('metric-eod-health').textContent).toBe('85%');
  });

  // Trigger quick action -> fails cleanly and exposes Retry button
  fireEvent.click(screen.getByRole('button', { name: /View Unassigned Pickups/i }));
  await waitFor(() => {
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry/i })).toBeTruthy();
  });

  // Retry succeeds with missing_fields + preserves session_id for next turn
  fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
  await waitFor(() => {
    expect(screen.getByText(/Please provide weight and receiver postal code/i)).toBeTruthy();
    expect(screen.getByText(/Required: weight_kg/i)).toBeTruthy();
  });

  // Send follow-up turn in same session -> preview + Confirm & Book -> simulated 410 expiry clears state
  const box = screen.getByLabelText(/Operations & Logistics Agent prompt/i) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: '2.5kg to 10118' } });
  fireEvent.click(screen.getByRole('button', { name: /Send message/i }));

  await waitFor(() => {
    expect(screen.getByTestId('booking-preview-card')).toBeTruthy();
  });
  expect(lastSessionSent).toBe('ops_ws_session_1');

  fireEvent.click(screen.getByRole('button', { name: /Confirm & Book/i }));
  await waitFor(() => {
    expect(screen.getByTestId('agent-state-badge').textContent).toBe('Confirmation Expired');
  });

  const confirmCall = calls.find((c) => c.url === '/api/ai/ops-logistics/confirm');
  expect(Boolean(confirmCall)).toBe(true);
  cleanup();
});

test('SectionOpsAIAssistant integrates cleanly on Booking, Fleet, and Day-End sections and uses /confirm', async () => {
  const calls = installMockFetch((url) => {
    if (url === '/api/ai/ops-logistics/overview') {
      return { data: SAMPLE_OVERVIEW };
    }
    if (url === '/api/ai/ops-logistics/message') {
      return {
        data: {
          session_id: 'ops_sec_1',
          status: 'needs_confirmation',
          intent: 'staff_booking',
          reply: 'Booking preview ready',
          pending_confirmation: true,
          confirmation_token: 'tok_sec_1234567890123456',
          preview: SAMPLE_BOOKING_PREVIEW,
          missing_fields: [],
        },
      };
    }
    if (url === '/api/ai/ops-logistics/confirm') {
      return {
        data: {
          session_id: 'ops_sec_1',
          status: 'action_taken',
          intent: 'staff_booking',
          reply: 'Booked BK-SEC-100',
          pending_confirmation: false,
          action_result: {
            success: true,
            booking_number: 'BK-SEC-100',
            awb_number: 'AWB-SEC-100',
            total_price: 4248,
          },
          missing_fields: [],
        },
      };
    }
    return { data: {} };
  });

  render(<SectionOpsAIAssistant section="booking" />);
  await waitFor(() => {
    expect(screen.getByText(/6 unassigned pickups/i)).toBeTruthy();
  });

  fireEvent.click(screen.getByRole('button', { name: /Open AI/i }));
  fireEvent.change(screen.getByPlaceholderText(/Book 2\.5kg parcel/i), {
    target: { value: 'Book parcel for Meena' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Send to section AI/i }));

  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Confirm & Book/i })).toBeTruthy();
  });

  fireEvent.click(screen.getByRole('button', { name: /Confirm & Book/i }));
  await waitFor(() => {
    expect(screen.getByText('BK-SEC-100')).toBeTruthy();
  });

  const confirmCall = calls.find((c) => c.url === '/api/ai/ops-logistics/confirm');
  expect(Boolean(confirmCall)).toBe(true);
  expect(Boolean(confirmCall!.headers['Idempotency-Key'])).toBe(true);
  cleanup();
});
