'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { shipmentsApi, ShipmentOut } from '@/lib/api';
import {
  Package, Plus, Clock, CheckCircle2, Truck, ArrowRight,
  AlertCircle, Search, MapPin, Navigation, FileText, User,
} from 'lucide-react';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fastStagger, staggerItem, fadeUp, VIEW_ONCE } from '@/lib/motion';

// ─── Status Badge ──────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  pending:          { label: 'Pending',          cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' },
  booked:           { label: 'Booked',           cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' },
  confirmed:        { label: 'Confirmed',        cls: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' },
  assigned:         { label: 'Assigned',         cls: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' },
  picked_up:        { label: 'Picked Up',        cls: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200' },
  dispatched:       { label: 'Dispatched',       cls: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
  in_transit:       { label: 'In Transit',       cls: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
  out_for_delivery: { label: 'Out for Delivery', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200' },
  delivered:        { label: 'Delivered',        cls: 'bg-[#EAF5EB] text-[#1A4A22] ring-1 ring-green-200' },
  cancelled:        { label: 'Cancelled',        cls: 'bg-red-50 text-red-700 ring-1 ring-red-200' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? {
    label: status.replace(/_/g, ' '),
    cls: 'bg-gray-100 text-gray-600 ring-1 ring-gray-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

// ─── Skeletons ─────────────────────────────────────────────────────────────────

function StatSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-[#E5E8E5] p-5 animate-pulse">
      <div className="flex items-center gap-4">
        <div className="w-11 h-11 bg-gray-100 rounded-xl" />
        <div className="space-y-2">
          <div className="h-6 w-8 bg-gray-100 rounded" />
          <div className="h-3 w-20 bg-gray-100 rounded" />
        </div>
      </div>
    </div>
  );
}

function TableSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i} className="animate-pulse border-b border-[#F0F2F0]">
          {[100, 140, 90, 60, 80, 80, 70].map((w, j) => (
            <td key={j} className="px-5 py-4">
              <div className="h-3.5 bg-gray-100 rounded" style={{ width: w }} />
            </td>
          ))}
          <td className="px-5 py-4"><div className="h-3.5 w-16 bg-gray-100 rounded" /></td>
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
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAF8]">
        <div className="flex items-center gap-2.5 text-[#6B716B]">
          <span className="w-5 h-5 border-2 border-[#2C6E35] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading dashboard…</span>
        </div>
      </div>
    );
  }

  const total     = shipments.length;
  const inTransit = shipments.filter(s => ['in_transit','dispatched','picked_up','out_for_delivery'].includes(s.status)).length;
  const delivered = shipments.filter(s => s.status === 'delivered').length;
  const pending   = shipments.filter(s => ['booked','pending','assigned','confirmed'].includes(s.status)).length;

  const stats = [
    { label: 'Total Shipments', value: total,     Icon: Package,     iconBg: 'bg-blue-50',   iconCl: 'text-blue-600' },
    { label: 'In Transit',      value: inTransit, Icon: Truck,       iconBg: 'bg-orange-50', iconCl: 'text-orange-500' },
    { label: 'Delivered',       value: delivered, Icon: CheckCircle2,iconBg: 'bg-[#EAF5EB]', iconCl: 'text-[#2C6E35]' },
    { label: 'Pending',         value: pending,   Icon: Clock,       iconBg: 'bg-amber-50',  iconCl: 'text-amber-600' },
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
    <div className="min-h-screen bg-[#F8FAF8]">
      <WhatsAppButton />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between mb-8 gap-4">
          <div>
            <p className="text-xs font-semibold text-[#9CA39C] uppercase tracking-widest mb-1">
              {getGreeting()}
            </p>
            <h1 className="text-2xl font-extrabold text-[#171A17]">{firstName}</h1>
            <p className="text-sm text-[#6B716B] mt-1">
              {total > 0
                ? `You have ${total} shipment${total !== 1 ? 's' : ''} · ${inTransit} in transit`
                : 'Ship your first parcel in minutes'}
            </p>
          </div>
          <Link
            href="/book"
            className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus size={16} strokeWidth={2.5} />
            New Shipment
          </Link>
        </div>

        {/* ── Stat cards ──────────────────────────────────────────────────── */}
        <motion.div
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8"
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
                  whileHover={{ y: -3, boxShadow: '0 6px 20px rgba(0,0,0,0.07)' }}
                  className="bg-white rounded-2xl border border-[#E5E8E5] p-5 transition-shadow"
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`w-11 h-11 ${iconBg} rounded-xl flex items-center justify-center shrink-0`}>
                      <Icon size={20} className={iconCl} strokeWidth={1.8} />
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold text-[#171A17]">{value}</div>
                      <div className="text-xs text-[#9CA39C] mt-0.5 font-medium">{label}</div>
                    </div>
                  </div>
                </motion.div>
              ))}
        </motion.div>

        {/* ── Shipments table card ─────────────────────────────────────────── */}
        <motion.div
          className="bg-white rounded-2xl border border-[#E5E8E5] overflow-hidden"
          variants={fadeUp}
          initial="hidden"
          animate="show"
        >

          {/* Card header */}
          <div className="px-6 py-4 border-b border-[#F0F2F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-bold text-[#171A17] text-base">Your Shipments</h2>
              {!fetching && total > 0 && (
                <span className="text-[11px] text-[#9CA39C] bg-[#F8FAF8] border border-[#E5E8E5] px-2.5 py-0.5 rounded-full font-medium">
                  {total} record{total !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            {!fetching && total > 0 && (
              <div className="relative max-w-xs w-full sm:w-auto">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA39C]" />
                <input
                  type="text"
                  placeholder="Search bookings, countries…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-[#E5E8E5] rounded-lg bg-[#F8FAF8] text-[#171A17] placeholder-[#9CA39C] focus:outline-none focus:ring-2 focus:ring-[#2C6E35] focus:border-transparent"
                />
              </div>
            )}
          </div>

          {/* Content */}
          {fetchError ? (
            <div className="p-12 text-center">
              <div className="w-14 h-14 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <AlertCircle size={24} className="text-red-400" />
              </div>
              <p className="text-[#171A17] font-semibold text-sm mb-1">Failed to load shipments</p>
              <p className="text-[#9CA39C] text-xs mb-5">{fetchError}</p>
              <button
                onClick={() => { setFetching(true); setFetchError(''); shipmentsApi.list().then(setShipments).catch((e: Error) => setFetchError(e.message)).finally(() => setFetching(false)); }}
                className="text-sm font-semibold text-[#2C6E35] hover:underline"
              >
                Try again
              </button>
            </div>
          ) : fetching ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#F0F2F0] bg-[#F8FAF8]">
                    {['Booking #', 'Route', 'Courier', 'Weight', 'Total', 'Status', 'Date', ''].map(h => (
                      <th key={h} className="px-5 py-3 text-left text-[10px] font-bold text-[#9CA39C] uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody><TableSkeleton /></tbody>
              </table>
            </div>
          ) : total === 0 ? (
            <div className="py-20 text-center px-4">
              <div className="w-16 h-16 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Package size={28} className="text-[#2C6E35]" strokeWidth={1.5} />
              </div>
              <p className="text-[#171A17] font-semibold text-base mb-1">No shipments yet</p>
              <p className="text-[#9CA39C] text-sm mb-7 max-w-xs mx-auto">
                Create your first shipment to start managing deliveries worldwide.
              </p>
              <Link
                href="/#rate-calculator"
                className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-6 py-3 rounded-xl font-semibold text-sm transition-colors shadow-sm"
              >
                Get a quote <ArrowRight size={15} />
              </Link>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center">
              <Search size={28} className="text-[#D0D5D0] mx-auto mb-3" />
              <p className="text-[#6B716B] text-sm">No results for &ldquo;{search}&rdquo;</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#F0F2F0] bg-[#F8FAF8]">
                    {['Booking #', 'Route', 'Courier', 'Weight', 'Total', 'Status', 'Date', ''].map(h => (
                      <th key={h} className="px-5 py-3 text-left text-[10px] font-bold text-[#9CA39C] uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8FAF8]">
                  {filtered.map(s => {
                    const fromCity = s.sender_city ?? 'India';
                    const toCountry = s.receiver_country;
                    return (
                      <tr key={s.id} className="hover:bg-[#F8FAF8] transition-colors group">
                        <td className="px-5 py-4">
                          <span className="font-mono text-xs font-bold text-[#2C6E35] bg-[#EAF5EB] px-2 py-0.5 rounded-md">
                            {s.booking_number}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-1.5 text-[#171A17] text-sm whitespace-nowrap">
                            <MapPin size={12} className="text-[#9CA39C] shrink-0" />
                            {fromCity}
                            <span className="text-[#D0D5D0]">→</span>
                            <span className="font-medium">{toCountry}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-[#6B716B] text-sm">
                          {s.courier_name ?? <span className="text-[#D0D5D0]">—</span>}
                        </td>
                        <td className="px-5 py-4 text-[#6B716B] text-sm whitespace-nowrap">
                          {s.actual_weight} kg
                        </td>
                        <td className="px-5 py-4 font-semibold text-[#171A17] text-sm whitespace-nowrap">
                          {s.total_price != null
                            ? `₹${s.total_price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                            : <span className="text-[#D0D5D0] font-normal">—</span>}
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="px-5 py-4 text-[#9CA39C] text-xs whitespace-nowrap">
                          {new Date(s.created_at).toLocaleDateString('en-IN', {
                            day: '2-digit', month: 'short', year: 'numeric',
                          })}
                        </td>
                        <td className="px-5 py-4">
                          <Link
                            href={`/dashboard/shipments/${encodeURIComponent(s.booking_number)}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2C6E35] hover:text-[#1A4A22] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap"
                          >
                            View <ArrowRight size={12} />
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
          className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-3"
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
            <motion.div key={label} variants={staggerItem} whileHover={{ y: -3 }}>
              <Link
                href={href}
                className="flex flex-col bg-white rounded-2xl border border-[#E5E8E5] p-4 hover:border-[#2C6E35]/40 hover:shadow-sm transition-all group h-full"
              >
                <div className="w-9 h-9 bg-[#EAF5EB] rounded-xl flex items-center justify-center mb-3 group-hover:bg-[#2C6E35] transition-colors">
                  <Icon size={16} className="text-[#2C6E35] group-hover:text-white transition-colors" strokeWidth={2} />
                </div>
                <div className="font-semibold text-[#171A17] text-sm">{label}</div>
                <div className="text-[10px] text-[#9CA39C] mt-0.5 truncate">{sub}</div>
              </Link>
            </motion.div>
          ))}
        </motion.div>

        {/* Help strip */}
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#9CA39C]">
          <Link href="/faq" className="hover:text-[#2C6E35] transition-colors flex items-center gap-1">
            <FileText size={11} /> FAQ
          </Link>
          <Link href="/contact" className="hover:text-[#2C6E35] transition-colors">
            Contact Support
          </Link>
          <span className="text-[#E5E8E5]">|</span>
          <span>Signed in as <span className="text-[#6B716B] font-medium">{displayName}</span></span>
        </div>
      </div>
    </div>
  );
}
