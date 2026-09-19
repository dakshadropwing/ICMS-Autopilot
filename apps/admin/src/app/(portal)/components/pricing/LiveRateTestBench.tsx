'use client';

import React, { useState, useEffect } from 'react';
import {
  pricingApi,
  deliveryPartnersApi,
  DeliveryPartner,
  CourierOption,
  ZoneResolutionResult,
} from '@/lib/api';
import { validatePostalCode } from '@/lib/countries';
import { Calculator, Sparkles, Loader2, Globe, Shield, Check, AlertTriangle, ArrowRight } from 'lucide-react';
import SearchableCountrySelect from '../SearchableCountrySelect';

interface LiveRateTestBenchProps {
  partners: DeliveryPartner[];
  activePartner: DeliveryPartner | null;
  globalConfig: Record<string, any>;
}

export default function LiveRateTestBench({
  partners,
  activePartner,
  globalConfig,
}: LiveRateTestBenchProps) {
  const [testForm, setTestForm] = useState({
    target_vendor: activePartner?.code || 'ALL',
    destination_country: 'United States',
    destination_postal_code: '',
    actual_weight: 2.5,
    length: 10,
    width: 10,
    height: 10,
    category: 'parcel',
  });

  // Sync target vendor when activePartner changes if target_vendor was tied to previous partner
  useEffect(() => {
    if (activePartner && testForm.target_vendor !== 'ALL') {
      setTestForm((prev) => ({ ...prev, target_vendor: activePartner.code }));
    }
  }, [activePartner]);

  const [testZoneInfo, setTestZoneInfo] = useState<ZoneResolutionResult | null>(null);
  const [resolvingZone, setResolvingZone] = useState(false);

  const [testResults, setTestResults] = useState<CourierOption[] | null>(null);
  const [testingRate, setTestingRate] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  // Debounced Reactive Zone Resolution
  useEffect(() => {
    const partnerToResolve =
      testForm.target_vendor !== 'ALL'
        ? testForm.target_vendor
        : activePartner?.code || partners[0]?.code || 'DHL';

    if (!testForm.destination_country || !partnerToResolve) {
      setTestZoneInfo(null);
      setResolvingZone(false);
      return;
    }

    let active = true;
    setResolvingZone(true);

    const timer = setTimeout(async () => {
      try {
        const res = await deliveryPartnersApi.resolveZone(
          partnerToResolve,
          testForm.destination_country,
          testForm.destination_postal_code.trim() || undefined
        );
        if (!active) return;
        setTestZoneInfo(res);
      } catch {
        if (!active) return;
        setTestZoneInfo(null);
      } finally {
        if (active) setResolvingZone(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [testForm.destination_country, testForm.destination_postal_code, testForm.target_vendor, activePartner, partners]);

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingRate(true);
    setTestError(null);
    setTestResults(null);

    try {
      const res = await pricingApi.calculate({
        destination_country: testForm.destination_country,
        destination_postal_code: testForm.destination_postal_code.trim() || undefined,
        actual_weight: Number(testForm.actual_weight),
        length: Number(testForm.length) || undefined,
        width: Number(testForm.width) || undefined,
        height: Number(testForm.height) || undefined,
        category: testForm.category,
      });

      let opts = res.options || [];
      if (testForm.target_vendor !== 'ALL') {
        opts = opts.filter(
          (opt) =>
            (opt.carrier_code || opt.courier_code || opt.courier_name || '').toUpperCase() ===
            testForm.target_vendor.toUpperCase()
        );
      }
      setTestResults(opts);
    } catch (err: any) {
      setTestError(err?.message || 'Failed to calculate rate.');
    } finally {
      setTestingRate(false);
    }
  };

  const partnerMargin = activePartner?.margin_percentage;
  const globalMargin = globalConfig.margin_percentage ?? 22;
  const isMarginOverridden = partnerMargin !== null && partnerMargin !== undefined && partnerMargin > 0 && partnerMargin !== globalMargin;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 sticky top-4">
      {/* Header */}
      <div>
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
          <Calculator size={14} className="text-emerald-700" />
          <span>Live Rate Test Bench</span>
        </h3>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Stays open across every tab — test changes instantly against the live engine.
        </p>
      </div>

      <form onSubmit={handleRunTest} className="space-y-2.5 text-xs">
        {/* Target Vendor */}
        <label className="flex flex-col gap-1 font-semibold text-slate-700">
          <span className="text-[11px]">Target Vendor</span>
          <select
            value={testForm.target_vendor}
            onChange={(e) => {
              setTestForm({ ...testForm, target_vendor: e.target.value });
              setTestResults(null);
            }}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white outline-none cursor-pointer"
          >
            {activePartner && (
              <option value={activePartner.code}>
                {activePartner.name} ({activePartner.code})
              </option>
            )}
            <option value="ALL">All active vendors (compare)</option>
            {partners
              .filter((p) => !activePartner || p.code !== activePartner.code)
              .map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({p.code})
                </option>
              ))}
          </select>
        </label>

        {/* Destination Country */}
        <div className="flex flex-col gap-1 font-semibold text-slate-700">
          <span className="text-[11px]">Destination Country</span>
          <SearchableCountrySelect
            value={testForm.destination_country}
            onChange={(name) => {
              setTestForm((prev) => ({ ...prev, destination_country: name }));
              setTestResults(null);
            }}
            placeholder="Search country..."
            showPopularShortcuts={false}
          />
        </div>

        {/* Postal Code */}
        <label className="flex flex-col gap-1 font-semibold text-slate-700">
          <div className="flex items-center justify-between text-[11px]">
            <span>Postal / ZIP Code (optional)</span>
            {testForm.destination_postal_code && (
              <span className="text-[10px] text-slate-400">
                {validatePostalCode(testForm.destination_country, testForm.destination_postal_code).valid
                  ? 'Format Valid'
                  : 'Check format'}
              </span>
            )}
          </div>
          <input
            type="text"
            placeholder="e.g. 90210, SW1A 1AA..."
            value={testForm.destination_postal_code}
            onChange={(e) => {
              setTestForm({ ...testForm, destination_postal_code: e.target.value });
              setTestResults(null);
            }}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:bg-white outline-none uppercase"
          />
        </label>

        {/* Real-time Zone Resolution Indicator */}
        <div className="p-2 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 text-slate-600 font-medium">
            <Globe size={13} className="text-slate-400 shrink-0" />
            <span>Zone:</span>
          </div>
          {resolvingZone ? (
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Loader2 size={11} className="animate-spin text-emerald-700" />
              <span>Resolving...</span>
            </span>
          ) : testZoneInfo ? (
            <div className="flex items-center gap-1">
              <span className="px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-emerald-900 font-mono text-[10px]">
                {testZoneInfo.zone}
              </span>
              <span className="text-[9px] text-slate-400">
                ({testZoneInfo.match_type})
              </span>
            </div>
          ) : (
            <span className="text-[10px] text-slate-400 italic">Default fallback</span>
          )}
        </div>

        {/* Weight & Category */}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 font-semibold text-slate-700">
            <span className="text-[11px]">Weight (kg) *</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={testForm.actual_weight}
              onChange={(e) => {
                setTestForm({ ...testForm, actual_weight: parseFloat(e.target.value) || 0.5 });
                setTestResults(null);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 font-semibold text-slate-700">
            <span className="text-[11px]">Category *</span>
            <select
              value={testForm.category}
              onChange={(e) => {
                setTestForm({ ...testForm, category: e.target.value });
                setTestResults(null);
              }}
              className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white outline-none cursor-pointer capitalize"
            >
              <option value="parcel">Parcel</option>
              <option value="documents">Documents</option>
              <option value="clothing">Clothing</option>
              <option value="electronics">Electronics</option>
            </select>
          </label>
        </div>

        {/* Calculate Button */}
        <button
          type="submit"
          disabled={testingRate}
          className="w-full py-2 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 mt-1"
        >
          {testingRate ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} className="text-emerald-400" />}
          <span>{testingRate ? 'Computing Live...' : 'Calculate Live Test Rate'}</span>
        </button>
      </form>

      {testError && (
        <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-[11px] flex items-center gap-1.5">
          <AlertTriangle size={13} className="shrink-0" />
          <span>{testError}</span>
        </div>
      )}

      {/* Test Results Breakdown */}
      {testResults && (
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
            <span>Live Rate Quotes ({testResults.length})</span>
            <span className="text-[10px] text-slate-400 font-normal">Chg Wt: {testForm.actual_weight}kg</span>
          </div>

          {testResults.length === 0 ? (
            <div className="p-3 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
              No rates quoted. Verify zone mapping and weight slabs exist for this destination.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto scrollbar-thin">
              {testResults.map((opt, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2 text-xs">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-extrabold text-slate-900 text-xs flex items-center gap-1">
                        <span>{opt.courier_name}</span>
                        <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 font-mono text-[9px]">
                          {opt.service_name || opt.courier_code}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {opt.estimated_days} • Zone {opt.zone || testZoneInfo?.zone || '—'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-black text-[var(--brand-dark,#1A4A22)]">
                        ₹{opt.total?.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  {/* Breakdown Rows */}
                  <div className="space-y-1 text-[11px] text-slate-600 border-t border-slate-200/60 pt-1.5">
                    <div className="flex justify-between">
                      <span>Base tariff:</span>
                      <span className="font-mono font-semibold">₹{opt.base_rate?.toLocaleString('en-IN') || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Fuel surcharge:</span>
                      <span className="font-mono font-semibold">₹{opt.fuel_surcharge?.toLocaleString('en-IN') || '0'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>GST:</span>
                      <span className="font-mono font-semibold">₹{opt.gst_amount?.toLocaleString('en-IN') || '0'}</span>
                    </div>
                  </div>

                  {/* Margin Badge */}
                  <div className="pt-1 flex items-center justify-between text-[10px] border-t border-slate-200/60">
                    <span className="text-slate-400">Applied Margin:</span>
                    <span className={`px-2 py-0.5 rounded font-bold ${
                      isMarginOverridden ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-700'
                    }`}>
                      {isMarginOverridden ? `margin ${partnerMargin}% (override)` : `margin ${globalMargin}% (global)`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Persistent Pin Note */}
      <div className="pt-2 border-t border-dashed border-slate-200 text-[10px] text-slate-400 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
        <span>
          Reflects {activePartner?.name || 'vendor'}&rsquo;s margin override and inherited GST default — live.
        </span>
      </div>
    </div>
  );
}
