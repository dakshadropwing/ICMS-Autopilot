'use client';

import React, { useMemo, useState, useEffect, useCallback, type ReactNode } from 'react';
import {
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  CourierOption,
  pricingApi,
  deliveryPartnersApi,
  pricingAdminApi,
} from '@/lib/api';
import {
  Truck,
  Layers,
  Percent,
  Fuel,
  Activity,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  ArrowUpRight,
  RefreshCw,
  Upload,
  Plus,
  Download,
  Sliders,
  Calculator,
  ChevronRight,
  Info,
  Zap,
  Check,
  X,
  Globe,
  FileSpreadsheet,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Search,
  Scale,
  Copy,
  ExternalLink,
  SlidersHorizontal,
  Sparkles,
  Tag as TagIcon,
} from 'lucide-react';
import { Button, cn } from '@uniex/shared-ui';
import SearchableCountrySelect from '../SearchableCountrySelect';
import CourierLogo from '@/components/CourierLogo';

/* ── Formatting ─────────────────────────────────────────────────────────── */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
export const num = new Intl.NumberFormat('en-IN');
export const formatInr = (value: number | null | undefined) => inr.format(value ?? 0);

/* ── Colour system (identical to CRM) ───────────────────────────────────── */

export type Tone =
  | 'brand'
  | 'sky'
  | 'indigo'
  | 'violet'
  | 'amber'
  | 'orange'
  | 'teal'
  | 'rose'
  | 'red'
  | 'slate';

export interface ToneClasses {
  badge: string;
  solid: string;
  text: string;
  avatar: string;
  icon: string;
  tint: string;
  tintBorder: string;
}

export const TONES: Record<Tone, ToneClasses> = {
  brand: {
    badge: 'bg-[color-mix(in_srgb,var(--brand-primary)_9%,white)] text-[var(--brand-hover)] ring-[color-mix(in_srgb,var(--brand-primary)_25%,white)] dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30',
    solid: 'bg-[var(--brand-primary)]',
    text: 'text-[var(--brand-hover)] dark:text-emerald-300',
    avatar: 'bg-[var(--brand-primary)] text-white',
    icon: 'bg-[var(--brand-primary)] text-white',
    tint: 'bg-[color-mix(in_srgb,var(--brand-primary)_7%,white)] dark:bg-emerald-500/10',
    tintBorder: 'border-[color-mix(in_srgb,var(--brand-primary)_16%,white)] dark:border-emerald-400/15',
  },
  sky: {
    badge: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30',
    solid: 'bg-sky-500',
    text: 'text-sky-700 dark:text-sky-300',
    avatar: 'bg-sky-600 text-white',
    icon: 'bg-sky-500 text-white',
    tint: 'bg-sky-50 dark:bg-sky-500/10',
    tintBorder: 'border-sky-100 dark:border-sky-400/15',
  },
  indigo: {
    badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30',
    solid: 'bg-indigo-500',
    text: 'text-indigo-700 dark:text-indigo-300',
    avatar: 'bg-indigo-600 text-white',
    icon: 'bg-indigo-500 text-white',
    tint: 'bg-indigo-50 dark:bg-indigo-500/10',
    tintBorder: 'border-indigo-100 dark:border-indigo-400/15',
  },
  violet: {
    badge: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/30',
    solid: 'bg-violet-500',
    text: 'text-violet-700 dark:text-violet-300',
    avatar: 'bg-violet-600 text-white',
    icon: 'bg-violet-500 text-white',
    tint: 'bg-violet-50 dark:bg-violet-500/10',
    tintBorder: 'border-violet-100 dark:border-violet-400/15',
  },
  amber: {
    badge: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30',
    solid: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
    avatar: 'bg-amber-700 text-white',
    icon: 'bg-amber-500 text-white',
    tint: 'bg-amber-50 dark:bg-amber-500/10',
    tintBorder: 'border-amber-100 dark:border-amber-400/15',
  },
  orange: {
    badge: 'bg-orange-50 text-orange-700 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-400/30',
    solid: 'bg-orange-500',
    text: 'text-orange-700 dark:text-orange-300',
    avatar: 'bg-orange-700 text-white',
    icon: 'bg-orange-500 text-white',
    tint: 'bg-orange-50 dark:bg-orange-500/10',
    tintBorder: 'border-orange-100 dark:border-orange-400/15',
  },
  teal: {
    badge: 'bg-teal-50 text-teal-700 ring-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/30',
    solid: 'bg-teal-500',
    text: 'text-teal-700 dark:text-teal-300',
    avatar: 'bg-teal-600 text-white',
    icon: 'bg-teal-500 text-white',
    tint: 'bg-teal-50 dark:bg-teal-500/10',
    tintBorder: 'border-teal-100 dark:border-teal-400/15',
  },
  rose: {
    badge: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30',
    solid: 'bg-rose-500',
    text: 'text-rose-700 dark:text-rose-300',
    avatar: 'bg-rose-600 text-white',
    icon: 'bg-rose-500 text-white',
    tint: 'bg-rose-50 dark:bg-rose-500/10',
    tintBorder: 'border-rose-100 dark:border-rose-400/15',
  },
  red: {
    badge: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/30',
    solid: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
    avatar: 'bg-red-600 text-white',
    icon: 'bg-red-500 text-white',
    tint: 'bg-red-50 dark:bg-red-500/10',
    tintBorder: 'border-red-100 dark:border-red-400/15',
  },
  slate: {
    badge: 'bg-[var(--bg-surface)] text-[var(--text-secondary)] ring-slate-200 dark:bg-[var(--bg-card)]/5 dark:text-slate-300 dark:ring-white/10',
    solid: 'bg-slate-400',
    text: 'text-[var(--text-secondary)] dark:text-slate-300',
    avatar: 'bg-slate-600 text-white',
    icon: 'bg-slate-500 text-white',
    tint: 'bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5',
    tintBorder: 'border-slate-100 dark:border-white/10',
  },
};

/* ── Shared UI building blocks ─────────────────────────────────────────── */

export function IconChip({
  icon: Icon,
  tone,
  size = 'md',
}: {
  icon: React.ElementType;
  tone: Tone;
  size?: 'md' | 'lg';
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center',
        size === 'lg' ? 'size-10 rounded-xl' : 'size-8 rounded-lg',
        TONES[tone].icon,
        'shadow-xs'
      )}
    >
      <Icon size={size === 'lg' ? 20 : 16} aria-hidden="true" />
    </span>
  );
}

export function Tag({
  tone,
  children,
  className,
}: {
  tone: ToneClasses;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        tone.badge,
        className
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  title,
  icon: Icon,
  tone,
  action,
  className,
  children,
}: {
  title: string;
  icon: React.ElementType;
  tone: Tone;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        '@container flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]',
        className
      )}
    >
      <header
        className={cn(
          'mb-3 flex min-h-[3.5rem] flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-t-xl border-b px-4 py-2',
          TONES[tone].tint,
          TONES[tone].tintBorder
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <IconChip icon={Icon} tone={tone} />
          <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
            {title}
          </h2>
        </div>
        {action}
      </header>
      <div className="flex-1 px-4 pb-4">{children}</div>
    </section>
  );
}

export function PanelLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md text-[13px] font-medium text-[var(--brand-hover)] hover:underline dark:text-emerald-300"
    >
      {children}
      <ArrowUpRight size={14} aria-hidden="true" />
    </button>
  );
}

/* ── Inline SVG Sparkline ───────────────────────────────────────────────── */

function MiniSparkline({
  values,
  tone,
}: {
  values: number[];
  tone: Tone;
}) {
  const w = 64;
  const h = 24;
  if (!values || values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const pad = 2;

  const points = values.map((v, i) => {
    const x = pad + (i * (w - pad * 2)) / (values.length - 1);
    const y = h - pad - ((v - min) / range) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD = `M ${points.join(' L ')}`;
  const strokeColor =
    tone === 'brand'
      ? '#2e7d32'
      : tone === 'sky'
        ? '#0284c7'
        : tone === 'indigo'
          ? '#4f46e5'
          : tone === 'amber'
            ? '#d97706'
            : tone === 'teal'
              ? '#0d9488'
              : '#64748b';

  return (
    <svg width={w} height={h} className="shrink-0 overflow-visible" aria-hidden="true">
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ── KPI Strip ──────────────────────────────────────────────────────────── */

export interface PricingKpiData {
  activeCarriers: number;
  totalCarriers: number;
  totalZones: number;
  totalSlabs: number;
  globalMargin: number;
  avgFuelSurcharge: number;
  healthScore: number;
  criticalIssues: number;
}

export function PricingKpiStrip({
  data,
  onNavigateTab,
}: {
  data: PricingKpiData;
  onNavigateTab: (tab: 'rates' | 'rules' | 'import' | 'overview' | 'calculator') => void;
}) {
  const kpis = [
    {
      key: 'carriers',
      label: 'Active Carriers',
      value: `${data.activeCarriers} / ${data.totalCarriers}`,
      note: data.activeCarriers === data.totalCarriers ? '100% operational' : `${data.totalCarriers - data.activeCarriers} disabled`,
      noteTone: (data.activeCarriers === data.totalCarriers ? 'brand' : 'amber') as Tone,
      icon: Truck,
      tone: 'brand' as Tone,
      spark: [2, 3, 4, 4, 5, data.activeCarriers],
      title: 'View all delivery partners',
      onClick: () => onNavigateTab('overview'),
    },
    {
      key: 'zones',
      label: 'Mapped Zones',
      value: num.format(data.totalZones),
      note: 'Global destinations',
      noteTone: 'sky' as Tone,
      icon: Globe,
      tone: 'sky' as Tone,
      spark: [8, 10, 12, 14, 15, data.totalZones],
      title: 'Inspect destination zone matrix',
      onClick: () => onNavigateTab('rates'),
    },
    {
      key: 'slabs',
      label: 'Weight Slabs',
      value: num.format(data.totalSlabs),
      note: 'Weight breaks active',
      noteTone: 'indigo' as Tone,
      icon: Layers,
      tone: 'indigo' as Tone,
      spark: [60, 80, 110, 125, 140, data.totalSlabs],
      title: 'Inspect slab rate cards',
      onClick: () => onNavigateTab('rates'),
    },
    {
      key: 'margin',
      label: 'Profit Margin',
      value: `${data.globalMargin.toFixed(1)}%`,
      note: 'Platform default floor',
      icon: Percent,
      tone: 'brand' as Tone,
      featured: true,
      title: 'Configure commercial profit margin',
      onClick: () => onNavigateTab('rules'),
    },
    {
      key: 'fuel',
      label: 'Avg Fuel Surcharge',
      value: `${data.avgFuelSurcharge.toFixed(1)}%`,
      note: 'Carrier surcharge',
      noteTone: 'amber' as Tone,
      icon: Fuel,
      tone: 'amber' as Tone,
      spark: [16, 17, 18.5, 18.0, 19.2, data.avgFuelSurcharge],
      title: 'Manage fuel surcharges',
      onClick: () => onNavigateTab('rules'),
    },
    {
      key: 'health',
      label: 'Rate Card Health',
      value: `${data.healthScore}%`,
      note: data.criticalIssues === 0 ? 'All rates verified' : `${data.criticalIssues} critical fixes needed`,
      noteTone: (data.criticalIssues === 0 ? 'teal' : 'red') as Tone,
      icon: Activity,
      tone: (data.criticalIssues === 0 ? 'teal' : 'red') as Tone,
      title: 'Review rate card anomalies & health',
      onClick: () => {
        const el = document.getElementById('tariff-health-audit-section');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      },
    },
  ];

  return (
    <div className="crm-smooth w-full">
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          const featured = kpi.featured;
          return (
            <li
              key={kpi.key}
              className="bg-[var(--bg-card)]"
            >
              <button
                type="button"
                onClick={kpi.onClick}
                title={kpi.title}
                className={cn(
                  'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-4 text-left transition-all focus-visible:relative focus-visible:z-10',
                  featured
                    ? 'bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] text-white hover:brightness-110'
                    : cn(TONES[kpi.tone].tint, 'hover:brightness-95 dark:hover:brightness-125')
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'text-[11px] font-semibold uppercase tracking-wider',
                      featured ? 'text-white/80' : 'text-[var(--text-subtle)]'
                    )}
                  >
                    {kpi.label}
                  </span>
                  {featured ? (
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-card)]/20 text-white">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                  ) : (
                    <IconChip icon={Icon} tone={kpi.tone} />
                  )}
                </span>
                <span className="mt-2.5 flex items-end justify-between gap-2">
                  <span
                    className={cn(
                      'text-[26px] font-bold leading-none tracking-tight tabular-nums',
                      featured ? 'text-white' : 'text-[var(--text-primary)]'
                    )}
                  >
                    {kpi.value}
                  </span>
                  {!featured && kpi.spark && (
                    <MiniSparkline values={kpi.spark} tone={kpi.tone} />
                  )}
                </span>
                <span
                  className={cn(
                    'mt-2.5 flex items-center gap-1.5 text-xs',
                    featured
                      ? 'text-white/85'
                      : kpi.noteTone
                        ? TONES[kpi.noteTone].text
                        : 'text-[var(--text-subtle)]'
                  )}
                >
                  <span className="truncate font-medium">{kpi.note}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Panel 1: Carrier Portfolio & Network Matrix ────────────────────────── */

export const CARRIER_BRAND_CONFIG: Record<
  string,
  {
    badge: string;
    borderAccent: string;
  }
> = {
  DHL: {
    badge: 'bg-[#FFCC00] text-[#D40511] font-black border border-[#D40511]/30 shadow-2xs',
    borderAccent: 'border-l-[3px] border-l-[#FFCC00]',
  },
  FEDEX: {
    badge: 'bg-gradient-to-r from-[#4D148C] to-[#FF6200] text-white font-black shadow-2xs',
    borderAccent: 'border-l-[3px] border-l-[#4D148C]',
  },
  ATLANTIC: {
    badge: 'bg-gradient-to-r from-sky-600 to-blue-700 text-white font-black shadow-2xs',
    borderAccent: 'border-l-[3px] border-l-sky-500',
  },
  UPS: {
    badge: 'bg-[#351C15] text-[#FFB500] font-black border border-[#FFB500]/30 shadow-2xs',
    borderAccent: 'border-l-[3px] border-l-[#FFB500]',
  },
  ARAMEX: {
    badge: 'bg-[#E31B23] text-white font-black shadow-2xs',
    borderAccent: 'border-l-[3px] border-l-[#E31B23]',
  },
  AFTERSHIP: {
    badge: 'bg-[#FF5A00] text-white font-black shadow-2xs',
    borderAccent: 'border-l-[3px] border-l-[#FF5A00]',
  },
};

export function CarrierPortfolioPanel({
  partners,
  activePartnerCode,
  onSelectPartner,
  onToggleActive,
  onOpenAddModal,
  onNavigateTab,
}: {
  partners: DeliveryPartner[];
  activePartnerCode: string;
  onSelectPartner: (code: string) => void;
  onToggleActive: (partner: DeliveryPartner, active: boolean) => void;
  onOpenAddModal: () => void;
  onNavigateTab?: (tab: 'rates' | 'rules' | 'overview' | 'calculator' | 'import') => void;
}) {
  return (
    <Panel
      title="Carrier Network Portfolio"
      icon={Truck}
      tone="brand"
      action={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact text-xs"
            onClick={onOpenAddModal}
          >
            <Plus size={13} className="mr-1" />
            Add Carrier
          </Button>
        </div>
      }
      className="lg:col-span-2 @4xl:col-span-2"
    >
      <div className="space-y-3">
        <p className="text-xs text-[var(--text-subtle)]">
          Select any carrier to manage its live tariff sheets, zone mappings, and specific fuel indices.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {partners.map((p) => {
            const isSelected = p.code === activePartnerCode;
            const isRateCard = p.pricing_mode !== 'DERIVED';
            const codeKey = (p.code || '').toUpperCase();
            const brand = CARRIER_BRAND_CONFIG[codeKey] || {
              badge: isSelected
                ? 'bg-[var(--brand-primary)] text-white font-bold'
                : 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] dark:bg-slate-700 dark:text-slate-100 font-bold',
              borderAccent: isSelected ? 'border-l-[3px] border-l-[var(--brand-primary)]' : '',
            };

            return (
              <div
                key={p.code}
                onClick={() => onSelectPartner(p.code)}
                className={cn(
                  'group relative flex flex-col justify-between p-3.5 rounded-xl border transition-all cursor-pointer text-left',
                  brand.borderAccent,
                  isSelected
                    ? 'border-[var(--brand-primary)] bg-[color-mix(in_srgb,var(--brand-primary)_6%,white)] dark:bg-[color-mix(in_srgb,var(--brand-primary)_15%,black)] shadow-xs ring-1 ring-[var(--brand-primary)]/30'
                    : 'border-[var(--border-default)] bg-[var(--bg-card)] hover:border-[var(--border-strong)] hover:shadow-2xs'
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CourierLogo name={p.code} size={22} className="shrink-0" />
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded text-[11px] font-mono uppercase tracking-wider shrink-0',
                          brand.badge
                        )}
                      >
                        {p.code}
                      </span>
                      <span className="font-semibold text-sm text-[var(--text-primary)] truncate max-w-[120px]">
                        {p.name}
                      </span>
                      {isSelected && (
                        <span className="hidden xl:inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.2 rounded-full border border-emerald-200 dark:border-emerald-500/20">
                          <Check size={9} strokeWidth={3} />
                          Active
                        </span>
                      )}
                    </div>

                    {/* Instant Active Toggle */}
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="relative inline-flex items-center cursor-pointer shrink-0 ml-auto"
                      title={p.is_active ? 'Carrier is Active' : 'Carrier is Disabled'}
                    >
                      <input
                        type="checkbox"
                        checked={p.is_active}
                        onChange={(e) => onToggleActive(p, e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-8 h-4 bg-slate-200 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white dark:border-white/10 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[var(--bg-card)] after:border-[var(--border-strong)] after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>

                  {/* Mode & Details */}
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-[var(--text-secondary)] mb-3">
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded font-medium',
                        isRateCard ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300'
                      )}
                    >
                      {isRateCard ? 'Matrix Tariff' : `Derived (${p.derived_reference || 'REF'})`}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Fuel size={11} className="text-amber-500" />
                      Fuel: {p.fuel_percentage ?? 0}%
                    </span>
                  </div>
                </div>

                {/* Footer metrics and quick links */}
                <div className="pt-2 border-t border-[var(--border-default)]/70 flex items-center justify-between text-xs text-[var(--text-subtle)]">
                  <div className="flex items-center gap-3">
                    <span title="Configured destination zones" className="inline-flex items-center gap-1">
                      <Globe size={11} className="text-sky-500" />
                      <strong className="text-[var(--text-primary)] font-semibold">{p.zone_count ?? 0}</strong> zones
                    </span>
                    <span title="Calibrated rate slabs" className="inline-flex items-center gap-1">
                      <Layers size={11} className="text-indigo-500" />
                      <strong className="text-[var(--text-primary)] font-semibold">{p.slab_count ?? 0}</strong> slabs
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {onNavigateTab && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectPartner(p.code);
                          onNavigateTab('rates');
                        }}
                        className="text-[11px] font-bold text-[var(--brand-hover)] dark:text-emerald-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        Manage Rates <ChevronRight size={11} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

/* ── Panel 2: Automated Tariff Health & Anomaly Detector ───────────────── */

export interface TariffAnomaly {
  id: string;
  level: 'critical' | 'warning' | 'optimal';
  title: string;
  description: string;
  carrierCode?: string;
  actionLabel?: string;
  actionTab?: 'rates' | 'rules' | 'import';
}

export function AutomatedTariffHealthPanel({
  activePartner,
  zones,
  slabs,
  allPartners,
  globalConfig,
  onNavigateTab,
  onRefresh,
}: {
  activePartner: DeliveryPartner | null;
  zones: PartnerZone[];
  slabs: PartnerRateSlab[];
  allPartners: DeliveryPartner[];
  globalConfig: Record<string, any>;
  onNavigateTab: (tab: 'rates' | 'rules' | 'import') => void;
  onRefresh: () => void;
}) {
  const [runningAudit, setRunningAudit] = useState(false);
  const [auditTimestamp, setAuditTimestamp] = useState<string>(() => new Date().toLocaleTimeString());
  const [activeFilter, setActiveFilter] = useState<'all' | 'critical' | 'warning'>('all');

  // Deep automated audit rules computation
  const { anomalies, score } = useMemo(() => {
    const list: TariffAnomaly[] = [];
    if (!activePartner) return { anomalies: [], score: 100 };

    // 1. Slab Existence Check
    if (activePartner.pricing_mode === 'RATE_CARD') {
      if (slabs.length === 0) {
        list.push({
          id: 'no-slabs',
          level: 'critical',
          title: 'Zero Rate Slabs Calibrated',
          description: `${activePartner.name} has 0 weight slabs. Rate calculation will fail for all shipments.`,
          carrierCode: activePartner.code,
          actionLabel: 'Upload Rate Card',
          actionTab: 'import',
        });
      } else {
        // 2. Monotonicity / Inversion Check
        const zoneSlabMap: Record<string, PartnerRateSlab[]> = {};
        for (const slab of slabs) {
          const z = slab.zone || 'DEFAULT';
          if (!zoneSlabMap[z]) zoneSlabMap[z] = [];
          zoneSlabMap[z].push(slab);
        }

        let inversionsFound = 0;
        for (const [zCode, zSlabs] of Object.entries(zoneSlabMap)) {
          const sorted = [...zSlabs].sort((a, b) => (a.upto_weight_kg ?? 0) - (b.upto_weight_kg ?? 0));
          for (let i = 1; i < sorted.length; i++) {
            const prev = sorted[i - 1];
            const curr = sorted[i];
            const prevRate = prev.rate ?? prev.base_rate ?? 0;
            const currRate = curr.rate ?? curr.base_rate ?? 0;
            if (currRate < prevRate && currRate > 0) {
              inversionsFound++;
              if (inversionsFound <= 2) {
                list.push({
                  id: `inversion-${zCode}-${curr.id}`,
                  level: 'critical',
                  title: `Tariff Inversion in Zone ${zCode}`,
                  description: `Slab ${curr.upto_weight_kg}kg (₹${currRate}) is cheaper than ${prev.upto_weight_kg}kg (₹${prevRate}). Ops will leak revenue.`,
                  carrierCode: activePartner.code,
                  actionLabel: 'Edit Slabs',
                  actionTab: 'rates',
                });
              }
            }
          }
        }
      }

      // 3. Zone Coverage Check
      if (zones.length === 0) {
        list.push({
          id: 'no-zones',
          level: 'critical',
          title: 'No Destination Zones Defined',
          description: `No geographic zones are mapped to ${activePartner.name}. Countries cannot resolve to rates.`,
          carrierCode: activePartner.code,
          actionLabel: 'Configure Zones',
          actionTab: 'rates',
        });
      }
    }

    // 4. Fuel Surcharge Check
    const fuel = activePartner.fuel_percentage ?? 0;
    if (fuel === 0) {
      list.push({
        id: 'missing-fuel',
        level: 'warning',
        title: '0% Jet Fuel Surcharge Defined',
        description: `${activePartner.name} has no fuel surcharge configured. Fluctuating airline jet costs may eat margin.`,
        carrierCode: activePartner.code,
        actionLabel: 'Update Surcharge',
        actionTab: 'rules',
      });
    }

    // 5. Margin Floor Check
    const partnerMargin = activePartner.margin_percentage ?? globalConfig.margin_percentage ?? 22;
    if (partnerMargin < 12) {
      list.push({
        id: 'low-margin',
        level: 'warning',
        title: `Margin Floor Warning (${partnerMargin}%)`,
        description: `Commercial margin is set below 12% safety threshold. High risk of operational erosion.`,
        carrierCode: activePartner.code,
        actionLabel: 'Review Margins',
        actionTab: 'rules',
      });
    }

    // 6. Optimal Confirmation
    if (list.length === 0) {
      list.push({
        id: 'all-optimal',
        level: 'optimal',
        title: 'Calibrated & Verification Passed',
        description: `${activePartner.name} tariff matrices, monotonic weight curves, and surcharges meet enterprise dispatch standards.`,
      });
    }

    // Score deduction
    const criticals = list.filter((a) => a.level === 'critical').length;
    const warnings = list.filter((a) => a.level === 'warning').length;
    const computedScore = Math.max(0, 100 - criticals * 25 - warnings * 8);

    return { anomalies: list, score: computedScore };
  }, [activePartner, zones, slabs, globalConfig]);

  const handleRunAudit = () => {
    setRunningAudit(true);
    setTimeout(() => {
      onRefresh();
      setAuditTimestamp(new Date().toLocaleTimeString());
      setRunningAudit(false);
    }, 400);
  };

  const criticalCount = anomalies.filter((a) => a.level === 'critical').length;
  const warningCount = anomalies.filter((a) => a.level === 'warning').length;

  const filteredAnomalies = useMemo(() => {
    if (activeFilter === 'critical') return anomalies.filter((a) => a.level === 'critical');
    if (activeFilter === 'warning') return anomalies.filter((a) => a.level === 'warning');
    return anomalies;
  }, [anomalies, activeFilter]);

  return (
    <Panel
      title="Automated Tariff Health & Anomaly Detector"
      icon={Activity}
      tone={score >= 90 ? 'teal' : score >= 60 ? 'amber' : 'red'}
      action={
        <button
          onClick={handleRunAudit}
          disabled={runningAudit}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-surface)] transition-all cursor-pointer text-[var(--text-secondary)] shadow-2xs"
          title="Re-run real-time integrity audit"
        >
          <RefreshCw size={12} className={runningAudit ? 'animate-spin' : ''} />
          <span>{runningAudit ? 'Scanning...' : 'Re-Audit'}</span>
        </button>
      }
      className="lg:col-span-1 @4xl:col-span-1"
    >
      <div id="tariff-health-audit-section" className="space-y-3.5">
        {/* Health Score Meter */}
        <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]/80 dark:bg-[var(--bg-card)]/5 dark:border-white/10">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-[var(--text-secondary)] dark:text-slate-300 flex items-center gap-1.5">
              <ShieldCheck size={14} className={score >= 90 ? 'text-teal-600' : 'text-amber-600'} />
              Engine Health Score
            </span>
            <span
              className={cn(
                'text-base font-bold tabular-nums',
                score >= 90 ? 'text-teal-700 dark:text-teal-300' : score >= 60 ? 'text-amber-700 dark:text-amber-300' : 'text-rose-700 dark:text-rose-300'
              )}
            >
              {score}%
            </span>
          </div>

          {/* Progress bar */}
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[var(--bg-card)]/10 overflow-hidden">
            <div
              className={cn(
                'h-full transition-all duration-500 rounded-full',
                score >= 90 ? 'bg-teal-500' : score >= 60 ? 'bg-amber-500' : 'bg-rose-500'
              )}
              style={{ width: `${score}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mt-2">
            <span>
              {criticalCount} critical · {warningCount} warning
            </span>
            <span>Audited at {auditTimestamp}</span>
          </div>
        </div>

        {/* Severity Filter Pills */}
        <div className="flex items-center gap-1 text-[11px]">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={cn(
              'px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer',
              activeFilter === 'all'
                ? 'bg-slate-800 text-white dark:bg-[var(--bg-card)] dark:text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] dark:text-[var(--text-muted)]'
            )}
          >
            All ({anomalies.length})
          </button>
          {criticalCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter('critical')}
              className={cn(
                'px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer',
                activeFilter === 'critical'
                  ? 'bg-rose-600 text-white'
                  : 'text-rose-700 hover:bg-rose-50 dark:bg-rose-500/15'
              )}
            >
              Critical ({criticalCount})
            </button>
          )}
          {warningCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter('warning')}
              className={cn(
                'px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer',
                activeFilter === 'warning'
                  ? 'bg-amber-600 text-white'
                  : 'text-amber-700 hover:bg-amber-50 dark:bg-amber-500/15'
              )}
            >
              Warnings ({warningCount})
            </button>
          )}
        </div>

        {/* Anomaly Cards List */}
        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
          {filteredAnomalies.map((item) => (
            <div
              key={item.id}
              className={cn(
                'p-2.5 rounded-lg border text-xs transition-all',
                item.level === 'critical'
                  ? 'bg-rose-50/80 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-400/20 dark:text-rose-200'
                  : item.level === 'warning'
                    ? 'bg-amber-50/80 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-400/20 dark:text-amber-200'
                    : 'bg-emerald-50/80 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-400/20 dark:text-emerald-200'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5 min-w-0">
                  {item.level === 'critical' ? (
                    <AlertOctagon size={14} className="text-rose-600 mt-0.5 shrink-0" />
                  ) : item.level === 'warning' ? (
                    <AlertTriangle size={14} className="text-amber-600 mt-0.5 shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="text-emerald-600 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <h4 className="font-bold leading-tight">{item.title}</h4>
                    <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                {item.actionLabel && item.actionTab && (
                  <button
                    onClick={() => onNavigateTab(item.actionTab!)}
                    className="shrink-0 px-2 py-0.5 rounded bg-[var(--bg-card)] font-semibold text-[11px] shadow-2xs border border-current hover:opacity-80 transition-all cursor-pointer dark:bg-slate-900"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/* ── Panel 3: Embedded Live Rate Simulator & Quotation Sandbox ─────────── */

export function EmbeddedRateSandboxPanel({
  partners,
  activePartnerCode,
  onNavigateTab,
}: {
  partners: DeliveryPartner[];
  activePartnerCode: string;
  onNavigateTab?: (tab: 'rates' | 'rules' | 'overview' | 'calculator' | 'import') => void;
}) {
  const [destinationCountry, setDestinationCountry] = useState('United States');
  const [actualWeight, setActualWeight] = useState<number>(2.5);
  const [category, setCategory] = useState<'parcel' | 'documents'>('parcel');
  const [selectedCarrier, setSelectedCarrier] = useState<string>('ALL');

  const [calculating, setCalculating] = useState(false);
  const [results, setResults] = useState<CourierOption[] | null>(null);
  const [serviceTiers, setServiceTiers] = useState<CourierOption[] | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Quick Preset Handlers
  const applyPreset = (country: string, weight: number, cat: 'parcel' | 'documents') => {
    setDestinationCountry(country);
    setActualWeight(weight);
    setCategory(cat);
  };

  // Reactive calculation
  const runCalculation = useCallback(async () => {
    if (!destinationCountry || actualWeight <= 0) return;
    setCalculating(true);
    setCalcError(null);
    try {
      const res = await pricingApi.calculate({
        destination_country: destinationCountry,
        actual_weight: actualWeight,
        length: 10,
        width: 10,
        height: 10,
        category: category,
      });

      let opts = res.options || [];
      if (selectedCarrier !== 'ALL') {
        opts = opts.filter(
          (o) =>
            (o.carrier_code || o.courier_code || o.courier_name || '').toUpperCase() ===
            selectedCarrier.toUpperCase()
        );
      }
      setResults(opts);
      setServiceTiers(res.service_tiers || null);
    } catch (err: any) {
      setCalcError(err?.message || 'Rate calculation failed.');
      setResults([]);
      setServiceTiers(null);
    } finally {
      setCalculating(false);
    }
  }, [destinationCountry, actualWeight, category, selectedCarrier]);

  // Debounced auto-calculate when inputs change
  useEffect(() => {
    const timer = setTimeout(() => {
      runCalculation();
    }, 280);
    return () => clearTimeout(timer);
  }, [runCalculation]);

  // Identify Best Value (lowest landed cost)
  const lowestRate = useMemo(() => {
    if (!results || results.length === 0) return null;
    return Math.min(...results.map((r) => r.total));
  }, [results]);

  // Copy Quotation to Clipboard
  const handleCopyQuote = (opt: CourierOption) => {
    const code = opt.carrier_code || opt.courier_code || opt.courier_name;
    const text = `UNiEx Landed Rate Quotation
Destination: ${destinationCountry}
Chargeable Weight: ${actualWeight} kg (${category.toUpperCase()})
Carrier: ${opt.courier_name} (${code})
Transit Time: ${opt.estimated_days || '3-5 business days'}
---------------------------------
Base Freight:    ₹${Math.round(opt.base_rate)}
Fuel Surcharge:  ₹${Math.round(opt.fuel_surcharge)}
GST (18%):       ₹${Math.round(opt.gst)}
Landed Total:    ₹${Math.round(opt.total)} (₹${Math.round(opt.total / Math.max(actualWeight, 0.5))}/kg)
---------------------------------
Generated via UNiEx Pricing Intelligence`;

    navigator.clipboard.writeText(text);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  return (
    <Panel
      title="Live Rate Quotation Sandbox & Landed Cost Breakdown"
      icon={Calculator}
      tone="indigo"
      action={
        <div className="flex items-center gap-2">
          <button
            onClick={() => runCalculation()}
            disabled={calculating}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-surface)] transition-all cursor-pointer text-[var(--text-secondary)] shadow-2xs dark:bg-[var(--bg-card)]/5 dark:text-slate-300"
          >
            <RefreshCw size={12} className={calculating ? 'animate-spin' : ''} />
            <span>Recalculate</span>
          </button>
        </div>
      }
      className="lg:col-span-3 @4xl:col-span-3"
    >
      <div className="space-y-4">
        {/* Sandbox Controls Bar */}
        <div className="p-3.5 rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-soft)]/90 dark:bg-[var(--bg-card)]/5 dark:border-white/10 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          {/* Destination Country */}
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-[var(--text-secondary)] dark:text-slate-300 mb-1">
              Destination Country
            </label>
            <SearchableCountrySelect
              value={destinationCountry}
              onChange={(c: string) => setDestinationCountry(c)}
              placeholder="Search destination country..."
            />
          </div>

          {/* Weight */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] dark:text-slate-300 mb-1">
              Weight (kg)
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="1000"
                value={actualWeight}
                onChange={(e) => setActualWeight(parseFloat(e.target.value) || 0)}
                className="w-full bg-[var(--bg-card)] dark:bg-slate-900 border border-[var(--border-soft)] dark:border-white/10 rounded-lg px-3 py-2 text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
              />
              <span className="absolute right-3 top-2 text-xs font-medium text-[var(--text-muted)]">
                KG
              </span>
            </div>
          </div>

          {/* Package Category */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] dark:text-slate-300 mb-1">
              Category
            </label>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/80 dark:bg-[var(--bg-card)]/10 rounded-lg">
              <button
                type="button"
                onClick={() => setCategory('parcel')}
                className={cn(
                  'py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer',
                  category === 'parcel'
                    ? 'bg-[var(--bg-card)] dark:bg-slate-800 text-[var(--text-primary)] dark:text-white shadow-2xs'
                    : 'text-[var(--text-secondary)] dark:text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                Parcel / Cargo
              </button>
              <button
                type="button"
                onClick={() => setCategory('documents')}
                className={cn(
                  'py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer',
                  category === 'documents'
                    ? 'bg-[var(--bg-card)] dark:bg-slate-800 text-[var(--text-primary)] dark:text-white shadow-2xs'
                    : 'text-[var(--text-secondary)] dark:text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                Documents
              </button>
            </div>
          </div>

          {/* Target Carrier Filter */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] dark:text-slate-300 mb-1">
              Courier Filter
            </label>
            <select
              value={selectedCarrier}
              onChange={(e) => setSelectedCarrier(e.target.value)}
              className="w-full bg-[var(--bg-card)] dark:bg-slate-900 border border-[var(--border-soft)] dark:border-white/10 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 cursor-pointer"
            >
              <option value="ALL">Compare All Couriers</option>
              {partners.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Corridor Presets */}
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1 flex items-center gap-1">
            <Zap size={12} className="text-amber-500" /> Quick Presets:
          </span>
          {[
            { label: '🇺🇸 0.5kg Doc to USA', country: 'United States', weight: 0.5, cat: 'documents' as const },
            { label: '🇺🇸 2.5kg Box to USA', country: 'United States', weight: 2.5, cat: 'parcel' as const },
            { label: '🇬🇧 1.0kg Parcel to UK', country: 'United Kingdom', weight: 1.0, cat: 'parcel' as const },
            { label: '🇦🇪 5.0kg Sample to UAE', country: 'United Arab Emirates', weight: 5.0, cat: 'parcel' as const },
            { label: '🇩🇪 10kg Cargo to Germany', country: 'Germany', weight: 10.0, cat: 'parcel' as const },
            { label: '🇦🇺 20kg Freight to Australia', country: 'Australia', weight: 20.0, cat: 'parcel' as const },
          ].map((preset, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => applyPreset(preset.country, preset.weight, preset.cat)}
              className="px-2.5 py-1 rounded-full bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 hover:bg-slate-200 dark:hover:bg-[var(--bg-card)]/10 text-[var(--text-secondary)] dark:text-slate-300 font-medium transition-all cursor-pointer text-xs"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Calculation Status or Error */}
        {calcError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle size={14} />
            <span>{calcError}</span>
          </div>
        )}

        {/* Standardized Service Tiers (Customer & Booking Mapping) */}
        {serviceTiers && serviceTiers.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-soft)]/90 dark:bg-[var(--bg-card)]/5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] dark:text-white flex items-center gap-1.5">
                <Layers size={13} className="text-emerald-600" />
                <span>Standardized Service Tiers (Active Customer Routing)</span>
              </span>
              <span className="text-[11px] text-[var(--text-muted)] font-medium">Mapped from live carrier tariffs</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {serviceTiers.map((tier, idx) => {
                const tierCode = (tier.service_tier || '').toUpperCase();
                const isExpress = tierCode === 'EXPRESS';
                const isEconomy = tierCode === 'ECONOMY';
                const Icon = isExpress ? Zap : isEconomy ? TagIcon : Sparkles;
                const badgeClass = isExpress
                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-300/80'
                  : isEconomy
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border-emerald-300/80'
                    : 'bg-blue-100 dark:bg-blue-500/20 text-blue-900 dark:text-blue-300 border-blue-300/80';

                return (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-[var(--bg-card)] dark:bg-slate-900 border border-[var(--border-soft)] dark:border-white/10 flex flex-col justify-between gap-2 shadow-2xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${badgeClass}`}>
                          <Icon size={11} />
                          {tier.service_tier_title || tier.service_name || tier.service_tier}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)] font-bold">
                          {tier.carrier_code || tier.courier_code}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[var(--text-primary)] dark:text-white mt-1 leading-snug">
                        {tier.recommended_vendor_name || tier.courier_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] dark:text-slate-400 mt-0.5">
                        Transit: {tier.estimated_days || '3-5 business days'}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-[var(--border-soft)] dark:border-white/10 flex items-baseline justify-between">
                      <span className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Landed Total:</span>
                      <span className="text-sm font-black text-[var(--brand-hover)] dark:text-emerald-400">
                        ₹{Math.round(tier.total).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Results Matrix Table */}
        <div className="overflow-x-auto rounded-xl border border-[var(--border-default)]">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 text-[11px] uppercase font-bold text-[var(--text-secondary)] dark:text-[var(--text-muted)] border-b border-[var(--border-soft)] dark:border-white/10 tracking-wider">
              <tr>
                <th className="py-2.5 px-3">Carrier / Service</th>
                <th className="py-2.5 px-3 text-right">Base Charge</th>
                <th className="py-2.5 px-3 text-right">Fuel Surcharge</th>
                <th className="py-2.5 px-3 text-right">COVID / Fee</th>
                <th className="py-2.5 px-3 text-right">Margin (Applied)</th>
                <th className="py-2.5 px-3 text-right">GST (18%)</th>
                <th className="py-2.5 px-3 text-right font-black">Customer Total</th>
                <th className="py-2.5 px-3 text-center">Breakdown & Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5 bg-[var(--bg-card)] dark:bg-transparent">
              {calculating ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--text-muted)]">
                    <div className="flex items-center justify-center gap-2 font-medium">
                      <RefreshCw size={16} className="animate-spin text-emerald-600" />
                      <span>Calculating landed rates across all carriers...</span>
                    </div>
                  </td>
                </tr>
              ) : !results || results.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--text-muted)]">
                    No rate cards found matching {destinationCountry} for {actualWeight}kg.
                    <span className="block text-xs text-[var(--text-muted)] mt-1">
                      Check if the country is mapped to a zone in the active partner tariffs.
                    </span>
                  </td>
                </tr>
              ) : (
                results.map((opt, i) => {
                  const isBestValue = lowestRate !== null && opt.total === lowestRate;
                  const total = opt.total ?? 0;
                  const base = opt.base_rate ?? (total * 0.65);
                  const fuel = opt.fuel_surcharge ?? (total * 0.12);
                  const special = typeof opt.special_surcharges === 'object' && opt.special_surcharges !== null
                    ? Object.values(opt.special_surcharges as Record<string, number>).reduce((a, b) => a + (Number(b) || 0), 0)
                    : 0;
                  const gst = opt.gst ?? (total * 0.18);
                  const marginEst = Math.max(0, total - (base + fuel + special + gst));

                  // Composition splits
                  const basePct = Math.round((base / Math.max(total, 1)) * 100);
                  const fuelPct = Math.round((fuel / Math.max(total, 1)) * 100);
                  const marginPct = Math.round((marginEst / Math.max(total, 1)) * 100);
                  const gstPct = Math.max(0, 100 - (basePct + fuelPct + marginPct));
                  const isCopied = copiedCode === (opt.carrier_code || opt.courier_code || opt.courier_name);

                  return (
                    <tr
                      key={i}
                      className={cn(
                        'transition-colors hover:bg-[var(--bg-surface)]/80 dark:hover:bg-[var(--bg-card)]/5',
                        isBestValue && 'bg-emerald-50/40 dark:bg-emerald-500/10'
                      )}
                    >
                      {/* Carrier */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded font-mono font-bold text-xs bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/10 text-[var(--text-primary)] dark:text-slate-200">
                            {opt.carrier_code || opt.courier_code || 'EXPRESS'}
                          </span>
                          <div>
                            <span className="font-bold text-[var(--text-primary)] dark:text-white block leading-tight">
                              {opt.courier_name}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              Est: {opt.estimated_days || '3-5 business days'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Base */}
                      <td className="py-3 px-3 text-right tabular-nums text-[var(--text-secondary)] dark:text-slate-300">
                        {formatInr(base)}
                      </td>

                      {/* Fuel */}
                      <td className="py-3 px-3 text-right tabular-nums text-amber-800 dark:text-amber-300 font-medium">
                        {formatInr(fuel)}
                      </td>

                      {/* Covid/AWB */}
                      <td className="py-3 px-3 text-right tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-muted)]">
                        {special > 0 ? formatInr(special) : '—'}
                      </td>

                      {/* Margin */}
                      <td className="py-3 px-3 text-right tabular-nums text-emerald-800 dark:text-emerald-300 font-semibold">
                        {formatInr(marginEst)}
                        <span className="text-[10px] text-[var(--text-muted)] block font-normal">
                          ({marginPct}%)
                        </span>
                      </td>

                      {/* GST */}
                      <td className="py-3 px-3 text-right tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-muted)]">
                        {formatInr(gst)}
                      </td>

                      {/* Total Landed */}
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className="font-black text-sm text-[var(--text-primary)] dark:text-white block">
                          {formatInr(total)}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          ₹{(total / Math.max(actualWeight, 0.5)).toFixed(0)}/kg
                        </span>
                      </td>

                      {/* Breakdown mini bar & Action */}
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-center gap-2">
                          {isBestValue && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 border border-emerald-300">
                              ★ Best Value
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCopyQuote(opt)}
                            className={cn(
                              'p-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer flex items-center gap-1',
                              isCopied
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-[var(--bg-card)] dark:bg-[var(--bg-card)]/5 border-[var(--border-soft)] dark:border-white/10 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] dark:text-slate-300'
                            )}
                            title="Copy formatted quotation to clipboard"
                          >
                            {isCopied ? <Check size={12} /> : <Copy size={12} />}
                            <span className="text-[10px] hidden sm:inline">{isCopied ? 'Copied' : 'Quote'}</span>
                          </button>
                        </div>

                        {/* Proportional cost split bar */}
                        <div className="w-24 mx-auto h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden flex mt-1.5" title={`Base ${basePct}% · Fuel ${fuelPct}% · Margin ${marginPct}% · GST ${gstPct}%`}>
                          <div style={{ width: `${basePct}%` }} className="bg-sky-500 h-full" />
                          <div style={{ width: `${fuelPct}%` }} className="bg-amber-500 h-full" />
                          <div style={{ width: `${marginPct}%` }} className="bg-emerald-500 h-full" />
                          <div style={{ width: `${gstPct}%` }} className="bg-indigo-500 h-full" />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

/* ── Panel 4: Quick Automations & Batch Operations ──────────────────────── */

export function PricingAutomationsPanel({
  onNavigateTab,
  onOpenUploadModal,
  onOpenTestBench,
  onExportCsv,
  onBatchSyncFuel,
  onOpenMarginAdjuster,
}: {
  onNavigateTab: (tab: 'rates' | 'rules' | 'import' | 'overview' | 'calculator') => void;
  onOpenUploadModal: () => void;
  onOpenTestBench: () => void;
  onExportCsv: () => void;
  onBatchSyncFuel: () => void;
  onOpenMarginAdjuster?: () => void;
}) {
  const tools = [
    {
      title: 'Live Rate Calculator',
      desc: 'Simulate customer shipping prices, compare carriers side-by-side, and copy instant quotes.',
      icon: Calculator,
      tone: 'indigo' as Tone,
      action: onOpenTestBench,
      btnText: 'Open Calculator',
    },
    {
      title: 'Adjust Profit Margin',
      desc: 'Set baseline commercial profit margin (currently applied on top of carrier costs).',
      icon: Percent,
      tone: 'brand' as Tone,
      action: onOpenMarginAdjuster || (() => onNavigateTab('rules')),
      btnText: 'Adjust Margin',
    },
    {
      title: 'Sync Fuel Surcharges',
      desc: 'Update aviation fuel surcharge percentage across all active carriers in one click.',
      icon: Fuel,
      tone: 'amber' as Tone,
      action: onBatchSyncFuel,
      btnText: 'Sync Surcharge',
    },
    {
      title: 'Rate Sheet Importer',
      desc: 'Upload PDF or Excel rate sheets with automated OCR table extraction.',
      icon: Upload,
      tone: 'brand' as Tone,
      action: () => onNavigateTab('import'),
      btnText: 'Upload Sheet',
    },
    {
      title: 'Export Tariff Sheets',
      desc: 'Download all zones, weight slabs, and pricing rules as a CSV spreadsheet.',
      icon: Download,
      tone: 'teal' as Tone,
      action: onExportCsv,
      btnText: 'Export CSV',
    },
  ];

  return (
    <Panel
      title="Quick Actions & Pricing Tools"
      icon={Zap}
      tone="violet"
      className="lg:col-span-3 @4xl:col-span-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {tools.map((t, idx) => {
          const Icon = t.icon;
          return (
            <div
              key={idx}
              className={cn(
                'p-3.5 rounded-xl border flex flex-col justify-between transition-all hover:shadow-xs',
                TONES[t.tone].tint,
                TONES[t.tone].tintBorder
              )}
            >
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <IconChip icon={Icon} tone={t.tone} />
                  <h3 className="font-bold text-xs sm:text-sm text-[var(--text-primary)] leading-tight">
                    {t.title}
                  </h3>
                </div>
                <p className="text-[11px] text-[var(--text-subtle)] leading-relaxed mb-3">
                  {t.desc}
                </p>
              </div>

              <button
                type="button"
                onClick={t.action}
                className={cn(
                  'w-full py-1.5 px-3 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer',
                  t.tone === 'brand'
                    ? 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-hover)]'
                    : 'bg-[var(--bg-card)] dark:bg-[var(--bg-card)]/10 text-[var(--text-primary)] dark:text-slate-200 hover:bg-[var(--bg-surface)] border border-[var(--border-soft)] dark:border-white/10'
                )}
              >
                <span>{t.btnText}</span>
                <ChevronRight size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
