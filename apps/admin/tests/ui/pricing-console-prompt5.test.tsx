import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import RateCalculatorWorkspace from '../../src/app/(portal)/components/pricing/RateCalculatorWorkspace';
import RateDirectoryPanel from '../../src/app/(portal)/components/pricing/RateDirectoryPanel';
import RateSheetImporterWorkspace from '../../src/app/(portal)/components/pricing/RateSheetImporterWorkspace';
import PricingAutomationSubpanel from '../../src/app/(portal)/components/pricing/PricingAutomationSubpanel';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBeTruthy(): void;
  toBe(expected: unknown): void;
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

const PARTNERS: any[] = [
  {
    id: 1,
    code: 'DHL',
    name: 'DHL Express',
    is_active: true,
    pricing_mode: 'RATE_CARD',
    derived_multiplier: 1,
    derived_reference: 'DHL',
    fuel_percentage: 12,
    gst_percentage: 18,
    awb_fee: 0,
    covid_surcharge: 0,
    percentage_surcharge: 0,
    per_kg_surcharge: 0,
    margin_percentage: 22,
    margin_flat_inr: 0,
    margin_per_kg_inr: 0,
    min_chargeable_weight_kg: 0.5,
    min_cost: 0,
    estimated_days: '3-5 Days',
    default_service: 'Express',
    zone_count: 8,
    slab_count: 20,
  },
];

test('RateCalculatorWorkspace submits calculation, shows weight summary, breakdown, and missing-rate alert', async () => {
  let calcCalls = 0;
  installMockFetch((url) => {
    if (url.includes('/api/pricing/console/calculate')) {
      calcCalls += 1;
      if (calcCalls === 1) {
        return {
          data: {
            status: 'ok',
            origin: 'Mumbai',
            destination: 'Pune',
            actual_weight_kg: 5,
            volumetric_weight_kg: 12,
            volume_cbm: 0.06,
            chargeable_weight_kg: 12,
            chargeable_weight_rule: 'max_actual_volumetric',
            volumetric_divisor: 5000,
            currency: 'INR',
            missing_rates: [],
            options: [
              {
                rate_record_id: 1,
                carrier_code: 'BLUEJET',
                carrier_name: 'BlueJet',
                service_name: 'Surface Express',
                transport_mode: 'road',
                zone: null,
                transit_time: null,
                rate_source: 'PRICING_RATE_RECORD',
                rate_sheet_version: 'v1',
                valid_until: null,
                contract_ref: null,
                base_rate: 1200,
                transportation_charge: 1200,
                fuel_surcharge: 120,
                pickup_charge: 150,
                delivery_charge: 0,
                handling_charge: 0,
                additional_charges: 0,
                tax: 264.6,
                tax_pct: 18,
                final_amount: 1734.6,
                currency: 'INR',
              },
            ],
          },
        };
      }
      return {
        data: {
          status: 'no_valid_rate',
          origin: 'Mumbai',
          destination: 'Unknown',
          actual_weight_kg: 2,
          volumetric_weight_kg: 0,
          volume_cbm: 0,
          chargeable_weight_kg: 2,
          chargeable_weight_rule: 'max_actual_volumetric',
          volumetric_divisor: 5000,
          currency: 'INR',
          options: [],
          missing_rates: ['No valid active/unexpired tariff available.'],
        },
      };
    }
    return { data: {} };
  });

  const view = render(<RateCalculatorWorkspace partners={PARTNERS} activePartnerCode="DHL" />);
  fireEvent.click(view.getByRole('button', { name: /Calculate & Compare Rates/i }));
  await waitFor(() => expect(view.getAllByText('12 kg').length).toBeTruthy());
  expect(view.getAllByText(/BLUEJET/i).length).toBeTruthy();
  expect(view.getByText(/Not specified/i)).toBeTruthy();

  fireEvent.click(view.getByRole('button', { name: /Calculate & Compare Rates/i }));
  await waitFor(() => expect(view.getByText(/No Valid Active Rate Found/i)).toBeTruthy());
});

test('RateDirectoryPanel, RateSheetImporterWorkspace, and PricingAutomationSubpanel render and trigger actions', async () => {
  installMockFetch((url) => {
    if (url.includes('/api/pricing/console/rates')) {
      return {
        data: {
          total: 1,
          rows: [
            {
              id: 9,
              tenant_id: 1,
              carrier_code: 'DHL',
              carrier_name: 'DHL Express',
              rate_type: 'contract',
              service_type: 'Express',
              transport_mode: 'air',
              origin: 'Mumbai',
              destination: 'Singapore',
              zone: 'Z1',
              charge_basis: 'fixed',
              base_rate: 2500,
              per_unit_rate: 0,
              min_charge: 0,
              fuel_surcharge_pct: 12,
              pickup_charge: 0,
              delivery_charge: 0,
              handling_charge: 0,
              additional_charges: 0,
              currency: 'INR',
              status: 'pending_approval',
              approval_status: 'pending_approval',
            },
          ],
        },
      };
    }
    if (url.includes('/api/pricing/console/rate-sheets')) {
      return {
        data: [
          {
            id: 3,
            tenant_id: 1,
            carrier_code: 'DHL',
            carrier_name: 'DHL Express',
            version_number: 'v2',
            original_filename: 'dhl_2026.xlsx',
            file_format: 'xlsx',
            total_rows: 10,
            valid_rows: 9,
            duplicate_rows: 1,
            invalid_rows: 0,
            unusual_change_rows: 1,
            import_status: 'pending_approval',
            is_active_sheet: false,
            requires_approval: true,
            approval_reason: 'Overwrites active sheet v1',
            currency: 'INR',
            has_error_report: true,
          },
        ],
      };
    }
    if (url.includes('/api/pricing/console/automation/policy')) {
      return {
        data: {
          expiry_reminder_days: 14,
          renewal_alert_days: 30,
          unusual_change_threshold_pct: 15,
          require_approval_for_new_rates: false,
          require_approval_for_rate_overwrite: true,
          auto_expire_elapsed_rates: true,
          block_duplicate_imports: true,
          default_chargeable_weight_rule: 'max_actual_volumetric',
        },
      };
    }
    if (url.includes('/api/pricing/console/automation/alerts')) {
      return {
        data: [
          {
            id: 4,
            alert_type: 'rate_expiry',
            severity: 'high',
            carrier_code: 'DHL',
            title: 'Rate Expiring Soon: DHL -> Tokyo',
            message: 'Expires in 4 days',
            is_resolved: false,
          },
        ],
      };
    }
    if (url.includes('/api/pricing/console/automation/scan')) {
      return { data: { expired_rates_marked: 1, alerts_created: 1, scanned_at: '2026-12-22T00:00:00Z' } };
    }
    return { data: [] };
  });

  const dir = render(<RateDirectoryPanel partners={PARTNERS} />);
  await waitFor(() => expect(dir.getByText(/Mumbai/)).toBeTruthy());
  expect(dir.getByText(/pending_approval/)).toBeTruthy();

  const imp = render(<RateSheetImporterWorkspace partners={PARTNERS} defaultCarrierCode="DHL" />);
  await waitFor(() => expect(imp.getByText('dhl_2026.xlsx')).toBeTruthy());

  const auto = render(<PricingAutomationSubpanel />);
  await waitFor(() => expect(auto.getByText(/Rate Expiring Soon: DHL -> Tokyo/)).toBeTruthy());
  fireEvent.click(auto.getByRole('button', { name: /Run Automation Scan/i }));
  await waitFor(() => expect(auto.getByText(/1 expired, 1 new alerts/i)).toBeTruthy());
});
