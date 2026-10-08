'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { shipmentsApi, ShipmentOut } from '@/lib/api';
import {
  Package, ArrowRight, Search, ChevronRight, ArrowLeft,
  AlertCircle, RefreshCw, Filter, X, Download, Receipt,
  ChevronLeft, Calendar, DollarSign, Truck, CheckCircle2,
  Clock, Plus,
} from 'lucide-react';
import { fadeUp, fastStagger, staggerItem, VIEW_ONCE } from '@/lib/motion';

const JOURNEY_STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'manifested'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay',     statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];

const STATUS_HUMAN: Record<string, string> = {
  payment_pending:     'Payment Pending',
  pending:             'Booking Confirmed (Pending)',
  booked:              'Booking Confirmed',
  confirmed:           'Booking Confirmed',
  pickup_assigned:     'Pickup Scheduled',
  assigned:            'Pickup Scheduled',
  driver_assigned:     'Pickup Scheduled',
  picked_up:           'Picked Up',
  received_hub:        'Picked Up (Hub Ingestion)',
  weight_verified:     'Picked Up (Weight Verified)',
  manifested:          'Picked Up (Manifested)',
  dispatched:          'In Transit (Dispatched)',
  in_transit:          'In Transit',
  arrived_destination: 'In Transit (Arrived Dest Hub)',
  customs_delay:       'Customs Delay',
  customs_issue:       'Customs Delay',
  customs_hold:        'Customs Delay',
  on_hold:             'Customs Delay (On Hold)',
  customs_cleared:     'Customs Cleared',
  out_for_delivery:    'Out for Delivery',
  delivered:           'Delivered ✓',
  cancelled:           'Shipment Cancelled',
  ndr:                 'Non-Delivery Report (NDR)',
};

const STATUS_PILL: Record<string, string> = {
  payment_pending:     'bg-amber-50   text-amber-900 border border-amber-300 font-medium',
  pending:             'bg-[var(--brand-light)]   text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  booked:              'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  confirmed:           'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pickup_assigned:     'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  assigned:            'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  driver_assigned:     'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  picked_up:           'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  received_hub:        'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  weight_verified:     'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  manifested:          'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  dispatched:          'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  in_transit:          'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  arrived_destination: 'bg-[var(--brand-light)]  text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  customs_delay:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_issue:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_hold:        'bg-rose-50    text-rose-700 border border-rose-200',
  on_hold:             'bg-[var(--brand-light)]   text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  customs_cleared:     'bg-[var(--brand-light)]    text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  out_for_delivery:    'bg-[var(--brand-light)]     text-[var(--brand-dark)] border border-[var(--brand-tint-border)]',
  delivered:           'bg-brand-light  text-brand border border-[#C6E6C9]',
  cancelled:           'bg-red-50     text-red-700 border border-red-200',
  ndr:                 'bg-rose-50    text-rose-700 border border-rose-200',
};

const ACTIVE_STATUSES = [
  'payment_pending', 'pending', 'booked', 'confirmed', 'pickup_assigned', 'assigned', 'driver_assigned',
  'picked_up', 'received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit',
  'customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared',
  'out_for_delivery', 'ndr',
];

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

function exportShipmentsToCSV(shipments: ShipmentOut[], filename = 'uniex-shipments-archive.csv') {
  if (!shipments.length) return;
  const headers = [
    'Booking Number',
    'AWB Number',
    'Status',
    'Courier Partner',
    'Origin City',
    'Destination Country',
    'Recipient Name',
    'Actual Weight (kg)',
    'Chargeable Weight (kg)',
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
      s.actual_weight ?? '',
      s.chargeable_weight ?? '',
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

function ShipmentCard({ shipment }: { shipment: ShipmentOut }) {
  const from  = shipment.sender_city ?? 'India';
  const to    = shipment.receiver_country;
  const human = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill  = STATUS_PILL[shipment.status]  ?? 'bg-gray-50 text-gray-600';
  const price = fmtPrice(shipment.total_price, shipment.currency || 'INR');
  const isCompleted = shipment.status === 'delivered' || shipment.status === 'cancelled';
  const isPaymentPending = shipment.status === 'payment_pending' || (shipment.payment_mode === 'prepaid_online' && shipment.payment_status === 'pending');
  const stepIdx = statusToStepIndex(shipment.status);

  const sendAgainParams = new URLSearchParams({
    receiver_country: shipment.receiver_country,
    receiver_name: shipment.receiver_name,
    receiver_city: shipment.receiver_city ?? '',
  });

  return (
    <motion.div variants={staggerItem}>
      <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] hover:border-brand/30 hover:shadow-md transition-all p-5 sm:p-6 space-y-4">
        {/* Header: Route, Status, Date */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-brand-light rounded-2xl flex items-center justify-center shrink-0">
              <Package size={18} className="text-brand" strokeWidth={2} />
            </div>
            <div>
              <Link
                href={`/dashboard/shipments/${shipment.id}`}
                className="flex items-center gap-1.5 text-base font-medium text-ink hover:text-brand transition-colors"
              >
                <span>{from}</span>
                <ChevronRight size={13} className="text-gray-300 shrink-0" strokeWidth={3} />
                <span>{to}</span>
              </Link>
              <div className="flex flex-wrap items-center gap-x-2.5 text-xs text-[#8A928A] mt-0.5">
                <span className="font-mono font-medium text-ink-soft">#{shipment.booking_number}</span>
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
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col sm:items-end justify-between items-center gap-1">
            <span className={`text-xs font-medium px-3 py-1 rounded-full ${pill}`}>
              {human}
            </span>
            <span className="text-[11px] text-ink-muted font-normal">
              {isPaymentPending ? 'Initiated ' : 'Booked '} {fmtDate(shipment.created_at)}
            </span>
          </div>
        </div>

        {/* Payment Pending Alert or 7-Step Progress Timeline Mini */}
        {isPaymentPending ? (
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
            <div className="flex items-center gap-2">
              <Clock size={15} className="text-amber-600 shrink-0 animate-pulse" />
              <span>Awaiting payment to confirm this booking and schedule pickup.</span>
            </div>
            <Link
              href={`/pay/${shipment.id}`}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white font-medium rounded-xl text-xs shrink-0 transition-colors"
            >
              Complete Payment
            </Link>
          </div>
        ) : shipment.status !== 'cancelled' ? (
          <div className="py-1">
            <div className="flex items-center gap-1">
              {JOURNEY_STEPS.map((step, i) => {
                const done = i <= stepIdx;
                return (
                  <div key={i} className="flex-1">
                    <div
                      className={`h-1.5 rounded-full transition-all ${
                        done ? 'bg-brand' : 'bg-gray-100'
                      }`}
                      title={step.label}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between items-center text-[10px] text-[#8A928A] font-medium mt-1">
              <span>Booking Confirmed</span>
              <span className="text-brand font-medium">{JOURNEY_STEPS[stepIdx]?.label}</span>
              <span>Delivered</span>
            </div>
          </div>
        ) : null}

        {/* Footer info & action buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-4 text-xs text-ink-soft">
            {price && (
              <div>
                <span className="text-ink-muted">Amount:</span>{' '}
                <strong className="text-sm font-medium text-ink">{price}</strong>
              </div>
            )}
            {(shipment.chargeable_weight || shipment.actual_weight) && (
              <div>
                <span className="text-ink-muted">Weight:</span>{' '}
                <strong className="font-medium text-ink">
                  {shipment.chargeable_weight || shipment.actual_weight} kg
                </strong>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:self-center">
            {isPaymentPending && (
              <Link
                href={`/pay/${shipment.id}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-amber-500 hover:bg-amber-600 px-3.5 py-2 rounded-xl shadow-xs transition-all"
                title="Complete payment for this booking"
              >
                <DollarSign size={13} /> Pay Now
              </Link>
            )}

            <Link
              href={`/receipt?booking=${encodeURIComponent(shipment.booking_number)}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-brand bg-gray-50 hover:bg-brand-light px-3 py-2 rounded-xl border border-gray-200 transition-all"
            >
              <Receipt size={13} /> Invoice
            </Link>

            <Link
              href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand bg-brand-light hover:bg-brand hover:text-white px-3 py-2 rounded-xl transition-all"
            >
              Track Live <ArrowRight size={13} />
            </Link>

            <Link
              href={`/dashboard/shipments/${shipment.id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-ink bg-gray-50 hover:bg-gray-100 px-3 py-2 rounded-xl border border-gray-200 transition-all"
            >
              Details
            </Link>

            {isCompleted && (
              <Link
                href={`/book?${sendAgainParams.toString()}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-brand bg-gray-50 hover:bg-brand-light px-3 py-2 rounded-xl border border-gray-200 transition-all"
                title="Send again to same destination"
              >
                <RefreshCw size={12} /> Again
              </Link>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function ShipmentsPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();

  const [shipments,   setShipments]   = useState<ShipmentOut[]>([]);
  const [fetching,    setFetching]    = useState(true);
  const [fetchError,  setFetchError]  = useState('');
  const [query,       setQuery]       = useState('');
  const [filter,      setFilter]      = useState('ALL');
  const [dateFilter,  setDateFilter]  = useState<'all' | '7d' | '30d' | '90d' | 'year'>('all');
  const [sortBy,      setSortBy]      = useState<'newest' | 'oldest' | 'amount_desc' | 'amount_asc'>('newest');
  const [page,        setPage]        = useState(1);
  const [pageSize,    setPageSize]    = useState(10);

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  const loadShipments = useCallback(() => {
    setFetching(true);
    setFetchError('');
    shipmentsApi.list()
      .then(data => {
        setShipments([...data].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ));
      })
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  }, []);

  useEffect(() => {
    if (isLoggedIn) loadShipments();
  }, [isLoggedIn, loadShipments]);

  useEffect(() => {
    setPage(1);
  }, [query, filter, dateFilter, sortBy, pageSize]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-9 h-9 border-[3px] border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isLoggedIn) return null;

  // Filter logic
  const q = query.trim().toLowerCase();
  const filtered = shipments.filter(s => {
    if (q) {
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

    if (filter !== 'ALL') {
      if (filter === 'active') {
        if (!ACTIVE_STATUSES.includes(s.status)) return false;
      } else if (filter === 'booked') {
        if (!['pending', 'booked', 'confirmed'].includes(s.status)) return false;
      } else if (filter === 'pickup_assigned') {
        if (!['pickup_assigned', 'assigned', 'driver_assigned'].includes(s.status)) return false;
      } else if (filter === 'picked_up') {
        if (!['picked_up', 'received_hub', 'weight_verified', 'manifested'].includes(s.status)) return false;
      } else if (filter === 'in_transit') {
        if (!['in_transit', 'dispatched', 'arrived_destination'].includes(s.status)) return false;
      } else if (filter === 'customs_delay') {
        if (!['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'].includes(s.status)) return false;
      } else if (filter === 'cancelled') {
        if (!['cancelled', 'ndr', 'return_to_origin'].includes(s.status)) return false;
      } else if (s.status !== filter) {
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

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'newest') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (sortBy === 'oldest') return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (sortBy === 'amount_desc') return (b.total_price || 0) - (a.total_price || 0);
    if (sortBy === 'amount_asc') return (a.total_price || 0) - (b.total_price || 0);
    return 0;
  });

  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(sorted.length / pageSize));
  const startIndex = pageSize === 0 ? 0 : (page - 1) * pageSize;
  const paginated = pageSize === 0 ? sorted : sorted.slice(startIndex, startIndex + pageSize);

  // Statistics calculation
  const totalShipmentsCount = shipments.length;
  const activeCount = shipments.filter(s => ACTIVE_STATUSES.includes(s.status)).length;
  const deliveredCount = shipments.filter(s => s.status === 'delivered').length;
  const totalSpend = shipments.reduce((sum, s) => sum + (s.total_price || 0), 0);

  const filterChips = [
    { label: 'All', value: 'ALL', count: shipments.length },
    { label: 'Active In-Flight', value: 'active', count: activeCount },
    { label: 'Confirmed', value: 'booked', count: shipments.filter(s => ['pending', 'booked', 'confirmed'].includes(s.status)).length },
    { label: 'In Transit', value: 'in_transit', count: shipments.filter(s => ['in_transit', 'dispatched', 'arrived_destination'].includes(s.status)).length },
    { label: 'Customs Delay', value: 'customs_delay', count: shipments.filter(s => ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold'].includes(s.status)).length },
    { label: 'Delivered', value: 'delivered', count: deliveredCount },
    { label: 'Cancelled / NDR', value: 'cancelled', count: shipments.filter(s => ['cancelled', 'ndr'].includes(s.status)).length },
  ];

  return (
    <div className="min-h-screen pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">

        {/* Back + header */}
        <motion.div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-brand transition-colors mb-2"
            >
              <ArrowLeft size={14} strokeWidth={2.5} /> Back to Dashboard
            </Link>
            <h1 className="text-3xl sm:text-4xl font-medium text-ink tracking-tight">
              Shipment Archive & History
            </h1>
            <p className="text-ink-soft text-sm font-normal mt-1">
              Comprehensive ledger of your domestic and international courier deliveries.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => exportShipmentsToCSV(filtered)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-2 bg-white hover:bg-brand-light text-ink hover:text-brand border border-gray-200 px-4 py-2.5 rounded-2xl text-xs font-medium shadow-sm transition-all disabled:opacity-40 disabled:pointer-events-none"
            >
              <Download size={15} /> Export Archive CSV
            </button>

            <Link
              href="/book"
              className="btn-primary shadow-sm"
            >
              <Plus size={15} /> Book New Shipment
            </Link>
          </div>
        </motion.div>

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)]">
            <div className="w-10 h-10 rounded-2xl bg-[var(--brand-light)] flex items-center justify-center text-[var(--brand-dark)] mb-3">
              <Package size={20} />
            </div>
            <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">Total Bookings</p>
            <p className="text-2xl font-medium text-ink mt-1">{totalShipmentsCount}</p>
          </div>

          <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)]">
            <div className="w-10 h-10 rounded-2xl bg-[var(--brand-light)] flex items-center justify-center text-[var(--brand-dark)] mb-3">
              <Truck size={20} />
            </div>
            <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">Active In-Flight</p>
            <p className="text-2xl font-medium text-ink mt-1">{activeCount}</p>
          </div>

          <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)]">
            <div className="w-10 h-10 rounded-2xl bg-brand-light flex items-center justify-center text-brand mb-3">
              <CheckCircle2 size={20} />
            </div>
            <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">Delivered</p>
            <p className="text-2xl font-medium text-ink mt-1">{deliveredCount}</p>
          </div>

          <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)]">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-700 mb-3">
              <DollarSign size={20} />
            </div>
            <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">Total Spend</p>
            <p className="text-2xl font-medium text-ink mt-1">{fmtPrice(totalSpend) || '₹0'}</p>
          </div>
        </div>

        {/* Search, Filter & Controls Toolbar */}
        <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex flex-col lg:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search by AWB Number, Recipient Name, Destination, Courier…"
                className="w-full pl-10 pr-9 py-3 border-2 border-hairline rounded-2xl bg-[#F9FBF9] focus:bg-white text-sm font-medium text-ink placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-brand-light focus:border-brand transition-all"
              />
              {query && (
                <button
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-gray-600"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Date Range Dropdown */}
            <select
              value={dateFilter}
              onChange={e => setDateFilter(e.target.value as any)}
              className="border-2 border-hairline rounded-2xl px-4 py-3 text-xs font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
            >
              <option value="all">All Dates</option>
              <option value="7d">Past 7 Days</option>
              <option value="30d">Past 30 Days</option>
              <option value="90d">Past 90 Days</option>
              <option value="year">This Year</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="border-2 border-hairline rounded-2xl px-4 py-3 text-xs font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="amount_desc">Highest Price</option>
              <option value="amount_asc">Lowest Price</option>
            </select>

            {/* Page Size */}
            <select
              value={pageSize}
              onChange={e => setPageSize(Number(e.target.value))}
              className="border-2 border-hairline rounded-2xl px-4 py-3 text-xs font-medium text-ink bg-[#F9FBF9] focus:outline-none focus:border-brand"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={0}>Show All</option>
            </select>
          </div>

          {/* Status Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {filterChips.map(chip => (
              <button
                key={chip.value}
                onClick={() => setFilter(chip.value)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap border ${
                  filter === chip.value
                    ? 'bg-[#171A17] text-white border-[#171A17]'
                    : 'bg-white text-ink-soft border-gray-200 hover:border-brand hover:text-brand'
                }`}
              >
                <span>{chip.label}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                  filter === chip.value ? 'bg-white/20 text-white' : 'bg-gray-100 text-ink-soft'
                }`}>
                  {chip.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Content list */}
        {fetching ? (
          <div className="space-y-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white rounded-3xl border border-gray-100 p-6 animate-pulse">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-gray-100 rounded-2xl shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-5 w-48 bg-gray-100 rounded-lg" />
                    <div className="h-4 w-64 bg-gray-100 rounded-lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : fetchError ? (
          <div className="bg-white rounded-3xl border border-red-100 p-8 flex flex-col sm:flex-row items-start gap-4 shadow-sm">
            <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center shrink-0">
              <AlertCircle size={22} className="text-red-500" />
            </div>
            <div className="flex-1">
              <p className="font-medium text-ink text-base">Couldn&apos;t load shipments</p>
              <p className="text-xs text-ink-muted mt-1">Error: {fetchError}</p>
            </div>
            <button
              onClick={loadShipments}
              className="shrink-0 flex items-center gap-1.5 px-4 py-2 bg-brand text-white text-xs font-medium rounded-xl"
            >
              <RefreshCw size={14} strokeWidth={2.5} /> Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <motion.div
            className="bg-white rounded-3xl border border-gray-100 p-12 flex flex-col items-center text-center shadow-[var(--shadow-card)]"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            <div className="w-16 h-16 bg-brand-light rounded-3xl flex items-center justify-center mb-4">
              <Package size={28} className="text-brand" strokeWidth={1.5} />
            </div>
            <p className="font-medium text-ink text-lg mb-1">
              {query || filter !== 'ALL' || dateFilter !== 'all' ? 'No shipments match your criteria' : 'No shipments found'}
            </p>
            <p className="text-ink-muted text-sm font-normal max-w-sm">
              {query || filter !== 'ALL' || dateFilter !== 'all'
                ? 'Try clearing the search query or changing your status and date range filters.'
                : 'Your shipments will appear here once booked.'}
            </p>
            {(query || filter !== 'ALL' || dateFilter !== 'all') && (
              <button
                onClick={() => { setQuery(''); setFilter('ALL'); setDateFilter('all'); }}
                className="mt-5 px-5 py-2.5 bg-brand text-white text-xs font-medium rounded-xl shadow-sm"
              >
                Clear All Filters
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            className="space-y-4"
            variants={fastStagger}
            initial="hidden"
            animate="show"
            viewport={VIEW_ONCE}
          >
            {paginated.map(s => (
              <ShipmentCard key={s.id} shipment={s} />
            ))}

            {/* Pagination Controls */}
            {sorted.length > 0 && pageSize > 0 && (
              <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-ink-muted font-normal">
                  {totalPages <= 1 ? (
                    <span>Showing all <strong className="text-ink font-medium">{sorted.length}</strong> {sorted.length === 1 ? 'shipment' : 'shipments'}</span>
                  ) : (
                    <span>Showing <strong className="text-ink font-medium">{startIndex + 1}–{Math.min(startIndex + pageSize, sorted.length)}</strong> of <strong className="text-ink font-medium">{sorted.length}</strong> shipments</span>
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
                              className={`w-8 h-8 rounded-xl text-xs font-medium transition-all ${
                                page === p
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
          </motion.div>
        )}
      </div>
    </div>
  );
}
