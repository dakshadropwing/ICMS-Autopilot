'use client';

import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '@/lib/api';
import { motion } from 'framer-motion';
import {
  Truck,
  Package,
  CheckCircle2,
  Clock,
  MapPin,
  User,
  Search,
  RefreshCw,
  ClipboardList,
  UserCheck,
  Zap,
  Navigation2,
  LayoutGrid,
  List,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { AssignPickupModal } from '../page';
import OperationsPageHeader from '../components/OperationsPageHeader';
import { Button } from '@uniex/shared-ui';

interface ShipmentItem {
  id: number;
  booking_number?: string;
  awb_number: string | null;
  sender_name: string;
  sender_phone?: string;
  sender_address?: string;
  sender_city?: string;
  sender_state?: string;
  sender_pincode?: string;
  receiver_name?: string;
  receiver_phone?: string;
  receiver_address?: string;
  receiver_city?: string;
  receiver_state?: string;
  receiver_pincode?: string;
  receiver_country?: string;
  origin_city?: string;
  destination_country?: string;
  status: string;
  actual_weight?: number;
  chargeable_weight?: number;
  weight_kg?: number;
  created_at: string;
  pickup_date?: string | null;
  pickup_slot?: string | null;
  assigned_rider_id?: number | null;
  assigned_rider_name?: string;
}

function getOriginText(s: ShipmentItem): string {
  return s.sender_city || s.origin_city || s.sender_state || 'Origin';
}

function getDestinationText(s: ShipmentItem): string {
  return s.receiver_country || s.destination_country || s.receiver_city || 'Destination';
}

function getWeightText(s: ShipmentItem): string {
  const w = s.chargeable_weight ?? s.actual_weight ?? s.weight_kg;
  return w !== undefined && w !== null ? `${w}` : '0';
}

function getIdentifier(s: ShipmentItem): string {
  return s.awb_number || s.booking_number || `SHP-${s.id}`;
}

// Roles that may view this page (enforced by AdminLayout — this is defence in depth)
const ALLOWED_ROLES = ['admin', 'superadmin', 'operations'];

const PICKUP_STATUSES = ['booked', 'pending', 'pickup_assigned', 'assigned', 'driver_assigned'];

export default function PickupOpsPage() {
  const { user, token } = useAuth();
  const [activeTab, setActiveTab] = useState<'all' | 'unassigned' | 'assigned' | 'completed'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [assigningShipment, setAssigningShipment] = useState<any | null>(null);
  const [autoAssigningId, setAutoAssigningId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkUpdating, setBulkUpdating] = useState(false);

  if (user && !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-500 dark:text-slate-400 font-semibold">
        Access restricted to operations and admin roles.
      </div>
    );
  }

  const fetchShipments = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/admin/shipments?limit=100`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        setShipments(await res.json());
      }
    } catch {
      // Network error — keep current list, show stale data
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchShipments(); }, [token]);

  const handleUpdateStatus = async (shipmentId: number, newStatus: string) => {
    setUpdatingId(shipmentId);
    try {
      // The backend route is PATCH /shipments/{shipment_id}/status keyed on
      // the numeric id — not the AWB string, which the endpoint can't parse.
      const res = await fetch(`${getApiBaseUrl()}/api/shipments/${shipmentId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: newStatus, location: 'Operations Hub' }),
      });
      if (!res.ok) {
        let detail = `Update failed (${res.status})`;
        try { detail = (await res.json())?.detail || detail; } catch { /* ignore */ }
        throw new Error(detail);
      }
      setShipments(prev => prev.map(s => s.id === shipmentId ? { ...s, status: newStatus } : s));
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not update shipment status.');
    } finally {
      setUpdatingId(null);
    }
  };

  // Ranks active pickup executives by current open-pickup load and assigns
  // the least-busy one — the same call an ops coordinator makes manually
  // when eyeballing the roster, done in one click instead of a lookup +
  // a pick from a dropdown.
  const handleAutoAssign = async (shipmentId: number) => {
    setAutoAssigningId(shipmentId);
    try {
      const suggestRes = await fetch(`${getApiBaseUrl()}/api/admin/pickup-partners/suggest`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!suggestRes.ok) throw new Error('Could not fetch executive suggestions.');
      const { suggested } = await suggestRes.json();
      if (!suggested) throw new Error('No active pickup executives available to assign.');

      const assignRes = await fetch(`${getApiBaseUrl()}/api/admin/shipments/${shipmentId}/assign-pickup`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ rider_id: suggested.id }),
      });
      if (!assignRes.ok) {
        let detail = `Assignment failed (${assignRes.status})`;
        try { detail = (await assignRes.json())?.detail || detail; } catch { /* ignore */ }
        throw new Error(detail);
      }
      setShipments(prev => prev.map(s => s.id === shipmentId
        ? { ...s, status: 'pickup_assigned', assigned_rider_id: suggested.id, assigned_rider_name: suggested.full_name }
        : s));
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not auto-assign an executive.');
    } finally {
      setAutoAssigningId(null);
    }
  };

  const toggleSelected = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = (ids: number[]) => {
    setSelectedIds(prev => prev.size === ids.length ? new Set() : new Set(ids));
  };

  // One request per shipment, run concurrently — the backend has no bulk
  // status-update route, so this is the fan-out a human would otherwise do
  // one row at a time.
  const handleBulkMarkPickedUp = async () => {
    setBulkUpdating(true);
    const ids = Array.from(selectedIds);
    try {
      await Promise.all(ids.map(id =>
        fetch(`${getApiBaseUrl()}/api/shipments/${id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ status: 'picked_up', location: 'Operations Hub' }),
        })
      ));
      setShipments(prev => prev.map(s => ids.includes(s.id) ? { ...s, status: 'picked_up' } : s));
      setSelectedIds(new Set());
    } catch {
      alert('Some shipments could not be updated. Refresh and check their status.');
    } finally {
      setBulkUpdating(false);
    }
  };

  function isShipmentAssigned(s: ShipmentItem): boolean {
    return (
      ['pickup_assigned', 'assigned', 'driver_assigned'].includes(s.status) ||
      Boolean(s.assigned_rider_id) ||
      Boolean(s.assigned_rider_name)
    );
  }

  const isToday = (dateString?: string | null) => {
    if (!dateString) return false;
    const d = new Date(dateString);
    const today = new Date();
    return d.getDate() === today.getDate() &&
           d.getMonth() === today.getMonth() &&
           d.getFullYear() === today.getFullYear();
  };

  const dateFilteredShipments = shipments.filter(s => {
    if (dateFilter === 'all') return true;
    return isToday(s.pickup_date || s.created_at);
  });

  const allPendingPickups = dateFilteredShipments.filter(s => PICKUP_STATUSES.includes(s.status));
  const unassignedPickups = allPendingPickups.filter(s => !isShipmentAssigned(s));
  const assignedPickups = allPendingPickups.filter(s => isShipmentAssigned(s));
  const completedToday = dateFilteredShipments.filter(s => ['picked_up', 'received_hub', 'weight_verified'].includes(s.status));

  const baseShipments = activeTab === 'unassigned'
    ? unassignedPickups
    : activeTab === 'assigned'
    ? assignedPickups
    : activeTab === 'completed'
    ? completedToday
    : activeTab === 'all'
    ? allPendingPickups
    : allPendingPickups;

  const filteredShipments = baseShipments.filter(s => {
    const origin = getOriginText(s).toLowerCase();
    const destination = getDestinationText(s).toLowerCase();
    const query = searchQuery.toLowerCase();
    const matchesSearch =
      (s.awb_number ?? '').toLowerCase().includes(query) ||
      (s.booking_number ?? '').toLowerCase().includes(query) ||
      (s.sender_name ?? '').toLowerCase().includes(query) ||
      origin.includes(query) ||
      destination.includes(query);
    return statusFilter === 'all' ? matchesSearch : matchesSearch && s.status === statusFilter;
  });

  return (
    <OperationsPageHeader
      title="Pickup Console"
      description="Assign pickups to executives, auto-assign to least-busy riders, and dispatch pickup runsheets — strictly for pending bookings requiring pickup."
    >
      <div className="flex flex-col gap-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Pending Pickups', value: allPendingPickups.length, icon: <Clock size={20} />, bg: 'bg-[var(--brand-light)]', fg: 'text-[var(--brand-hover)]' },
          { label: 'Unassigned (Action Needed)', value: unassignedPickups.length, icon: <Zap size={20} />, bg: 'bg-amber-50 dark:bg-amber-500/10', fg: 'text-amber-600 dark:text-amber-400' },
          { label: 'Scheduled / In Route', value: assignedPickups.length, icon: <UserCheck size={20} />, bg: 'bg-emerald-50 dark:bg-emerald-500/10', fg: 'text-emerald-600' },
          { label: 'Picked Up (Completed)', value: completedToday.length, icon: <CheckCircle2 size={20} />, bg: 'bg-green-50', fg: 'text-green-600' },
        ].map(kpi => (
          <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            className="premium-bezel p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">{kpi.label}</p>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{kpi.value}</h3>
            </div>
            <div className={`p-3 ${kpi.bg} rounded-xl ${kpi.fg}`}>{kpi.icon}</div>
          </motion.div>
        ))}
      </div>

      {/* Tab + Filters + View Mode */}
      <div className="premium-bezel p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex bg-gray-100 dark:bg-white/5 p-1 rounded-xl w-full md:w-auto overflow-x-auto">
          {[
            { id: 'all' as const, label: `All Pickups (${allPendingPickups.length})`, icon: <ClipboardList size={15} /> },
            { id: 'unassigned' as const, label: `Unassigned (${unassignedPickups.length})`, icon: <Zap size={15} /> },
            { id: 'assigned' as const, label: `Assigned (${assignedPickups.length})`, icon: <UserCheck size={15} /> },
            { id: 'completed' as const, label: `Completed (${completedToday.length})`, icon: <CheckCircle2 size={15} /> },
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`flex-1 md:flex-none whitespace-nowrap px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                activeTab === tab.id ? 'bg-white dark:bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-sm' : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'
              }`}>
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <div className="relative flex-1 md:w-56">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" />
            <input type="text" placeholder="Search AWB, Sender, City…" value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="premium-bezel w-full pl-10 pr-4 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50 dark:bg-white/5 focus:" />
          </div>

          <select value={dateFilter} onChange={e => setDateFilter(e.target.value as any)}
            className="premium-bezel px-3 py-2 text-xs font-semibold text-gray-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <option value="all">All Dates</option>
            <option value="today">Today's Pickups</option>
          </select>

          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="premium-bezel px-3 py-2 text-xs font-semibold text-gray-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <option value="all">All Pickup Statuses</option>
            <option value="booked">Booked (Unassigned)</option>
            <option value="pickup_assigned">Pickup Scheduled</option>
          </select>

          {/* View Toggle */}
          <div className="flex bg-gray-100 dark:bg-white/5 p-1 rounded-xl">
            <button
              onClick={() => setViewMode('table')}
              title="Table View"
              className={`p-1.5 rounded-lg transition-all ${viewMode === 'table' ? 'bg-white dark:bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-xs' : 'text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'}`}
            >
              <List size={16} />
            </button>
            <button
              onClick={() => setViewMode('cards')}
              title="Run Sheet Cards"
              className={`p-1.5 rounded-lg transition-all ${viewMode === 'cards' ? 'bg-white dark:bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-xs' : 'text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'}`}
            >
              <LayoutGrid size={16} />
            </button>
          </div>

          <button onClick={fetchShipments} disabled={loading}
            title="Refresh"
            className="p-2 border border-gray-300 dark:border-white/15 rounded-xl text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white disabled:opacity-50">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {filteredShipments.length === 0 ? (
        <div className="premium-bezel p-12 text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald-500 mb-3" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">No pending pickups matching filter</h3>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">All pickup requests in this view have been completed or assigned.</p>
        </div>
      ) : viewMode === 'cards' ? (
        /* Card Run Sheet View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredShipments.map(s => (
            <motion.div key={s.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              className="premium-bezel p-5 hover: transition-shadow flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-3 mb-3">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-500/30 font-mono">
                    {getIdentifier(s)}
                  </span>
                  <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    s.status === 'booked' ? 'bg-[var(--brand-light)] text-[var(--brand-hover)]' : 'bg-emerald-100 text-emerald-800 dark:text-emerald-300'
                  }`}>{s.status === 'booked' ? 'Booked (Needs Rider)' : 'Pickup Scheduled'}</span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <User size={13} className="text-gray-400 dark:text-slate-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-bold text-gray-900 dark:text-white">{s.sender_name}</span>
                      {s.sender_phone && <p className="text-gray-500 dark:text-slate-400 font-mono text-[11px]">{s.sender_phone}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin size={13} className="text-gray-400 dark:text-slate-500 shrink-0" />
                    <span className="font-semibold text-gray-700 dark:text-slate-300">{getOriginText(s)}</span>
                    <span className="text-gray-400 dark:text-slate-500">→</span>
                    <span className="font-semibold text-emerald-800 dark:text-emerald-300">{getDestinationText(s)}</span>
                  </div>
                  <div className="flex justify-between text-gray-500 dark:text-slate-400 pt-2 border-t border-dashed border-gray-200 dark:border-white/10 text-[11px]">
                    <span>Weight: <strong className="text-gray-800 dark:text-white">{getWeightText(s)} kg</strong></span>
                    <span>Rider: <strong className="text-emerald-800 dark:text-emerald-300 font-bold">{s.assigned_rider_name || 'Unassigned'}</strong></span>
                  </div>
                </div>
              </div>
              <div className="mt-4 pt-2 border-t border-gray-100 dark:border-white/10 flex items-center gap-2">
                {!isShipmentAssigned(s) ? (
                  <>
                    <button
                      onClick={() => handleAutoAssign(s.id)}
                      disabled={autoAssigningId === s.id}
                      title="Assign the least-busy active pickup executive automatically"
                      className="shrink-0 bg-[var(--brand-light)] hover:bg-[var(--brand-light)] text-[var(--brand-hover)] py-2 px-3 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border border-[var(--brand-hover)] shadow-xs cursor-pointer disabled:opacity-60"
                    >
                      {autoAssigningId === s.id
                        ? <RefreshCw size={13} className="animate-spin" />
                        : <Zap size={13} />}
                      Auto-assign
                    </button>
                    <button
                      onClick={() => setAssigningShipment({
                        id: s.id,
                        booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                        sender_name: s.sender_name,
                        sender_phone: s.sender_phone,
                        sender_address: s.sender_address,
                        sender_city: getOriginText(s),
                        receiver_country: getDestinationText(s),
                        status: s.status,
                        pickup_date: s.pickup_date,
                        pickup_slot: s.pickup_slot,
                      })}
                      className="flex-1 bg-[var(--brand-light)] hover:bg-[var(--brand-light)] text-[var(--brand-hover)] py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border border-[var(--brand-hover)] shadow-xs cursor-pointer"
                    >
                      <UserCheck size={13} />
                      Assign Executive
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setAssigningShipment({
                      id: s.id,
                      booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                      sender_name: s.sender_name,
                      sender_phone: s.sender_phone,
                      sender_address: s.sender_address,
                      sender_city: getOriginText(s),
                      receiver_country: getDestinationText(s),
                      status: s.status,
                      pickup_date: s.pickup_date,
                      pickup_slot: s.pickup_slot,
                    })}
                    className="flex-1 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border border-emerald-200 dark:border-emerald-500/30 shadow-xs cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    Reassign Executive
                  </button>
                )}
                {s.status !== 'picked_up' && (
                  <button onClick={() => handleUpdateStatus(s.id, 'picked_up')}
                    disabled={updatingId === s.id}
                    className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-xs cursor-pointer">
                    {updatingId === s.id
                      ? <RefreshCw size={13} className="animate-spin" />
                      : <CheckCircle2 size={13} />}
                    Mark Picked Up
                  </button>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        /* Table View */
        <div className="premium-bezel overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-white/10 flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <ClipboardList size={15} className="text-[var(--brand-primary)]" /> Pickup Queue Table
            </h2>
            <span className="text-xs text-gray-500 dark:text-slate-400 font-semibold">{filteredShipments.length} pending pickups</span>
          </div>

          {selectedIds.size > 0 && (
            <div className="bulk-bar mx-4 mt-4">
              <span className="text-xs font-bold">{selectedIds.size} selected</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleBulkMarkPickedUp}
                  disabled={bulkUpdating}
                  className="bg-white/15 hover:bg-white/25 dark:bg-white/10 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {bulkUpdating ? <RefreshCw size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                  Mark Picked Up
                </button>
                <button onClick={() => setSelectedIds(new Set())} className="text-xs font-semibold text-white/70 hover:text-white">
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600 dark:text-slate-400">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredShipments.length > 0 && selectedIds.size === filteredShipments.length}
                      onChange={() => toggleSelectAllVisible(filteredShipments.map(s => s.id))}
                      aria-label="Select all pickups"
                    />
                  </th>
                  <th className="px-4 py-3">AWB / Booking</th>
                  <th className="px-4 py-3">Sender Details</th>
                  <th className="px-4 py-3">Route</th>
                  <th className="px-4 py-3">Assigned Rider</th>
                  <th className="px-4 py-3">Pickup Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                {filteredShipments.map(s => {
                  const isAssigned = isShipmentAssigned(s);
                  return (
                    <tr key={s.id} className={`hover:bg-gray-50 dark:hover:bg-white/5 transition-colors ${selectedIds.has(s.id) ? 'bg-[var(--brand-light)]' : ''}`}>
                      <td className="px-4 py-3">
                        <input type="checkbox" checked={selectedIds.has(s.id)} onChange={() => toggleSelected(s.id)} aria-label={`Select ${getIdentifier(s)}`} />
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-800 dark:text-emerald-300">{getIdentifier(s)}</td>
                      <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white">
                        <div>{s.sender_name}</div>
                        {s.sender_phone && <div className="text-[11px] text-gray-400 dark:text-slate-500 font-normal">{s.sender_phone}</div>}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-700 dark:text-slate-300">{getOriginText(s)} → {getDestinationText(s)}</td>
                      <td className="px-4 py-3 font-medium text-emerald-900 dark:text-emerald-300">
                        {s.assigned_rider_name ? (
                          <button
                            onClick={() => setAssigningShipment({
                              id: s.id,
                              booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                              sender_name: s.sender_name,
                              sender_phone: s.sender_phone,
                              sender_city: getOriginText(s),
                              receiver_country: getDestinationText(s),
                              status: s.status,
                            })}
                            className="bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 rounded-md font-bold border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="Click to reassign rider"
                          >
                            <UserCheck size={12} /> {s.assigned_rider_name}
                          </button>
                        ) : isAssigned ? (
                          <button
                            onClick={() => setAssigningShipment({
                              id: s.id,
                              booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                              sender_name: s.sender_name,
                              sender_phone: s.sender_phone,
                              sender_city: getOriginText(s),
                              receiver_country: getDestinationText(s),
                              status: s.status,
                            })}
                            className="bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 rounded-md font-bold border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="Click to reassign rider"
                          >
                            <UserCheck size={12} /> Rider Assigned
                          </button>
                        ) : (
                          <button
                            onClick={() => setAssigningShipment({
                              id: s.id,
                              booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                              sender_name: s.sender_name,
                              sender_phone: s.sender_phone,
                              sender_city: getOriginText(s),
                              receiver_country: getDestinationText(s),
                              status: s.status,
                            })}
                            className="text-[var(--brand-primary)] font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            + Assign Rider
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                          s.status === 'booked' ? 'bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-hover)]' :
                          'bg-emerald-100 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30'
                        }`}>
                          {s.status === 'booked' ? 'Booked (Unassigned)' : 'Pickup Scheduled'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!isAssigned ? (
                            <>
                              <button
                                onClick={() => handleAutoAssign(s.id)}
                                disabled={autoAssigningId === s.id}
                                title="Auto-assign rider"
                                className="px-2 py-1 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 text-amber-800 dark:text-amber-300 rounded-lg text-[11px] font-bold border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Zap size={11} /> Auto
                              </button>
                              <button
                                onClick={() => setAssigningShipment({
                                  id: s.id,
                                  booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                                  sender_name: s.sender_name,
                                  sender_phone: s.sender_phone,
                                  sender_city: getOriginText(s),
                                  receiver_country: getDestinationText(s),
                                  status: s.status,
                                })}
                                className="px-2 py-1 bg-[var(--brand-light)] hover:bg-emerald-100 text-[var(--brand-hover)] rounded-lg text-[11px] font-bold border border-[var(--brand-hover)] cursor-pointer"
                              >
                                Assign
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => setAssigningShipment({
                                id: s.id,
                                booking_number: s.booking_number || s.awb_number || `SHP-${s.id}`,
                                sender_name: s.sender_name,
                                sender_phone: s.sender_phone,
                                sender_city: getOriginText(s),
                                receiver_country: getDestinationText(s),
                                status: s.status,
                              })}
                              className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 rounded-lg text-[11px] font-bold border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1 cursor-pointer"
                              title="Reassign pickup executive"
                            >
                              <RefreshCw size={11} /> Reassign
                            </button>
                          )}
                          <select value={s.status} onChange={e => handleUpdateStatus(s.id, e.target.value)}
                            className="px-2 py-1 border border-gray-300 dark:border-white/15 rounded-lg text-[11px] font-medium bg-white dark:bg-[var(--bg-card)] focus:ring-1 focus:ring-emerald-500">
                            <option value="booked">Booking Confirmed</option>
                            <option value="pickup_assigned">Pickup Scheduled</option>
                            <option value="picked_up">Mark Picked Up</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Assign Executive Modal */}
      {assigningShipment && (
        <AssignPickupModal
          shipment={assigningShipment}
          onClose={() => setAssigningShipment(null)}
          onDone={fetchShipments}
        />
      )}
      </div>
    </OperationsPageHeader>
  );
}
