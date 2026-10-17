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
import { Calculator, Loader2, Globe, Shield, Check, AlertTriangle, ArrowRight, X, Zap, Sparkles, Tag, Layers } from 'lucide-react';
import SearchableCountrySelect from '../SearchableCountrySelect';

interface LiveRateTestBenchProps {
  partners: DeliveryPartner[];
  activePartner: DeliveryPartner | null;
  globalConfig: Record<string, any>;
  onClose?: () => void;
}

export default function LiveRateTestBench({
  partners,
  activePartner,
  globalConfig,
  onClose,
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
  const [testServiceTiers, setTestServiceTiers] = useState<CourierOption[] | null>(null);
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
    setTestServiceTiers(null);

    try {
      const res = await pricingApi.calculate({
        destination_country: testForm.destination_country,
        destination_postal_code: testForm.destination_postal_code.trim() || undefined,
        actual_weight: Number(testForm.actual_weight),
        length: Number(testForm.length),
        width: Number(testForm.width),
        height: Number(testForm.height),
        category: testForm.category,
      });

      let opts = res.options || [];
      if (testForm.target_vendor !== 'ALL') {
        opts = opts.filter(
          (o) =>
            (o.carrier_code || o.courier_code || o.courier_name || '').toUpperCase() ===
            testForm.target_vendor.toUpperCase()
        );
      }
      setTestResults(opts);
      setTestServiceTiers(res.service_tiers || null);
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
    <div className="crm-smooth premium-bezel p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-2">
            <Calculator size={18} className="text-emerald-700" />
            <span>Live Rate Test Bench</span>
          </h3>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium mt-1">
            Test changes instantly against the live engine from any tab.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-lg transition-colors cursor-pointer"
            title="Close Test Bench (✕)"
          >
            <X size={18} />
          </button>
        )}
      </div>

      <form onSubmit={handleRunTest} className="space-y-3.5 text-sm">
        {/* Target Vendor */}
        <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)]">
          <span className="text-xs sm:text-[13px]">Target Vendor</span>
          <select
            value={testForm.target_vendor}
            onChange={(e) => {
              setTestForm({ ...testForm, target_vendor: e.target.value });
              setTestResults(null);
              setTestServiceTiers(null);
            }}
            className="premium-bezel w-full px-3 py-2 bg-[var(--bg-surface)] text-sm font-bold text-[var(--text-primary)] focus: outline-none cursor-pointer"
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
        <div className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)]">
          <span className="text-xs sm:text-[13px]">Destination Country</span>
          <SearchableCountrySelect
            value={testForm.destination_country}
            onChange={(name) => {
              setTestForm((prev) => ({ ...prev, destination_country: name }));
              setTestResults(null);
              setTestServiceTiers(null);
            }}
            placeholder="Search country..."
            showPopularShortcuts={false}
          />
        </div>

        {/* Postal Code */}
        <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)]">
          <div className="flex items-center justify-between text-xs sm:text-[13px]">
            <span>Postal / ZIP Code (optional)</span>
            {testForm.destination_postal_code && (
              <span className="text-xs text-[var(--text-muted)] font-medium">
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
              setTestServiceTiers(null);
            }}
            className="premium-bezel px-3 py-2 bg-[var(--bg-surface)] text-sm font-mono font-semibold text-[var(--text-primary)] focus: outline-none uppercase"
          />
        </label>

        {/* Real-time Zone Resolution Indicator */}
        <div className="p-2.5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)] flex items-center justify-between text-xs sm:text-[13px]">
          <div className="flex items-center gap-1.5 text-[var(--text-secondary)] font-semibold">
            <Globe size={15} className="text-[var(--text-muted)] shrink-0" />
            <span>Zone:</span>
          </div>
          {resolvingZone ? (
            <span className="flex items-center gap-1 text-xs text-[var(--text-muted)] font-medium">
              <Loader2 size={13} className="animate-spin text-emerald-700" />
              <span>Resolving...</span>
            </span>
          ) : testZoneInfo ? (
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded font-bold bg-emerald-100 dark:bg-emerald-500/15 text-emerald-900 font-mono text-xs">
                {testZoneInfo.zone}
              </span>
              <span className="text-xs text-[var(--text-muted)] font-medium">
                ({testZoneInfo.match_type})
              </span>
            </div>
          ) : (
            <span className="text-xs text-[var(--text-muted)] italic">Default fallback</span>
          )}
        </div>

        {/* Weight & Category */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)]">
            <span className="text-xs sm:text-[13px]">Weight (kg) *</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={testForm.actual_weight}
              onChange={(e) => {
                setTestForm({ ...testForm, actual_weight: parseFloat(e.target.value) || 0.5 });
                setTestResults(null);
                setTestServiceTiers(null);
              }}
              className="premium-bezel px-3 py-2 bg-[var(--bg-surface)] text-sm font-bold text-[var(--text-primary)] focus: outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)]">
            <span className="text-xs sm:text-[13px]">Category *</span>
            <select
              value={testForm.category}
              onChange={(e) => {
                setTestForm({ ...testForm, category: e.target.value });
                setTestResults(null);
                setTestServiceTiers(null);
              }}
              className="premium-bezel px-2.5 py-2 bg-[var(--bg-surface)] text-sm font-semibold text-[var(--text-primary)] focus: outline-none cursor-pointer capitalize"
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
          className="w-full py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl text-sm font-bold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-1.5"
        >
          {testingRate ? <Loader2 size={15} className="animate-spin" /> : <Calculator size={15} className="text-emerald-400" />}
          <span>{testingRate ? 'Computing Live...' : 'Calculate Live Test Rate'}</span>
        </button>
      </form>

      {testError && (
        <div className="p-3 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 text-rose-800 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{testError}</span>
        </div>
      )}

      {/* Standardized Service Tiers */}
      {testServiceTiers && testServiceTiers.length > 0 && (
        <div className="pt-3 border-t border-[var(--border-soft)] space-y-2">
          <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-[var(--text-primary)]">
            <span className="flex items-center gap-1.5">
              <Layers size={14} className="text-emerald-600" />
              <span>Standardized Service Tiers</span>
            </span>
            <span className="text-[11px] text-[var(--text-muted)] font-medium">Customer Facing</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {testServiceTiers.map((tier, idx) => {
              const tierCode = (tier.service_tier || '').toUpperCase();
              const isExpress = tierCode === 'EXPRESS';
              const isEconomy = tierCode === 'ECONOMY';
              const Icon = isExpress ? Zap : isEconomy ? Tag : Sparkles;
              const badgeClass = isExpress
                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-300'
                : isEconomy
                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border-emerald-300'
                : 'bg-blue-100 dark:bg-blue-500/20 text-blue-900 dark:text-blue-300 border-blue-300';

              return (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] flex flex-col justify-between gap-1.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${badgeClass}`}>
                        <Icon size={10} />
                        {tier.service_tier_title || tier.service_name || tier.service_tier}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)] font-bold">
                        {tier.carrier_code || tier.courier_code}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[var(--text-primary)] leading-tight pt-0.5">
                      {tier.recommended_vendor_name || tier.courier_name}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {tier.estimated_days || '3-5 business days'}
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-[var(--border-soft)] flex items-baseline justify-between">
                    <span className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Rate:</span>
                    <span className="text-sm font-black text-[var(--brand-hover)]">
                      ₹{Math.round(tier.total).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Test Results Breakdown */}
      {testResults && (
        <div className="pt-3 border-t border-[var(--border-soft)] space-y-2.5">
          <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-[var(--text-primary)]">
            <span>Live Rate Quotes ({testResults.length})</span>
            <span className="text-xs text-[var(--text-muted)] font-semibold">Chg Wt: {testForm.actual_weight}kg</span>
          </div>

          {testResults.length === 0 ? (
            <div className="p-3.5 text-center text-xs sm:text-sm text-[var(--text-muted)] bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)]">
              No rates quoted. Verify zone mapping and weight slabs exist for this destination.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto scrollbar-thin">
              {testResults.map((opt, i) => (
                <div key={i} className="p-3.5 rounded-xl bg-[var(--bg-surface)]/90 border border-[var(--border-soft)] space-y-2.5 text-xs sm:text-sm">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-extrabold text-[var(--text-primary)] text-sm sm:text-base flex items-center gap-1.5">
                        <span>{opt.courier_name}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-[var(--text-primary)] font-mono text-[11px] font-bold">
                          {opt.carrier_code || opt.courier_code || opt.service_name}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                        {opt.estimated_days} • Zone {opt.zone || testZoneInfo?.zone || '—'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-base sm:text-lg font-black text-[var(--brand-hover)]">
                        ₹{opt.total?.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  {/* Breakdown Rows */}
                  <div className="space-y-1.5 text-xs sm:text-[13px] text-[var(--text-secondary)] border-t border-[var(--border-soft)] pt-2">
                    <div className="flex justify-between">
                      <span className="font-medium text-[var(--text-secondary)]">Base tariff:</span>
                      <span className="font-mono font-bold text-[var(--text-primary)]">₹{opt.base_rate?.toLocaleString('en-IN') || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-medium text-[var(--text-secondary)]">Fuel surcharge:</span>
                      <span className="font-mono font-bold text-[var(--text-primary)]">₹{opt.fuel_surcharge?.toLocaleString('en-IN') || '0'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-medium text-[var(--text-secondary)]">GST:</span>
                      <span className="font-mono font-bold text-[var(--text-primary)]">₹{opt.gst_amount?.toLocaleString('en-IN') || '0'}</span>
                    </div>
                  </div>

                  {/* Margin Badge */}
                  <div className="pt-2 flex items-center justify-between text-xs border-t border-[var(--border-soft)]">
                    <span className="text-[var(--text-muted)] font-medium">Applied Margin:</span>
                    <span className={`px-2.5 py-0.5 rounded font-bold ${
                      isMarginOverridden ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-900' : 'bg-slate-200 dark:bg-white/10 text-[var(--text-primary)]'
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
      <div className="pt-2.5 border-t border-dashed border-[var(--border-soft)] text-xs text-[var(--text-muted)] flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
        <span>
          Reflects {activePartner?.name || 'vendor'}&rsquo;s margin override and inherited GST default — live.
        </span>
      </div>
    </div>
  );
}
