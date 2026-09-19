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
    <div className="flex items-center gap-2.5 sm:gap-3 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-sm text-xs flex-wrap">
      <div className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-wider text-slate-600">
        <ShieldCheck size={13} className="text-emerald-600" />
        <span>SYSTEM DEFAULTS</span>
      </div>

      <div className="h-4 w-px bg-slate-200 hidden sm:block" />

      <div className="flex items-center gap-1.5">
        <span className="text-slate-600">GST:</span>
        <button
          type="button"
          onClick={() => onNavigateToChip?.('global')}
          className="font-bold text-slate-800 hover:text-[var(--brand-dark,#1A4A22)] hover:underline cursor-pointer"
          title="Click to view/edit Global Defaults"
        >
          {globalGst != null ? `${globalGst}%` : '18%'}
        </button>
      </div>

      <div className="h-3 w-px bg-slate-200" />

      <div className="flex items-center gap-1.5">
        <span className="text-slate-600">Baseline margin:</span>
        <span className="font-bold text-slate-900">
          {globalMargin != null ? `${globalMargin}%` : '22%'}
        </span>
        <button
          type="button"
          onClick={() => onNavigateToChip?.('global')}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700 hover:text-[var(--brand-dark,#1A4A22)] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-all cursor-pointer ml-1"
          title="Jump to Global Defaults to edit baseline margin"
        >
          <Pencil size={11} className="text-slate-500" />
          <span>Edit Global Margin</span>
        </button>
      </div>

      {overrideText ? (
        <div className="ml-auto flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)] animate-fade-in">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-700 animate-pulse" />
          <span>{overrideText}</span>
          {onNavigateToChip && (
            <button
              type="button"
              onClick={() => onNavigateToChip('surcharges')}
              className="ml-1 underline font-bold text-[11px] text-[var(--brand-dark,#1A4A22)] hover:opacity-80 cursor-pointer"
            >
              Edit
            </button>
          )}
        </div>
      ) : (
        <div className="ml-auto flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
          <span>{activePartner?.name || 'Vendor'} inherits system defaults</span>
        </div>
      )}
    </div>
  );
}
