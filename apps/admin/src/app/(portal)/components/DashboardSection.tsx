'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { adminApi, ReportsOverview, ShipmentAdminOut } from '@/lib/api';
import { Package, PackageCheck, TrendingUp, DollarSign, Clock, CheckCircle2, XCircle, Users, ArrowUp, RefreshCw, AlertCircle, LayoutDashboard, Filter, Check, ArrowRight, Truck } from 'lucide-react';
import PageIntro from './PageIntro';

export default function DashboardSection() {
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
    <div className="max-w-[1400px] mx-auto space-y-6">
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
    <div className="bg-red-50 border border-red-200 rounded-2xl p-5 max-w-2xl mx-auto mt-12 animate-in">
      <div className="text-red-600 flex items-center space-x-2 font-bold">
        <AlertCircle size={20} /><span>{error}</span>
      </div>
      <button
        onClick={fetchDashboardData}
        className="mt-4 btn-outline text-red-700 border-red-200 hover:bg-red-100"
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

  const topStats = [
    { 
      label: 'Total Shipments', 
      value: total, 
      sub: 'Click to show all', 
      icon: Package, 
      tint: 'stat-card--indigo', 
      iconBg: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
      filterKey: 'all',
      filterValue: '',
      active: colFilters.status === '' && !activeFilterName
    },
    { 
      label: 'In Transit', 
      value: inTransit, 
      sub: 'Filter moving shipments', 
      icon: TrendingUp, 
      tint: 'stat-card--sky', 
      iconBg: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
      filterKey: 'in_transit',
      filterValue: 'in_transit',
      active: colFilters.status === 'in_transit'
    },
    { 
      label: 'Total Revenue', 
      value: `₹${totalRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, 
      sub: 'Filter revenue shipments', 
      icon: DollarSign, 
      tint: 'stat-card--emerald', 
      iconBg: 'bg-emerald-100 text-emerald-600',
      filterKey: 'delivered',
      filterValue: 'delivered',
      active: colFilters.status === 'delivered' && activeFilterName === 'Revenue Shipments'
    },
    { 
      label: 'Pending', 
      value: pending, 
      sub: 'Filter pending / pickup', 
      icon: Clock, 
      tint: 'stat-card--amber', 
      iconBg: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
      filterKey: 'pending',
      filterValue: 'pending',
      active: colFilters.status === 'pending'
    },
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

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      <PageIntro
        icon={LayoutDashboard}
        title="Overview & Operations Control"
        description="At-a-glance dashboard — click any KPI card to dynamically filter and inspect records."
        stat={`${total} total shipments`}
        actions={
          <button onClick={fetchDashboardData} className="btn-outline">
            <RefreshCw size={14} /> Refresh Data
          </button>
        }
      />

      {/* ── Top interactive stat filter cards ────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {topStats.map((c, i) => {
          const isCurrentActive = c.active;
          return (
            <button
              key={c.label}
              type="button"
              onClick={() => {
                if (c.filterKey === 'all') {
                  handleClearAllFilters();
                } else if (c.label === 'Total Revenue') {
                  handleStatCardClick('delivered', 'Revenue Shipments');
                } else {
                  handleStatCardClick(c.filterValue, c.label);
                }
              }}
              className={`stat-card ${c.tint} text-left transition-all duration-200 hover:scale-[1.02] cursor-pointer relative group ${
                isCurrentActive 
                  ? 'ring-2 ring-[var(--brand-primary,#2C6E35)] shadow-md bg-[var(--brand-light,#EAF5EB)]/40 border-[var(--brand-primary,#2C6E35)]' 
                  : 'hover:border-slate-300'
              }`}
              style={{ animationDelay: `${i * 60}ms` }}
            >
              {isCurrentActive && (
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-[var(--brand-primary,#2C6E35)] text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                  <Check size={10} strokeWidth={3} />
                  <span>Filtered</span>
                </div>
              )}
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm ${c.iconBg}`}>
                  <c.icon size={20} strokeWidth={2.5} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-2xl font-extrabold text-slate-900 tabular-nums tracking-tight truncate">{c.value}</div>
                  <div className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                    <span>{c.label}</span>
                    <span className="text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity font-normal">
                      · Filter ↴
                    </span>
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-slate-400 mt-2 font-medium flex items-center justify-between">
                <span>{c.sub}</span>
                <Filter size={11} className={`text-slate-400 ${isCurrentActive ? 'text-[var(--brand-primary,#2C6E35)]' : ''}`} />
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Charts & Interactive Overview ────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        
        {/* Shipment Status Donut with Filterable Legend */}
        <div className="table-card p-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Package size={16} className="text-[var(--brand-dark,#1A4A22)]" />
              <span>Shipment Status Breakdown</span>
            </h3>
            <button
              onClick={() => handleClearAllFilters()}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 px-2.5 py-1 rounded-full cursor-pointer transition-colors"
            >
              {total} Total (View All)
            </button>
          </div>

          <div className="flex items-center gap-8 flex-wrap">
            <div className="relative w-32 h-32 flex-shrink-0">
              <svg width="100%" height="100%" viewBox="0 0 42 42" className="transform -rotate-90">
                <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#F1F5F9" strokeWidth="8"></circle>
                {delivered > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#22C55E" strokeWidth="8" strokeDasharray={deliveredDash} strokeDashoffset={deliveredOffset}></circle>}
                {inTransit > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#3A6E44" strokeWidth="8" strokeDasharray={inTransitDash} strokeDashoffset={inTransitOffset}></circle>}
                {pending > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#F97316" strokeWidth="8" strokeDasharray={pendingDash} strokeDashoffset="25"></circle>}
              </svg>
              <button 
                type="button" 
                onClick={() => handleClearAllFilters()} 
                className="absolute inset-0 flex flex-col items-center justify-center hover:scale-105 transition-transform"
                title="Click to clear filters and show all shipments"
              >
                <span className="text-xl font-extrabold text-slate-900">{total}</span>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Total</span>
              </button>
            </div>

            <div className="space-y-2.5 flex-1 min-w-[180px]">
              {[
                { color: 'bg-amber-500', label: 'Pending', key: 'pending', val: pending, pct: total > 0 ? Math.round((pending / total) * 100) : 0 },
                { color: 'bg-[var(--brand-primary,#2C6E35)]', label: 'In Transit', key: 'in_transit', val: inTransit, pct: total > 0 ? Math.round((inTransit / total) * 100) : 0 },
                { color: 'bg-green-500', label: 'Delivered', key: 'delivered', val: delivered, pct: total > 0 ? Math.round((delivered / total) * 100) : 0 },
              ].map(r => {
                const isItemActive = colFilters.status === r.key;
                return (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => handleStatCardClick(r.key, r.label)}
                    className={`w-full flex items-center justify-between text-xs font-medium p-2 rounded-xl transition-all cursor-pointer text-left ${
                      isItemActive 
                        ? 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] font-bold ring-1 ring-[var(--brand-primary,#2C6E35)]' 
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-2.5 h-2.5 rounded-full ${r.color}`} />
                      <span>{r.label}</span>
                    </div>
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <span>{r.val}</span>
                      <span className="text-slate-400 font-medium text-[11px]">({r.pct}%)</span>
                      <span className="text-[10px] text-slate-400 font-normal ml-1">↳ filter</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Performance Grid with Filter Buttons */}
        <div className="table-card p-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-5 flex items-center gap-2">
            <TrendingUp size={16} className="text-emerald-600" />
            <span>Platform Performance</span>
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              { 
                label: 'Delivered', 
                val: delivered, 
                bg: 'stat-card--emerald', 
                icon: CheckCircle2, 
                iconCls: 'text-green-600',
                onClick: () => handleStatCardClick('delivered', 'Delivered'),
                active: colFilters.status === 'delivered',
                subtitle: 'Filter delivered'
              },
              { 
                label: 'Cancelled', 
                val: cancelled, 
                bg: 'stat-card--rose', 
                icon: XCircle, 
                iconCls: 'text-rose-500',
                onClick: () => handleStatCardClick('cancelled', 'Cancelled'),
                active: colFilters.status === 'cancelled',
                subtitle: 'Filter cancelled'
              },
              { 
                label: 'In Transit', 
                val: inTransit, 
                bg: 'stat-card--sky', 
                icon: Truck, 
                iconCls: 'text-sky-600',
                onClick: () => handleStatCardClick('in_transit', 'In Transit'),
                active: colFilters.status === 'in_transit',
                subtitle: 'Filter moving shipments'
              },
              { 
                label: 'Picked Up', 
                val: pickedUp, 
                bg: 'stat-card--indigo', 
                icon: PackageCheck, 
                iconCls: 'text-indigo-600',
                onClick: () => handleStatCardClick('picked_up', 'Picked Up'),
                active: colFilters.status === 'picked_up',
                subtitle: 'Filter picked up'
              },
            ].map(c => (
              <button
                key={c.label}
                type="button"
                onClick={c.onClick}
                className={`stat-card ${c.bg} !p-4 rounded-xl text-left transition-all duration-200 hover:scale-[1.02] cursor-pointer relative ${
                  c.active 
                    ? 'ring-2 ring-[var(--brand-primary,#2C6E35)] shadow-md bg-[var(--brand-light,#EAF5EB)]/40 border-[var(--brand-primary,#2C6E35)]' 
                    : 'hover:border-slate-300'
                }`}
              >
                {c.active && (
                  <div className="absolute top-2 right-2 flex items-center gap-1 bg-[var(--brand-primary,#2C6E35)] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-xs">
                    <Check size={8} strokeWidth={3} />
                    <span>Active</span>
                  </div>
                )}
                <div className="flex items-center justify-between mb-1">
                  <div className="text-xs font-semibold text-slate-500">{c.label}</div>
                  <c.icon size={18} strokeWidth={2.5} className={c.iconCls} />
                </div>
                <div className="text-xl font-extrabold text-slate-900">{c.val}</div>
                <div className="text-[10px] text-slate-400 mt-1 font-medium">{c.subtitle}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Recent Shipments Table with Column Filtering & Sorting ───── */}
      <div ref={tableRef} className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden scroll-mt-6">
        <div className="p-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900">Recent Shipments</h3>
            {colFilters.status && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--brand-primary,#2C6E35)] text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs animate-in">
                <Filter size={11} />
                <span>Filter: {activeFilterName || colFilters.status.replace(/_/g, ' ').toUpperCase()}</span>
                <button
                  onClick={() => {
                    setColFilters(f => ({ ...f, status: '' }));
                    setActiveFilterName('');
                  }}
                  className="hover:bg-black/20 rounded-full p-0.5 cursor-pointer"
                  title="Remove status filter"
                >
                  ✕
                </button>
              </span>
            )}
            {activeFilterCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] font-semibold text-xs">
                {filteredRecentShipments.length} matching record{filteredRecentShipments.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          
          <div className="flex items-center gap-3">
            {activeFilterCount > 0 && (
              <button
                onClick={handleClearAllFilters}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 underline cursor-pointer"
              >
                Clear All Filters
              </button>
            )}
            <Link href="/shipments" className="text-xs font-bold text-[var(--brand-dark,#1A4A22)] hover:text-[var(--brand-dark,#1A4A22)] transition-colors flex items-center gap-1">
              View All Directory →
            </Link>
          </div>
        </div>

        {/* Column Filter Control Header Bar */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-900 text-slate-300 font-bold uppercase tracking-wider text-[10px]">
                <th onClick={() => handleSort('booking_number')} className="px-4 py-3 text-left cursor-pointer hover:text-white transition-colors">
                  AWB # {sortField === 'booking_number' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => handleSort('customer')} className="px-4 py-3 text-left cursor-pointer hover:text-white transition-colors">
                  Customer {sortField === 'customer' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => handleSort('route')} className="px-4 py-3 text-left cursor-pointer hover:text-white transition-colors">
                  Route {sortField === 'route' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => handleSort('weight')} className="px-4 py-3 text-left cursor-pointer hover:text-white transition-colors">
                  Weight {sortField === 'weight' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => handleSort('status')} className="px-4 py-3 text-left cursor-pointer hover:text-white transition-colors">
                  Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => handleSort('date')} className="px-4 py-3 text-left cursor-pointer hover:text-white transition-colors">
                  Date {sortField === 'date' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                </th>
              </tr>

              {/* Interactive Per-Column Filter Input Row */}
              <tr className="bg-slate-800 border-b border-slate-700/80">
                <th className="p-2">
                  <input
                    type="text"
                    placeholder="Filter Booking..."
                    value={colFilters.bookingNumber}
                    onChange={e => setColFilters(f => ({ ...f, bookingNumber: e.target.value }))}
                    className="w-full text-xs px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]"
                  />
                </th>
                <th className="p-2">
                  <input
                    type="text"
                    placeholder="Filter Customer..."
                    value={colFilters.customer}
                    onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                    className="w-full text-xs px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]"
                  />
                </th>
                <th className="p-2">
                  <input
                    type="text"
                    placeholder="Filter City/Country..."
                    value={colFilters.route}
                    onChange={e => setColFilters(f => ({ ...f, route: e.target.value }))}
                    className="w-full text-xs px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]"
                  />
                </th>
                <th className="p-2">
                  <span className="text-[10px] text-slate-400 uppercase font-mono">Weight</span>
                </th>
                <th className="p-2">
                  <select
                    value={colFilters.status}
                    onChange={e => {
                      setColFilters(f => ({ ...f, status: e.target.value }));
                      setActiveFilterName(e.target.value ? e.target.value.replace(/_/g, ' ') : '');
                    }}
                    className="w-full text-xs px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]"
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
                <th className="p-2">
                  <span className="text-[10px] text-slate-400 uppercase font-mono">Date</span>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 bg-white">
              {sortedRecentShipments.map(s => (
                <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-4 py-3 font-mono font-semibold text-[var(--brand-dark,#1A4A22)] whitespace-nowrap">{s.booking_number}</td>
                  <td className="px-4 py-3 font-medium text-slate-800">{s.user_email || s.sender_name}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {s.sender_city} <span className="text-slate-300 mx-0.5">→</span> {s.receiver_city || s.receiver_country}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {s.chargeable_weight ?? s.actual_weight
                      ? `${(s.chargeable_weight ?? s.actual_weight).toFixed(1)} kg`
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`${getStatusBadge(s.status)} capitalize text-[10px] font-semibold px-2 py-0.5 rounded-full`}>
                      {s.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                    {new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                  </td>
                </tr>
              ))}
              {sortedRecentShipments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-400 font-medium">
                    No shipments match the selected filter{colFilters.status ? ` "${colFilters.status}"` : ''}.
                    <button
                      onClick={handleClearAllFilters}
                      className="ml-2 text-xs text-[var(--brand-dark,#1A4A22)] font-bold underline hover:no-underline"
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

