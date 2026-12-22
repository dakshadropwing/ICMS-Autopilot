'use client';

import React, { useState } from 'react';
import {
  pricingConsoleApi,
  DeliveryPartner,
  ConsoleCalculatorResponse,
  ConsoleCalculatorOption,
} from '@/lib/api';
import {
  Calculator,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Truck,
  Scale,
  ArrowRightLeft,
  ShieldCheck,
} from 'lucide-react';
import { Button, cn } from '@uniex/shared-ui';

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
  SGD: 'S$',
};

const ADDITIONAL_SERVICE_OPTIONS = [
  { key: 'commercial', label: 'Commercial / CSB-V' },
  { key: 'food_herbal', label: 'Food / Herbal' },
  { key: 'medicine', label: 'Medicine / Pharma' },
  { key: 'electronics', label: 'Electronics / Battery' },
  { key: 'insurance', label: 'Cargo Insurance' },
];

export default function RateCalculatorWorkspace({
  partners,
  activePartnerCode,
}: {
  partners: DeliveryPartner[];
  activePartnerCode: string;
}) {
  const [form, setForm] = useState({
    origin: 'Mumbai',
    destination: 'United States',
    destination_postal_code: '',
    distance_km: '',
    carrier_code: activePartnerCode || 'ALL',
    transport_mode: 'all',
    service_type: '',
    shipment_weight_kg: '2.5',
    length_cm: '25',
    width_cm: '20',
    height_cm: '15',
    volumetric_weight_kg: '',
    num_packages: '1',
    shipment_volume_cbm: '',
    chargeable_weight_rule: 'max_actual_volumetric',
    pickup_required: false,
    delivery_required: false,
    handling_required: false,
    additional_services: [] as string[],
    declared_value: '0',
    fuel_surcharge_override_pct: '',
    extra_surcharge_amount: '0',
    currency: 'INR',
    category: 'parcel',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConsoleCalculatorResponse | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  const toggleService = (svc: string) => {
    setForm((prev) => ({
      ...prev,
      additional_services: prev.additional_services.includes(svc)
        ? prev.additional_services.filter((s) => s !== svc)
        : [...prev.additional_services, svc],
    }));
  };

  const handleCalculate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        origin: form.origin.trim() || undefined,
        destination: form.destination.trim(),
        destination_postal_code: form.destination_postal_code.trim() || undefined,
        distance_km: form.distance_km ? Number(form.distance_km) : undefined,
        carrier_code: form.carrier_code || 'ALL',
        transport_mode: form.transport_mode !== 'all' ? form.transport_mode : undefined,
        service_type: form.service_type.trim() || undefined,
        shipment_weight_kg: Number(form.shipment_weight_kg) || 0.5,
        length_cm: form.length_cm ? Number(form.length_cm) : undefined,
        width_cm: form.width_cm ? Number(form.width_cm) : undefined,
        height_cm: form.height_cm ? Number(form.height_cm) : undefined,
        volumetric_weight_kg: form.volumetric_weight_kg ? Number(form.volumetric_weight_kg) : undefined,
        num_packages: Math.max(1, Number(form.num_packages) || 1),
        shipment_volume_cbm: form.shipment_volume_cbm ? Number(form.shipment_volume_cbm) : undefined,
        chargeable_weight_rule: form.chargeable_weight_rule,
        pickup_required: form.pickup_required,
        delivery_required: form.delivery_required,
        handling_required: form.handling_required,
        additional_services: form.additional_services,
        declared_value: Number(form.declared_value) || 0,
        fuel_surcharge_override_pct: form.fuel_surcharge_override_pct !== '' ? Number(form.fuel_surcharge_override_pct) : undefined,
        extra_surcharge_amount: Number(form.extra_surcharge_amount) || 0,
        currency: form.currency,
        category: form.category,
      };
      const res = await pricingConsoleApi.calculate(payload);
      setResult(res);
      setSelectedIdx(0);
    } catch (err: any) {
      setError(err?.message || 'Rate calculation failed.');
    } finally {
      setLoading(false);
    }
  };

  const selectedOpt: ConsoleCalculatorOption | null =
    result && result.options.length > 0 ? result.options[selectedIdx] || result.options[0] : null;
  const sym = CURRENCY_SYMBOLS[result?.currency || form.currency] || `${result?.currency || form.currency} `;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-soft)]">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Calculator size={18} className="text-emerald-600" />
              <span>Interactive Logistics Rate Calculator & Carrier Comparison</span>
            </h2>
            <p className="text-xs text-[var(--text-subtle)] mt-0.5">
              Computes fixed, per-km, per-kg, weight slab, volume (CBM), zone, surcharge, and tax breakdowns using active tariff sheets only.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
            Zero Invented Rates
          </span>
        </div>

        <form onSubmit={handleCalculate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Origin City / Country</span>
              <input
                value={form.origin}
                onChange={(e) => setForm({ ...form, origin: e.target.value })}
                placeholder="e.g. Mumbai"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Destination Country / City *</span>
              <input
                required
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
                placeholder="e.g. United States, Pune"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Distance (km, for per-km rates)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.distance_km}
                onChange={(e) => setForm({ ...form, distance_km: e.target.value })}
                placeholder="e.g. 150"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Postal / ZIP Code</span>
              <input
                value={form.destination_postal_code}
                onChange={(e) => setForm({ ...form, destination_postal_code: e.target.value })}
                placeholder="Optional remote check"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Carrier</span>
              <select
                value={form.carrier_code}
                onChange={(e) => setForm({ ...form, carrier_code: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                <option value="ALL">All Carriers (Compare)</option>
                {partners.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Transport Mode</span>
              <select
                value={form.transport_mode}
                onChange={(e) => setForm({ ...form, transport_mode: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                <option value="all">All Modes</option>
                <option value="air">Air</option>
                <option value="road">Road / Surface</option>
                <option value="sea">Sea / Ocean</option>
                <option value="rail">Rail</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Service Type</span>
              <input
                value={form.service_type}
                onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                placeholder="e.g. Express, Surface"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Currency</span>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Weight / Package (kg) *</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                required
                value={form.shipment_weight_kg}
                onChange={(e) => setForm({ ...form, shipment_weight_kg: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Dimensions L × W × H (cm)</span>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="number"
                  min="1"
                  value={form.length_cm}
                  onChange={(e) => setForm({ ...form, length_cm: e.target.value })}
                  aria-label="Length cm"
                  placeholder="L"
                  className="px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
                <input
                  type="number"
                  min="1"
                  value={form.width_cm}
                  onChange={(e) => setForm({ ...form, width_cm: e.target.value })}
                  aria-label="Width cm"
                  placeholder="W"
                  className="px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
                <input
                  type="number"
                  min="1"
                  value={form.height_cm}
                  onChange={(e) => setForm({ ...form, height_cm: e.target.value })}
                  aria-label="Height cm"
                  placeholder="H"
                  className="px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
              </div>
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Packages / Volume (CBM)</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  min="1"
                  value={form.num_packages}
                  onChange={(e) => setForm({ ...form, num_packages: e.target.value })}
                  placeholder="Pkgs"
                  className="px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={form.shipment_volume_cbm}
                  onChange={(e) => setForm({ ...form, shipment_volume_cbm: e.target.value })}
                  placeholder="CBM"
                  className="px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
              </div>
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Chargeable Weight Rule</span>
              <select
                value={form.chargeable_weight_rule}
                onChange={(e) => setForm({ ...form, chargeable_weight_rule: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                <option value="max_actual_volumetric">Max(Actual, Volumetric)</option>
                <option value="actual_only">Actual Weight Only</option>
                <option value="volumetric_only">Volumetric Weight Only</option>
                <option value="round_up_half_kg">Round Up 0.5 kg</option>
                <option value="round_up_1kg">Round Up 1.0 kg</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[var(--border-soft)] text-xs">
            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)] cursor-pointer">
              <input type="checkbox" checked={form.pickup_required} onChange={(e) => setForm({ ...form, pickup_required: e.target.checked })} />
              <span>Pickup Required</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)] cursor-pointer">
              <input type="checkbox" checked={form.delivery_required} onChange={(e) => setForm({ ...form, delivery_required: e.target.checked })} />
              <span>Delivery Charges</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)] cursor-pointer">
              <input type="checkbox" checked={form.handling_required} onChange={(e) => setForm({ ...form, handling_required: e.target.checked })} />
              <span>Handling Charges</span>
            </label>
            {ADDITIONAL_SERVICE_OPTIONS.map((svc) => (
              <label key={svc.key} className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.additional_services.includes(svc.key)}
                  onChange={() => toggleService(svc.key)}
                />
                <span>{svc.label}</span>
              </label>
            ))}
            <div className="ml-auto">
              <Button type="submit" variant="primary" disabled={loading} className="btn-compact">
                {loading ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Calculator size={14} className="mr-1.5" />}
                <span>Calculate & Compare Rates</span>
              </Button>
            </div>
          </div>
        </form>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
              <div className="text-[var(--text-muted)] font-semibold flex items-center gap-1"><Scale size={12} /> Actual Weight</div>
              <div className="text-base font-black text-[var(--text-primary)] mt-0.5">{result.actual_weight_kg} kg</div>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
              <div className="text-[var(--text-muted)] font-semibold">Volumetric Weight</div>
              <div className="text-base font-black text-[var(--text-primary)] mt-0.5">{result.volumetric_weight_kg} kg</div>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
              <div className="text-[var(--text-muted)] font-semibold">Chargeable Weight</div>
              <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{result.chargeable_weight_kg} kg</div>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]">
              <div className="text-[var(--text-muted)] font-semibold">Shipment Volume</div>
              <div className="text-base font-black text-[var(--text-primary)] mt-0.5">{result.volume_cbm} CBM</div>
            </div>
          </div>

          {result.status === 'no_valid_rate' && (
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 text-xs space-y-1">
              <div className="font-bold flex items-center gap-2">
                <AlertTriangle size={15} />
                <span>No Valid Active Rate Found (Zero Invented Rates)</span>
              </div>
              {result.missing_rates.map((msg, i) => (
                <p key={i}>{msg}</p>
              ))}
            </div>
          )}

          {selectedOpt && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2">
                  <div>
                    <div className="text-xs font-black text-[var(--text-primary)]">{selectedOpt.carrier_name} ({selectedOpt.carrier_code})</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{selectedOpt.service_name} · {selectedOpt.transport_mode.toUpperCase()}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    {selectedOpt.rate_source}
                  </span>
                </div>

                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Base Rate</dt><dd className="font-semibold">{sym}{selectedOpt.base_rate.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Transportation Charge</dt><dd className="font-semibold">{sym}{selectedOpt.transportation_charge.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Fuel Surcharge</dt><dd className="font-semibold">{sym}{selectedOpt.fuel_surcharge.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Pickup Charge</dt><dd className="font-semibold">{sym}{selectedOpt.pickup_charge.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Delivery Charge</dt><dd className="font-semibold">{sym}{selectedOpt.delivery_charge.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Handling Charge</dt><dd className="font-semibold">{sym}{selectedOpt.handling_charge.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Additional Charges</dt><dd className="font-semibold">{sym}{selectedOpt.additional_charges.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--text-muted)]">Tax ({selectedOpt.tax_pct}%)</dt><dd className="font-semibold">{sym}{selectedOpt.tax.toLocaleString()}</dd></div>
                  <div className="flex justify-between pt-2 border-t border-[var(--border-soft)] text-sm font-black text-emerald-700 dark:text-emerald-300">
                    <dt>Final Calculated Amount</dt>
                    <dd>{sym}{selectedOpt.final_amount.toLocaleString()}</dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 overflow-x-auto">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <ArrowRightLeft size={14} className="text-emerald-600" />
                    <span>Carrier Rate Comparison ({result.options.length} Options)</span>
                  </h3>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Carrier</th>
                      <th className="p-2.5">Service</th>
                      <th className="p-2.5">Transit Time</th>
                      <th className="p-2.5">Base Price</th>
                      <th className="p-2.5">Add-ons + Fuel</th>
                      <th className="p-2.5">Total Cost</th>
                      <th className="p-2.5">Rate Validity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.options.map((opt, idx) => {
                      const addOns = round2(opt.fuel_surcharge + opt.pickup_charge + opt.delivery_charge + opt.handling_charge + opt.additional_charges);
                      return (
                        <tr
                          key={idx}
                          onClick={() => setSelectedIdx(idx)}
                          className={cn(
                            'border-t border-[var(--border-soft)] cursor-pointer transition-colors',
                            idx === selectedIdx
                              ? 'bg-emerald-50/70 dark:bg-emerald-500/15'
                              : 'hover:bg-[var(--bg-surface)]'
                          )}
                        >
                          <td className="p-2.5 font-bold text-[var(--text-primary)]">{opt.carrier_code}</td>
                          <td className="p-2.5 text-[var(--text-secondary)]">{opt.service_name}</td>
                          <td className="p-2.5 text-[var(--text-muted)]">{opt.transit_time || 'Not specified'}</td>
                          <td className="p-2.5 font-medium">{sym}{opt.base_rate.toLocaleString()}</td>
                          <td className="p-2.5 font-medium">{sym}{addOns.toLocaleString()}</td>
                          <td className="p-2.5 font-black text-emerald-700 dark:text-emerald-300">{sym}{opt.final_amount.toLocaleString()}</td>
                          <td className="p-2.5 text-[11px] text-[var(--text-muted)]">
                            {opt.valid_until ? new Date(opt.valid_until).toLocaleDateString() : 'Active'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
