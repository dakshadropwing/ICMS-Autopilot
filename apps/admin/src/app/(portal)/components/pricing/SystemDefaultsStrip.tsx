'use client';

import React from 'react';
import { DeliveryPartner } from '@/lib/api';
import { ShieldCheck, Pencil } from 'lucide-react';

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
    overrideText = `${activePartner?.name || 'Vendor'} overrides margin → ${partnerMargin}% & GST → ${partnerGst}%`;
  } else if (hasMarginOverride) {
    overrideText = `${activePartner?.name || 'Vendor'} overrides margin → ${partnerMargin}%`;
  } else if (hasGstOverride) {
    overrideText = `${activePartner?.name || 'Vendor'} overrides GST → ${partnerGst}%`;
  }

  return (
    <div className="premium-bezel flex items-center gap-3 sm:gap-4 px-4 py-2 text-xs sm:text-sm flex-wrap">
      <div className="flex items-center gap-1.5 font-mono text-xs font-black uppercase tracking-wider text-slate-700">
        <ShieldCheck size={16} className="text-emerald-600" />
        <span>SYSTEM DEFAULTS</span>
      </div>

      <div className="h-4 w-px bg-slate-200 hidden sm:block" />

      <div className="flex items-center gap-1.5 text-xs sm:text-sm">
        <span className="text-slate-600 font-medium">GST:</span>
        <button
          type="button"
          onClick={() => onNavigateToChip?.('global')}
          className="font-bold text-slate-900 hover:text-[var(--brand-dark,var(--brand-hover))] hover:underline cursor-pointer"
          title="Click to view/edit Global Defaults"
        >
          {globalGst != null ? `${globalGst}%` : '18%'}
        </button>
      </div>

      <div className="h-4 w-px bg-slate-200" />

      <div className="flex items-center gap-2 text-xs sm:text-sm">
        <span className="text-slate-600 font-medium">Baseline margin:</span>
        <span className="font-bold text-slate-900">
          {globalMargin != null ? `${globalMargin}%` : '22%'}
        </span>
        <button
          type="button"
          onClick={() => onNavigateToChip?.('global')}
          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-slate-700 hover:text-[var(--brand-dark,var(--brand-hover))] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-all cursor-pointer ml-1 shadow-2xs"
          title="Jump to Global Defaults to edit baseline margin"
        >
          <Pencil size={12} className="text-slate-500" />
          <span>Edit Global Margin</span>
        </button>
      </div>

      {overrideText ? (
        <div className="ml-auto flex items-center gap-2 px-3.5 py-1 rounded-full text-xs sm:text-sm font-semibold bg-emerald-50 text-[var(--brand-dark,var(--brand-hover))] border border-[var(--brand-tint-border,#C6E6C9)] animate-fade-in">
          <span className="w-2 h-2 rounded-full bg-emerald-700 animate-pulse" />
          <span>{overrideText}</span>
          {onNavigateToChip && (
            <button
              type="button"
              onClick={() => onNavigateToChip('surcharges')}
              className="ml-1 underline font-bold text-xs text-[var(--brand-dark,var(--brand-hover))] hover:opacity-80 cursor-pointer"
            >
              Edit
            </button>
          )}
        </div>
      ) : (
        <div className="ml-auto flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200">
          <span className="w-2 h-2 rounded-full bg-slate-400" />
          <span>{activePartner?.name || 'Vendor'} inherits system defaults</span>
        </div>
      )}
    </div>
  );
}
