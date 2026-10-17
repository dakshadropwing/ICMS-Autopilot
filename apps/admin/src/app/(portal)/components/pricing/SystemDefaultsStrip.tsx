'use client';

import React from 'react';
import { DeliveryPartner } from '@/lib/api';
import { ShieldCheck, Pencil, ArrowUpRight } from 'lucide-react';
import { cn } from '@uniex/shared-ui';

interface SystemDefaultsStripProps {
  globalGst?: number | null;
  globalMargin?: number | null;
  activePartner?: DeliveryPartner | null;
  onNavigateToChip?: (chip: 'surcharges' | 'global') => void;
}

export default function SystemDefaultsStrip({
  globalGst = 18,
  globalMargin = 22,
  activePartner,
  onNavigateToChip,
}: SystemDefaultsStripProps) {
  const partnerGst = activePartner?.gst_percentage;
  const partnerMargin = activePartner?.margin_percentage;

  const hasMarginOverride =
    partnerMargin !== null &&
    partnerMargin !== undefined &&
    partnerMargin > 0 &&
    partnerMargin !== globalMargin;

  const hasGstOverride =
    partnerGst !== null &&
    partnerGst !== undefined &&
    partnerGst > 0 &&
    partnerGst !== globalGst;

  let overrideText: string | null = null;
  if (hasMarginOverride && hasGstOverride) {
    overrideText = `${activePartner?.name || 'Vendor'} overrides margin (${partnerMargin}%) & GST (${partnerGst}%)`;
  } else if (hasMarginOverride) {
    overrideText = `${activePartner?.name || 'Vendor'} overrides margin (${partnerMargin}%)`;
  } else if (hasGstOverride) {
    overrideText = `${activePartner?.name || 'Vendor'} overrides GST (${partnerGst}%)`;
  }

  return (
    <div className="crm-smooth flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-[var(--border-soft)]/90 dark:border-white/10 bg-[var(--bg-card)] dark:bg-slate-900/80 shadow-xs text-xs sm:text-sm flex-wrap">
      <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs text-[var(--text-subtle)]">
          <span className="flex size-6 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <ShieldCheck size={14} />
          </span>
          <span className="font-semibold text-[var(--text-primary)] dark:text-slate-200">System Defaults</span>
        </div>

        <div className="h-4 w-px bg-[var(--border-default)] hidden sm:block" />

        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-[var(--text-subtle)] font-medium">Global GST:</span>
          <button
            type="button"
            onClick={() => onNavigateToChip?.('global')}
            className="font-bold text-[var(--text-primary)] hover:text-[var(--brand-hover)] transition-colors cursor-pointer px-1.5 py-0.5 rounded bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-[var(--bg-card)]/5"
            title="Configure Global GST default"
          >
            {globalGst != null ? `${globalGst}%` : '18%'}
          </button>
        </div>

        <div className="h-4 w-px bg-[var(--border-default)] hidden sm:block" />

        <div className="flex items-center gap-2 text-xs">
          <span className="text-[var(--text-subtle)] font-medium">Baseline Margin:</span>
          <span className="font-bold text-[var(--text-primary)] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-[var(--brand-hover)] font-mono">
            {globalMargin != null ? `${globalMargin}%` : '22%'}
          </span>
          <button
            type="button"
            onClick={() => onNavigateToChip?.('global')}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--brand-hover)] bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 rounded-md transition-all cursor-pointer shadow-2xs"
            title="Jump to Global Defaults"
          >
            <Pencil size={11} className="text-[var(--text-muted)]" />
            <span>Edit</span>
          </button>
        </div>
      </div>

      {/* Override or Inherit status */}
      <div className="ml-auto flex items-center">
        {overrideText ? (
          <div className="flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-[var(--brand-hover)] border border-[var(--brand-hover)]/30 animate-fade-in">
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
            <span>{overrideText}</span>
            {onNavigateToChip && (
              <button
                type="button"
                onClick={() => onNavigateToChip('surcharges')}
                className="ml-1 inline-flex items-center text-xs font-bold underline hover:opacity-80 cursor-pointer"
              >
                Modify <ArrowUpRight size={11} />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium text-[var(--text-secondary)] dark:text-slate-300 bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10">
            <span className={cn('size-1.5 rounded-full', activePartner?.pricing_mode === 'DERIVED' ? 'bg-purple-500' : 'bg-emerald-500')} />
            <span>
              {activePartner?.pricing_mode === 'DERIVED'
                ? `${activePartner?.name || 'Selected carrier'} derives from ${activePartner?.derived_reference || 'DHL'} with standard system defaults`
                : `${activePartner?.name || 'Selected carrier'} inherits standard system defaults`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
