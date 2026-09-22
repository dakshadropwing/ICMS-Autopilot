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
      iconBg: 'bg-indigo-50 text-indigo-600',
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
      iconBg: 'bg-sky-50 text-sky-600',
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
      iconBg: 'bg-emerald-50 text-emerald-600',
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
      iconBg: 'bg-amber-50 text-amber-600',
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

      {/* ── Top interactive stat filter cards (Double-Bezel) ────────── */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 md:gap-8">
        {topStats.map((c, i) => {
          const isCurrentActive = c.active;
          const isFeatured = i === 0;
          return (
            <div
              key={c.label}
              className={`p-1.5 rounded-[2rem] bg-black/5 transition-all duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                isFeatured ? 'md:col-span-2 md:row-span-2' : 'md:col-span-2 xl:col-span-2'
              } ${isCurrentActive ? 'ring-1 ring-black/10 shadow-sm' : ''} group`}
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <button
                type="button"
                onClick={() => {
                  if (c.filterKey === 'all') handleClearAllFilters();
                  else if (c.label === 'Total Revenue') handleStatCardClick('delivered', 'Revenue Shipments');
                  else handleStatCardClick(c.filterValue, c.label);
                }}
                className={`w-full h-full rounded-[calc(2rem-0.375rem)] bg-white text-left transition-all duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer relative p-6 sm:p-8 flex flex-col justify-between shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] active:scale-[0.98] ${
                  isCurrentActive 
                    ? 'ring-1 ring-black/5 shadow-md bg-slate-50' 
                    : 'hover:bg-slate-50/50 hover:shadow-lg'
                }`}
              >
                {isCurrentActive && (
                  <div className="absolute top-5 right-5 flex items-center gap-1.5 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-full shadow-sm z-10">
                    <Check size={12} strokeWidth={3} />
                    <span>Filtered</span>
                  </div>
                )}
                
                <div className={`flex ${isFeatured ? 'flex-col items-start gap-6' : 'items-center gap-5'} mb-8`}>
                  <div className={`w-16 h-16 rounded-[1.25rem] flex items-center justify-center flex-shrink-0 shadow-sm ${c.iconBg} ring-1 ring-black/5 group-hover:scale-105 group-hover:-translate-y-1 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]`}>
                    <c.icon size={28} strokeWidth={2.5} />
                  </div>
                  <div className="flex-1 min-w-0 w-full">
                    <div className={`${isFeatured ? 'text-[4.5rem]' : 'text-4xl'} font-extrabold text-slate-900 tracking-[-0.03em] truncate leading-none`}>
                      {c.value}
                    </div>
                    <div className="text-sm font-bold text-slate-500 flex items-center gap-2 mt-3 tracking-tight">
                      <span>{c.label}</span>
                      <span className="text-[10px] bg-slate-100 px-2 py-0.5 rounded-full text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity font-bold uppercase tracking-wider translate-x-[-10px] group-hover:translate-x-0 duration-500">
                        Filter ↴
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-400 font-semibold flex items-center justify-between border-t border-slate-100 pt-5 w-full">
                  <span>{c.sub}</span>
                  <Filter size={16} className={`transition-colors ${isCurrentActive ? 'text-black' : 'text-slate-300 group-hover:text-slate-500'}`} />
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {/* ── Charts & Interactive Overview ────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        
        {/* Shipment Status Donut with Filterable Legend */}
        <div className="p-1.5 rounded-[2rem] bg-black/5 flex flex-col h-full">
          <div className="w-full h-full rounded-[calc(2rem-0.375rem)] bg-white p-8 sm:p-10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] flex flex-col">
            <div className="flex items-center justify-between mb-10">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Package size={18} className="text-black" />
                <span>Shipment Status Breakdown</span>
              </h3>
              <button
                onClick={() => handleClearAllFilters()}
                className="text-xs font-bold text-slate-600 hover:text-black bg-slate-100 hover:bg-slate-200 px-4 py-2 rounded-full cursor-pointer transition-colors"
              >
                {total} Total (View All)
              </button>
            </div>

            <div className="flex items-center gap-12 flex-wrap flex-1 content-center justify-center lg:justify-start">
              <div className="relative w-40 h-40 flex-shrink-0">
                <svg width="100%" height="100%" viewBox="0 0 42 42" className="transform -rotate-90 drop-shadow-sm">
                  <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#f1f5f9" strokeWidth="8"></circle>
                  {delivered > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#10b981" strokeWidth="8" strokeDasharray={deliveredDash} strokeDashoffset={deliveredOffset} className="transition-all duration-1000 ease-[cubic-bezier(0.32,0.72,0,1)]"></circle>}
                  {inTransit > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#0ea5e9" strokeWidth="8" strokeDasharray={inTransitDash} strokeDashoffset={inTransitOffset} className="transition-all duration-1000 ease-[cubic-bezier(0.32,0.72,0,1)]"></circle>}
                  {pending > 0 && <circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="#f59e0b" strokeWidth="8" strokeDasharray={pendingDash} strokeDashoffset="25" className="transition-all duration-1000 ease-[cubic-bezier(0.32,0.72,0,1)]"></circle>}
                </svg>
                <button 
                  type="button" 
                  onClick={() => handleClearAllFilters()} 
                  className="absolute inset-0 flex flex-col items-center justify-center hover:scale-110 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
                  title="Click to clear filters and show all shipments"
                >
                  <span className="text-3xl font-extrabold text-slate-900 leading-none">{total}</span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total</span>
                </button>
              </div>

              <div className="space-y-4 flex-1 min-w-[200px]">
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
                      className={`w-full flex items-center justify-between text-xs font-medium p-3.5 rounded-[1.25rem] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer text-left hover:scale-[1.02] ${
                        isItemActive 
                          ? 'bg-black text-white font-bold shadow-md' 
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-3.5 h-3.5 rounded-full shadow-sm ${r.color}`} />
                        <span className={isItemActive ? 'text-white text-sm font-bold' : 'text-slate-700 text-sm font-semibold'}>{r.label}</span>
                      </div>
                      <div className={`flex items-center gap-2 font-bold ${isItemActive ? 'text-white' : 'text-slate-900'}`}>
                        <span className="text-base">{r.val}</span>
                        <span className={`font-semibold text-xs ${isItemActive ? 'text-white/70' : 'text-slate-400'}`}>({r.pct}%)</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Performance Grid with Filter Buttons */}
        <div className="p-1.5 rounded-[2rem] bg-black/5 flex flex-col h-full">
          <div className="w-full h-full rounded-[calc(2rem-0.375rem)] bg-white p-8 sm:p-10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] flex flex-col">
            <h3 className="text-sm font-extrabold text-slate-900 mb-8 flex items-center gap-2">
              <TrendingUp size={18} className="text-black" />
              <span>Platform Performance</span>
            </h3>
            <div className="grid grid-cols-2 gap-4 flex-1">
              {[
                { 
                  label: 'Delivered', 
                  val: delivered, 
                  bg: 'bg-emerald-50 text-emerald-900', 
                  icon: CheckCircle2, 
                  iconCls: 'text-emerald-500',
                  onClick: () => handleStatCardClick('delivered', 'Delivered'),
                  active: colFilters.status === 'delivered',
                  subtitle: 'Filter delivered'
                },
                { 
                  label: 'Cancelled', 
                  val: cancelled, 
                  bg: 'bg-rose-50 text-rose-900', 
                  icon: XCircle, 
                  iconCls: 'text-rose-500',
                  onClick: () => handleStatCardClick('cancelled', 'Cancelled'),
                  active: colFilters.status === 'cancelled',
                  subtitle: 'Filter cancelled'
                },
                { 
                  label: 'In Transit', 
                  val: inTransit, 
                  bg: 'bg-sky-50 text-sky-900', 
                  icon: Truck, 
                  iconCls: 'text-sky-500',
                  onClick: () => handleStatCardClick('in_transit', 'In Transit'),
                  active: colFilters.status === 'in_transit',
                  subtitle: 'Filter moving shipments'
                },
                { 
                  label: 'Picked Up', 
                  val: pickedUp, 
                  bg: 'bg-indigo-50 text-indigo-900', 
                  icon: PackageCheck, 
                  iconCls: 'text-indigo-500',
                  onClick: () => handleStatCardClick('picked_up', 'Picked Up'),
                  active: colFilters.status === 'picked_up',
                  subtitle: 'Filter picked up'
                },
              ].map(c => (
                <button
                  key={c.label}
                  type="button"
                  onClick={c.onClick}
                  className={`!p-6 rounded-[1.5rem] text-left transition-all duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer relative group ${c.bg} ${
                    c.active ? 'ring-1 ring-black/10 shadow-lg scale-[1.02] bg-white' : 'hover:scale-[1.02] hover:shadow-md'
                  }`}
                >
                  {c.active && (
                    <div className="absolute top-3 right-3 flex items-center gap-1 bg-black text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                      <Check size={8} strokeWidth={3} />
                      <span>Active</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between mb-4">
                    <div className="text-xs font-bold opacity-70 tracking-tight">{c.label}</div>
                    <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform duration-500">
                      <c.icon size={18} strokeWidth={2.5} className={c.iconCls} />
                    </div>
                  </div>
                  <div className="text-4xl font-extrabold tabular-nums tracking-[-0.03em] leading-none mt-2">{c.val}</div>
                  <div className="text-[10px] opacity-60 mt-4 font-bold uppercase tracking-wider">{c.subtitle}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Recent Shipments Table with Column Filtering & Sorting ───── */}
      <div ref={tableRef} className="p-1.5 rounded-[2rem] bg-black/5 scroll-mt-6">
        <div className="bg-white rounded-[calc(2rem-0.375rem)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] overflow-hidden">
        <div className="p-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900">Recent Shipments</h3>
            {colFilters.status && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--brand-primary,var(--brand-primary))] text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs animate-in">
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
              <span className="px-2 py-0.5 rounded-full bg-[var(--brand-light,var(--brand-light))] text-[var(--brand-dark,var(--brand-hover))] font-semibold text-xs">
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
            <Link href="/shipments" className="text-xs font-bold text-[var(--brand-dark,var(--brand-hover))] hover:text-[var(--brand-dark,var(--brand-hover))] transition-colors flex items-center gap-1">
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
                  <td className="px-4 py-3 font-mono font-semibold text-[var(--brand-dark,var(--brand-hover))] whitespace-nowrap">{s.booking_number}</td>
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
                      className="ml-2 text-xs text-[var(--brand-dark,var(--brand-hover))] font-bold underline hover:no-underline"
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
    </div>
  );
}

