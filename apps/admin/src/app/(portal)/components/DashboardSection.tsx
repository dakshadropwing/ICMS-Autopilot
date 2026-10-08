'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { adminApi, ReportsOverview, ShipmentAdminOut } from '@/lib/api';
import { Package, PackageCheck, TrendingUp, DollarSign, Clock, CheckCircle2, XCircle, Users, RefreshCw, AlertCircle, LayoutDashboard, Filter, Check, PlusCircle, ClipboardList, FileStack, Building2 } from 'lucide-react';
import PageIntro from './PageIntro';
import OperationsDashboardSection from './OperationsDashboardSection';

export default function DashboardSection() {
  const [showNewDesign] = useState(true); // Enable the new design by default

  const handleNavigate = (section: string) => {
    console.log('Navigate to:', section);
  };

  const handleOpenNewBooking = () => {
    console.log('Open new booking modal');
  };

  if (showNewDesign) {
    return <OperationsDashboardSection onNavigate={handleNavigate} onOpenNewBooking={handleOpenNewBooking} />;
  }
  const router = useRouter();
  const tableRef = useRef<HTMLDivElement>(null);
  const [overview, setOverview] = useState<ReportsOverview | null>(null);
  const [recentShipments, setRecentShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // ── Column Filter State & Table Enhancement ─────────────────────
  const [colFilters, setColFilters] = useState({
    bookingNumber: '',
    customer: '',
    route: '',
    status: '',
  });

  const [activeFilterName, setActiveFilterName] = useState<string>('');
  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewData, shipmentsData] = await Promise.all([
        adminApi.getReportsOverview(),
        adminApi.getShipments(0, 100),
      ]);
      setOverview(overviewData);
      setRecentShipments(shipmentsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  const scrollToTable = () => {
    if (tableRef.current) {
      tableRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleStatCardClick = (statusFilter: string, filterLabel: string) => {
    if (colFilters.status === statusFilter) {
      // Toggle off if already active
      setColFilters(f => ({ ...f, status: '' }));
      setActiveFilterName('');
    } else {
      setColFilters(f => ({ ...f, status: statusFilter }));
      setActiveFilterName(filterLabel);
      setTimeout(scrollToTable, 80);
    }
  };

  const handleClearAllFilters = () => {
    setColFilters({
      bookingNumber: '',
      customer: '',
      route: '',
      status: '',
    });
    setActiveFilterName('');
  };

  // Shimmer skeleton that mirrors the real layout
  if (loading) return (
    <div className="max-w-[1400px] mx-auto flex flex-col gap-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="stat-card h-[100px]">
            <div className="flex items-center gap-3">
              <div className="skeleton w-10 h-10 rounded-xl" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-6 w-20 rounded" />
                <div className="skeleton h-3 w-24 rounded" />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="skeleton rounded-2xl h-[240px]" />
        <div className="skeleton rounded-2xl h-[240px]" />
      </div>
      <div className="skeleton rounded-2xl h-[280px]" />
    </div>
  );

  if (error) return (
    <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-2xl p-5 max-w-2xl mx-auto mt-12 animate-in">
      <div className="text-red-600 dark:text-red-400 flex items-center space-x-2 font-bold">
        <AlertCircle size={20} /><span>{error}</span>
      </div>
      <button
        onClick={fetchDashboardData}
        className="mt-4 btn-outline text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30 hover:bg-red-100"
      >
        <RefreshCw size={14} /> Retry
      </button>
    </div>
  );

  const total = overview?.total_shipments ?? 0;
  const pending = overview?.pending_count ?? 0;
  const inTransit = overview?.in_transit_count ?? 0;
  const delivered = overview?.delivered_count ?? 0;
  const cancelled = overview?.cancelled_count ?? 0;
  const totalRevenue = overview?.total_revenue ?? 0;
  
  const pickedUpFromList = recentShipments.filter(s =>
    ['picked_up', 'received_hub', 'weight_verified', 'awb_generated', 'vendor_allocated', 'manifested'].includes(s.status)
  ).length;
  const pickedUp = overview?.picked_up_count ?? pickedUpFromList;
  
  const totalUsers = overview?.total_users ?? 0;
  const activeUsers = overview?.active_users ?? 0;

  // Simple SVG Donut Chart Math
  const pendingPct = total > 0 ? (pending / total) * 100 : 0;
  const inTransitPct = total > 0 ? (inTransit / total) * 100 : 0;
  const deliveredPct = total > 0 ? (delivered / total) * 100 : 0;
  
  const pendingDash = `${pendingPct} ${100 - pendingPct}`;
  const inTransitDash = `${inTransitPct} ${100 - inTransitPct}`;
  const deliveredDash = `${deliveredPct} ${100 - deliveredPct}`;
  
  const inTransitOffset = 25 - pendingPct;
  const deliveredOffset = inTransitOffset - inTransitPct;

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      booked: 'badge badge-purple',
      delivered: 'badge badge-green',
      confirmed: 'badge badge-blue',
      pending: 'badge badge-amber',
      cancelled: 'badge badge-red',
      in_transit: 'badge badge-blue',
      dispatched: 'badge badge-blue',
      picked_up: 'badge badge-blue',
      received_hub: 'badge badge-blue',
      pickup_assigned: 'badge badge-gray',
    };
    return map[status] || 'badge badge-gray';
  };

  // Primary funnel KPIs — equal-weight, always visible, drive the table filter.
  const primaryStats = [
    {
      label: 'Total Shipments',
      value: total,
      sub: 'Click to show all',
      icon: Package,
      tint: 'stat-card--indigo',
      iconBg: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600',
      onClick: handleClearAllFilters,
      active: colFilters.status === '' && !activeFilterName,
    },
    {
      label: 'Pending',
      value: pending,
      sub: 'Booked, unassigned',
      icon: Clock,
      tint: 'stat-card--amber',
      iconBg: 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400',
      onClick: () => handleStatCardClick('pending', 'Pending'),
      active: colFilters.status === 'pending',
    },
    {
      label: 'In Transit',
      value: inTransit,
      sub: 'Moving toward destination',
      icon: TrendingUp,
      tint: 'stat-card--sky',
      iconBg: 'bg-sky-50 dark:bg-sky-500/10 text-sky-600',
      onClick: () => handleStatCardClick('in_transit', 'In Transit'),
      active: colFilters.status === 'in_transit',
    },
    {
      label: 'Delivered',
      value: delivered,
      sub: 'Proof of delivery captured',
      icon: CheckCircle2,
      tint: 'stat-card--emerald',
      iconBg: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600',
      onClick: () => handleStatCardClick('delivered', 'Delivered'),
      active: colFilters.status === 'delivered' && activeFilterName === 'Delivered',
    },
  ];

  // Secondary metrics — revenue and headcount, one row down, smaller footprint.
  const secondaryStats = [
    {
      label: 'Total Revenue',
      value: `₹${totalRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      sub: `₹${(overview?.monthly_revenue ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })} this month`,
      icon: DollarSign,
      iconCls: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10',
      onClick: () => handleStatCardClick('delivered', 'Delivered'),
      active: colFilters.status === 'delivered' && activeFilterName === 'Delivered',
    },
    {
      label: 'Picked Up',
      value: pickedUp,
      sub: 'Collected, awaiting transit',
      icon: PackageCheck,
      iconCls: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-500/10',
      onClick: () => handleStatCardClick('picked_up', 'Picked Up'),
      active: colFilters.status === 'picked_up',
    },
    {
      label: 'Cancelled',
      value: cancelled,
      sub: 'Voided or refunded',
      icon: XCircle,
      iconCls: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10',
      onClick: () => handleStatCardClick('cancelled', 'Cancelled'),
      active: colFilters.status === 'cancelled',
    },
    {
      label: 'Active Users',
      value: activeUsers,
      sub: `of ${totalUsers} total accounts`,
      icon: Users,
      iconCls: 'text-slate-700 bg-slate-100',
      onClick: undefined,
      active: false,
    },
  ];

  const quickActions = [
    { label: 'New Booking', href: '/booking', icon: PlusCircle },
    { label: 'Pickup Console', href: '/pickup-ops', icon: ClipboardList },
    { label: 'Manifest', href: '/manifest', icon: FileStack },
    { label: 'Hubs', href: '/hubs', icon: Building2 },
  ];

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const matchesStatus = (shipmentStatus: string, filter: string) => {
    if (!filter) return true;
    if (filter === 'pending') {
      return shipmentStatus === 'pending' || shipmentStatus === 'booked' || shipmentStatus === 'pickup_assigned' || shipmentStatus === 'assigned';
    }
    if (filter === 'picked_up') {
      return shipmentStatus === 'picked_up' || shipmentStatus === 'received_hub' || shipmentStatus === 'weight_verified' || shipmentStatus === 'awb_generated' || shipmentStatus === 'vendor_allocated' || shipmentStatus === 'manifested';
    }
    if (filter === 'in_transit') {
      return shipmentStatus === 'in_transit' || shipmentStatus === 'dispatched' || shipmentStatus === 'out_for_delivery' || shipmentStatus === 'arrived_destination' || shipmentStatus === 'customs_cleared';
    }
    return shipmentStatus === filter;
  };

  const filteredRecentShipments = recentShipments.filter(s => {
    if (colFilters.bookingNumber && !s.booking_number.toLowerCase().includes(colFilters.bookingNumber.trim().toLowerCase())) return false;
    if (colFilters.customer && !((s.user_email ?? '') + (s.sender_name ?? '')).toLowerCase().includes(colFilters.customer.trim().toLowerCase())) return false;
    if (colFilters.route && !((s.sender_city ?? '') + (s.receiver_city ?? '') + (s.receiver_country ?? '')).toLowerCase().includes(colFilters.route.trim().toLowerCase())) return false;
    if (colFilters.status && !matchesStatus(s.status, colFilters.status)) return false;
    return true;
  });

  const sortedRecentShipments = [...filteredRecentShipments].sort((a, b) => {
    let valA: any;
    let valB: any;

    switch (sortField) {
      case 'booking_number':
        valA = a.booking_number || ''; valB = b.booking_number || '';
        break;
      case 'customer':
        valA = a.user_email || a.sender_name || ''; valB = b.user_email || b.sender_name || '';
        break;
      case 'route':
        valA = (a.sender_city || '') + (a.receiver_country || ''); valB = (b.sender_city || '') + (b.receiver_country || '');
        break;
      case 'weight':
        valA = Number(a.chargeable_weight ?? a.actual_weight ?? 0);
        valB = Number(b.chargeable_weight ?? b.actual_weight ?? 0);
        return sortOrder === 'asc' ? valA - valB : valB - valA;
      case 'status':
        valA = a.status || ''; valB = b.status || '';
        break;
      case 'date':
      default:
        valA = new Date(a.created_at || 0).getTime();
        valB = new Date(b.created_at || 0).getTime();
        return sortOrder === 'asc' ? valA - valB : valB - valA;
    }

    const strA = String(valA).toLowerCase();
    const strB = String(valB).toLowerCase();
    return sortOrder === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
  });

  const activeFilterCount = Object.values(colFilters).filter(Boolean).length;

  const sortIndicator = (field: string) => (sortField === field ? (sortOrder === 'asc' ? '↑' : '↓') : '');

  return (
    <div className="max-w-[1400px] mx-auto flex flex-col gap-5">
      <PageIntro
        icon={LayoutDashboard}
        title="Overview & Operations Control"
        description="At-a-glance dashboard — click any KPI card to filter the shipment table below."
        stat={`${total} total shipments`}
        actions={
          <button onClick={fetchDashboardData} className="btn-outline">
            <RefreshCw size={14} /> Refresh
          </button>
        }
      >
        {quickActions.map(a => (
          <Link
            key={a.label}
            href={a.href}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-[var(--brand-light)] text-[var(--brand-hover)] hover:bg-[var(--brand-muted)] transition-colors"
          >
            <a.icon size={13} strokeWidth={2.5} />
            {a.label}
          </Link>
        ))}
      </PageIntro>

      {/* ── Primary KPI row — equal-weight funnel stages ─────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        {primaryStats.map((c, i) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            style={{ animationDelay: `${i * 60}ms` }}
            className={`stat-card ${c.tint} text-left cursor-pointer group ${c.active ? 'ring-2 ring-[var(--brand-primary)]' : ''}`}
          >
            {c.active && (
              <div className="absolute top-3 right-3 flex items-center gap-1 bg-[var(--brand-primary)] text-white text-[9px] font-bold px-2 py-0.5 rounded-full">
                <Check size={9} strokeWidth={3} /> Filtered
              </div>
            )}
            <div className="flex items-center gap-4">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${c.iconBg} group-hover:scale-105 transition-transform`}>
                <c.icon size={20} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <div className="text-2xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-none">{c.value}</div>
                <div className="text-xs font-bold text-slate-500 mt-1.5">{c.label}</div>
              </div>
            </div>
            <div className="text-[11px] text-slate-400 font-medium mt-3 pt-3 border-t border-slate-100">{c.sub}</div>
          </button>
        ))}
      </div>

      {/* ── Secondary stats — revenue, throughput, headcount ─────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {secondaryStats.map(c => {
          const Comp = c.onClick ? 'button' : 'div';
          return (
            <Comp
              key={c.label}
              type={c.onClick ? 'button' : undefined}
              onClick={c.onClick}
              className={`premium-bezel p-4 flex items-center gap-3 text-left ${c.onClick ? 'cursor-pointer hover:bg-slate-50/60' : ''} ${c.active ? 'ring-2 ring-[var(--brand-primary)]' : ''} transition-colors`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${c.iconCls}`}>
                <c.icon size={16} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <div className="text-lg font-extrabold text-slate-900 tabular-nums leading-none truncate">{c.value}</div>
                <div className="text-[10px] font-bold text-slate-500 mt-1 uppercase tracking-wide">{c.label}</div>
                <div className="text-[10px] text-slate-400 font-medium truncate">{c.sub}</div>
              </div>
            </Comp>
          );
        })}
      </div>

      {/* ── Charts row ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Shipment Status Donut with Filterable Legend */}
        <div className="premium-bezel p-6 sm:p-8 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Package size={16} className="text-[var(--brand-primary)]" />
              <span>Shipment Status Breakdown</span>
            </h3>
            <button
              onClick={() => handleClearAllFilters()}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-full cursor-pointer transition-colors"
            >
              View All
            </button>
          </div>

          <div className="flex items-center gap-10 flex-wrap flex-1 content-center justify-center lg:justify-start">
            <div className="relative w-36 h-36 flex-shrink-0">
              <svg width="100%" height="100%" viewBox="0 0 42 42" className="transform -rotate-90">
                <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#f1f5f9" strokeWidth="7"></circle>
                {delivered > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#10b981" strokeWidth="7" strokeDasharray={deliveredDash} strokeDashoffset={deliveredOffset} className="transition-all duration-1000"></circle>}
                {inTransit > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#0ea5e9" strokeWidth="7" strokeDasharray={inTransitDash} strokeDashoffset={inTransitOffset} className="transition-all duration-1000"></circle>}
                {pending > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#f59e0b" strokeWidth="7" strokeDasharray={pendingDash} strokeDashoffset="25" className="transition-all duration-1000"></circle>}
              </svg>
              <button
                type="button"
                onClick={() => handleClearAllFilters()}
                className="absolute inset-0 flex flex-col items-center justify-center hover:scale-105 transition-transform"
                title="Click to clear filters and show all shipments"
              >
                <span className="text-2xl font-extrabold text-slate-900 leading-none">{total}</span>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total</span>
              </button>
            </div>

            <div className="space-y-2.5 flex-1 min-w-[200px]">
              {[
                { color: 'bg-amber-500', label: 'Pending', key: 'pending', val: pending, pct: total > 0 ? Math.round((pending / total) * 100) : 0 },
                { color: 'bg-sky-500', label: 'In Transit', key: 'in_transit', val: inTransit, pct: total > 0 ? Math.round((inTransit / total) * 100) : 0 },
                { color: 'bg-emerald-500', label: 'Delivered', key: 'delivered', val: delivered, pct: total > 0 ? Math.round((delivered / total) * 100) : 0 },
              ].map(r => {
                const isItemActive = colFilters.status === r.key;
                return (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => handleStatCardClick(r.key, r.label)}
                    className={`w-full flex items-center justify-between text-xs font-medium p-3 rounded-xl transition-all cursor-pointer text-left ${
                      isItemActive
                        ? 'bg-[var(--brand-primary)] text-white font-bold'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-3 h-3 rounded-full ${r.color}`} />
                      <span className={isItemActive ? 'text-white text-sm font-bold' : 'text-slate-700 text-sm font-semibold'}>{r.label}</span>
                    </div>
                    <div className={`flex items-center gap-2 font-bold ${isItemActive ? 'text-white' : 'text-slate-900'}`}>
                      <span className="text-sm">{r.val}</span>
                      <span className={`font-semibold text-[11px] ${isItemActive ? 'text-white/70' : 'text-slate-400'}`}>({r.pct}%)</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Top Trade Lanes */}
        <div className="premium-bezel p-6 sm:p-8 flex flex-col">
          <h3 className="text-sm font-extrabold text-slate-900 mb-6 flex items-center gap-2">
            <TrendingUp size={16} className="text-[var(--brand-primary)]" />
            <span>Top Trade Lanes</span>
          </h3>
          {overview?.top_countries && overview.top_countries.length > 0 ? (
            <div className="space-y-2.5 flex-1">
              {overview.top_countries.slice(0, 6).map((c, i) => {
                const maxCount = overview.top_countries[0]?.count || 1;
                const pct = Math.max(6, Math.round((c.count / maxCount) * 100));
                return (
                  <div key={c.country} className="flex items-center gap-3">
                    <span className="text-[11px] font-bold text-slate-400 w-4 tabular-nums">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-slate-800 truncate">{c.country}</span>
                        <span className="text-xs font-extrabold text-slate-900 tabular-nums flex-shrink-0 ml-2">{c.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--brand-primary)] transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 font-medium">
              No destination data yet.
            </div>
          )}
        </div>
      </div>

      {/* ── Recent Shipments table ───────────────────────────────────── */}
      <div ref={tableRef} className="table-card scroll-mt-6">
        <div className="table-card__toolbar flex-wrap">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900">Recent Shipments</h3>
            {colFilters.status && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--brand-primary)] text-white font-bold text-xs flex items-center gap-1.5 animate-in">
                <Filter size={11} />
                <span>{activeFilterName || colFilters.status.replace(/_/g, ' ')}</span>
                <button
                  onClick={() => {
                    setColFilters(f => ({ ...f, status: '' }));
                    setActiveFilterName('');
                  }}
                  className="hover:bg-white/20 rounded-full p-0.5 cursor-pointer"
                  title="Remove status filter"
                >
                  ✕
                </button>
              </span>
            )}
            {activeFilterCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--brand-light)] text-[var(--brand-hover)] font-semibold text-xs">
                {filteredRecentShipments.length} matching record{filteredRecentShipments.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {activeFilterCount > 0 && (
              <button
                onClick={handleClearAllFilters}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 underline cursor-pointer"
              >
                Clear All Filters
              </button>
            )}
            <Link href="/shipments" className="text-xs font-bold text-[var(--brand-hover)] hover:text-[var(--brand-primary)] transition-colors flex items-center gap-1">
              View All Directory →
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th onClick={() => handleSort('booking_number')} className="is-sortable">AWB # {sortIndicator('booking_number')}</th>
                <th onClick={() => handleSort('customer')} className="is-sortable">Customer {sortIndicator('customer')}</th>
                <th onClick={() => handleSort('route')} className="is-sortable">Route {sortIndicator('route')}</th>
                <th onClick={() => handleSort('weight')} className="is-sortable">Weight {sortIndicator('weight')}</th>
                <th onClick={() => handleSort('status')} className="is-sortable">Status {sortIndicator('status')}</th>
                <th onClick={() => handleSort('date')} className="is-sortable">Date {sortIndicator('date')}</th>
              </tr>
              {/* Interactive per-column filter row */}
              <tr className="bg-slate-50/70 border-t border-b border-slate-200">
                <th className="p-1.5">
                  <input
                    type="text"
                    placeholder="Filter booking..."
                    value={colFilters.bookingNumber}
                    onChange={e => setColFilters(f => ({ ...f, bookingNumber: e.target.value }))}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                  />
                </th>
                <th className="p-1.5">
                  <input
                    type="text"
                    placeholder="Filter customer..."
                    value={colFilters.customer}
                    onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                  />
                </th>
                <th className="p-1.5">
                  <input
                    type="text"
                    placeholder="Filter city/country..."
                    value={colFilters.route}
                    onChange={e => setColFilters(f => ({ ...f, route: e.target.value }))}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                  />
                </th>
                <th className="p-1.5">
                  <span className="text-[10px] text-slate-400 uppercase font-mono">Weight</span>
                </th>
                <th className="p-1.5">
                  <select
                    value={colFilters.status}
                    onChange={e => {
                      setColFilters(f => ({ ...f, status: e.target.value }));
                      setActiveFilterName(e.target.value ? e.target.value.replace(/_/g, ' ') : '');
                    }}
                    className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                  >
                    <option value="">All Statuses</option>
                    <option value="pending">Pending (All Pending)</option>
                    <option value="booked">Booked</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="pickup_assigned">Pickup Assigned</option>
                    <option value="picked_up">Picked Up</option>
                    <option value="received_hub">Received Hub</option>
                    <option value="in_transit">In Transit (All Moving)</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </th>
                <th className="p-1.5">
                  <span className="text-[10px] text-slate-400 uppercase font-mono">Date</span>
                </th>
              </tr>
            </thead>

            <tbody>
              {sortedRecentShipments.map(s => (
                <tr key={s.id}>
                  <td className="cell-mono">{s.booking_number}</td>
                  <td>{s.user_email || s.sender_name}</td>
                  <td className="text-slate-600">
                    {s.sender_city} <span className="text-slate-300 mx-0.5">→</span> {s.receiver_city || s.receiver_country}
                  </td>
                  <td className="text-slate-600">
                    {s.chargeable_weight ?? s.actual_weight
                      ? `${(s.chargeable_weight ?? s.actual_weight).toFixed(1)} kg`
                      : '—'}
                  </td>
                  <td>
                    <span className={`${getStatusBadge(s.status)} capitalize`}>
                      {s.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="cell-sub whitespace-nowrap">
                    {new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                  </td>
                </tr>
              ))}
              {sortedRecentShipments.length === 0 && (
                <tr>
                  <td colSpan={6} className="cell-empty">
                    No shipments match the selected filter{colFilters.status ? ` "${colFilters.status}"` : ''}.
                    <button
                      onClick={handleClearAllFilters}
                      className="ml-2 text-xs text-[var(--brand-hover)] font-bold underline hover:no-underline"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

