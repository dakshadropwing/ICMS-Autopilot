'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { shipmentsApi, ShipmentOut } from '@/lib/api';
import {
  Package, ArrowRight, Search, ChevronRight, ArrowLeft,
  AlertCircle, RefreshCw, Filter, X,
} from 'lucide-react';
import { fadeUp, fastStagger, staggerItem, VIEW_ONCE } from '@/lib/motion';

const STATUS_HUMAN: Record<string, string> = {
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
  pending:             'bg-amber-50   text-amber-700 border border-amber-200',
  booked:              'bg-blue-50    text-blue-700 border border-blue-200',
  confirmed:           'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pickup_assigned:     'bg-blue-50    text-blue-700 border border-blue-200',
  assigned:            'bg-blue-50    text-blue-700 border border-blue-200',
  driver_assigned:     'bg-blue-50    text-blue-700 border border-blue-200',
  picked_up:           'bg-purple-50  text-purple-700 border border-purple-200',
  received_hub:        'bg-purple-50  text-purple-700 border border-purple-200',
  weight_verified:     'bg-purple-50  text-purple-700 border border-purple-200',
  manifested:          'bg-purple-50  text-purple-700 border border-purple-200',
  dispatched:          'bg-orange-50  text-orange-700 border border-orange-200',
  in_transit:          'bg-orange-50  text-orange-700 border border-orange-200',
  arrived_destination: 'bg-orange-50  text-orange-700 border border-orange-200',
  customs_delay:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_issue:       'bg-rose-50    text-rose-700 border border-rose-200',
  customs_hold:        'bg-rose-50    text-rose-700 border border-rose-200',
  on_hold:             'bg-amber-50   text-amber-700 border border-amber-200',
  customs_cleared:     'bg-teal-50    text-teal-700 border border-teal-200',
  out_for_delivery:    'bg-sky-50     text-sky-700 border border-sky-200',
  delivered:           'bg-[#EAF5EB]  text-[#2C6E35] border border-[#C6E6C9]',
  cancelled:           'bg-red-50     text-red-700 border border-red-200',
  ndr:                 'bg-rose-50    text-rose-700 border border-rose-200',
};

const FILTER_OPTIONS = [
  { label: 'All', value: '' },
  { label: 'Active', value: 'active' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Cancelled', value: 'cancelled' },
];

const ACTIVE_STATUSES = [
  'pending', 'booked', 'confirmed', 'pickup_assigned', 'assigned', 'driver_assigned',
  'picked_up', 'received_hub', 'weight_verified', 'manifested', 'dispatched', 'in_transit',
  'customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared',
  'out_for_delivery', 'ndr',
];

function fmtDate(ts: string) {
  try {
    return new Date(ts).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return ''; }
}

function fmtPrice(p: number | null, cur: string) {
  if (!p) return '';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(p);
}

function ShipmentRow({ shipment }: { shipment: ShipmentOut }) {
  const from  = shipment.sender_city ?? 'India';
  const to    = shipment.receiver_country;
  const human = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill  = STATUS_PILL[shipment.status]  ?? 'bg-gray-50 text-gray-600';

  return (
    <motion.div variants={staggerItem}>
      <Link
        href={`/dashboard/shipments/${shipment.id}`}
        className="group block bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all px-5 py-4"
      >
        <div className="flex items-start gap-4">
          <div className="w-9 h-9 bg-[#EAF5EB] rounded-xl flex items-center justify-center shrink-0 mt-0.5">
            <Package size={16} className="text-[#2C6E35]" strokeWidth={2} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <div className="flex items-center gap-1 text-[#171A17] font-bold text-sm">
                <span>{from}</span>
                <ChevronRight size={11} className="text-gray-300 shrink-0" strokeWidth={3} />
                <span>{to}</span>
              </div>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${pill}`}>
                {human}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
              <span className="text-xs text-[#9CA39C] font-mono">{shipment.booking_number}</span>
              {shipment.courier_name && (
                <>
                  <span className="text-gray-200 text-xs">·</span>
                  <span className="text-xs text-[#9CA39C]">{shipment.courier_name}</span>
                </>
              )}
              {shipment.total_price && (
                <>
                  <span className="text-gray-200 text-xs">·</span>
                  <span className="text-xs font-semibold text-[#565C56]">
                    {fmtPrice(shipment.total_price, shipment.currency)}
                  </span>
                </>
              )}
              <span className="text-gray-200 text-xs">·</span>
              <span className="text-xs text-[#9CA39C]">{fmtDate(shipment.created_at)}</span>
            </div>
          </div>

          <ArrowRight
            size={14}
            className="shrink-0 text-gray-300 group-hover:text-[#2C6E35] transition-colors mt-2"
            strokeWidth={2}
          />
        </div>
      </Link>
    </motion.div>
  );
}

export default function ShipmentsPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();

  const [shipments,  setShipments]  = useState<ShipmentOut[]>([]);
  const [fetching,   setFetching]   = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [query,      setQuery]      = useState('');
  const [filter,     setFilter]     = useState('');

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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-9 h-9 border-[3px] border-[#2C6E35] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isLoggedIn) return null;

  // Filter logic
  const q = query.trim().toLowerCase();
  const filtered = shipments.filter(s => {
    const matchesQuery = !q || [
      s.booking_number,
      s.receiver_country,
      s.receiver_name,
      s.courier_name ?? '',
      s.awb_number ?? '',
    ].some(f => f.toLowerCase().includes(q));

    const matchesFilter =
      filter === '' ? true :
      filter === 'active' ? ACTIVE_STATUSES.includes(s.status) :
      s.status === filter;

    return matchesQuery && matchesFilter;
  });

  return (
    <div className="min-h-screen">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">

        {/* Back + header */}
        <motion.div
          className="mb-8"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#9CA39C] hover:text-[#2C6E35] transition-colors mb-4"
          >
            <ArrowLeft size={14} strokeWidth={2.5} /> Back to dashboard
          </Link>
          <h1 className="text-3xl font-bold text-[#171A17] tracking-tight">
            All shipments
          </h1>
          <p className="text-[#9CA39C] text-sm font-medium mt-1">
            {shipments.length} shipment{shipments.length !== 1 ? 's' : ''} total
          </p>
        </motion.div>

        {/* Search + filter */}
        <motion.div
          className="mb-6 flex flex-col sm:flex-row gap-3"
          variants={fadeUp}
          initial="hidden"
          animate="show"
        >
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search by tracking number, country, name…"
              className="w-full pl-10 pr-9 py-3 border-2 border-gray-100 rounded-xl bg-[#F9FBF9] focus:bg-white text-sm font-medium text-[#171A17] placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] transition-all"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex gap-2 flex-wrap">
            {FILTER_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => setFilter(opt.value)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all border ${
                  filter === opt.value
                    ? 'bg-[#171A17] text-white border-[#171A17]'
                    : 'bg-white text-[#565C56] border-gray-100 hover:border-[#2C6E35] hover:text-[#2C6E35]'
                }`}
              >
                {opt.value === '' && <Filter size={12} strokeWidth={2.5} />}
                {opt.label}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Content */}
        {fetching ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-gray-100 p-5 animate-pulse">
                <div className="flex items-center gap-4">
                  <div className="w-9 h-9 bg-gray-100 rounded-xl shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-48 bg-gray-100 rounded-lg" />
                    <div className="h-3 w-64 bg-gray-100 rounded-lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : fetchError ? (
          <div className="bg-white rounded-2xl border border-red-100 p-6 flex flex-col sm:flex-row items-start gap-4">
            <div className="w-10 h-10 bg-red-50 rounded-2xl flex items-center justify-center shrink-0">
              <AlertCircle size={18} className="text-red-500" />
            </div>
            <div className="flex-1">
              <p className="font-semibold text-[#171A17] text-sm">Couldn&apos;t load shipments</p>
              <p className="text-xs text-[#9CA39C] mt-0.5">Check your connection and try again.</p>
            </div>
            <button
              onClick={loadShipments}
              className="shrink-0 flex items-center gap-1.5 text-sm font-bold text-[#2C6E35]"
            >
              <RefreshCw size={14} strokeWidth={2.5} /> Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <motion.div
            className="bg-white rounded-2xl border border-gray-100 p-10 flex flex-col items-center text-center"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            <div className="w-14 h-14 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mb-4">
              <Package size={24} className="text-[#2C6E35]" strokeWidth={1.5} />
            </div>
            <p className="font-bold text-[#171A17] text-base mb-1">
              {query || filter ? 'No shipments match your search' : 'No shipments yet'}
            </p>
            <p className="text-[#9CA39C] text-sm font-medium max-w-xs">
              {query || filter
                ? 'Try clearing the search or changing the filter.'
                : 'Your shipment history will appear here.'}
            </p>
            {(query || filter) && (
              <button
                onClick={() => { setQuery(''); setFilter(''); }}
                className="mt-4 text-sm font-bold text-[#2C6E35] hover:underline"
              >
                Clear filters
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            className="space-y-3"
            variants={fastStagger}
            initial="hidden"
            animate="show"
            viewport={VIEW_ONCE}
          >
            {filtered.map(s => (
              <ShipmentRow key={s.id} shipment={s} />
            ))}
            <p className="text-center text-xs text-[#9CA39C] font-medium pt-2">
              Showing {filtered.length} of {shipments.length} shipments
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
