'use client';

import React, { useEffect, useState, useCallback, useMemo, type FormEvent } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  shipmentsApi, ShipmentOut,
  kycApi, KYCDoc, KYCUpdateRequest,
  addressesApi, SavedAddress,
  walletApi, WalletSummary, WalletTransaction,
  getApiBaseUrl,
} from '@/lib/api';
import {
  Package, ArrowRight, Search, ChevronRight, ChevronLeft,
  Phone, HelpCircle, AlertCircle, CheckCircle2,
  Truck, PackageSearch, RefreshCw, Send, MessageSquare,
  X, Clock, Sparkles, ShieldCheck, MapPin, Plus,
  Trash2, Upload, FileText, CheckCircle, AlertTriangle,
  Building, Home, Briefcase, FileUp, Loader2, Globe,
  Download, Receipt, FileSpreadsheet, Filter, ExternalLink, Headphones, User,
  CreditCard, Wallet, ArrowDownLeft, ArrowUpRight, Lock,
} from 'lucide-react';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import SavedAddressModal from '@/components/SavedAddressModal';
import { fadeUp, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

// ─── Constants ─────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = [
  'payment_pending', 'pending', 'booked', 'confirmed', 'pickup_assigned', 'assigned', 'driver_assigned',
  'picked_up', 'received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit',
  'customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared',
  'out_for_delivery', 'ndr',
];

const JOURNEY_STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled', statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up', statuses: ['picked_up', 'received_hub', 'weight_verified', 'manifested'] },
  { label: 'In Transit', statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay', statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery', statuses: ['out_for_delivery'] },
  { label: 'Delivered', statuses: ['delivered'] },
];

const STATUS_HUMAN: Record<string, string> = {
  payment_pending: 'Payment Pending',
  pending: 'Booking Confirmed (Pending)',
  booked: 'Booking Confirmed',
  confirmed: 'Booking Confirmed',
  pickup_assigned: 'Pickup Scheduled',
  assigned: 'Pickup Scheduled',
  driver_assigned: 'Pickup Scheduled',
  picked_up: 'Picked Up',
  received_hub: 'Picked Up (Hub Ingestion)',
  weight_verified: 'Picked Up (Weight Verified)',
  manifested: 'Picked Up (Manifested)',
  dispatched: 'In Transit (Dispatched)',
  in_transit: 'In Transit',
  arrived_destination: 'In Transit (Arrived Dest Hub)',
  customs_delay: 'Customs Delay',
  customs_issue: 'Customs Delay',
  customs_hold: 'Customs Delay',
  on_hold: 'Customs Delay (On Hold)',
  customs_cleared: 'Customs Cleared',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered ✓',
  cancelled: 'Shipment Cancelled',
  ndr: 'Non-Delivery Report (NDR)',
};

const STATUS_SHORT: Record<string, string> = {
  payment_pending: 'Payment Due',
  pending: 'Pending',
  booked: 'Booked',
  confirmed: 'Scheduled',
  assigned: 'Pickup Assigned',
  pickup_assigned: 'Pickup Assigned',
  picked_up: 'Picked Up',
  received_hub: 'Hub Inward',
  weight_verified: 'Weight Verified',
  awb_generated: 'AWB Ready',
  vendor_allocated: 'Linehaul Allocated',
  dispatched: 'Dispatched',
  in_transit: 'In Transit',
  customs_cleared: 'Customs Cleared',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  on_hold: 'On Hold',
  ndr: 'NDR Issue',
  returned: 'Returned',
  return_to_origin: 'RTO',
};

const STATUS_PILL: Record<string, string> = {
  payment_pending: 'bg-amber-50 text-amber-900 border border-amber-300 font-medium',
  pending: 'bg-[var(--brand-light)]   text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  booked: 'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  confirmed: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pickup_assigned: 'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  assigned: 'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  driver_assigned: 'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  picked_up: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  received_hub: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  weight_verified: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  manifested: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  dispatched: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  in_transit: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  arrived_destination: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  customs_delay: 'bg-rose-50    text-rose-700 border border-rose-200',
  customs_issue: 'bg-rose-50    text-rose-700 border border-rose-200',
  customs_hold: 'bg-rose-50    text-rose-700 border border-rose-200',
  on_hold: 'bg-[var(--brand-light)]   text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  customs_cleared: 'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  out_for_delivery: 'bg-[var(--brand-light)]     text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  delivered: 'bg-brand-light  text-brand border border-[#C6E6C9]',
  cancelled: 'bg-red-50     text-red-700 border border-red-200',
  ndr: 'bg-rose-50    text-rose-700 border border-rose-200',
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function statusToStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = JOURNEY_STEPS.length - 1; i >= 0; i--) {
    if (JOURNEY_STEPS[i].statuses.includes(s)) return i;
  }
  return 0;
}

function parseDate(ts: string | Date | null | undefined): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return isNaN(ts.getTime()) ? null : ts;
  let str = String(ts).trim();
  if (!str) return null;
  if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
    str = `${str}Z`;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function fmtDate(ts: string, withTime = false) {
  try {
    const d = parseDate(ts);
    if (!d) return '';
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
    if (withTime) {
      opts.hour = '2-digit';
      opts.minute = '2-digit';
      opts.hour12 = true;
    }
    return d.toLocaleDateString('en-IN', opts);
  } catch { return ''; }
}

function fmtPrice(p: number | null | undefined, cur = 'INR') {
  if (p === null || p === undefined) return null;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(p);
}

function exportShipmentsToCSV(shipments: ShipmentOut[], filename = 'uniex-my-shipments.csv') {
  if (!shipments.length) return;
  const headers = [
    'Booking Number',
    'AWB Number',
    'Status',
    'Courier Partner',
    'Origin City',
    'Destination Country',
    'Recipient Name',
    'Weight (kg)',
    'Total Price',
    'Currency',
    'Booking Date',
  ];

  const rows = shipments.map(s => {
    const dateStr = s.created_at ? new Date(s.created_at).toISOString().split('T')[0] : '';
    return [
      `"${s.booking_number || ''}"`,
      `"${s.awb_number || ''}"`,
      `"${STATUS_HUMAN[s.status] || s.status || ''}"`,
      `"${s.courier_name || ''}"`,
      `"${s.sender_city || 'India'}"`,
      `"${s.receiver_country || ''}"`,
      `"${(s.receiver_name || '').replace(/"/g, '""')}"`,
      s.chargeable_weight || s.actual_weight || '',
      s.total_price ?? '',
      `"${s.currency || 'INR'}"`,
      `"${dateStr}"`,
    ];
  });

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ─── Shipment progress bar ─────────────────────────────────────────────────────

function ShipmentProgress({ status }: { status: string }) {
  if (status === 'cancelled') {
    return (
      <div className="flex items-center gap-2 text-red-500 text-sm font-normal">
        <AlertCircle size={15} /> This shipment was cancelled
      </div>
    );
  }

  if (status === 'payment_pending') {
    return (
      <div className="flex items-center gap-2 text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2.5 rounded-2xl text-xs font-medium shadow-xs">
        <Clock size={15} className="text-amber-600 shrink-0 animate-pulse" />
        <span>Payment Pending — Complete payment to confirm booking and schedule doorstep pickup.</span>
      </div>
    );
  }

  const currentIdx = statusToStepIndex(status);

  return (
    <div>
      {/* Progress rail */}
      <div className="flex items-center">
        {JOURNEY_STEPS.map((step, i) => {
          const done = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex items-center flex-1 last:flex-none">
              {/* Dot */}
              <div
                className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center transition-all ${done ? 'bg-brand' :
                  current ? 'bg-brand ring-[3px] ring-brand-light' :
                    'bg-gray-100'
                  }`}
              >
                {done ? (
                  <CheckCircle2 size={12} className="text-white" strokeWidth={3} />
                ) : current ? (
                  <div className="w-2 h-2 bg-white rounded-full" />
                ) : null}
              </div>
              {/* Connector */}
              {i < JOURNEY_STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 transition-colors ${done ? 'bg-brand' : 'bg-gray-100'}`} />
              )}
            </div>
          );
        })}
      </div>

      {/* Labels — desktop */}
      <div className="hidden sm:flex mt-2">
        {JOURNEY_STEPS.map((step, i) => {
          const done = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex-1 last:flex-none text-center">
              <span className={`text-[10px] leading-tight font-normal ${current ? 'text-brand font-medium' :
                done ? 'text-gray-400' :
                  'text-gray-300'
                }`}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Current label — mobile only */}
      <p className="sm:hidden text-xs text-brand font-medium mt-2 text-center">
        {JOURNEY_STEPS[currentIdx]?.label ?? ''}
      </p>
    </div>
  );
}

// ─── Active shipment card ──────────────────────────────────────────────────────

function ActiveShipmentCard({ shipment }: { shipment: ShipmentOut }) {
  const from = shipment.sender_city ?? 'India';
  const to = shipment.receiver_country;
  const human = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill = STATUS_PILL[shipment.status] ?? 'bg-gray-50 text-gray-600';
  const isPaymentPending = shipment.status === 'payment_pending' || (shipment.payment_mode === 'prepaid_online' && shipment.payment_status === 'pending');

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] overflow-hidden">
      {/* Top row */}
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-brand-light rounded-xl flex items-center justify-center shrink-0">
            <Truck size={17} className="text-brand" strokeWidth={2} />
          </div>
          <div>
            <div className="flex items-center gap-1.5 font-medium text-ink text-base leading-tight">
              <span>{from}</span>
              <ChevronRight size={13} className="text-gray-300 shrink-0" strokeWidth={3} />
              <span>{to}</span>
            </div>
            <p className="text-xs text-ink-muted font-normal mt-0.5">
              {[shipment.courier_name, `#${shipment.booking_number}`].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <span className={`text-xs font-medium px-3 py-1 rounded-full shrink-0 ${pill}`}>
          {human}
        </span>
      </div>

      {/* Progress */}
      <div className="px-5 pb-4">
        <ShipmentProgress status={shipment.status} />
      </div>

      {/* ETA badge */}
      {shipment.estimated_days && !isPaymentPending && (
        <div className="px-5 pb-3 flex items-center gap-1.5">
          <Clock size={12} className="text-brand" strokeWidth={2.5} />
          <span className="text-xs text-ink-soft font-normal">
            Estimated delivery: <strong className="text-brand">{shipment.estimated_days}</strong>
          </span>
        </div>
      )}

      {/* Footer */}
      <div className="border-t border-gray-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-muted font-normal truncate">
          {shipment.awb_number
            ? <>AWB: <span className="font-mono text-ink-soft">{shipment.awb_number}</span></>
            : <span className="italic">{isPaymentPending ? 'Pending payment confirmation' : 'Tracking number not yet assigned'}</span>}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {isPaymentPending && (
            <Link
              href={`/pay/${shipment.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-1.5 rounded-xl shadow-xs transition-all"
            >
              Pay Now {shipment.total_price ? `(₹${shipment.total_price.toLocaleString('en-IN')})` : ''}
            </Link>
          )}
          <Link
            href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
            className="shrink-0 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-dark transition-colors"
          >
            Track shipment <ArrowRight size={13} strokeWidth={2.5} />
          </Link>
        </div>
      </div>
    </div>
  );
}

// ─── Recent shipment row ────────────────────────────────────────────────────────

function RecentShipmentRow({ shipment }: { shipment: ShipmentOut }) {
  const from = shipment.sender_city ?? 'India';
  const to = shipment.receiver_country;
  const statusLabel = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill = STATUS_PILL[shipment.status] ?? 'bg-gray-50 text-gray-600 border-gray-200';
  const isCompleted = shipment.status === 'delivered' || shipment.status === 'cancelled';
  const isPaymentPending = shipment.status === 'payment_pending' || (shipment.payment_mode === 'prepaid_online' && shipment.payment_status === 'pending');
  const price = fmtPrice(shipment.total_price, shipment.currency || 'INR');

  const sendAgainParams = new URLSearchParams({
    receiver_country: shipment.receiver_country,
    receiver_name: shipment.receiver_name,
    receiver_city: shipment.receiver_city ?? '',
  });

  return (
    <div className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-gray-100 hover:border-brand/30 hover:shadow-[var(--shadow-card)] transition-all">
      <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
        <div className="w-10 h-10 bg-[#F9FBF9] rounded-xl flex items-center justify-center shrink-0 border border-gray-100 group-hover:border-brand-light group-hover:bg-brand-light transition-colors mt-0.5 sm:mt-0">
          <Package size={17} className="text-brand" strokeWidth={2} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/dashboard/shipments/${shipment.id}`}
              className="flex items-center gap-1.5 text-ink hover:text-brand font-medium text-sm leading-snug transition-colors"
            >
              <span>{from}</span>
              <ChevronRight size={12} className="text-gray-300 shrink-0" strokeWidth={3} />
              <span>{to}</span>
            </Link>
            <span className={`inline-flex items-center text-[11px] font-medium px-2.5 py-0.5 rounded-full border whitespace-nowrap ${pill}`}>
              {statusLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-[#8A928A]">
            <span className="font-mono text-ink-soft font-medium">{shipment.booking_number}</span>
            {shipment.awb_number && (
              <>
                <span>·</span>
                <span className="font-mono text-brand">AWB: {shipment.awb_number}</span>
              </>
            )}
            {shipment.courier_name && (
              <>
                <span>·</span>
                <span className="font-normal text-ink-soft">{shipment.courier_name}</span>
              </>
            )}
            {price && (
              <>
                <span>·</span>
                <span className="font-medium text-ink">{price}</span>
              </>
            )}
            <span>·</span>
            <span>{fmtDate(shipment.created_at)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-50 w-full sm:w-auto justify-end">
        {isPaymentPending && (
          <Link
            href={`/pay/${shipment.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-white bg-amber-500 hover:bg-amber-600 px-3 py-1.5 rounded-xl shadow-xs transition-all"
            title="Complete pending payment"
          >
            <CreditCard size={12} /> Pay Now
          </Link>
        )}

        <Link
          href={`/receipt?booking=${encodeURIComponent(shipment.booking_number)}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-brand bg-gray-50 hover:bg-brand-light px-2.5 py-1.5 rounded-xl border border-gray-200 transition-all"
          title="View & print invoice receipt"
        >
          <Receipt size={12} /> Receipt
        </Link>

        <Link
          href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand bg-brand-light hover:bg-brand hover:text-white px-2.5 py-1.5 rounded-xl transition-all"
          title="Track live timeline"
        >
          Track <ArrowRight size={12} strokeWidth={2.5} />
        </Link>

        {isCompleted ? (
          <Link
            href={`/book?${sendAgainParams.toString()}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-ink bg-gray-50 hover:bg-gray-100 px-2.5 py-1.5 rounded-xl border border-gray-200 transition-all"
            title="Send again to same destination"
          >
            <RefreshCw size={11} strokeWidth={2.5} /> Again
          </Link>
        ) : (
          <Link
            href={`/dashboard/shipments/${shipment.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-ink bg-gray-50 hover:bg-gray-100 px-2.5 py-1.5 rounded-xl border border-gray-200 transition-all"
            title="View shipment details"
          >
            Details
          </Link>
        )}
      </div>
    </div>
  );
}

// ─── First-time onboarding modal ───────────────────────────────────────────────

function OnboardingModal({ onClose }: { onClose: () => void }) {
  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 sm:p-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <div
          className="absolute inset-0 bg-black/30 backdrop-blur-sm"
          onClick={onClose}
        />

        <motion.div
          className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl"
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ type: 'spring', damping: 24, stiffness: 300 }}
        >
          <div className="bg-gradient-to-br from-brand to-brand-dark px-6 pt-8 pb-6 text-white">
            <div className="w-12 h-12 bg-white/15 rounded-2xl flex items-center justify-center mb-4">
              <Sparkles size={22} strokeWidth={2} />
            </div>
            <h2 className="text-2xl font-medium leading-tight">Welcome to UniEx!</h2>
            <p className="text-white/80 text-sm mt-1 font-normal">
              International shipping, made simple.
            </p>
          </div>

          <div className="px-6 py-5 space-y-4">
            {[
              { icon: <Package size={18} className="text-brand" />, title: 'Book a shipment', desc: 'Get an instant quote and arrange pickup in minutes.' },
              { icon: <MapPin size={18} className="text-brand" />, title: 'Track in real time', desc: 'Follow your package from pickup to delivery.' },
              { icon: <MessageSquare size={18} className="text-brand" />, title: 'We\'re here to help', desc: 'WhatsApp or call us — always a real person.' },
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-brand-light flex items-center justify-center shrink-0">
                  {step.icon}
                </div>
                <div>
                  <p className="text-sm font-medium text-ink">{step.title}</p>
                  <p className="text-xs text-ink-muted mt-0.5 font-normal">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="px-6 pb-6 flex gap-3">
            <Link
              href="/book"
              className="flex-1 btn-primary"
              onClick={onClose}
            >
              Send your first package <ArrowRight size={14} strokeWidth={2.5} />
            </Link>
            <button
              onClick={onClose}
              className="shrink-0 px-4 py-3 bg-gray-50 hover:bg-gray-100 text-ink-soft text-sm font-medium rounded-2xl transition-all"
            >
              Later
            </button>
          </div>

          <button
            onClick={onClose}
            className="absolute top-3 right-3 w-10 h-10 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center text-white transition-colors"
            aria-label="Close"
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Inline track form ─────────────────────────────────────────────────────────

function TrackForm() {
  const router = useRouter();
  const [val, setVal] = useState('');

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = val.trim();
    if (q) router.push(`/track?q=${encodeURIComponent(q)}`);
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2 mt-4">
      <div className="relative flex-1">
        <Search
          size={15}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
        <input
          type="text"
          value={val}
          onChange={e => setVal(e.target.value)}
          placeholder="Tracking number or AWB"
          aria-label="Enter your tracking number or AWB"
          className="w-full pl-10 pr-3 py-3 border-2 border-gray-100 rounded-xl bg-[#F9FBF9] focus:bg-white text-sm font-normal text-ink placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-brand-light focus:border-brand transition-all"
        />
      </div>
      <button
        type="submit"
        disabled={!val.trim()}
        className="shrink-0 btn-primary disabled:opacity-40 disabled:cursor-not-allowed"
      >
        Track
      </button>
    </form>
  );
}

function resolveDocUrl(fileUrl: string): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('data:') || fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const path = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
  return `${base}${path}`;
}

function openDocInNewTab(fileUrl: string, fileName: string) {
  if (!fileUrl) return;
  const resolved = resolveDocUrl(fileUrl);
  if (resolved.startsWith('data:')) {
    try {
      const parts = resolved.split(';base64,');
      const contentType = parts[0].split(':')[1];
      const raw = window.atob(parts[1]);
      const rawLength = raw.length;
      const uInt8Array = new Uint8Array(rawLength);
      for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
      }
      const blob = new Blob([uInt8Array], { type: contentType });
      const blobUrl = URL.createObjectURL(blob);
      const win = window.open(blobUrl, '_blank');
      if (win) win.focus();
    } catch (e) {
      console.warn('Failed to parse base64 data URL', e);
      const win = window.open();
      if (win) {
        win.document.write(`<img src="${resolved}" style="max-width:100%;" alt="${fileName}"/>`);
      }
    }
  } else {
    window.open(resolved, '_blank');
  }
}

// ─── KYC Verification Hub Section ──────────────────────────────────────────────

function KYCSection() {
  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [updateRequests, setUpdateRequests] = useState<KYCUpdateRequest[]>([]);
  const [statusInfo, setStatusInfo] = useState<{ all_approved: boolean; documents: KYCDoc[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedType, setSelectedType] = useState<string>('aadhaar');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileData, setFileData] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [previewDocModal, setPreviewDocModal] = useState<{ url: string; name: string; isPdf: boolean } | null>(null);

  // Update KYC Document State
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [selectedUpdateType, setSelectedUpdateType] = useState<string>('');
  const [updateReason, setUpdateReason] = useState<string>('');
  const [updateFile, setUpdateFile] = useState<File | null>(null);
  const [updateFileData, setUpdateFileData] = useState<string>('');
  const [updateFileName, setUpdateFileName] = useState<string>('');
  const [submittingUpdate, setSubmittingUpdate] = useState(false);

  const loadKYCData = useCallback(() => {
    setLoading(true);
    Promise.all([
      kycApi.list(),
      kycApi.status(),
      kycApi.listUpdateRequests().catch(() => [] as KYCUpdateRequest[]),
    ])
      .then(([listData, statusData, updateReqs]) => {
        setDocs(listData);
        setStatusInfo(statusData);
        setUpdateRequests(updateReqs || []);
      })
      .catch((e: Error) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadKYCData();
  }, [loadKYCData]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setFileData(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setUpdateFile(file);
    if (!file) return;
    setUpdateFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setUpdateFileData(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUpdateType) {
      setMsg({ type: 'error', text: 'Please select an approved document to update.' });
      return;
    }
    if (!updateReason.trim()) {
      setMsg({ type: 'error', text: 'Please enter the reason for updating this document.' });
      return;
    }
    if (!updateFile && !updateFileData) {
      setMsg({ type: 'error', text: 'Please select the new document file to upload.' });
      return;
    }
    setSubmittingUpdate(true);
    setMsg(null);
    try {
      const docType = selectedUpdateType === 'gst_iec' ? 'gst_certificate' : selectedUpdateType;
      await kycApi.requestUpdate({
        doc_type: docType,
        reason: updateReason.trim(),
        file: updateFile,
        file_url: updateFileData,
        file_name: updateFileName || `${docType}_updated_doc`,
      });
      setMsg({
        type: 'success',
        text: 'Document update request submitted successfully! It is now in the KYC update review queue.',
      });
      setShowUpdateModal(false);
      setUpdateReason('');
      setUpdateFile(null);
      setUpdateFileData('');
      setUpdateFileName('');
      loadKYCData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to submit document update request.' });
    } finally {
      setSubmittingUpdate(false);
    }
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile && !fileData) {
      setMsg({ type: 'error', text: 'Please select a document file to upload.' });
      return;
    }
    setUploading(true);
    setMsg(null);
    try {
      const docType = selectedType === 'gst_iec' ? 'gst_certificate' : selectedType;
      await kycApi.upload({
        doc_type: docType,
        file: selectedFile,
        file_url: fileData,
        file_name: fileName || `${docType}_doc`,
      });
      setMsg({ type: 'success', text: 'KYC Document submitted successfully for verification!' });
      setShowUploadModal(false);
      setSelectedFile(null);
      setFileData('');
      setFileName('');
      loadKYCData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to upload KYC document.' });
    } finally {
      setUploading(false);
    }
  };

  const DOC_TYPES = [
    { id: 'aadhaar', label: 'Aadhaar Card', desc: 'Government issued 12-digit UIDAI card (Front & Back)' },
    { id: 'pan', label: 'PAN Card', desc: 'Permanent Account Number card for tax & custom clearance' },
    { id: 'passport', label: 'Passport', desc: 'First and last page of valid Indian Passport' },
    { id: 'driving_license', label: 'Driving License', desc: 'State transport issued driving license' },
    { id: 'gst_iec', label: 'GST / IEC Certificate', desc: 'Import Export Code or Business Tax Certificate' },
  ];

  const getLatestDocForType = (typeId: string) => {
    return docs
      .filter(d => d.doc_type === typeId || (typeId === 'gst_iec' && d.doc_type === 'gst_certificate'))
      .sort((a, b) => {
        const tA = new Date(a.created_at).getTime() || 0;
        const tB = new Date(b.created_at).getTime() || 0;
        return tB - tA || (b.id - a.id);
      })[0];
  };

  const uploadableDocTypes = DOC_TYPES.filter(dt => {
    const doc = getLatestDocForType(dt.id);
    return !doc || doc.status === 'rejected';
  });

  const approvedDocs = DOC_TYPES.map(dt => {
    const doc = getLatestDocForType(dt.id);
    return doc && doc.status === 'approved' && !doc.is_superseded ? { ...dt, doc } : null;
  }).filter((d): d is { id: string; label: string; desc: string; doc: KYCDoc } => d !== null);

  const pendingUpdate = updateRequests.find(r => r.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-brand-light flex items-center justify-center shrink-0">
              <ShieldCheck size={24} className="text-brand" />
            </div>
            <div>
              <h2 className="text-xl font-medium text-ink">KYC Verification Portal</h2>
              <p className="text-sm text-ink-soft mt-0.5">
                Mandatory identity & address proof verification for international shipping compliance.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {approvedDocs.length > 0 && (
              <button
                onClick={() => {
                  setSelectedUpdateType(approvedDocs[0]?.id || '');
                  setShowUpdateModal(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-brand-light text-brand border border-brand/30 hover:bg-brand/10 font-medium text-xs shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw size={14} /> Update KYC Document
              </button>
            )}
            {uploadableDocTypes.length > 0 ? (
              <button
                onClick={() => {
                  setSelectedType(uploadableDocTypes[0].id);
                  setShowUploadModal(true);
                }}
                className="btn-primary shadow-sm shrink-0 cursor-pointer"
              >
                <Upload size={16} /> Upload Document
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium text-xs shrink-0">
                <CheckCircle size={15} className="text-emerald-700" />
                <span>All Documents Verified / Submitted</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5">
          {(() => {
            const sortedDocs = [...docs].sort((a, b) => {
              const tA = new Date(a.created_at).getTime() || 0;
              const tB = new Date(b.created_at).getTime() || 0;
              return tB - tA || (b.id - a.id);
            });

            const activeRejectedDocs = DOC_TYPES
              .map(dt => {
                const typeDocs = sortedDocs.filter(d => d.doc_type === dt.id || (dt.id === 'gst_iec' && d.doc_type === 'gst_certificate'));
                return typeDocs[0];
              })
              .filter((d): d is KYCDoc => Boolean(d && d.status === 'rejected'));

            if (pendingUpdate) {
              return (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-amber-900">
                  <div className="flex items-center gap-3 min-w-0">
                    <Clock size={20} className="shrink-0 text-amber-700 animate-pulse" />
                    <div className="min-w-0">
                      <p className="font-medium text-sm">KYC Document Update Under Review ⏳</p>
                      <p className="text-xs text-amber-800 font-normal truncate">
                        Your request to update <strong className="font-medium uppercase">{pendingUpdate.doc_type.replace(/_/g, ' ')}</strong> is being reviewed by compliance. (Reason: {pendingUpdate.reason})
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-medium bg-amber-200/80 text-amber-900 px-2.5 py-1 rounded-full">
                    Queue Pending
                  </span>
                </div>
              );
            }

            if (statusInfo?.all_approved && docs.length > 0 && activeRejectedDocs.length === 0) {
              return (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 text-emerald-800">
                  <CheckCircle size={20} className="shrink-0 text-emerald-700" />
                  <div>
                    <p className="font-medium text-sm">Account Verified ✅</p>
                    <p className="text-xs text-emerald-700 font-normal">All submitted KYC documents have been verified and approved.</p>
                  </div>
                </div>
              );
            }

            if (activeRejectedDocs.length > 0) {
              return (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-red-700">
                  <div className="flex items-start gap-3">
                    <AlertTriangle size={22} className="shrink-0 mt-0.5 text-red-600" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm text-red-900">Action Required ⚠️ Document Verification Rejected</p>
                      <p className="text-xs text-red-700 font-normal mt-1">
                        {activeRejectedDocs.length === 1
                          ? 'One submitted document was rejected by our verification team. Please review the admin rejection reason below and re-upload:'
                          : 'One or more submitted documents were rejected by our verification team. Please review the admin rejection reasons below and re-upload:'}
                      </p>
                      <div className="mt-3.5 space-y-2.5">
                        {activeRejectedDocs.map(d => (
                          <div key={d.id} className="bg-white border border-red-200 rounded-2xl p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold uppercase tracking-wider text-red-900 text-[11px] bg-red-100 px-2.5 py-0.5 rounded-md">
                                  {d.doc_type.replace(/_/g, ' ')}
                                </span>
                                {d.file_name && (
                                  <span className="text-ink-soft truncate max-w-xs text-[11px]">
                                    ({d.file_name})
                                  </span>
                                )}
                              </div>
                              <p className="mt-2 text-red-800 font-normal text-xs leading-relaxed">
                                <strong className="font-medium text-red-900">Admin Rejection Reason: </strong>
                                <span className="font-medium text-red-700">
                                  {d.rejection_reason?.trim() || 'Document does not meet compliance requirements. Please re-upload a clear copy.'}
                                </span>
                              </p>
                            </div>
                            <button
                              onClick={() => {
                                setSelectedType(d.doc_type === 'gst_certificate' ? 'gst_iec' : d.doc_type);
                                setShowUploadModal(true);
                              }}
                              className="shrink-0 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl font-medium text-xs transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
                            >
                              <Upload size={13} /> Re-upload Document
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (docs.length > 0) {
              return (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 text-amber-900">
                  <Clock size={20} className="shrink-0 text-amber-700 animate-pulse" />
                  <div>
                    <p className="font-medium text-sm">Under Verification ⏳</p>
                    <p className="text-xs text-amber-800 font-normal">Your submitted documents are currently being reviewed by our compliance team.</p>
                  </div>
                </div>
              );
            }

            return (
              <div className="bg-[var(--brand-light)] border border-[var(--brand-tint-border)] rounded-2xl p-4 flex items-center gap-3 text-[var(--brand-dark)]">
                <FileText size={20} className="shrink-0" />
                <div>
                  <p className="font-medium text-sm">Verification Pending</p>
                  <p className="text-xs text-brand font-normal">Upload at least one government ID proof (Aadhaar, Passport, PAN) to enable quick customs clearance.</p>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {msg && (
        <div className={`p-4 rounded-2xl text-sm font-medium ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {/* ── Document Type Grid (3-column layout: 5 docs + 1 Update KYC Document card below Passport) ── */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {DOC_TYPES.map(dt => {
          const submitted = getLatestDocForType(dt.id);
          const isApproved = submitted?.status === 'approved';
          const isPending = submitted?.status === 'pending';
          const isRejected = submitted?.status === 'rejected';

          return (
            <div
              key={dt.id}
              className={`bg-white rounded-3xl border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between transition-all ${isApproved
                ? 'border-emerald-200 bg-emerald-50/10'
                : isRejected
                  ? 'border-red-300 ring-2 ring-red-100 bg-red-50/10'
                  : isPending
                    ? 'border-amber-200 bg-amber-50/10'
                    : 'border-gray-100'
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${isApproved
                      ? 'bg-emerald-100 text-emerald-700'
                      : isRejected
                        ? 'bg-red-100 text-red-600'
                        : isPending
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-gray-50 text-gray-400'
                      }`}
                  >
                    {isApproved ? (
                      <CheckCircle2 size={19} />
                    ) : isRejected ? (
                      <AlertTriangle size={18} />
                    ) : isPending ? (
                      <Clock size={18} />
                    ) : (
                      <FileText size={18} />
                    )}
                  </div>

                  {submitted ? (
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded-full ${isApproved
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : isRejected
                          ? 'bg-red-100 text-red-700 border border-red-200'
                          : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                    >
                      {isApproved ? 'VERIFIED ✓' : isPending ? 'UNDER REVIEW ⏳' : 'REJECTED ✕'}
                    </span>
                  ) : (
                    <span className="text-xs font-normal text-gray-400 bg-gray-50 border border-gray-200 px-2.5 py-0.5 rounded-full">
                      Not Uploaded
                    </span>
                  )}
                </div>

                <h3 className="font-medium text-ink text-base">{dt.label}</h3>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">{dt.desc}</p>

                {/* Show Admin Rejection Reason on the card */}
                {isRejected && (
                  <div className="mt-3 text-xs text-red-800 bg-red-50 p-3.5 rounded-2xl border border-red-200 space-y-1.5">
                    <div className="font-medium flex items-center gap-1.5 text-red-900">
                      <AlertTriangle size={15} className="shrink-0 text-red-600" />
                      <span>Admin Rejection Reason:</span>
                    </div>
                    <p className="font-medium text-red-700 pl-5 break-words leading-relaxed">
                      {submitted.rejection_reason?.trim() || 'Document does not meet compliance guidelines. Please re-upload a clear, valid copy.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Action Area: STRICT ENFORCEMENT
                  - Verified / Approved: Locked badge (NO upload or reupload)
                  - Pending Review: Under review badge (NO upload or reupload)
                  - Rejected: Re-upload Document button
                  - Not Uploaded: Upload Document button
              */}
              <div className="mt-4">
                {isApproved ? (
                  <div className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-medium text-xs flex items-center justify-center gap-1.5 shadow-2xs">
                    <CheckCircle2 size={15} className="text-emerald-700" />
                    <span>Document Verified & Locked</span>
                  </div>
                ) : isPending ? (
                  <div className="w-full py-2.5 px-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-200/80 font-medium text-xs flex items-center justify-center gap-1.5 shadow-2xs">
                    <Clock size={14} className="text-amber-700 animate-pulse" />
                    <span>Verification in Progress</span>
                  </div>
                ) : isRejected ? (
                  <button
                    onClick={() => {
                      setSelectedType(dt.id);
                      setShowUploadModal(true);
                    }}
                    className="w-full py-2.5 font-medium text-xs rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload size={14} /> Re-upload Document
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setSelectedType(dt.id);
                      setShowUploadModal(true);
                    }}
                    className="w-full py-2.5 font-medium text-xs rounded-xl bg-[#F9FBF9] hover:bg-brand-light text-brand border border-gray-200 hover:border-brand/40 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload size={14} /> Upload Document
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* ── 6th Card Slot: Update KYC Document (Placed directly below Passport) ── */}
        <div
          className={`bg-white rounded-3xl border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between transition-all ${
            pendingUpdate
              ? 'border-amber-200 bg-amber-50/10 ring-2 ring-amber-100'
              : approvedDocs.length > 0
                ? 'border-brand/20 bg-brand-light/10 hover:border-brand/50'
                : 'border-gray-100 bg-gray-50/30'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  pendingUpdate
                    ? 'bg-amber-100 text-amber-700'
                    : approvedDocs.length > 0
                      ? 'bg-brand-light text-brand'
                      : 'bg-gray-100 text-gray-400'
                }`}
              >
                <RefreshCw size={18} className={pendingUpdate ? 'animate-spin' : ''} />
              </div>

              {pendingUpdate ? (
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  UPDATE PENDING ⏳
                </span>
              ) : approvedDocs.length > 0 ? (
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  {approvedDocs.length} VERIFIED {approvedDocs.length === 1 ? 'DOC' : 'DOCS'}
                </span>
              ) : (
                <span className="text-xs font-normal text-gray-400 bg-gray-50 border border-gray-200 px-2.5 py-0.5 rounded-full">
                  Requires 1 Verified Doc
                </span>
              )}
            </div>

            <h3 className="font-medium text-ink text-base">Update KYC Document</h3>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Request an update or replacement for any approved document (e.g. renewed passport or updated address).
            </p>

            {pendingUpdate && (
              <div className="mt-3 text-xs bg-amber-50 p-3 rounded-2xl border border-amber-200 text-amber-900 space-y-1">
                <span className="font-medium block">
                  Pending update for {pendingUpdate.doc_type.replace(/_/g, ' ').toUpperCase()}:
                </span>
                <p className="text-amber-800 font-normal italic line-clamp-2">
                  &ldquo;{pendingUpdate.reason}&rdquo;
                </p>
              </div>
            )}
          </div>

          <div className="mt-4">
            {pendingUpdate ? (
              <div className="w-full py-2.5 px-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 font-medium text-xs flex items-center justify-center gap-1.5 shadow-2xs">
                <Clock size={14} className="text-amber-700 animate-pulse" />
                <span>Update in Queue Review</span>
              </div>
            ) : approvedDocs.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedUpdateType(approvedDocs[0]?.id || '');
                  setShowUpdateModal(true);
                }}
                className="w-full py-2.5 font-medium text-xs rounded-xl bg-[var(--brand-primary,#2C6E35)] hover:bg-[#23582a] text-white shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} /> Update KYC Document
              </button>
            ) : (
              <div className="w-full py-2.5 px-3 rounded-xl bg-gray-100 text-gray-400 font-medium text-xs flex items-center justify-center gap-1.5 text-center">
                <span>Verify a document first to update</span>
              </div>
            )}
          </div>
        </div>
      </div>


      {/* ── Uploaded Documents History ────────────────────────────────────── */}
      {docs.length > 0 && (
        <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
          <h3 className="font-medium text-ink text-base mb-4">Uploaded Documents History</h3>
          <div className="divide-y divide-gray-100">
            {[...docs]
              .sort((a, b) => {
                const tA = new Date(a.created_at).getTime() || 0;
                const tB = new Date(b.created_at).getTime() || 0;
                return tB - tA || (b.id - a.id);
              })
              .map(d => (
                <div key={d.id} className="py-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileUp size={18} className={`shrink-0 ${d.status === 'rejected' ? 'text-red-500' : d.status === 'approved' ? 'text-emerald-600' : 'text-amber-500'}`} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-ink capitalize">{d.doc_type.replace(/_/g, ' ')}</p>
                          {d.is_superseded && (
                            <span className="text-[10px] font-medium text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                              Superseded
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2.5 mt-0.5">
                          <span className="min-w-0 break-all">{d.file_name || 'Document'} · {new Date(d.created_at).toLocaleDateString('en-IN')}</span>
                          {d.file_url && (() => {
                            const resolved = resolveDocUrl(d.file_url);
                            const isPdf = Boolean(d.file_url.toLowerCase().includes('.pdf') || d.file_name?.toLowerCase().endsWith('.pdf') || (d as any).mime_type === 'application/pdf');
                            return (
                              <span className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPreviewDocModal({ url: resolved, name: d.file_name || `${d.doc_type}_document`, isPdf })}
                                  className="shrink-0 text-brand font-medium hover:underline cursor-pointer"
                                >
                                  Preview File 👁
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDocInNewTab(d.file_url, d.file_name || 'KYC_Doc')}
                                  className="shrink-0 text-gray-500 hover:text-black font-medium hover:underline cursor-pointer text-[11px]"
                                >
                                  Open ↗
                                </button>
                              </span>
                            );
                          })()}
                        </p>
                      </div>
                    </div>
                    <span className={`shrink-0 text-xs font-medium px-3 py-1 rounded-full capitalize ${d.status === 'approved' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                      d.status === 'rejected' ? 'bg-red-100 text-red-700 border border-red-200' :
                        'bg-amber-100 text-amber-800 border border-amber-200'
                      }`}>
                      {d.status === 'approved' ? 'Verified ✓' : d.status === 'pending' ? 'Under Review ⏳' : 'Rejected'}
                    </span>
                  </div>
                  {d.status === 'rejected' && (
                    <div className="ml-7 text-xs bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-red-700 flex items-start gap-2">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5 text-red-600" />
                      <div className="min-w-0">
                        <span className="font-medium text-red-900">Admin Rejection Reason: </span>
                        <span className="font-medium text-red-800">
                          {d.rejection_reason?.trim() ? d.rejection_reason : 'Document does not meet verification guidelines. Please re-upload a clear copy.'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}

            {/* Update Requests History */}
            {updateRequests.map(ur => (
              <div key={`ur-${ur.id}`} className="py-3.5 flex flex-col gap-2 bg-amber-50/20 -mx-6 px-6">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <RefreshCw size={18} className={`shrink-0 ${ur.status === 'rejected' ? 'text-red-500' : ur.status === 'approved' ? 'text-emerald-600' : 'text-amber-500'}`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-ink capitalize">
                          {ur.doc_type.replace(/_/g, ' ')} <span className="text-xs font-medium text-brand">(Update Request)</span>
                        </p>
                      </div>
                      <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2.5 mt-0.5">
                        <span className="min-w-0 break-all">{ur.file_name || 'Updated Document'} · {new Date(ur.created_at).toLocaleDateString('en-IN')}</span>
                        {ur.file_url && (() => {
                          const resolved = resolveDocUrl(ur.file_url);
                          const isPdf = Boolean(ur.file_url.toLowerCase().includes('.pdf') || ur.file_name?.toLowerCase().endsWith('.pdf') || ur.mime_type === 'application/pdf');
                          return (
                            <span className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewDocModal({ url: resolved, name: ur.file_name || `${ur.doc_type}_updated_document`, isPdf })}
                                className="shrink-0 text-brand font-medium hover:underline cursor-pointer"
                              >
                                Preview File 👁
                              </button>
                              <button
                                type="button"
                                onClick={() => openDocInNewTab(ur.file_url, ur.file_name || 'KYC_Updated_Doc')}
                                className="shrink-0 text-gray-500 hover:text-black font-medium hover:underline cursor-pointer text-[11px]"
                              >
                                Open ↗
                              </button>
                            </span>
                          );
                        })()}
                      </p>
                      <p className="text-xs text-ink-soft mt-1">
                        <strong>Reason: </strong>{ur.reason}
                      </p>
                    </div>
                  </div>
                  <span className={`shrink-0 text-xs font-medium px-3 py-1 rounded-full capitalize ${ur.status === 'approved' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                    ur.status === 'rejected' ? 'bg-red-100 text-red-700 border border-red-200' :
                      'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}>
                    {ur.status === 'approved' ? 'Update Approved ✓' : ur.status === 'pending' ? 'Update in Queue ⏳' : 'Update Rejected ✕'}
                  </span>
                </div>
                {ur.status === 'rejected' && ur.rejection_reason && (
                  <div className="ml-7 text-xs bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-red-700 flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5 text-red-600" />
                    <div className="min-w-0">
                      <span className="font-medium text-red-900">Admin Rejection Reason: </span>
                      <span className="font-medium text-red-800">{ur.rejection_reason}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Upload Modal ─────────────────────────────────────────────────── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl relative">
            <button
              onClick={() => setShowUploadModal(false)}
              aria-label="Close"
              className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center rounded-full text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X size={18} />
            </button>
            <h3 className="text-lg font-medium text-ink mb-1">
              {getLatestDocForType(selectedType)?.status === 'rejected' ? 'Re-upload KYC Document' : 'Upload KYC Document'}
            </h3>
            <p className="text-xs text-ink-soft mb-4">
              Select document type and upload a clear photo or PDF copy.
            </p>

            {getLatestDocForType(selectedType)?.status === 'rejected' && (
              <div className="mb-4 text-xs bg-red-50 border border-red-200 rounded-xl p-3 text-red-800">
                <span className="font-medium text-red-900 block mb-0.5">Previous Rejection Reason:</span>
                <span className="font-normal text-red-700">
                  {getLatestDocForType(selectedType)?.rejection_reason?.trim() || 'Document does not meet compliance requirements. Please upload a clear copy.'}
                </span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-soft uppercase tracking-wider mb-2">
                  Document Type
                </label>
                <select
                  value={selectedType}
                  onChange={e => setSelectedType(e.target.value)}
                  className="w-full border-2 border-hairline rounded-2xl px-4 py-3 text-sm font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
                >
                  {(uploadableDocTypes.length > 0 ? uploadableDocTypes : DOC_TYPES).map(dt => {
                    const isReupload = getLatestDocForType(dt.id)?.status === 'rejected';
                    return (
                      <option key={dt.id} value={dt.id}>
                        {dt.label} {isReupload ? '(Re-upload Rejected Doc)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-soft uppercase tracking-wider mb-2">
                  Select File (Image / PDF)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFileChange}
                  className="w-full border-2 border-dashed border-hairline rounded-2xl p-4 text-xs font-normal text-ink-soft bg-[#F9FBF9] hover:border-brand transition-colors"
                />
                {fileName && <p className="text-xs text-brand font-medium mt-1">Selected: {fileName}</p>}
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="submit"
                  disabled={uploading || (!selectedFile && !fileData)}
                  className="flex-1 btn-primary disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : 'Submit for Verification'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-3 bg-gray-100 text-ink-soft font-medium text-sm rounded-2xl"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Update KYC Document Modal (3 Options: Select Approved Doc, Reason for Change, New Document) ── */}
      {showUpdateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl relative">
            <button
              onClick={() => setShowUpdateModal(false)}
              aria-label="Close"
              className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center rounded-full text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X size={18} />
            </button>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-xl bg-brand-light text-brand flex items-center justify-center">
                <RefreshCw size={16} />
              </div>
              <h3 className="text-lg font-medium text-ink">
                Update KYC Document
              </h3>
            </div>
            <p className="text-xs text-ink-soft mb-4">
              Select an approved document, specify your reason for change, and upload the new replacement document.
            </p>

            {approvedDocs.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800">
                You do not have any verified and approved KYC documents available to update yet.
              </div>
            ) : (
              <form onSubmit={handleUpdateSubmit} className="space-y-4">
                {/* 1. Select the doc - dropdown only shows uploaded approved docs */}
                <div>
                  <label className="block text-xs font-medium text-ink-soft uppercase tracking-wider mb-2">
                    1. Select Document to Update <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={selectedUpdateType}
                    onChange={e => setSelectedUpdateType(e.target.value)}
                    className="w-full border-2 border-hairline rounded-2xl px-4 py-3 text-sm font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
                  >
                    {approvedDocs.map(dt => (
                      <option key={dt.id} value={dt.id}>
                        {dt.label} (Verified ✓)
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Reason for change */}
                <div>
                  <label className="block text-xs font-medium text-ink-soft uppercase tracking-wider mb-2">
                    2. Reason for Change <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    value={updateReason}
                    onChange={e => setUpdateReason(e.target.value)}
                    rows={3}
                    placeholder="e.g. Renewed passport with new expiration date, changed address on Aadhaar, corrected details..."
                    className="w-full border-2 border-hairline rounded-2xl p-3 text-xs font-normal text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand resize-none"
                    required
                  />
                </div>

                {/* 3. New document file */}
                <div>
                  <label className="block text-xs font-medium text-ink-soft uppercase tracking-wider mb-2">
                    3. New Document (Image / PDF) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleUpdateFileChange}
                    className="w-full border-2 border-dashed border-hairline rounded-2xl p-4 text-xs font-normal text-ink-soft bg-[#F9FBF9] hover:border-brand transition-colors"
                    required
                  />
                  {updateFileName && (
                    <p className="text-xs text-brand font-medium mt-1.5 flex items-center gap-1">
                      <CheckCircle size={13} /> Selected: {updateFileName}
                    </p>
                  )}
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="submit"
                    disabled={submittingUpdate || !updateReason.trim() || (!updateFile && !updateFileData)}
                    className="flex-1 btn-primary disabled:opacity-50 cursor-pointer"
                  >
                    {submittingUpdate ? (
                      <span className="flex items-center justify-center gap-1.5">
                        <Loader2 size={16} className="animate-spin" /> Submitting Request...
                      </span>
                    ) : (
                      'Submit Update Request'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUpdateModal(false)}
                    className="px-4 py-3 bg-gray-100 text-ink-soft font-medium text-sm rounded-2xl cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── KYC Document Preview Modal ────────────────────────────────────── */}
      {previewDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/80">
              <div className="min-w-0">
                <h4 className="font-medium text-sm text-ink truncate">{previewDocModal.name}</h4>
                <p className="text-[11px] text-ink-muted">Uploaded KYC Document Preview</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openDocInNewTab(previewDocModal.url, previewDocModal.name)}
                  className="p-2 bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer"
                  title="Open in new tab"
                >
                  <ExternalLink size={13} /> Full Screen
                </button>
                <button
                  onClick={() => setPreviewDocModal(null)}
                  className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-400 hover:text-gray-700 rounded-xl cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="p-4 flex-1 overflow-auto bg-gray-100 flex items-center justify-center min-h-[350px]">
              {previewDocModal.isPdf ? (
                <iframe
                  src={`${previewDocModal.url}#view=FitH&toolbar=0`}
                  title={previewDocModal.name}
                  className="w-full h-[60vh] rounded-xl bg-white border border-gray-200 shadow-sm"
                />
              ) : (
                <img
                  src={previewDocModal.url}
                  alt={previewDocModal.name}
                  className="max-h-[60vh] max-w-full object-contain rounded-xl shadow-sm"
                />
              )}
            </div>

            <div className="px-6 py-3.5 bg-white border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs text-gray-500 font-normal truncate max-w-xs">{previewDocModal.name}</span>
              <button
                type="button"
                onClick={() => setPreviewDocModal(null)}
                className="px-5 py-2 bg-gray-100 hover:bg-gray-200 text-ink font-medium text-xs rounded-xl cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Saved Address Book Section ───────────────────────────────────────────────

// ─── Saved Address Book Section ───────────────────────────────────────────────

function AddressesSection() {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState<{ address_type: 'sender' | 'receiver' } | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'sender' | 'receiver'>('all');

  const loadAddresses = useCallback(() => {
    setLoading(true);
    addressesApi.list()
      .then(data => setAddresses(data))
      .catch((e: Error) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const senderAddresses = useMemo(() => {
    return addresses.filter(a => (a as any).address_type === 'sender' || (!(a as any).address_type && (a.country || '').toLowerCase() === 'india'));
  }, [addresses]);

  const receiverAddresses = useMemo(() => {
    return addresses.filter(a => (a as any).address_type === 'receiver' || (!(a as any).address_type && (a.country || '').toLowerCase() !== 'india'));
  }, [addresses]);

  const displayedAddresses = useMemo(() => {
    if (filterType === 'sender') return senderAddresses;
    if (filterType === 'receiver') return receiverAddresses;
    return addresses;
  }, [filterType, senderAddresses, receiverAddresses, addresses]);

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to remove this address?')) return;
    try {
      await addressesApi.delete(id);
      setMsg({ type: 'success', text: 'Address removed.' });
      loadAddresses();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to delete address.' });
    }
  };

  const handleSaved = (addr: SavedAddress) => {
    setMsg({ type: 'success', text: `${addr.address_type === 'receiver' ? 'Receiver' : 'Sender'} address saved successfully!` });
    setShowAddModal(null);
    loadAddresses();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-brand-light flex items-center justify-center shrink-0">
            <MapPin size={24} className="text-brand" />
          </div>
          <div>
            <h2 className="text-xl font-medium text-ink">Saved Addresses</h2>
            <p className="text-sm text-ink-soft mt-0.5">
              Organize your frequent pickup (Sender) and international delivery (Receiver) addresses for 1-click booking autofill.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAddModal({ address_type: 'sender' })}
            className="btn-secondary text-xs px-3.5 py-2.5 shadow-xs shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <Plus size={15} /> Add Sender
          </button>
          <button
            onClick={() => setShowAddModal({ address_type: 'receiver' })}
            className="btn-primary text-xs px-3.5 py-2.5 shadow-xs shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <Plus size={15} /> Add Receiver
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilterType('all')}
          className={`px-4 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
            filterType === 'all'
              ? 'bg-ink text-white shadow-sm'
              : 'bg-white text-ink-soft hover:bg-gray-50 border border-gray-200'
          }`}
        >
          All Addresses ({addresses.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterType('sender')}
          className={`px-4 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
            filterType === 'sender'
              ? 'bg-brand text-white shadow-sm'
              : 'bg-white text-ink-soft hover:bg-gray-50 border border-gray-200'
          }`}
        >
          <User size={13} /> Saved Sender Addresses ({senderAddresses.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterType('receiver')}
          className={`px-4 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
            filterType === 'receiver'
              ? 'bg-blue-700 text-white shadow-sm'
              : 'bg-white text-ink-soft hover:bg-gray-50 border border-gray-200'
          }`}
        >
          <Globe size={13} /> Saved Receiver Addresses ({receiverAddresses.length})
        </button>
      </div>

      {msg && (
        <div className={`p-4 rounded-2xl text-sm font-medium ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-ink-muted">Loading saved addresses...</div>
      ) : displayedAddresses.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-100 p-10 text-center">
          <MapPin size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="font-medium text-ink text-base">
            {filterType === 'sender' ? 'No saved sender addresses' : filterType === 'receiver' ? 'No saved receiver addresses' : 'No saved addresses yet'}
          </h3>
          <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
            {filterType === 'sender'
              ? 'Save your pickup locations in India for quick 1-click doorstep collection.'
              : filterType === 'receiver'
              ? 'Save international consignee and delivery addresses to speed up foreign bookings.'
              : 'Save your home, office, or client address to automatically autofill booking forms.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              onClick={() => setShowAddModal({ address_type: filterType === 'receiver' ? 'receiver' : 'sender' })}
              className="btn-primary text-xs"
            >
              Add {filterType === 'receiver' ? 'Receiver Address' : 'Sender Address'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedAddresses.map((addr: SavedAddress) => {
            const isReceiver = (addr as any).address_type === 'receiver' || (!(addr as any).address_type && addr.country && addr.country.toLowerCase() !== 'india');
            const labelLower = (addr.label || '').toLowerCase();
            const isOverseas = addr.country && addr.country.toLowerCase() !== 'india';
            return (
              <div key={addr.id} className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)] flex flex-col justify-between hover:shadow-md transition-all">
                <div>
                  <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-md uppercase tracking-wider ${
                        isReceiver ? 'bg-blue-100 text-blue-800 border border-blue-200' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      }`}>
                        {isReceiver ? '🎯 Receiver / Delivery' : '📦 Sender / Pickup'}
                      </span>
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-gray-100 text-ink-soft flex items-center gap-1">
                        {labelLower.includes('home') ? (
                          <Home size={11} />
                        ) : labelLower.includes('office') ? (
                          <Briefcase size={11} />
                        ) : labelLower.includes('warehouse') || labelLower.includes('hub') ? (
                          <Building size={11} />
                        ) : (
                          <MapPin size={11} />
                        )}
                        {addr.label || 'Address'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isOverseas && (
                        <span className="text-[10px] font-medium px-2 py-0.5 bg-blue-50 text-blue-800 rounded-md border border-blue-200">
                          {addr.country}
                        </span>
                      )}
                      {addr.is_default && (
                        <span className="text-[10px] font-medium px-2 py-0.5 bg-[var(--brand-light)] text-[var(--brand-dark)] rounded-md">
                          Default
                        </span>
                      )}
                    </div>
                  </div>
                  <h4 className="font-medium text-ink text-base">{addr.full_name}</h4>
                  {addr.phone && <p className="text-xs text-ink-soft mt-0.5 font-normal">📞 {addr.phone}</p>}
                  <p className="text-xs text-ink-soft mt-2 leading-relaxed">
                    {addr.address_line1}, {addr.city}{addr.state ? `, ${addr.state}` : ''} {addr.pincode ? `- ${addr.pincode}` : ''}, {addr.country}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 flex justify-between items-center">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    Autofill Ready
                  </span>
                  <button
                    onClick={() => handleDelete(addr.id)}
                    className="text-xs text-red-600 hover:text-red-800 font-medium flex items-center gap-1 px-2.5 py-1 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAddModal && (
        <SavedAddressModal
          initial={{ address_type: showAddModal.address_type }}
          onClose={() => setShowAddModal(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

// ─── Customer Wallet Section ──────────────────────────────────────────────────

function WalletSection({ onBalanceUpdated }: { onBalanceUpdated?: (balance: number) => void }) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Top-Up Modal State
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [topupAmount, setTopupAmount] = useState<number>(2000);
  const [customAmount, setCustomAmount] = useState<string>('2000');
  const [topupProcessing, setTopupProcessing] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [topupSuccessMsg, setTopupSuccessMsg] = useState<string | null>(null);

  // Filter
  const [filterType, setFilterType] = useState<'all' | 'credit' | 'debit'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  };

  const fetchWallet = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const data = await walletApi.getBalance();
      setSummary(data);
      if (onBalanceUpdated) onBalanceUpdated(data.balance);
    } catch (err: any) {
      console.error('Failed to load wallet balance:', err);
      setError(err?.message || 'Failed to load wallet balance.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onBalanceUpdated]);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  const handleSelectPreset = (amt: number) => {
    setTopupAmount(amt);
    setCustomAmount(amt.toString());
    setTopupError(null);
  };

  const handleCustomAmountChange = (val: string) => {
    setCustomAmount(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setTopupAmount(num);
    } else {
      setTopupAmount(0);
    }
    setTopupError(null);
  };

  const handleTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topupAmount || topupAmount < 1) {
      setTopupError('Please enter a valid amount (minimum ₹1.00)');
      return;
    }

    setTopupProcessing(true);
    setTopupError(null);

    try {
      const order = await walletApi.createTopupOrder(topupAmount);

      // Handle Mock Mode (for local development or testing without live Razorpay keys)
      if (order.mock) {
        const verified = await walletApi.verifyTopup({
          razorpay_order_id: order.order_id,
          razorpay_payment_id: `mock_pay_${Date.now()}`,
          razorpay_signature: 'mock_sig',
          amount: topupAmount,
        });
        setSummary(verified);
        if (onBalanceUpdated) onBalanceUpdated(verified.balance);
        setShowTopupModal(false);
        setTopupProcessing(false);
        setTopupSuccessMsg(`₹${topupAmount.toLocaleString('en-IN')} added to your wallet successfully!`);
        setTimeout(() => setTopupSuccessMsg(null), 6000);
        return;
      }

      // Handle Live Razorpay Checkout
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        throw new Error('Could not load secure payment gateway. Please check your internet connection.');
      }

      const options = {
        key: order.key_id,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: 'UniEx International Courier',
        description: `Wallet Top-Up: ₹${topupAmount.toLocaleString('en-IN')}`,
        order_id: order.order_id,
        handler: async (response: any) => {
          try {
            setTopupProcessing(true);
            const verified = await walletApi.verifyTopup({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              amount: topupAmount,
            });
            setSummary(verified);
            if (onBalanceUpdated) onBalanceUpdated(verified.balance);
            setShowTopupModal(false);
            setTopupSuccessMsg(`₹${topupAmount.toLocaleString('en-IN')} added to your wallet successfully!`);
            setTimeout(() => setTopupSuccessMsg(null), 6000);
          } catch (verifyErr: any) {
            setTopupError(verifyErr?.message || 'Payment verification failed. Please contact support.');
          } finally {
            setTopupProcessing(false);
          }
        },
        prefill: {
          name: user?.full_name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: {
          color: '#2C6E35',
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', function (resp: any) {
        setTopupError(resp.error?.description || 'Payment was cancelled or failed.');
        setTopupProcessing(false);
      });
      rzp.open();
    } catch (err: any) {
      setTopupError(err?.message || 'Failed to initiate top-up. Please try again.');
      setTopupProcessing(false);
    }
  };

  const filteredTransactions = useMemo(() => {
    if (!summary?.transactions) return [];
    return summary.transactions.filter(t => {
      const matchesType =
        filterType === 'all'
          ? true
          : filterType === 'credit'
          ? t.transaction_type === 'credit' || t.amount > 0
          : t.transaction_type === 'debit' || t.amount < 0;

      const q = searchQuery.toLowerCase();
      const matchesQuery =
        !q ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.reference_id || '').toLowerCase().includes(q) ||
        String(t.amount).includes(q);

      return matchesType && matchesQuery;
    });
  }, [summary, filterType, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Topup Success Alert */}
      {topupSuccessMsg && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between shadow-xs"
        >
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <CheckCircle2 size={16} className="text-brand shrink-0" />
            <span>{topupSuccessMsg}</span>
          </div>
          <button
            onClick={() => setTopupSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 text-xs font-semibold cursor-pointer"
          >
            ✕
          </button>
        </motion.div>
      )}

      {/* Wallet Balance Hero Card */}
      <div className="bg-gradient-to-br from-[#0F2B13] to-[#0A1D0D] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-brand/20 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-emerald-300 text-xs font-semibold border border-white/10">
              <ShieldCheck size={14} className="text-emerald-400" />
              <span>UniEx Instant Prepaid Balance</span>
            </div>
            <div>
              <p className="text-xs text-emerald-200 uppercase tracking-wider font-semibold">Available Freight Balance</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-4xl sm:text-5xl font-black tracking-tight text-white">
                  ₹{Number(summary?.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-sm font-semibold text-emerald-300 uppercase">INR</span>
              </div>
            </div>
            <p className="text-xs text-emerald-100/80 max-w-md leading-relaxed">
              Use your wallet balance for 1-click international courier checkouts. Automated instant refunds on package weight reconciliation.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
            <button
              onClick={() => setShowTopupModal(true)}
              className="px-6 py-3.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition-all cursor-pointer"
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Add Money to Wallet</span>
            </button>
            <Link
              href="/wallet"
              className="px-4 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 border border-white/15 transition-all"
            >
              <Receipt size={15} />
              <span>Full Statement &amp; Invoices</span>
            </Link>
          </div>
        </div>

        {/* Quick Summary Pill Bar */}
        <div className="relative z-10 mt-6 pt-6 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-emerald-300/70 block text-[11px]">Wallet Status</span>
            <span className="font-bold text-emerald-200 flex items-center gap-1 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Active &amp; Ready
            </span>
          </div>
          <div>
            <span className="text-emerald-300/70 block text-[11px]">Total Transactions</span>
            <span className="font-bold text-white mt-0.5 block">{summary?.transactions.length || 0} Records</span>
          </div>
          <div>
            <span className="text-emerald-300/70 block text-[11px]">Payment Gateway</span>
            <span className="font-bold text-emerald-200 mt-0.5 block">Razorpay / UPI Verified</span>
          </div>
          <div>
            <span className="text-emerald-300/70 block text-[11px]">Auto-Refund Support</span>
            <span className="font-bold text-emerald-200 mt-0.5 block">Enabled (Zero Fee)</span>
          </div>
        </div>
      </div>

      {/* Transaction History & Ledger */}
      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div>
            <h3 className="text-lg font-bold text-ink">Transaction History</h3>
            <p className="text-xs text-ink-soft">Recent wallet top-ups, checkout debits, and balance credits</p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="inline-flex p-1 bg-gray-100 rounded-xl border border-gray-200/80 text-xs">
              <button
                onClick={() => setFilterType('all')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                  filterType === 'all' ? 'bg-white text-ink shadow-xs' : 'text-gray-600 hover:text-ink'
                }`}
              >
                All
              </button>
              <button
                onClick={() => setFilterType('credit')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                  filterType === 'credit' ? 'bg-white text-emerald-800 shadow-xs' : 'text-gray-600 hover:text-ink'
                }`}
              >
                Credits (+)
              </button>
              <button
                onClick={() => setFilterType('debit')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                  filterType === 'debit' ? 'bg-white text-red-800 shadow-xs' : 'text-gray-600 hover:text-ink'
                }`}
              >
                Debits (-)
              </button>
            </div>

            <button
              onClick={() => fetchWallet(true)}
              disabled={refreshing}
              className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-500 hover:text-ink transition-colors cursor-pointer"
              title="Refresh wallet balance"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin text-brand' : ''} />
            </button>
          </div>
        </div>

        {/* Transactions Table */}
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <Loader2 size={24} className="animate-spin text-brand" />
            <p className="text-xs text-gray-500 font-medium">Loading wallet transactions…</p>
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-400 mx-auto flex items-center justify-center">
              <Receipt size={22} />
            </div>
            <p className="text-sm font-bold text-ink">No transactions found</p>
            <p className="text-xs text-gray-500 max-w-sm mx-auto">
              Your wallet ledger is currently empty. Click &quot;Add Money to Wallet&quot; above to top up your balance.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-[11px] font-bold text-gray-400 uppercase tracking-wider bg-gray-50/50">
                  <th className="py-3 px-4">Transaction</th>
                  <th className="py-3 px-4">Reference ID</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {filteredTransactions.map((tx) => {
                  const isCredit = tx.transaction_type === 'credit' || tx.amount > 0;
                  return (
                    <tr key={tx.id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isCredit ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}>
                            {isCredit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                          </div>
                          <div>
                            <span className="font-bold text-ink block">
                              {tx.description || (isCredit ? 'Wallet Top-Up' : 'Shipment Checkout Payment')}
                            </span>
                            <span className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold">
                              {isCredit ? 'Credit (Inward)' : 'Debit (Outward)'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-gray-600">
                        {tx.reference_id || `#TX-${tx.id}`}
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-500">
                        {tx.created_at ? new Date(tx.created_at).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        }) : 'Recent'}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold text-sm ${
                        isCredit ? 'text-emerald-700' : 'text-red-700'
                      }`}>
                        {isCredit ? '+' : ''}₹{Math.abs(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-xs text-gray-700">
                        ₹{Number(tx.balance_after || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Top-up Modal */}
      {showTopupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl relative">
            <button
              onClick={() => {
                setShowTopupModal(false);
                setTopupError(null);
              }}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 rounded-full cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-brand-light text-brand flex items-center justify-center">
                <Wallet size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-ink">Add Money to Wallet</h3>
                <p className="text-xs text-ink-soft">Secure instant credit via Razorpay &amp; UPI</p>
              </div>
            </div>

            {topupError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{topupError}</span>
              </div>
            )}

            <form onSubmit={handleTopupSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-2">Select Amount</label>
                <div className="grid grid-cols-4 gap-2">
                  {[500, 1000, 2000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => handleSelectPreset(amt)}
                      className={`py-2 px-1 text-center rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        topupAmount === amt
                          ? 'bg-brand text-white border-brand shadow-xs'
                          : 'border-gray-200 text-ink hover:border-brand/40 bg-gray-50'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5">Or Enter Custom Amount (₹)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-gray-400">₹</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={customAmount}
                    onChange={(e) => handleCustomAmountChange(e.target.value)}
                    placeholder="Enter amount (e.g. 2500)"
                    className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-gray-200 text-base font-bold text-ink focus:outline-none focus:ring-2 focus:ring-brand focus:border-brand"
                  />
                </div>
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-200/60 rounded-xl space-y-1 text-xs text-emerald-900">
                <div className="flex justify-between font-semibold">
                  <span>Recharge Amount:</span>
                  <span>₹{Number(topupAmount || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-[11px] text-emerald-700">
                  <span>Payment Gateway Processing Fee:</span>
                  <span>FREE (₹0.00)</span>
                </div>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="submit"
                  disabled={topupProcessing || !topupAmount || topupAmount < 1}
                  className="flex-1 btn-primary py-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {topupProcessing ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Processing Payment…</span>
                    </>
                  ) : (
                    <>
                      <Lock size={14} />
                      <span>Proceed to Pay ₹{Number(topupAmount || 0).toLocaleString('en-IN')}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTopupModal(false)}
                  className="px-4 py-3 bg-gray-100 hover:bg-gray-200 text-ink font-semibold text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState<'shipments' | 'kyc' | 'addresses' | 'wallet'>(
    (searchParams?.get('tab') as any) || 'shipments'
  );
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [shipments, setShipments] = useState<ShipmentOut[]>([]);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Search, filter & pagination state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d' | '90d' | 'year'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'amount_desc' | 'amount_asc'>('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!loading && !isLoggedIn) {
      router.replace('/login');
      return;
    }
    // Admin-role users who land here are on the wrong portal — don't redirect
    // to /admin (that path doesn't exist on the customer portal and causes 404).
  }, [loading, isLoggedIn, user, router]);

  const loadShipments = useCallback(() => {
    setFetching(true);
    setFetchError('');
    shipmentsApi.list()
      .then(data => {
        const sorted = [...data].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setShipments(sorted);
        if (sorted.length === 0 && typeof window !== 'undefined') {
          const dismissed = localStorage.getItem('uniex_onboarding_dismissed');
          if (!dismissed) setShowOnboarding(true);
        }
      })
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      loadShipments();
      walletApi.getBalance()
        .then(summary => setWalletBalance(summary.balance))
        .catch(err => console.warn('Could not load wallet balance on dashboard:', err));
    }
  }, [isLoggedIn, loadShipments]);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, dateFilter, sortBy, pageSize]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-[3px] border-brand border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-ink-muted font-normal">Just a moment…</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) return null;

  if (user?.role && ['superadmin', 'admin', 'operations', 'finance', 'crm'].includes(user.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface px-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">🔒</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900 mb-2">Admin Account Detected</h2>
          <p className="text-sm text-slate-500 mb-5">
            You&apos;re signed in as <strong>{user.role}</strong>. This is the customer portal.
            Please use the Admin Portal to manage shipments and operations.
          </p>
          <a
            href="http://localhost:3001"
            className="inline-block bg-brand text-white font-semibold text-sm px-6 py-2.5 rounded-xl hover:opacity-90 transition"
          >
            Go to Admin Portal
          </a>
          <p className="mt-4 text-xs text-slate-400">
            Not the right account?{' '}
            <button
              onClick={() => { localStorage.clear(); window.location.href = '/login'; }}
              className="text-brand underline cursor-pointer"
            >
              Sign out
            </button>
          </p>
        </div>
      </div>
    );
  }

  const firstName = user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0] ?? 'there';
  const activeShipments = shipments.filter(s => ACTIVE_STATUSES.includes(s.status));
  const deliveredShipments = shipments.filter(s => s.status === 'delivered');
  const hasShipments = shipments.length > 0;

  // Filter & Search
  const filteredShipments = shipments.filter(s => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const match =
        s.booking_number?.toLowerCase().includes(q) ||
        s.awb_number?.toLowerCase().includes(q) ||
        s.receiver_name?.toLowerCase().includes(q) ||
        s.receiver_country?.toLowerCase().includes(q) ||
        s.receiver_city?.toLowerCase().includes(q) ||
        s.sender_city?.toLowerCase().includes(q) ||
        s.courier_name?.toLowerCase().includes(q);
      if (!match) return false;
    }

    if (statusFilter !== 'ALL') {
      if (statusFilter === 'active') {
        if (!ACTIVE_STATUSES.includes(s.status)) return false;
      } else if (statusFilter === 'booked') {
        if (!['pending', 'booked', 'confirmed'].includes(s.status)) return false;
      } else if (statusFilter === 'pickup_assigned') {
        if (!['pickup_assigned', 'assigned', 'driver_assigned'].includes(s.status)) return false;
      } else if (statusFilter === 'picked_up') {
        if (!['picked_up', 'received_hub', 'weight_verified', 'manifested'].includes(s.status)) return false;
      } else if (statusFilter === 'in_transit') {
        if (!['in_transit', 'dispatched', 'arrived_destination'].includes(s.status)) return false;
      } else if (statusFilter === 'customs_delay') {
        if (!['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'].includes(s.status)) return false;
      } else if (statusFilter === 'cancelled') {
        if (!['cancelled', 'ndr', 'return_to_origin'].includes(s.status)) return false;
      } else if (s.status !== statusFilter) {
        return false;
      }
    }

    if (dateFilter !== 'all' && s.created_at) {
      const created = new Date(s.created_at).getTime();
      const now = Date.now();
      const days = (now - created) / (1000 * 60 * 60 * 24);
      if (dateFilter === '7d' && days > 7) return false;
      if (dateFilter === '30d' && days > 30) return false;
      if (dateFilter === '90d' && days > 90) return false;
      if (dateFilter === 'year' && days > 365) return false;
    }

    return true;
  });

  const sortedShipments = [...filteredShipments].sort((a, b) => {
    if (sortBy === 'newest') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (sortBy === 'oldest') return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (sortBy === 'amount_desc') return (b.total_price || 0) - (a.total_price || 0);
    if (sortBy === 'amount_asc') return (a.total_price || 0) - (b.total_price || 0);
    return 0;
  });

  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(sortedShipments.length / pageSize));
  const startIndex = pageSize === 0 ? 0 : (page - 1) * pageSize;
  const paginatedShipments = pageSize === 0 ? sortedShipments : sortedShipments.slice(startIndex, startIndex + pageSize);

  const filterChips = [
    { label: 'All', value: 'ALL', count: shipments.length },
    { label: 'Active', value: 'active', count: activeShipments.length },
    { label: 'Confirmed', value: 'booked', count: shipments.filter(s => ['pending', 'booked', 'confirmed'].includes(s.status)).length },
    { label: 'In Transit', value: 'in_transit', count: shipments.filter(s => ['in_transit', 'dispatched', 'arrived_destination'].includes(s.status)).length },
    { label: 'Customs Delay', value: 'customs_delay', count: shipments.filter(s => ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold'].includes(s.status)).length },
    { label: 'Delivered', value: 'delivered', count: deliveredShipments.length },
    { label: 'Exceptions / Cancelled', value: 'cancelled', count: shipments.filter(s => ['cancelled', 'ndr'].includes(s.status)).length },
  ];

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('uniex_onboarding_dismissed', '1');
    }
  };

  return (
    <div className="min-h-screen">
      {showOnboarding && <OnboardingModal onClose={dismissOnboarding} />}
      <WhatsAppButton />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">

        {/* WELCOME HEADER */}
        <motion.section
          className="mb-8"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-brand mb-1">
                {getGreeting()} 👋
              </p>
              <h1 className="text-3xl sm:text-4xl font-medium text-ink tracking-tight leading-tight">
                {firstName !== 'there' ? (
                  <>Welcome back, <span className="text-brand">{firstName}</span>.</>
                ) : (
                  'Welcome back.'
                )}
              </h1>
              <p className="text-ink-soft mt-1 text-sm sm:text-base font-normal">
                Track live milestones, explore historical shipment archives, and manage compliance.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/profile"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 font-medium text-xs sm:text-sm hover:bg-gray-50 hover:border-gray-300 shadow-2xs transition-all"
              >
                <User size={15} className="text-emerald-700" />
                <span>My Profile</span>
              </Link>
              <Link
                href="/book"
                className="btn-primary shadow-sm"
              >
                <Plus size={16} /> Book New Shipment
              </Link>
            </div>
          </div>
        </motion.section>

        {/* DASHBOARD TABS */}
        <div className="flex items-center gap-2 border-b border-gray-200 mb-8 pb-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab('shipments')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-medium text-sm transition-all whitespace-nowrap ${activeTab === 'shipments'
              ? 'bg-brand text-white shadow-sm'
              : 'text-ink-soft hover:bg-gray-100 hover:text-ink'
              }`}
          >
            <Package size={16} /> My Shipments & Archive
            {shipments.length > 0 && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${activeTab === 'shipments' ? 'bg-white/20 text-white' : 'bg-gray-100 text-ink-soft'
                }`}>
                {shipments.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('wallet')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-medium text-sm transition-all whitespace-nowrap ${activeTab === 'wallet'
              ? 'bg-brand text-white shadow-sm'
              : 'text-ink-soft hover:bg-gray-100 hover:text-ink'
              }`}
          >
            <Wallet size={16} /> UniEx Wallet & Credits
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
              activeTab === 'wallet'
                ? 'bg-white/25 text-white'
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            }`}>
              ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('kyc')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-medium text-sm transition-all whitespace-nowrap ${activeTab === 'kyc'
              ? 'bg-brand text-white shadow-sm'
              : 'text-ink-soft hover:bg-gray-100 hover:text-ink'
              }`}
          >
            <ShieldCheck size={16} /> KYC Verification
          </button>

          <button
            onClick={() => setActiveTab('addresses')}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-medium text-sm transition-all whitespace-nowrap ${activeTab === 'addresses'
              ? 'bg-brand text-white shadow-sm'
              : 'text-ink-soft hover:bg-gray-100 hover:text-ink'
              }`}
          >
            <MapPin size={16} /> Saved Addresses
          </button>
        </div>

        {/* TAB CONTENTS */}
        {activeTab === 'kyc' && <KYCSection />}
        {activeTab === 'addresses' && <AddressesSection />}
        {activeTab === 'wallet' && <WalletSection onBalanceUpdated={setWalletBalance} />}

        {activeTab === 'shipments' && (
          <div className="space-y-8">
            {/* HIGH-LEVEL METRICS OVERVIEW */}
            <motion.section
              variants={fastStagger}
              initial="hidden"
              animate="show"
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4"
            >
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100 shadow-[var(--shadow-card)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">Total Shipments</span>
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-brand flex items-center justify-center">
                    <Package size={16} />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-ink">{shipments.length}</div>
                <p className="text-[11px] text-ink-soft mt-1">All historical bookings</p>
              </div>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100 shadow-[var(--shadow-card)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">Active In-Flight</span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                    <Clock size={16} />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-amber-900">{activeShipments.length}</div>
                <p className="text-[11px] text-amber-700/80 mt-1">Live tracking active</p>
              </div>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100 shadow-[var(--shadow-card)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-blue-800 uppercase tracking-wider">Delivered Safely</span>
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                    <CheckCircle2 size={16} />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-blue-950">{deliveredShipments.length}</div>
                <p className="text-[11px] text-blue-700/80 mt-1">100% SLA completion</p>
              </div>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-100 shadow-[var(--shadow-card)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Total Spend</span>
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-brand flex items-center justify-center">
                    <CreditCard size={16} />
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-brand">
                  ₹{shipments.reduce((sum, s) => sum + (Number(s.total_price) || 0), 0).toLocaleString('en-IN')}
                </div>
                <p className="text-[11px] text-emerald-700/80 mt-1">Verified freight payments</p>
              </div>

              <div className="col-span-2 sm:col-span-1 bg-white p-4 sm:p-5 rounded-2xl border border-emerald-100 shadow-[var(--shadow-card)] flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider">UniEx Wallet</span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-100/70 text-emerald-800 flex items-center justify-center">
                      <Wallet size={16} />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-ink">
                    ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </div>
                  <p className="text-[11px] text-emerald-700 font-medium mt-1">Auto-checkout ready</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('wallet')}
                  className="mt-3 w-full py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Plus size={13} strokeWidth={2.5} /> Add Money
                </button>
              </div>
            </motion.section>

            {/* PRIMARY ACTIONS */}
            <motion.section
              variants={fastStagger}
              initial="hidden"
              animate="show"
            >
              <div className="grid sm:grid-cols-2 gap-4 lg:gap-6">
                <motion.div variants={staggerItem}>
                  <Link
                    href="/book"
                    className="group flex flex-col h-full bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <div className="w-11 h-11 bg-brand-light rounded-2xl flex items-center justify-center mb-4 group-hover:bg-brand/10 transition-colors">
                      <Send size={20} className="text-brand" strokeWidth={2} />
                    </div>
                    <p className="font-medium text-xl text-ink mb-1 leading-tight">Send a package</p>
                    <p className="text-ink-soft text-sm font-normal leading-snug">
                      Get an instant quote, book worldwide pickup, and download air waybill.
                    </p>
                    <div className="mt-4 flex items-center gap-1.5 text-sm font-medium text-brand group-hover:text-brand-dark transition-colors">
                      Get started <ArrowRight size={14} strokeWidth={2.5} />
                    </div>
                  </Link>
                </motion.div>

                <motion.div variants={staggerItem}>
                  <div className="flex flex-col h-full bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
                    <div className="w-11 h-11 bg-brand-light rounded-2xl flex items-center justify-center mb-4">
                      <PackageSearch size={20} className="text-brand" strokeWidth={2} />
                    </div>
                    <p className="font-medium text-xl text-ink mb-1 leading-tight">Track a shipment</p>
                    <p className="text-ink-soft text-sm font-normal leading-snug">
                      Enter your booking or AWB number to inspect live 7-step milestone updates.
                    </p>
                    <TrackForm />
                  </div>
                </motion.div>
              </div>
            </motion.section>

            {/* ACTIVE SHIPMENTS SECTION */}
            {activeShipments.length > 0 && (
              <motion.section
                variants={fadeUp}
                initial="hidden"
                animate="show"
                className="space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--brand-primary)] animate-pulse" />
                    <h2 className="text-sm font-medium text-ink uppercase tracking-wider">
                      Active In-Flight Deliveries ({activeShipments.length})
                    </h2>
                  </div>
                  <span className="text-xs text-ink-muted font-normal">Live Milestone Tracking</span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  {activeShipments.map(s => (
                    <ActiveShipmentCard key={s.id} shipment={s} />
                  ))}
                </div>
              </motion.section>
            )}

            {/* COMPREHENSIVE HISTORICAL ARCHIVE SECTION */}
            <motion.section
              variants={fadeUp}
              initial="hidden"
              animate="show"
              className="space-y-6"
            >
              {/* SECTION HEADER & BULK ACTIONS */}
              <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                  <div>
                    <h2 className="text-xl font-medium text-ink flex items-center gap-2">
                      <span>Shipment History & Archive</span>
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-brand-light text-brand">
                        {filteredShipments.length} {filteredShipments.length === 1 ? 'Record' : 'Records'}
                      </span>
                    </h2>
                    <p className="text-xs text-ink-soft mt-1">
                      Search by AWB, booking number, country, or recipient name with export capabilities.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      onClick={() => exportShipmentsToCSV(filteredShipments)}
                      disabled={filteredShipments.length === 0}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-gray-50 hover:bg-brand-light text-ink hover:text-brand border border-gray-200 rounded-xl text-xs font-medium transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                      title="Download complete shipment & invoice history as CSV"
                    >
                      <Download size={14} /> Export CSV
                    </button>

                    <Link
                      href="/dashboard/support"
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-brand hover:bg-brand-dark text-white rounded-xl text-xs font-medium transition-all shadow-xs hover:shadow cursor-pointer"
                    >
                      <Headphones size={14} /> Live Support
                    </Link>
                  </div>
                </div>

                {/* SEARCH & FILTERS CONTROLS */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3">
                    {/* Search Input */}
                    <div className="relative flex-1">
                      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="Search by AWB Number, Recipient, Country, Courier…"
                        className="w-full pl-10 pr-9 py-2.5 border-2 border-hairline rounded-xl bg-[#F9FBF9] focus:bg-white text-sm font-medium text-ink placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-brand-light focus:border-brand transition-all"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                          className="absolute right-0.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-gray-600"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    {/* Date Range Dropdown */}
                    <select
                      value={dateFilter}
                      onChange={e => setDateFilter(e.target.value as any)}
                      className="border-2 border-hairline rounded-xl px-3 py-2.5 text-xs font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
                    >
                      <option value="all">All Time</option>
                      <option value="7d">Past 7 Days</option>
                      <option value="30d">Past 30 Days</option>
                      <option value="90d">Past 90 Days</option>
                      <option value="year">This Year</option>
                    </select>

                    {/* Sort Dropdown */}
                    <select
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value as any)}
                      className="border-2 border-hairline rounded-xl px-3 py-2.5 text-xs font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
                    >
                      <option value="newest">Newest First</option>
                      <option value="oldest">Oldest First</option>
                      <option value="amount_desc">Highest Price</option>
                      <option value="amount_asc">Lowest Price</option>
                    </select>

                    {/* Items Per Page */}
                    <select
                      value={pageSize}
                      onChange={e => setPageSize(Number(e.target.value))}
                      className="border-2 border-hairline rounded-xl px-3 py-2.5 text-xs font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
                    >
                      <option value={5}>5 / page</option>
                      <option value={10}>10 / page</option>
                      <option value={20}>20 / page</option>
                      <option value={50}>50 / page</option>
                      <option value={0}>Show All</option>
                    </select>
                  </div>

                  {/* Status Filter Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {filterChips.map(chip => (
                      <button
                        key={chip.value}
                        onClick={() => setStatusFilter(chip.value)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap border ${statusFilter === chip.value
                          ? 'bg-[#171A17] text-white border-[#171A17]'
                          : 'bg-white text-ink-soft border-gray-200 hover:border-brand hover:text-brand'
                          }`}
                      >
                        <span>{chip.label}</span>
                        <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${statusFilter === chip.value ? 'bg-white/20 text-white' : 'bg-gray-100 text-ink-soft'
                          }`}>
                          {chip.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* SHIPMENT ROWS / EMPTY STATE */}
                {fetching ? (
                  <div className="space-y-3 py-4">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="h-16 bg-gray-50 rounded-2xl animate-pulse" />
                    ))}
                  </div>
                ) : fetchError ? (
                  <div className="p-6 bg-red-50 border border-red-100 rounded-2xl text-center">
                    <p className="text-sm text-red-600 font-medium mb-2">Failed to load shipments: {fetchError}</p>
                    <button
                      onClick={loadShipments}
                      className="px-4 py-2 bg-red-600 text-white text-xs font-medium rounded-xl"
                    >
                      Retry Loading
                    </button>
                  </div>
                ) : paginatedShipments.length > 0 ? (
                  <div className="space-y-3">
                    {paginatedShipments.map(s => (
                      <RecentShipmentRow key={s.id} shipment={s} />
                    ))}
                  </div>
                ) : hasShipments ? (
                  <div className="py-12 text-center bg-[#F9FBF9] rounded-2xl border border-dashed border-gray-200">
                    <PackageSearch size={32} className="mx-auto text-gray-300 mb-2" />
                    <p className="text-sm font-medium text-ink">No shipments match your search filters</p>
                    <p className="text-xs text-ink-muted mt-1">Try clearing your search query or selecting a different status chip.</p>
                    <button
                      onClick={() => { setSearchQuery(''); setStatusFilter('ALL'); setDateFilter('all'); }}
                      className="mt-4 px-4 py-2 bg-brand text-white text-xs font-medium rounded-xl"
                    >
                      Reset All Filters
                    </button>
                  </div>
                ) : (
                  <div className="py-12 text-center bg-[#F9FBF9] rounded-2xl border border-dashed border-gray-200">
                    <Package size={36} className="mx-auto text-brand mb-3" />
                    <p className="text-base font-medium text-ink">No shipments yet</p>
                    <p className="text-xs text-ink-muted max-w-sm mx-auto mt-1 mb-5">
                      Ready to ship? Get an instant quote, book worldwide door pickup, and track live.
                    </p>
                    <Link
                      href="/book"
                      className="btn-primary"
                    >
                      Send your first package <ArrowRight size={13} />
                    </Link>
                  </div>
                )}

                {/* PAGINATION CONTROLS */}
                {sortedShipments.length > 0 && pageSize > 0 && (
                  <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-ink-muted font-normal">
                      {totalPages <= 1 ? (
                        <span>Showing all <strong className="text-ink font-medium">{sortedShipments.length}</strong> {sortedShipments.length === 1 ? 'shipment' : 'shipments'}</span>
                      ) : (
                        <span>Showing <strong className="text-ink font-medium">{startIndex + 1}–{Math.min(startIndex + pageSize, sortedShipments.length)}</strong> of <strong className="text-ink font-medium">{sortedShipments.length}</strong> shipments</span>
                      )}
                    </p>

                    {totalPages > 1 && (
                      <div className="flex items-center gap-1.5 self-center sm:self-auto">
                        <button
                          onClick={() => setPage(p => Math.max(1, p - 1))}
                          disabled={page === 1}
                          className="p-2 rounded-xl border border-gray-200 text-ink-soft hover:bg-brand-light hover:text-brand disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          title="Previous page"
                        >
                          <ChevronLeft size={16} />
                        </button>

                        <div className="flex items-center gap-1">
                          {Array.from({ length: totalPages }, (_, i) => i + 1)
                            .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                            .map((p, idx, arr) => (
                              <React.Fragment key={p}>
                                {idx > 0 && arr[idx - 1] !== p - 1 && (
                                  <span className="px-1 text-xs text-gray-400">…</span>
                                )}
                                <button
                                  onClick={() => setPage(p)}
                                  className={`w-8 h-8 rounded-xl text-xs font-medium transition-all ${page === p
                                    ? 'bg-brand text-white shadow-sm'
                                    : 'text-ink-soft hover:bg-gray-100'
                                    }`}
                                >
                                  {p}
                                </button>
                              </React.Fragment>
                            ))}
                        </div>

                        <button
                          onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                          disabled={page === totalPages}
                          className="p-2 rounded-xl border border-gray-200 text-ink-soft hover:bg-brand-light hover:text-brand disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          title="Next page"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.section>
          </div>
        )}

        {/* HELP & SUPPORT */}
        <motion.section
          className="mt-12"
          variants={fadeUp}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          <h2 className="text-xs font-medium text-ink-muted uppercase tracking-widest mb-4">
            Need help?
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <a
              href="https://wa.me/919600879666?text=Hi%20UniEx!%20I%20need%20help%20with%20a%20shipment."
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Chat on WhatsApp"
            >
              <div className="w-10 h-10 bg-[#E9FEF0] rounded-xl flex items-center justify-center group-hover:bg-[#25D366] transition-colors">
                <WhatsAppIcon size={20} className="text-[#25D366] group-hover:text-white transition-colors" />
              </div>
              <span className="text-xs font-medium text-ink">WhatsApp</span>
            </a>

            <a
              href="tel:+919600879666"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Call us"
            >
              <div className="w-10 h-10 bg-[var(--brand-light)] rounded-xl flex items-center justify-center group-hover:bg-[var(--brand-primary)] transition-colors">
                <Phone size={18} className="text-[var(--brand-dark)] group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-medium text-ink">Call us</span>
            </a>

            <Link
              href="/faq"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center cursor-pointer"
              aria-label="FAQ & Guides"
            >
              <div className="w-10 h-10 bg-[var(--brand-light)] rounded-xl flex items-center justify-center group-hover:bg-[var(--brand-primary)] transition-colors">
                <HelpCircle size={18} className="text-[var(--brand-dark)] group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-medium text-ink group-hover:text-brand transition-colors">FAQ &amp; Guides</span>
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-muted font-normal">
            <Link href="/contact" className="hover:text-brand transition-colors">
              Contact support
            </Link>
            <span className="text-gray-200">·</span>
            <Link href="/track" className="hover:text-brand transition-colors">
              Track a shipment
            </Link>
            <span className="text-gray-200">·</span>
            <Link href="/profile" className="hover:text-brand transition-colors">
              My profile
            </Link>
            <span className="hidden sm:inline text-gray-200">·</span>
            <span className="hidden sm:inline text-ink-muted">
              Signed in as <span className="font-medium text-ink-soft">{user?.email}</span>
            </span>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
