'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { shipmentsApi, ShipmentOut } from '@/lib/api';
import {
  Package,
  Plus,
  Clock,
  CheckCircle,
  Truck,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';

// ─── Status config ────────────────────────────────────────────────────────────

type StatusKey =
  | 'booked'
  | 'assigned'
  | 'picked_up'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

const STATUS_CONFIG: Record<string, { label: string; classes: string }> = {
  pending:          { label: 'Pending',          classes: 'bg-yellow-100 text-yellow-800 ring-1 ring-yellow-200' },
  booked:           { label: 'Pending',          classes: 'bg-yellow-100 text-yellow-800 ring-1 ring-yellow-200' },
  confirmed:        { label: 'Confirmed',        classes: 'bg-blue-100 text-blue-800 ring-1 ring-blue-200' },
  assigned:         { label: 'Confirmed',        classes: 'bg-blue-100 text-blue-800 ring-1 ring-blue-200' },
  picked_up:        { label: 'Picked Up',        classes: 'bg-purple-100 text-purple-800 ring-1 ring-purple-200' },
  dispatched:       { label: 'Dispatched',       classes: 'bg-orange-100 text-orange-800 ring-1 ring-orange-200' },
  in_transit:       { label: 'In Transit',       classes: 'bg-orange-100 text-orange-800 ring-1 ring-orange-200' },
  out_for_delivery: { label: 'Out for Delivery', classes: 'bg-blue-100 text-blue-800 ring-1 ring-blue-200' },
  delivered:        { label: 'Delivered',        classes: 'bg-green-100 text-green-800 ring-1 ring-green-200' },
  cancelled:        { label: 'Cancelled',        classes: 'bg-red-100 text-red-800 ring-1 ring-red-200' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? {
    label: status.replace(/_/g, ' '),
    classes: 'bg-gray-100 text-gray-700 ring-1 ring-gray-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {[140, 160, 110, 80, 90, 100, 90].map((w, i) => (
        <td key={i} className="px-6 py-4">
          <div className="h-4 bg-gray-200 rounded" style={{ width: w }} />
        </td>
      ))}
    </tr>
  );
}

function StatCardSkeleton() {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 animate-pulse">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-gray-200 rounded-lg" />
        <div className="space-y-2">
          <div className="h-6 w-10 bg-gray-200 rounded" />
          <div className="h-3 w-24 bg-gray-200 rounded" />
        </div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();
  const [shipments, setShipments] = useState<ShipmentOut[]>([]);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) {
      router.replace('/login');
    }
  }, [loading, isLoggedIn, router]);

  useEffect(() => {
    if (!isLoggedIn) return;
    shipmentsApi
      .list()
      .then(setShipments)
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  }, [isLoggedIn]);

  if (loading || !isLoggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex items-center space-x-2 text-gray-400">
          <span className="w-5 h-5 border-2 border-[#125A33] border-t-transparent rounded-full animate-spin inline-block" />
          <span className="text-sm">Loading dashboard…</span>
        </div>
      </div>
    );
  }

  const total = shipments.length;
  const inTransit = shipments.filter(s =>
    ['in_transit', 'dispatched', 'picked_up', 'out_for_delivery'].includes(s.status),
  ).length;
  const delivered = shipments.filter(s => s.status === 'delivered').length;
  const pending = shipments.filter(s =>
    ['booked', 'pending', 'assigned', 'confirmed'].includes(s.status),
  ).length;

  const stats = [
    {
      label: 'Total Shipments',
      value: total,
      icon: Package,
      iconBg: 'bg-blue-50',
      iconColor: 'text-blue-600',
    },
    {
      label: 'In Transit',
      value: inTransit,
      icon: Truck,
      iconBg: 'bg-orange-50',
      iconColor: 'text-orange-500',
    },
    {
      label: 'Delivered',
      value: delivered,
      icon: CheckCircle,
      iconBg: 'bg-green-50',
      iconColor: 'text-green-600',
    },
    {
      label: 'Pending',
      value: pending,
      icon: Clock,
      iconBg: 'bg-yellow-50',
      iconColor: 'text-yellow-600',
    },
  ];

  const displayName = user?.full_name?.split(' ')[0] ?? user?.email ?? 'there';

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900">
              My Shipments
            </h1>
            <p className="text-gray-500 text-sm mt-0.5">
              Welcome back, <span className="font-semibold text-gray-700">{displayName}</span>. Here&apos;s an overview of your shipments.
            </p>
          </div>
          <Link
            href="/book"
            className="inline-flex items-center space-x-2 bg-[#125A33] hover:bg-[#0F4728] text-white px-5 py-2.5 rounded-lg font-semibold text-sm transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus size={17} />
            <span>New Shipment</span>
          </Link>
        </div>

        {/* ── Stats ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {fetching
            ? Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
            : stats.map(({ label, value, icon: Icon, iconBg, iconColor }) => (
                <div
                  key={label}
                  className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 hover:shadow-md transition-shadow"
                >
                  <div className="flex items-center space-x-3">
                    <div className={`w-10 h-10 ${iconBg} rounded-lg flex items-center justify-center shrink-0`}>
                      <Icon size={20} className={iconColor} />
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-gray-900">{value}</div>
                      <div className="text-xs text-gray-500 mt-0.5">{label}</div>
                    </div>
                  </div>
                </div>
              ))}
        </div>

        {/* ── Shipments table ── */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-bold text-gray-900 text-base">Your Shipments</h2>
            {!fetching && shipments.length > 0 && (
              <span className="text-xs text-gray-400 bg-gray-100 px-2.5 py-1 rounded-full font-medium">
                {shipments.length} record{shipments.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>

          {fetchError ? (
            <div className="p-10 text-center">
              <AlertCircle size={36} className="text-red-400 mx-auto mb-3" />
              <p className="text-red-600 font-medium text-sm">Failed to load shipments</p>
              <p className="text-gray-400 text-xs mt-1">{fetchError}</p>
            </div>
          ) : fetching ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-400 uppercase tracking-wider border-b border-gray-100 bg-gray-50/60">
                    <th className="px-6 py-3 text-left font-semibold">Booking #</th>
                    <th className="px-6 py-3 text-left font-semibold">Route</th>
                    <th className="px-6 py-3 text-left font-semibold">Courier</th>
                    <th className="px-6 py-3 text-left font-semibold">Weight</th>
                    <th className="px-6 py-3 text-left font-semibold">Total</th>
                    <th className="px-6 py-3 text-left font-semibold">Status</th>
                    <th className="px-6 py-3 text-left font-semibold">Date</th>
                    <th className="px-6 py-3 text-left font-semibold" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />)}
                </tbody>
              </table>
            </div>
          ) : shipments.length === 0 ? (
            <div className="py-16 text-center px-4">
              <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Package size={32} className="text-gray-400" />
              </div>
              <p className="text-gray-800 font-semibold text-base">No shipments yet</p>
              <p className="text-gray-400 text-sm mt-1 mb-6">
                Get your first rate quote and book an international shipment.
              </p>
              <Link
                href="/book"
                className="inline-flex items-center space-x-2 bg-[#125A33] hover:bg-[#0F4728] text-white px-6 py-2.5 rounded-lg font-semibold text-sm transition-colors shadow-sm"
              >
                <span>Get your first rate quote</span>
                <ArrowRight size={16} />
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-400 uppercase tracking-wider border-b border-gray-100 bg-gray-50/60">
                    <th className="px-6 py-3 text-left font-semibold">Booking #</th>
                    <th className="px-6 py-3 text-left font-semibold">Route</th>
                    <th className="px-6 py-3 text-left font-semibold">Courier</th>
                    <th className="px-6 py-3 text-left font-semibold">Weight</th>
                    <th className="px-6 py-3 text-left font-semibold">Total</th>
                    <th className="px-6 py-3 text-left font-semibold">Status</th>
                    <th className="px-6 py-3 text-left font-semibold">Date</th>
                    <th className="px-6 py-3 text-left font-semibold" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {shipments.map(s => {
                    const fromCity = s.sender_city ?? 'India';
                    const toCountry = s.receiver_country;
                    const route = `${fromCity} → ${toCountry}`;

                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-gray-50 transition-colors group"
                      >
                        <td className="px-6 py-4">
                          <span className="font-mono text-xs font-bold text-[#125A33] bg-green-50 px-2 py-0.5 rounded">
                            {s.booking_number}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-gray-700 text-sm whitespace-nowrap">
                          {route}
                        </td>
                        <td className="px-6 py-4 text-gray-600 text-sm">
                          {s.courier_name ?? <span className="text-gray-400">—</span>}
                        </td>
                        <td className="px-6 py-4 text-gray-600 text-sm whitespace-nowrap">
                          {s.actual_weight} kg
                        </td>
                        <td className="px-6 py-4 font-semibold text-gray-900 text-sm whitespace-nowrap">
                          {s.total_price != null
                            ? `₹${s.total_price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                            : <span className="text-gray-400 font-normal">—</span>}
                        </td>
                        <td className="px-6 py-4">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="px-6 py-4 text-gray-400 text-sm whitespace-nowrap">
                          {new Date(s.created_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="px-6 py-4">
                          <Link
                            href={`/dashboard/shipments/${encodeURIComponent(s.booking_number)}`}
                            className="inline-flex items-center space-x-1 text-xs font-semibold text-[#125A33] hover:text-[#0F4728] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap"
                          >
                            <span>View Details</span>
                            <ArrowRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
