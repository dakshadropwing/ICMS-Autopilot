import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import VendorComparisonPanel from '../../src/app/(portal)/components/VendorComparisonPanel';
import { shipmentsApi } from '@/lib/api';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toContain(part: string): void;
};

const api = shipmentsApi as unknown as Record<string, (...args: any[]) => Promise<any>>;

const option = (over: Record<string, unknown> = {}) => ({
  carrier_code: 'DHL', courier_name: 'DHL Express', service_name: 'Express Worldwide', service_tier: 'EXPRESS',
  vendor_cost: 1000, fuel_surcharge: 0, customer_total: 1800, currency: 'INR', transit: '3-5 Business Days',
  transit_max_days: 5, coverage: 'Zone 5 (uk)', restrictions: [], rate_as_of: '2026-10-20T00:00:00', rate_age_days: 7,
  rate_stale: false, requires_approval: false, labels: [], recommended: false, recommendation_basis: null, missing: [], ...over,
});
const comparison = (options: unknown[], over: Record<string, unknown> = {}) => ({
  options, unavailable_vendors: [], current: { carrier_code: null, courier_name: null, service_name: null },
  assignable: true, stale_after_days: 180, cost_basis: 'Vendor cost = base + fuel.', ...over,
});
const text = () => document.body.textContent || '';

async function mount(load: () => Promise<unknown>, onAssigned: () => void = () => {}) {
  api.getVendorOptions = load as never;
  render(<VendorComparisonPanel shipmentId={5} onAssigned={onAssigned} />);
}

test('shows a loading state, then vendors side by side with unavailable values and honest badges', async () => {
  let release: (v: unknown) => void = () => {};
  await mount(() => new Promise((r) => { release = r; }));
  expect(Boolean(screen.getByTestId('vendor-compare-loading'))).toBe(true);
  release(comparison([
    option({ carrier_code: 'CMPB', courier_name: 'Cmpb', service_name: 'Economy', vendor_cost: 800, transit: '6-8 Business Days', labels: ['lowest_cost'] }),
    option({ labels: ['fastest'], recommended: true, recommendation_basis: 'Lowest cost among 2 options.' }),
    option({ carrier_code: 'NOD', courier_name: 'No Data', service_name: 'Saver', vendor_cost: null, customer_total: null, transit: null, coverage: null, restrictions: ['Minimum chargeable weight 2 kg'], rate_age_days: null, rate_as_of: null }),
  ]));
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-compare'))).toBe(true));
  expect(Boolean(screen.getByTestId('vendor-option-CMPB'))).toBe(true);
  expect(screen.getByTestId('vendor-option-CMPB').textContent).toContain('Lowest cost');
  expect(screen.getByTestId('vendor-option-DHL').textContent).toContain('Fastest');
  expect(screen.getByTestId('vendor-option-DHL').textContent).toContain('Recommended');
  expect(screen.getByTestId('recommendation-basis').textContent).toContain('Lowest cost among 2 options.');
  const nodata = screen.getByTestId('vendor-option-NOD').textContent || '';
  expect(nodata).toContain('Unavailable');
  expect(nodata).toContain('Minimum chargeable weight 2 kg');
  expect(nodata.includes('Lowest cost') || nodata.includes('Recommended') || nodata.includes('Fastest')).toBe(false);
  cleanup();
});

test('empty and error results are explained, and retry recovers', async () => {
  await mount(async () => comparison([]));
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-compare-empty'))).toBe(true));
  cleanup();

  let calls = 0;
  await mount(async () => { calls += 1; if (calls === 1) throw new Error('Vendor rates could not be loaded. Try again.'); return comparison([option()]); });
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-compare-error'))).toBe(true));
  expect(text()).toContain('Try again');
  fireEvent.click(screen.getByText('Retry'));
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-option-DHL'))).toBe(true));
  cleanup();
});

test('nothing is assigned until the admin selects, reviews and confirms the exact vendor and service', async () => {
  const confirmed: unknown[] = [];
  let assigned = 0;
  api.confirmVendor = async (id: number, body: unknown) => { confirmed.push([id, body]); return { courier_name: 'DHL Express', service_name: 'Express Worldwide' }; };
  await mount(async () => comparison([option(), option({ carrier_code: 'CMPB', courier_name: 'Cmpb', service_name: 'Economy', vendor_cost: 800 })]), () => { assigned += 1; });
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-option-DHL'))).toBe(true));
  expect(confirmed.length).toBe(0);
  expect(Boolean(document.querySelector('[data-testid="vendor-review-btn"]'))).toBe(false); // no selection yet

  fireEvent.click(screen.getByTestId('vendor-option-DHL'));
  expect(confirmed.length).toBe(0);
  fireEvent.click(screen.getByTestId('vendor-review-btn'));
  expect(screen.getByTestId('vendor-review').textContent).toContain('DHL Express (DHL) · Express Worldwide');
  expect(screen.getByTestId('vendor-review').textContent).toContain('No vendor is assigned yet');
  expect(confirmed.length).toBe(0);
  fireEvent.click(screen.getByTestId('vendor-confirm'));
  await waitFor(() => expect(confirmed.length).toBe(1));
  expect(confirmed[0]).toEqual([5, { carrier_code: 'DHL', service_name: 'Express Worldwide', reviewed_vendor_cost: 1000, acknowledge_stale: false }]);
  await waitFor(() => expect(assigned).toBe(1));
  expect(screen.getByTestId('vendor-compare-notice').textContent).toContain('Assigned DHL Express');
  cleanup();
});

test('a stale rate card needs an explicit acknowledgement before confirm is enabled', async () => {
  await mount(async () => comparison([option({ rate_stale: true, rate_age_days: 300 })]));
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-option-DHL'))).toBe(true));
  expect(screen.getByTestId('vendor-option-DHL').textContent).toContain('Rate may be outdated');
  fireEvent.click(screen.getByTestId('vendor-option-DHL'));
  fireEvent.click(screen.getByTestId('vendor-review-btn'));
  expect((screen.getByTestId('vendor-confirm') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox'));
  expect((screen.getByTestId('vendor-confirm') as HTMLButtonElement).disabled).toBe(false);
  cleanup();
});

test('a failed refresh or failed confirm keeps the existing selection and shows the error', async () => {
  let loads = 0;
  api.confirmVendor = async () => { throw new Error('The rate changed from 1000.00 to 1300.00 since you reviewed it. Review the comparison again.'); };
  await mount(async () => { loads += 1; if (loads >= 2) throw new Error('rates down'); return comparison([option(), option({ carrier_code: 'CMPB', courier_name: 'Cmpb', service_name: 'Economy' })]); });
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-option-DHL'))).toBe(true));
  fireEvent.click(screen.getByTestId('vendor-option-DHL'));
  fireEvent.click(screen.getByTestId('vendor-review-btn'));
  fireEvent.click(screen.getByTestId('vendor-confirm'));
  await waitFor(() => expect(text()).toContain('1000.00 to 1300.00'));
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-compare-refresh-error'))).toBe(true));
  expect(screen.getByTestId('vendor-option-DHL').getAttribute('aria-checked')).toBe('true');
  expect(Boolean(screen.getByTestId('vendor-review-btn'))).toBe(true); // still reviewable / retryable
  cleanup();
});

test('a handed-over shipment shows the comparison read-only', async () => {
  await mount(async () => comparison([option()], { assignable: false }));
  await waitFor(() => expect(Boolean(screen.getByTestId('vendor-option-DHL'))).toBe(true));
  expect((screen.getByTestId('vendor-option-DHL') as HTMLButtonElement).disabled).toBe(true);
  expect(text()).toContain('can no longer be changed');
  cleanup();
});
