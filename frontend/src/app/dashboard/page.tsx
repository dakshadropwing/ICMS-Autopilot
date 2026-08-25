'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { shipmentsApi, ShipmentOut } from '@/lib/api';
import {
  Package, Plus, Clock, CheckCircle2, Truck, ArrowRight,
  AlertCircle, Search, MapPin, Navigation, FileText, User, ShieldCheck, ChevronRight
} from 'lucide-react';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fastStagger, staggerItem, fadeUp, VIEW_ONCE } from '@/lib/motion';

// ─── Status Badge ──────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  pending:          { label: 'Pending',          cls: 'bg-amber-100 text-amber-800' },
  booked:           { label: 'Booked',           cls: 'bg-amber-100 text-amber-800' },
  confirmed:        { label: 'Confirmed',        cls: 'bg-blue-100 text-blue-800' },
  assigned:         { label: 'Assigned',         cls: 'bg-blue-100 text-blue-800' },
  picked_up:        { label: 'Picked Up',        cls: 'bg-violet-100 text-violet-800' },
  dispatched:       { label: 'Dispatched',       cls: 'bg-orange-100 text-orange-800' },
  in_transit:       { label: 'In Transit',       cls: 'bg-orange-100 text-orange-800' },
  out_for_delivery: { label: 'Out for Delivery', cls: 'bg-sky-100 text-sky-800' },
  delivered:        { label: 'Delivered',        cls: 'bg-[#EAF5EB] text-[#2C6E35]' },
  cancelled:        { label: 'Cancelled',        cls: 'bg-red-100 text-red-800' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? {
    label: status.replace(/_/g, ' '),
    cls: 'bg-gray-100 text-gray-800',
  };
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

// ─── Skeletons ─────────────────────────────────────────────────────────────────

function StatSkeleton() {
  return (
    <div className="bg-white rounded-3xl border border-gray-100 p-6 animate-pulse shadow-sm">
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 bg-gray-100 rounded-2xl" />
        <div className="space-y-3">
          <div className="h-8 w-12 bg-gray-100 rounded-lg" />
          <div className="h-3 w-20 bg-gray-100 rounded-md" />
        </div>
      </div>
    </div>
  );
}

function TableSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i} className="animate-pulse border-b border-gray-50">
          {[100, 140, 90, 60, 80, 80, 70].map((w, j) => (
            <td key={j} className="px-6 py-5">
              <div className="h-4 bg-gray-100 rounded-md" style={{ width: w }} />
            </td>
          ))}
          <td className="px-6 py-5"><div className="h-4 w-16 bg-gray-100 rounded-md" /></td>
        </tr>
      ))}
    </>
  );
}

// ─── Greeting ──────────────────────────────────────────────────────────────────

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();
  const [shipments, setShipments]   = useState<ShipmentOut[]>([]);
  const [fetching, setFetching]     = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [search, setSearch]         = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  useEffect(() => {
    if (!isLoggedIn) return;
    shipmentsApi.list()
      .then(setShipments)
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  }, [isLoggedIn]);

  if (loading || !isLoggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-4 text-[#2C6E35]">
          <div className="w-12 h-12 border-4 border-[#2C6E35] border-t-transparent rounded-full animate-spin shadow-lg" />
          <span className="text-sm font-bold tracking-widest uppercase">Loading Secure Dashboard…</span>
        </div>
      </div>
    );
  }

  const total     = shipments.length;
  const inTransit = shipments.filter(s => ['in_transit','dispatched','picked_up','out_for_delivery'].includes(s.status)).length;
  const delivered = shipments.filter(s => s.status === 'delivered').length;
  const pending   = shipments.filter(s => ['booked','pending','assigned','confirmed'].includes(s.status)).length;

  const stats = [
    { label: 'Total Shipments', value: total,     Icon: Package,     iconBg: 'bg-blue-50/50',   iconCl: 'text-blue-600' },
    { label: 'In Transit',      value: inTransit, Icon: Truck,       iconBg: 'bg-orange-50/50', iconCl: 'text-orange-500' },
    { label: 'Delivered',       value: delivered, Icon: CheckCircle2,iconBg: 'bg-[#EAF5EB]', iconCl: 'text-[#2C6E35]' },
    { label: 'Pending',         value: pending,   Icon: Clock,       iconBg: 'bg-amber-50/50',  iconCl: 'text-amber-600' },
  ];

  const firstName   = user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0] ?? 'there';
  const displayName = user?.full_name ?? user?.email ?? 'there';

  const filtered = search.trim()
    ? shipments.filter(s =>
        s.booking_number.toLowerCase().includes(search.toLowerCase()) ||
        (s.receiver_country ?? '').toLowerCase().includes(search.toLowerCase()) ||
        (s.courier_name ?? '').toLowerCase().includes(search.toLowerCase())
      )
    : shipments;

  return (
    <div className="min-h-screen bg-white">
      <WhatsAppButton />
      
      {/* Top Background Gradient */}
      <div className="absolute top-0 left-0 right-0 h-96 bg-gradient-to-b from-[#EAF5EB]/40 to-transparent z-0 pointer-events-none" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-12 relative z-10">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 gap-6">
          <div>
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 text-xs font-bold text-[#2C6E35] uppercase tracking-widest mb-2">
              <ShieldCheck size={16} /> Secure Portal
            </motion.div>
            <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-4xl sm:text-5xl font-bold text-[#171A17] tracking-wide">
              {getGreeting()}, <span className="text-[#2C6E35]">{firstName}</span>.
            </motion.h1>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="text-base text-[#565C56] mt-2 font-medium">
              {total > 0
                ? `You have ${total} shipment${total !== 1 ? 's' : ''} on record. ${inTransit > 0 ? `${inTransit} currently in transit.` : ''}`
                : 'Ship your first parcel in minutes and track it globally.'}
            </motion.p>
          </div>
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
            <Link
              href="/book"
              className="inline-flex items-center justify-center gap-2 bg-[#171A17] hover:bg-[#2C6E35] text-white px-8 py-4 rounded-2xl font-bold text-base transition-all shadow-lg hover:shadow-2xl hover:-translate-y-1"
            >
              <Plus size={18} strokeWidth={3} />
              New Shipment
            </Link>
          </motion.div>
        </div>

        {/* ── Stat cards ──────────────────────────────────────────────────── */}
        <motion.div
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-12"
          variants={fastStagger}
          initial="hidden"
          animate="show"
        >
          {fetching
            ? Array.from({ length: 4 }).map((_, i) => <StatSkeleton key={i} />)
            : stats.map(({ label, value, Icon, iconBg, iconCl }) => (
                <motion.div
                  key={label}
                  variants={staggerItem}
                  whileHover={{ y: -5, scale: 1.02 }}
                  className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-all duration-300"
                >
                  <div className="flex items-center gap-5">
                    <div className={`w-14 h-14 ${iconBg} rounded-2xl flex items-center justify-center shrink-0`}>
                      <Icon size={24} className={iconCl} strokeWidth={2.5} />
                    </div>
                    <div>
                      <div className="text-3xl font-bold text-[#171A17] tracking-wide leading-none">{value}</div>
                      <div className="text-[11px] text-[#565C56] mt-1.5 font-semibold uppercase tracking-wider">{label}</div>
                    </div>
                  </div>
                </motion.div>
              ))}
        </motion.div>

        {/* ── Shipments table card ─────────────────────────────────────────── */}
        <motion.div
          className="bg-white rounded-3xl shadow-[var(--shadow-elevated)] border border-gray-100 overflow-hidden"
          variants={fadeUp}
          initial="hidden"
          animate="show"
        >

          {/* Card header */}
          <div className="px-8 py-6 bg-[#F9FBF9] border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <h2 className="font-bold text-[#171A17] text-xl">Recent Shipments</h2>
              {!fetching && total > 0 && (
                <span className="text-[10px] text-[#565C56] bg-white shadow-sm border border-gray-200 px-3 py-1 rounded-full font-bold uppercase tracking-wider">
                  {total} Record{total !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            {!fetching && total > 0 && (
              <div className="relative max-w-sm w-full sm:w-80">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search bookings, AWBs, countries…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 border-2 border-gray-100 rounded-2xl bg-[#F9FBF9] hover:bg-white focus:bg-white text-base text-[#171A17] font-bold placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] transition-all"
                />
              </div>
            )}
          </div>

          {/* Content */}
          {fetchError ? (
            <div className="p-16 text-center">
              <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-5">
                <AlertCircle size={28} className="text-red-500" />
              </div>
              <p className="text-[#171A17] font-bold text-lg mb-2">Failed to load shipments</p>
              <p className="text-[#565C56] font-medium text-sm mb-6">{fetchError}</p>
              <button
                onClick={() => { setFetching(true); setFetchError(''); shipmentsApi.list().then(setShipments).catch((e: Error) => setFetchError(e.message)).finally(() => setFetching(false)); }}
                className="text-sm font-bold text-white bg-[#171A17] px-6 py-3 rounded-xl hover:bg-[#2C6E35] transition-colors"
              >
                Retry Connection
              </button>
            </div>
          ) : fetching ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-white">
                    {['Booking #', 'Route', 'Courier', 'Weight', 'Total', 'Status', 'Date', ''].map(h => (
                      <th key={h} className="px-8 py-5 text-left text-[10px] font-bold text-gray-400 uppercase tracking-widest">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody><TableSkeleton /></tbody>
              </table>
            </div>
          ) : total === 0 ? (
            <div className="py-24 text-center px-4 bg-white">
              <div className="w-20 h-20 bg-[#F9FBF9] border border-gray-100 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-sm">
                <Package size={32} className="text-[#2C6E35]" strokeWidth={2} />
              </div>
              <p className="text-[#171A17] font-bold text-2xl tracking-wide mb-2">No shipments yet</p>
              <p className="text-[#565C56] font-medium text-sm mb-8 max-w-sm mx-auto">
                Create your first shipment to start managing global deliveries directly from your dashboard.
              </p>
              <Link
                href="/#rate-calculator"
                className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-8 py-4 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-xl hover:-translate-y-1"
              >
                Get a quote <ArrowRight size={16} strokeWidth={3} />
              </Link>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center bg-white">
              <Search size={32} className="text-gray-300 mx-auto mb-4" />
              <p className="text-[#171A17] font-bold text-lg">No results found for &ldquo;{search}&rdquo;</p>
              <p className="text-gray-500 font-medium text-sm mt-1">Try searching by tracking number or country.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-white">
                    {['Booking #', 'Route', 'Courier', 'Weight', 'Total', 'Status', 'Date', ''].map(h => (
                      <th key={h} className="px-8 py-5 text-left text-[10px] font-bold text-gray-400 uppercase tracking-widest">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 bg-white">
                  {filtered.map(s => {
                    const fromCity = s.sender_city ?? 'India';
                    const toCountry = s.receiver_country;
                    return (
                      <tr key={s.id} className="hover:bg-[#FAFCFA] transition-all group hover:shadow-[var(--shadow-card)] relative z-10 hover:z-20">
                        <td className="px-8 py-5">
                          <span className="font-mono text-[11px] font-bold text-[#171A17] bg-gray-100 px-3 py-1.5 rounded-lg">
                            {s.booking_number}
                          </span>
                        </td>
                        <td className="px-8 py-5">
                          <div className="flex items-center gap-2 text-[#171A17] text-sm whitespace-nowrap">
                            <MapPin size={14} className="text-[#2C6E35] shrink-0" />
                            <span className="font-medium text-gray-500">{fromCity}</span>
                            <ChevronRight size={14} className="text-gray-300" strokeWidth={3} />
                            <span className="font-bold">{toCountry}</span>
                          </div>
                        </td>
                        <td className="px-8 py-5">
                          <span className="font-bold text-[#171A17] bg-gray-50 px-3 py-1.5 rounded-lg text-[11px] uppercase tracking-wider border border-gray-100">
                            {s.courier_name ?? <span className="text-gray-300">—</span>}
                          </span>
                        </td>
                        <td className="px-8 py-5 font-bold text-gray-600 text-sm whitespace-nowrap">
                          {s.actual_weight} kg
                        </td>
                        <td className="px-8 py-5 font-bold text-[#2C6E35] text-sm whitespace-nowrap">
                          {s.total_price != null
                            ? `₹${s.total_price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                            : <span className="text-gray-300 font-normal">—</span>}
                        </td>
                        <td className="px-8 py-5">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="px-8 py-5 font-bold text-gray-500 text-[11px] uppercase tracking-wider whitespace-nowrap">
                          {new Date(s.created_at).toLocaleDateString('en-IN', {
                            day: '2-digit', month: 'short', year: 'numeric',
                          })}
                        </td>
                        <td className="px-8 py-5">
                          <Link
                            href={`/dashboard/shipments/${encodeURIComponent(s.booking_number)}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white border border-gray-200 text-[#171A17] hover:bg-[#171A17] hover:text-white hover:border-[#171A17] transition-all shadow-sm"
                          >
                            <ArrowRight size={14} strokeWidth={2.5} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </motion.div>

        {/* Quick Actions */}
        <motion.div
          className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6"
          variants={fastStagger}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          {[
            { href: '/#rate-calculator', Icon: Package, label: 'Get a Quote', sub: 'Instant rates in 30s' },
            { href: '/book', Icon: Plus, label: 'Book Shipment', sub: 'New booking' },
            { href: '/track', Icon: Navigation, label: 'Track Parcel', sub: 'Live tracking' },
            { href: '/profile', Icon: User, label: 'My Profile', sub: displayName },
          ].map(({ href, Icon, label, sub }) => (
            <motion.div key={label} variants={staggerItem} whileHover={{ y: -5 }}>
              <Link
                href={href}
                className="flex flex-col bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-xl transition-all group h-full"
              >
                <div className="w-12 h-12 bg-[#F9FBF9] border border-gray-100 rounded-2xl flex items-center justify-center mb-4 group-hover:bg-[#171A17] group-hover:border-[#171A17] transition-colors">
                  <Icon size={20} className="text-[#2C6E35] group-hover:text-white transition-colors" strokeWidth={2.5} />
                </div>
                <div className="font-bold text-[#171A17] text-base">{label}</div>
                <div className="text-xs font-bold text-gray-400 mt-1 uppercase tracking-wider truncate">{sub}</div>
              </Link>
            </motion.div>
          ))}
        </motion.div>

        {/* Help strip */}
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
          <Link href="/faq" className="hover:text-[#2C6E35] transition-colors flex items-center gap-1.5">
            <FileText size={14} /> FAQ
          </Link>
          <Link href="/contact" className="hover:text-[#2C6E35] transition-colors">
            Contact Support
          </Link>
          <span className="text-gray-200">|</span>
          <span className="normal-case tracking-normal font-medium">Signed in as <span className="font-bold text-[#171A17] ml-1">{displayName}</span></span>
        </div>
      </div>
    </div>
  );
}
