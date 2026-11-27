'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { shipmentsApi } from '@/lib/api';
import {
  VendorComparison, VendorOption, badgesFor, canConfirm, formatMoney, formatText, isCurrent, optionKey,
  rateAgeText, reconcileSelection, restrictionsText, reviewSummary,
} from './vendorComparisonModel';

type Load = 'idle' | 'loading' | 'ready' | 'error';

const BADGE_STYLE: Record<string, string> = {
  recommended: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
  lowest_cost: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300 dark:border-blue-700',
  fastest: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 border-violet-300 dark:border-violet-700',
};

/** Compare eligible vendors/services side by side, then review and explicitly confirm one.
 *  Nothing is assigned until the admin confirms; a failed refresh never clears their selection. */
export default function VendorComparisonPanel({ shipmentId, onAssigned }: { shipmentId: number; onAssigned: () => void }) {
  const [load, setLoad] = useState<Load>('idle');
  const [data, setData] = useState<VendorComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedKey, setSelectedKeyState] = useState<string | null>(null);
  const selectedKeyRef = useRef<string | null>(null);
  const setSelectedKey = (key: string | null) => { selectedKeyRef.current = key; setSelectedKeyState(key); };
  const [reviewing, setReviewing] = useState(false);
  const [ackStale, setAckStale] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [atlanticLinehaul, setAtlanticLinehaul] = useState<'FEDEX' | 'UPS'>('FEDEX');

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev === 'ready' ? prev : 'loading'));
    setError(null);
    try {
      const next: VendorComparison = await shipmentsApi.getVendorOptions(shipmentId);
      setData(next);
      setLoad('ready');
      const kept = reconcileSelection(selectedKeyRef.current, next.options);
      if (kept.lost) {
        setReviewing(false);
        setNotice({ type: 'error', text: 'Your selected vendor and service are no longer offered. Choose again.' });
      }
      setSelectedKey(kept.key);
    } catch (err: any) {
      // Keep whatever was already shown (and selected); only surface the failure.
      setError(err?.message || 'Vendor rates could not be loaded.');
      setLoad((prev) => (prev === 'ready' ? 'ready' : 'error'));
    }
  }, [shipmentId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const selected: VendorOption | null = data?.options.find((o) => optionKey(o) === selectedKey) ?? null;

  const select = (o: VendorOption) => {
    setSelectedKey(optionKey(o));
    setReviewing(false);
    setAckStale(false);
    setNotice(null);
  };

  const confirm = async () => {
    if (!selected || !data) return;
    setConfirming(true);
    setNotice(null);
    try {
      const finalService = (selected.carrier_code || '').toUpperCase() === 'ATLANTIC'
        ? atlanticLinehaul
        : (selected.service_name || '');

      const updated = await shipmentsApi.confirmVendor(shipmentId, {
        carrier_code: selected.carrier_code,
        service_name: finalService,
        reviewed_vendor_cost: selected.vendor_cost,
        acknowledge_stale: selected.rate_stale && ackStale,
      });
      const awbInfo = updated.carrier_awb ? ` · 3PL Tracking: ${updated.carrier_awb}` : '';
      setNotice({ type: 'success', text: `Assigned ${updated.courier_name || selected.courier_name} · ${updated.service_name || finalService}${awbInfo}` });
      setReviewing(false);
      onAssigned();
      await refresh();
    } catch (err: any) {
      // The selection stays put so it can be re-reviewed (e.g. after a rate change) or retried.
      setNotice({ type: 'error', text: err?.message || 'Could not assign the vendor.' });
      setReviewing(false);
      void refresh();
    } finally {
      setConfirming(false);
    }
  };

  if (load === 'loading' || load === 'idle') {
    return (
      <div data-testid="vendor-compare-loading" className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] py-3">
        <Loader2 size={14} className="animate-spin" /> Loading vendor rates…
      </div>
    );
  }
  if (load === 'error' || !data) {
    return (
      <div data-testid="vendor-compare-error" className="flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl p-2.5">
        <AlertTriangle size={13} /> <span>{error}</span>
        <button onClick={() => void refresh()} className="ml-auto underline cursor-pointer">Retry</button>
      </div>
    );
  }

  const canAct = canConfirm({ option: selected, assignable: data.assignable, ackStale, busy: confirming, current: data.current });

  return (
    <div data-testid="vendor-compare" className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] text-[var(--text-secondary)]">{data.cost_basis}</span>
        <button onClick={() => void refresh()} className="text-xs font-bold text-[var(--brand-primary)] flex items-center gap-1 cursor-pointer">
          <RefreshCw size={12} /> Refresh rates
        </button>
      </div>

      {error && (
        <div data-testid="vendor-compare-refresh-error" className="text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-lg px-2.5 py-1.5">
          Could not refresh rates ({error}). Showing the last loaded comparison{selected ? '; your selection is kept' : ''}.
        </div>
      )}
      {!data.assignable && (
        <div className="text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-lg px-2.5 py-1.5">
          This shipment has been handed over, so its vendor can no longer be changed.
        </div>
      )}

      {data.options.length === 0 ? (
        <div data-testid="vendor-compare-empty" className="text-xs font-semibold text-[var(--text-secondary)] border border-dashed border-[var(--border-soft)] rounded-xl p-3">
          No eligible vendors have a rate for this destination and weight. Check the rate cards, then refresh.
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Eligible vendors">
          {data.options.map((o) => {
            const key = optionKey(o);
            const active = key === selectedKey;
            const current = isCurrent(o, data.current);
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`vendor-option-${o.carrier_code}`}
                disabled={!data.assignable}
                onClick={() => select(o)}
                className={`text-left rounded-xl border p-3 space-y-1.5 transition-all bg-[var(--bg-card)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                  active ? 'border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/30' : 'border-[var(--border-soft)] hover:border-[var(--brand-primary)]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-[var(--text-primary)]">{o.courier_name} <span className="text-[var(--text-muted)] font-bold">({o.carrier_code})</span></div>
                    <div className="text-xs font-semibold text-[var(--text-secondary)]">{formatText(o.service_name)}{o.service_tier ? ` · ${o.service_tier}` : ''}</div>
                  </div>
                  {current && <span className="text-[10px] font-black uppercase text-[var(--brand-primary)]">Assigned</span>}
                </div>
                <div className="flex flex-wrap gap-1">
                  {badgesFor(o).map((b) => (
                    <span key={b.key} data-testid={`badge-${b.key}`} className={`px-1.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide border ${BADGE_STYLE[b.key]}`}>{b.text}</span>
                  ))}
                  {o.rate_stale && <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black uppercase border bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-700">Rate may be outdated</span>}
                </div>
                <dl className="text-xs grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  <Row label="Vendor cost" value={formatMoney(o.vendor_cost, o.currency)} />
                  <Row label="Customer total" value={formatMoney(o.customer_total, o.currency)} />
                  <Row label="Transit" value={formatText(o.transit)} />
                  <Row label="Coverage" value={formatText(o.coverage)} />
                  <Row label="Service type" value={formatText(o.service_tier || o.service_name)} />
                  <Row label="Restrictions" value={restrictionsText(o)} />
                  <Row label="Rate card" value={rateAgeText(o)} />
                </dl>
                {o.recommended && o.recommendation_basis && (
                  <p data-testid="recommendation-basis" className="text-[11px] text-emerald-800 dark:text-emerald-300">{o.recommendation_basis}</p>
                )}
              </button>
            );
          })}
        </div>
      )}

      {data.unavailable_vendors.length > 0 && (
        <p className="text-[11px] text-[var(--text-secondary)]">
          Not offered: {data.unavailable_vendors.map((v) => `${v.courier_name} (${v.reason.toLowerCase()})`).join('; ')}
        </p>
      )}

      {notice && (
        <div data-testid="vendor-compare-notice" className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          notice.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
            : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60'}`}>
          {notice.type === 'success' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
          <span>{notice.text}</span>
        </div>
      )}

      {selected && data.assignable && (
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-hover)] p-3.5 space-y-3">
          {/* If Atlantic Courier is selected, let admin choose the 3PL linehaul carrier (FEDEX or UPS) */}
          {(selected.carrier_code || '').toUpperCase() === 'ATLANTIC' && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  Atlantic 3PL Linehaul Carrier:
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300">
                  Co-loader Routing
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Select which carrier linehaul Atlantic will book this consignment through:
              </p>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setAtlanticLinehaul('FEDEX')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    atlanticLinehaul === 'FEDEX'
                      ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/30'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)] hover:border-blue-400'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  FedEx Linehaul (FEDEX)
                </button>
                <button
                  type="button"
                  onClick={() => setAtlanticLinehaul('UPS')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    atlanticLinehaul === 'UPS'
                      ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/30'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)] hover:border-blue-400'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  UPS Linehaul (UPS)
                </button>
              </div>
              <div className="text-[11px] text-blue-800 dark:text-blue-300 font-medium">
                Active Selection: <strong>{atlanticLinehaul === 'FEDEX' ? 'FedEx' : 'UPS'} Linehaul</strong> — will book via Atlantic API ({atlanticLinehaul}) upon confirmation.
              </div>
            </div>
          )}

          {reviewing ? (
            <>
              <div data-testid="vendor-review" className="text-xs text-[var(--text-primary)] space-y-0.5">
                <div className="font-black uppercase tracking-wider text-[10px] text-[var(--text-muted)]">Review before confirming</div>
                {reviewSummary(selected, data.current).map((line) => <div key={line}>{line}</div>)}
                {(selected.carrier_code || '').toUpperCase() === 'ATLANTIC' && (
                  <div className="text-blue-700 dark:text-blue-300 font-bold">
                    Linehaul: Atlantic Cloud API ({atlanticLinehaul})
                  </div>
                )}
              </div>
              {selected.rate_stale && (
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <input type="checkbox" checked={ackStale} onChange={(e) => setAckStale(e.target.checked)} />
                  I accept that this rate card may be outdated.
                </label>
              )}
              <div className="flex gap-2">
                <button data-testid="vendor-confirm" onClick={confirm} disabled={!canAct}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 cursor-pointer flex items-center gap-1.5">
                  {confirming ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} Confirm assignment
                </button>
                <button onClick={() => setReviewing(false)} disabled={confirming} className="px-3 py-1.5 rounded-xl text-xs font-bold border border-[var(--border-soft)] text-[var(--text-primary)] cursor-pointer">Back</button>
              </div>
            </>
          ) : (
            <button data-testid="vendor-review-btn" onClick={() => setReviewing(true)} disabled={isCurrent(selected, data.current) && (selected.carrier_code || '').toUpperCase() !== 'ATLANTIC'}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-[var(--text-primary)] border border-[var(--border-soft)] disabled:opacity-40 cursor-pointer">
              {isCurrent(selected, data.current) && (selected.carrier_code || '').toUpperCase() !== 'ATLANTIC'
                ? 'Already assigned'
                : `Review ${(selected.carrier_code || '').toUpperCase() === 'ATLANTIC' ? `Atlantic Courier · ${atlanticLinehaul} Linehaul` : `${selected.courier_name} · ${formatText(selected.service_name)}`}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const unavailable = value === 'Unavailable';
  return (
    <>
      <dt className="text-[var(--text-muted)] font-bold">{label}</dt>
      <dd className={unavailable ? 'text-[var(--text-muted)] italic' : 'text-[var(--text-primary)] font-semibold'}>{value}</dd>
    </>
  );
}
