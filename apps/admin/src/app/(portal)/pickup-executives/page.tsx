'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getApiBaseUrl } from '@/lib/api';
import { validateFullName, validateEmail, validatePhone, validatePassword } from '@/lib/validation';
import {
  Truck, User, UserCheck, Phone, Mail, Shield, Plus, RefreshCw, AlertCircle,
  CheckCircle2, XCircle, Package, Clock, Banknote, Eye, Edit2,
  ToggleLeft, ToggleRight, X, Save, ChevronRight, ChevronLeft, Search, MapPin,
  TrendingUp, Activity, Users, Hash, ArrowUpDown, ArrowUp, ArrowDown, Filter, ExternalLink
} from 'lucide-react';
import PortalModal from '../components/PortalModal';
import OperationsPageHeader from '../components/OperationsPageHeader';
import SectionOpsAIAssistant from '@/components/ops-logistics/SectionOpsAIAssistant';
import { Button } from '@uniex/shared-ui';

// Single source of truth for which job-tab bucket each shipment status rolls
// up into. Every real lifecycle status must appear here exactly once, so
// "Active Jobs" always equals Pending Pickup + In Transit, and every job is
// reachable from some tab (not just "All").
type PickupJobGroup = 'pending' | 'transit' | 'delivered' | 'terminal';
const STATUS_JOB_GROUP: Record<string, PickupJobGroup> = {
  booked: 'pending',
  pending: 'pending', // legacy/alias status value seen in some older records
  confirmed: 'pending',
  pickup_assigned: 'pending',
  picked_up: 'transit',
  received_hub: 'transit',
  weight_verified: 'transit',
  awb_generated: 'transit',
  vendor_allocated: 'transit',
  dispatched: 'transit',
  in_transit: 'transit',
  customs_cleared: 'transit',
  out_for_delivery: 'transit',
  ndr: 'transit',
  on_hold: 'transit',
  delivered: 'delivered',
  cancelled: 'terminal',
  return_to_origin: 'terminal',
  returned: 'terminal',
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface PE {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

interface Shipment {
  id: number;
  booking_number: string;
  sender_name: string;
  sender_city: string | null;
  receiver_name: string;
  receiver_city: string | null;
  receiver_country: string;
  status: string;
  assigned_rider_id: number | null;
  pickup_date: string | null;
  pickup_slot?: string | null;
  assigned_at?: string | null;
  total_price: number | null;
  currency: string;
  payment_mode?: string | null;
  payment_status?: string | null;
  sender_address?: string | null;
  sender_address_pending?: boolean;
  is_address_pending?: boolean;
  is_kyc_completed?: boolean;
  is_payment_pending?: boolean;
  can_advance_status?: boolean;
  advancement_block_reasons?: string[];
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

const STATUS_COLORS: Record<string, string> = {
  booked: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  pickup_assigned: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  picked_up: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  received_hub: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  weight_verified: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  in_transit: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  out_for_delivery: 'bg-[var(--brand-light)] text-[var(--brand-hover)]',
  delivered: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-300',
  ndr: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

function statusBadge(s: string) {
  const cls = STATUS_COLORS[s] || 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/5 text-gray-600 dark:text-slate-400';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${cls}`}>
      {s.replace(/_/g, ' ')}
    </span>
  );
}

const FIELD_ROLES = ['pickup_executive', 'driver', 'operations'];

// ─── Add/Edit PE Modal ────────────────────────────────────────────────────────

function PEModal({
  pe, onClose, onSaved,
}: {
  pe: PE | null; // null = create
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    full_name: pe?.full_name ?? '',
    email: pe?.email ?? '',
    phone: pe?.phone ?? '',
    role: pe?.role ?? 'pickup_executive',
    hub_id: pe?.hub_id ?? (null as number | null),
    password: '',
    is_active: pe?.is_active ?? true,
  });
  const [hubs, setHubs] = useState<Array<{ id: number; name: string; code: string; city: string }>>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<Array<{ id: number; name: string; code: string; city: string }>>('/api/hubs')
      .then((data) => setHubs(data || []))
      .catch(() => {});
  }, []);

  const clearFieldError = (fieldName: string) => {
    setFieldErrors(prev => {
      if (!prev[fieldName]) return prev;
      const updated = { ...prev };
      delete updated[fieldName];
      return updated;
    });
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};

    // Validate Full Name
    const nameCheck = validateFullName(form.full_name, 'Executive Name', true);
    if (!nameCheck.valid) {
      errs.full_name = nameCheck.message || 'Full Name is required.';
    }

    // Validate Phone
    const phoneCheck = validatePhone(form.phone, true);
    if (!phoneCheck.valid) {
      errs.phone = phoneCheck.message || 'Valid phone number is required.';
    }

    // Role
    if (!form.role || !FIELD_ROLES.includes(form.role)) {
      errs.role = 'Please select a valid role.';
    }

    // When creating new account
    if (!pe) {
      // Validate Email
      const emailCheck = validateEmail(form.email, true);
      if (!emailCheck.valid) {
        errs.email = emailCheck.message || 'Valid email address is required.';
      }

      // Validate Password
      const passCheck = validatePassword(form.password, true);
      if (!passCheck.valid) {
        errs.password = passCheck.message || 'Password is required.';
      }
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) {
      return;
    }

    setSaving(true);
    try {
      if (pe) {
        // Update existing
        await apiFetch(`/api/admin/users/${pe.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            full_name: form.full_name.trim() || undefined,
            phone: form.phone.trim() || undefined,
            role: form.role,
            hub_id: form.hub_id ? Number(form.hub_id) : null,
            is_active: form.is_active,
          }),
        });
      } else {
        // Create new
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            email: form.email.trim(),
            password: form.password,
            full_name: form.full_name.trim() || undefined,
            phone: form.phone.trim() || undefined,
            role: form.role,
            hub_id: form.hub_id ? Number(form.hub_id) : null,
          }),
        });
      }
      onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [form, pe, onSaved]);

  return (
    <PortalModal onClose={onClose}>
      <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl shadow-2xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-gray-100 dark:border-white/10 flex items-center justify-between">
          <h3 className="font-bold text-gray-900 dark:text-white text-base">
            {pe ? 'Edit Pickup Executive' : 'Add Pickup Executive'}
          </h3>
          <button onClick={onClose} className="text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {error && (
            <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl p-3 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                value={form.full_name}
                onChange={e => {
                  setForm(f => ({ ...f, full_name: e.target.value }));
                  clearFieldError('full_name');
                }}
                placeholder="e.g. Rajan Kumar"
                className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                  fieldErrors.full_name
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                    : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                }`}
              />
              {fieldErrors.full_name && (
                <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{fieldErrors.full_name}</span>
                </p>
              )}
            </div>

            {!pe && (
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => {
                    setForm(f => ({ ...f, email: e.target.value }));
                    clearFieldError('email');
                  }}
                  placeholder="rider@company.com"
                  className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                    fieldErrors.email
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                      : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                  }`}
                />
                {fieldErrors.email && (
                  <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle size={12} className="shrink-0" />
                    <span>{fieldErrors.email}</span>
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">
                Phone Number <span className="text-red-500">*</span>
              </label>
              <input
                value={form.phone}
                onChange={e => {
                  setForm(f => ({ ...f, phone: e.target.value }));
                  clearFieldError('phone');
                }}
                placeholder="+91 98765 43210"
                className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                  fieldErrors.phone
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                    : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                }`}
              />
              {fieldErrors.phone && (
                <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{fieldErrors.phone}</span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">
                Role <span className="text-red-500">*</span>
              </label>
              <select
                value={form.role}
                onChange={e => {
                  setForm(f => ({ ...f, role: e.target.value }));
                  clearFieldError('role');
                }}
                className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                  fieldErrors.role
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                    : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                }`}
              >
                <option value="pickup_executive">Pickup Executive</option>
                <option value="driver">Driver</option>
                <option value="operations">Operations</option>
              </select>
              {fieldErrors.role && (
                <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{fieldErrors.role}</span>
                </p>
              )}
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">
                Assigned Logistics Hub (For Auto-Assign & Proximity)
              </label>
              <select
                value={form.hub_id ?? ''}
                onChange={e => setForm(f => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }))}
                className="w-full border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20 bg-white dark:bg-[var(--bg-card)] font-medium"
              >
                <option value="">Unassigned Hub (Global / Freelance Partner)</option>
                {hubs.map(h => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.code}) — {h.city}
                  </option>
                ))}
              </select>
            </div>

            {!pe && (
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">
                  Password <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={e => {
                    setForm(f => ({ ...f, password: e.target.value }));
                    clearFieldError('password');
                  }}
                  placeholder="Min 8 chars, 1 uppercase, 1 digit"
                  className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                      : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                  }`}
                />
                {fieldErrors.password ? (
                  <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle size={12} className="shrink-0" />
                    <span>{fieldErrors.password}</span>
                  </p>
                ) : (
                  <p className="text-gray-400 dark:text-slate-500 text-[11px] mt-1">Must be at least 8 characters with 1 uppercase letter and 1 number.</p>
                )}
              </div>
            )}

            {pe && (
              <div className="col-span-2 flex items-center justify-between bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-xl px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-gray-700 dark:text-slate-300">Account Status</div>
                  <div className="text-xs text-gray-400 dark:text-slate-500">{form.is_active ? 'Active — can log in' : 'Deactivated — blocked'}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
                  className={`transition-colors ${form.is_active ? 'text-green-600' : 'text-gray-400 dark:text-slate-500'}`}
                >
                  {form.is_active ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
                </button>
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:bg-gray-500/15 dark:hover:bg-white/5 py-2.5 rounded-xl text-sm font-semibold transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2">
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {pe ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </PortalModal>
  );
}

// ─── PE Full Page Detail View ───────────────────────────────────────────────────

interface TrackingEventItem {
  id?: number;
  status: string;
  title: string;
  description?: string;
  location?: string;
  source?: string;
  timestamp: string;
}

function ShipmentTrackingDetailModal({
  shipment, pe, onClose, onUpdated,
}: {
  shipment: Shipment;
  pe: PE;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [currentStatus, setCurrentStatus] = useState(shipment.status);
  const [events, setEvents] = useState<TrackingEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reschedule state
  const [newPickupDate, setNewPickupDate] = useState(shipment.pickup_date || new Date().toISOString().split('T')[0]);
  const [newPickupSlot, setNewPickupSlot] = useState(shipment.pickup_slot || 'Morning (09:00 - 12:00)');
  const [rescheduleNotes, setRescheduleNotes] = useState('');
  const [showReschedule, setShowReschedule] = useState(false);

  const fetchEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const data = await apiFetch<TrackingEventItem[]>(`/api/shipments/${shipment.id}/events`);
      setEvents(data || []);
    } catch {
      // Fallback timeline from shipment data
      const fallbackEvents: TrackingEventItem[] = [
        {
          status: 'booked',
          title: 'Booking Created',
          description: `Shipment booked for ${shipment.sender_name} → ${shipment.receiver_name}`,
          location: shipment.sender_city || 'Origin',
          timestamp: shipment.created_at,
        },
      ];
      if (shipment.assigned_rider_id) {
        fallbackEvents.push({
          status: 'pickup_assigned',
          title: 'Pickup Executive Assigned',
          description: `Assigned to ${pe.full_name || pe.email} for scheduled pickup`,
          location: shipment.sender_city || 'Origin',
          timestamp: shipment.assigned_at || shipment.created_at,
        });
      }
      if (['picked_up', 'received_hub', 'in_transit', 'delivered'].includes(currentStatus)) {
        fallbackEvents.push({
          status: 'picked_up',
          title: 'Parcel Picked Up',
          description: `Collected from ${shipment.sender_city || 'sender address'}`,
          location: shipment.sender_city || 'Origin',
          timestamp: shipment.pickup_date || shipment.created_at,
        });
      }
      if (['received_hub', 'in_transit', 'delivered'].includes(currentStatus)) {
        fallbackEvents.push({
          status: 'received_hub',
          title: 'Received at Hub',
          description: 'Undergoing weight verification and customs prep',
          location: 'Hub Terminal',
          timestamp: shipment.pickup_date || shipment.created_at,
        });
      }
      if (currentStatus === 'delivered') {
        fallbackEvents.push({
          status: 'delivered',
          title: 'Successfully Delivered',
          description: `Delivered to ${shipment.receiver_name}`,
          location: shipment.receiver_city || shipment.receiver_country,
          timestamp: new Date().toISOString(),
        });
      }
      setEvents(fallbackEvents);
    } finally {
      setLoadingEvents(false);
    }
  }, [shipment, pe, currentStatus]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleAdvanceStatus = async (nextStatus: string, title: string, desc: string) => {
    if (updating || currentStatus === nextStatus) return;
    const prevStatus = currentStatus;
    setCurrentStatus(nextStatus);
    shipment.status = nextStatus;
    setUpdating(true);
    setUpdateMsg(null);
    try {
      await apiFetch(`/api/shipments/${shipment.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          location: shipment.sender_city || 'Hub Terminal',
          comment: desc,
          source: 'Operations Console',
        }),
      });
      setUpdateMsg({ type: 'success', text: `Status updated to ${nextStatus.replace(/_/g, ' ').toUpperCase()}` });
      await fetchEvents();
      onUpdated();
    } catch (err: unknown) {
      setCurrentStatus(prevStatus);
      shipment.status = prevStatus;
      setUpdateMsg({ type: 'error', text: err instanceof Error ? err.message : 'Status update failed' });
    } finally {
      setUpdating(false);
    }
  };

  const handleSaveReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdating(true);
    setUpdateMsg(null);
    try {
      await apiFetch(`/api/admin/shipments/${shipment.id}/assign-pickup`, {
        method: 'PATCH',
        body: JSON.stringify({
          rider_id: pe.id,
          executive_name: pe.full_name || pe.email,
          pickup_date: newPickupDate,
          slot: newPickupSlot,
          notes: rescheduleNotes ? `Rescheduled: ${rescheduleNotes}` : 'Rescheduled pickup date',
        }),
      });
      setUpdateMsg({ type: 'success', text: `Pickup rescheduled to ${newPickupDate} (${newPickupSlot})` });
      setShowReschedule(false);
      await fetchEvents();
      onUpdated();
    } catch (err: unknown) {
      setUpdateMsg({ type: 'error', text: err instanceof Error ? err.message : 'Rescheduling failed' });
    } finally {
      setUpdating(false);
    }
  };

  return (
    <PortalModal onClose={onClose}>
      <div className="bg-white dark:bg-[var(--bg-card)] rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] flex items-center justify-center font-bold text-white shadow-xs">
              <Package size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-sm tracking-wide text-white">{shipment.booking_number}</span>
                {statusBadge(currentStatus)}
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {shipment.sender_city || 'Origin'} → {shipment.receiver_city || shipment.receiver_country} · Assigned to {pe.full_name || pe.email}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-white p-1 rounded-lg transition-colors cursor-pointer">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75dvh] overflow-y-auto">
          {updateMsg && (
            <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              updateMsg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
            }`}>
              {updateMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{updateMsg.text}</span>
            </div>
          )}

          {/* Quick Pickup Detail Cards */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 p-3 rounded-xl border border-slate-100 dark:border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Scheduled Date</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1">
                <Clock size={12} className="text-[var(--brand-hover)]" />
                <span>{shipment.pickup_date ? new Date(shipment.pickup_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Today / Immediate'}</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{shipment.pickup_slot || 'Morning Slot'}</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 p-3 rounded-xl border border-slate-100 dark:border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Customer</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 truncate">{shipment.sender_name || 'Walk-in'}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{shipment.sender_city || '—'}</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 p-3 rounded-xl border border-slate-100 dark:border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Amount & Mode</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">₹{shipment.total_price ? shipment.total_price.toLocaleString('en-IN') : '0'}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 uppercase font-semibold">
                {['cash', 'cod'].includes((shipment.payment_mode || '').toLowerCase()) ? 'COD / Cash' : 'Prepaid'}
              </div>
            </div>
          </div>

          {/* Quick Tracking Action Controls */}
          <div className="p-4 bg-[var(--brand-light)]/40 rounded-2xl border border-[var(--brand-hover)] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Activity size={14} className="text-[var(--brand-hover)]" />
                <span>Pickup Operational Progress</span>
              </span>
              <button
                type="button"
                onClick={() => setShowReschedule(!showReschedule)}
                className="text-[11px] font-bold text-[var(--brand-hover)] hover:underline cursor-pointer flex items-center gap-1"
              >
                <Clock size={12} />
                <span>{showReschedule ? 'Cancel Reschedule' : 'Reschedule Date/Slot'}</span>
              </button>
            </div>

            {/* Reschedule Box */}
            {showReschedule && (
              <form onSubmit={handleSaveReschedule} className="premium-bezel p-3 space-y-3 animate-in fade-in">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">New Pickup Date</label>
                    <input
                      type="date"
                      value={newPickupDate}
                      onChange={e => setNewPickupDate(e.target.value)}
                      className="w-full text-xs p-2 border border-slate-200 dark:border-white/10 rounded-lg focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Time Slot</label>
                    <select
                      value={newPickupSlot}
                      onChange={e => setNewPickupSlot(e.target.value)}
                      className="w-full text-xs p-2 border border-slate-200 dark:border-white/10 rounded-lg focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                    >
                      <option value="Morning (09:00 - 12:00)">Morning (09:00 - 12:00)</option>
                      <option value="Afternoon (12:00 - 16:00)">Afternoon (12:00 - 16:00)</option>
                      <option value="Evening (16:00 - 19:00)">Evening (16:00 - 19:00)</option>
                      <option value="Express Pickup">Express / Immediate</option>
                    </select>
                  </div>
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="Reason / Notes for reschedule (e.g., customer requested tomorrow morning)…"
                    value={rescheduleNotes}
                    onChange={e => setRescheduleNotes(e.target.value)}
                    className="w-full text-xs p-2 border border-slate-200 dark:border-white/10 rounded-lg focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={updating}
                  className="w-full py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded-lg hover:bg-[var(--brand-hover)] transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {updating ? 'Saving Changes…' : 'Confirm New Pickup Schedule'}
                </button>
              </form>
            )}

            {/* Quick Status Buttons */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              {['booked', 'pending', 'pickup_assigned'].includes(currentStatus) && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => handleAdvanceStatus('picked_up', 'Parcel Picked Up', `Picked up from sender by ${pe.full_name || pe.email}`)}
                  className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 size={13} />
                  <span>{updating ? 'Updating…' : 'Mark as Picked Up'}</span>
                </button>
              )}

              {currentStatus === 'picked_up' && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => handleAdvanceStatus('received_hub', 'Received at Hub', `Parcel handed over to hub by ${pe.full_name || pe.email}`)}
                  className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Package size={13} />
                  <span>{updating ? 'Updating…' : 'In-Scan at Hub Terminal'}</span>
                </button>
              )}

              {currentStatus === 'received_hub' && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => handleAdvanceStatus('in_transit', 'Dispatched to Carrier', 'Dispatched for international linehaul')}
                  className="flex-1 py-2 px-3 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Truck size={13} />
                  <span>{updating ? 'Updating…' : 'Mark In Transit'}</span>
                </button>
              )}

              <a
                href={`/shipments/${shipment.id}/aero-bill`}
                target="_blank"
                rel="noreferrer"
                className="premium-bezel py-2 px-3 hover:bg-slate-50 dark:bg-slate-500/15 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-all flex items-center gap-1.5"
              >
                <span>Aero-Bill Doc</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>

          {/* Chronological Tracking Timeline Feed */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <Clock size={13} className="text-slate-400 dark:text-slate-500" />
              <span>Tracking Timeline & Audit Log</span>
            </h4>

            {loadingEvents ? (
              <div className="py-8 flex items-center justify-center text-slate-400 dark:text-slate-500 text-xs">
                <RefreshCw size={16} className="animate-spin mr-2" />
                <span>Loading tracking timeline…</span>
              </div>
            ) : events.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">No tracking logs recorded yet.</div>
            ) : (
              <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-white/10">
                {events.map((ev, idx) => (
                  <div key={idx} className="relative group">
                    <div className="absolute -left-6 top-0.5 w-4 h-4 rounded-full bg-white dark:bg-[var(--bg-card)] border-2 border-[var(--brand-primary)] flex items-center justify-center shadow-xs">
                      <div className="w-1.5 h-1.5 rounded-full bg-[var(--brand-primary)]" />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">{ev.title || ev.status.replace(/_/g, ' ').toUpperCase()}</span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                          {new Date(ev.timestamp).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}{' '}
                          {new Date(ev.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      {ev.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{ev.description}</p>
                      )}
                      {ev.location && (
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin size={10} />
                          <span>{ev.location}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 border-t border-slate-100 dark:border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="border border-slate-200 dark:border-white/10 rounded-lg shadow-sm bg-white dark:bg-[var(--bg-card)] px-4 py-2 hover:bg-slate-100 dark:bg-slate-500/15 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer"
          >
            Close Timeline
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

function ExecutiveFullPageView({
  pe, shipments, onBack, onEdit, onRefresh,
}: {
  pe: PE;
  shipments: Shipment[];
  onBack: () => void;
  onEdit: () => void;
  onRefresh?: () => void;
}) {
  const [selectedShipmentToAssign, setSelectedShipmentToAssign] = useState<string>('');
  const [assignPickupDate, setAssignPickupDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [assignSlot, setAssignSlot] = useState<string>('Morning (09:00 - 12:00)');
  const [assignNotes, setAssignNotes] = useState<string>('');
  const [assigning, setAssigning] = useState(false);
  const [assignMsg, setAssignMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  
  const [shipmentSearch, setShipmentSearch] = useState('');
  const [statusTab, setStatusTab] = useState<string>('all');
  const [shipmentSortField, setShipmentSortField] = useState<string>('date');
  const [shipmentSortOrder, setShipmentSortOrder] = useState<'asc' | 'desc'>('desc');
  
  // Track modal state
  const [trackingShipment, setTrackingShipment] = useState<Shipment | null>(null);

  const unassigned = shipments.filter(s => 
    !s.assigned_rider_id && 
    STATUS_JOB_GROUP[s.status] === 'pending' &&
    !s.sender_address_pending &&
    Boolean(s.sender_address && s.sender_address.trim().length >= 5)
  );
  const myShipments = useMemo(() => shipments.filter(s => s.assigned_rider_id === pe.id), [shipments, pe.id]);

  // active = every job that's neither delivered nor terminal (cancelled/RTO/returned),
  // i.e. exactly the union of the pending and transit buckets below — so
  // Active Jobs can never drift out of sync with Pending Pickup + In Transit.
  const active = useMemo(() => myShipments.filter(s => {
    const g = STATUS_JOB_GROUP[s.status];
    return g === 'pending' || g === 'transit';
  }), [myShipments]);
  const completed = useMemo(() => myShipments.filter(s => STATUS_JOB_GROUP[s.status] === 'delivered'), [myShipments]);
  const pendingPickup = useMemo(() => myShipments.filter(s => STATUS_JOB_GROUP[s.status] === 'pending'), [myShipments]);
  const inTransit = useMemo(() => myShipments.filter(s => STATUS_JOB_GROUP[s.status] === 'transit'), [myShipments]);
  const cancelled = useMemo(() => myShipments.filter(s => STATUS_JOB_GROUP[s.status] === 'terminal'), [myShipments]);
  
  const codShipments = useMemo(() => myShipments.filter(s => ['cash', 'cod'].includes((s.payment_mode || '').toLowerCase())), [myShipments]);
  const cashPending = useMemo(() => codShipments
    .filter(s => s.status !== 'delivered')
    .reduce((acc, s) => acc + (s.total_price || 0), 0), [codShipments]);
  const totalValue = useMemo(() => myShipments.reduce((acc, s) => acc + (s.total_price || 0), 0), [myShipments]);
  const successRate = myShipments.length > 0 ? Math.round((completed.length / myShipments.length) * 100) : 0;

  // Route breakdown
  const routeBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    myShipments.forEach(s => {
      const route = `${s.sender_city || 'Hub'} → ${s.receiver_country || 'Intl'}`;
      map[route] = (map[route] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [myShipments]);

  const handleSelectShipmentToAssign = (id: string) => {
    setSelectedShipmentToAssign(id);
    const found = unassigned.find(s => String(s.id) === id);
    if (found) {
      if (found.pickup_date) {
        const datePart = String(found.pickup_date).includes('T')
          ? String(found.pickup_date).split('T')[0]
          : String(found.pickup_date).slice(0, 10);
        setAssignPickupDate(datePart);
      }
      if (found.pickup_slot) {
        setAssignSlot(found.pickup_slot);
      }
    }
  };

  const handleAssignShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShipmentToAssign) return;
    setAssigning(true);
    setAssignMsg(null);
    try {
      await apiFetch(`/api/admin/shipments/${selectedShipmentToAssign}/assign-pickup`, {
        method: 'PATCH',
        body: JSON.stringify({
          rider_id: pe.id,
          executive_name: pe.full_name || pe.email,
          pickup_date: assignPickupDate || undefined,
          slot: assignSlot || undefined,
          notes: assignNotes.trim() || undefined,
        }),
      });
      setAssignMsg({ type: 'success', text: `Shipment successfully assigned to ${pe.full_name || pe.email} for ${assignPickupDate} (${assignSlot})!` });
      setSelectedShipmentToAssign('');
      setAssignNotes('');
      if (onRefresh) onRefresh();
    } catch (err: unknown) {
      setAssignMsg({ type: 'error', text: err instanceof Error ? err.message : 'Assignment failed' });
    } finally {
      setAssigning(false);
    }
  };

  const filteredShipments = useMemo(() => {
    return myShipments.filter(s => {
      if (statusTab === 'active' && !['pending', 'transit'].includes(STATUS_JOB_GROUP[s.status])) return false;
      if (statusTab === 'pending' && STATUS_JOB_GROUP[s.status] !== 'pending') return false;
      if (statusTab === 'transit' && STATUS_JOB_GROUP[s.status] !== 'transit') return false;
      if (statusTab === 'delivered' && STATUS_JOB_GROUP[s.status] !== 'delivered') return false;
      if (statusTab === 'cod' && !['cash', 'cod'].includes((s.payment_mode || '').toLowerCase())) return false;
      if (statusTab === 'cancelled' && STATUS_JOB_GROUP[s.status] !== 'terminal') return false;

      if (shipmentSearch.trim()) {
        const q = shipmentSearch.toLowerCase();
        const bMatch = s.booking_number.toLowerCase().includes(q);
        const sMatch = (s.sender_name || '').toLowerCase().includes(q) || (s.sender_city || '').toLowerCase().includes(q);
        const rMatch = (s.receiver_name || '').toLowerCase().includes(q) || (s.receiver_country || '').toLowerCase().includes(q) || (s.receiver_city || '').toLowerCase().includes(q);
        const stMatch = s.status.toLowerCase().includes(q);
        if (!bMatch && !sMatch && !rMatch && !stMatch) return false;
      }
      return true;
    }).sort((a, b) => {
      let valA: any;
      let valB: any;
      if (shipmentSortField === 'booking_number') {
        valA = a.booking_number; valB = b.booking_number;
      } else if (shipmentSortField === 'amount') {
        valA = a.total_price || 0; valB = b.total_price || 0;
        return shipmentSortOrder === 'asc' ? valA - valB : valB - valA;
      } else if (shipmentSortField === 'status') {
        valA = a.status; valB = b.status;
      } else {
        valA = new Date(a.pickup_date || a.created_at).getTime();
        valB = new Date(b.pickup_date || b.created_at).getTime();
        return shipmentSortOrder === 'asc' ? valA - valB : valB - valA;
      }
      const strA = String(valA).toLowerCase();
      const strB = String(valB).toLowerCase();
      return shipmentSortOrder === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [myShipments, statusTab, shipmentSearch, shipmentSortField, shipmentSortOrder]);

  return (
    <div className="max-w-[1440px] mx-auto space-y-6 animate-in fade-in duration-300 pb-12">
      {/* ── Top Breadcrumb & Action Bar ── */}
      <div className="premium-bezel flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:bg-slate-500/15 dark:hover:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} />
            <span>Back to All Executives</span>
          </button>
          <div className="h-4 w-px bg-slate-200 dark:bg-white/10 hidden sm:block" />
          <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider hidden sm:inline">
            Field Executive Profile & Assigned Shipments
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onRefresh && (
            <button
              onClick={onRefresh}
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-500/15 dark:hover:bg-white/5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          )}
          <button
            onClick={onEdit}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
          >
            <Edit2 size={13} />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      {/* ── Executive Identity Banner ── */}
      <div className="premium-bezel p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-[var(--brand-light)]/30 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[var(--brand-primary)] to-[var(--brand-hover)] flex items-center justify-center text-white font-black text-2xl sm:text-3xl shadow-md shrink-0 border-2 border-white">
              {(pe.full_name || pe.email)[0].toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {pe.full_name || pe.email}
                </h1>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                  pe.is_active ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${pe.is_active ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  {pe.is_active ? 'Active Field Staff' : 'Deactivated'}
                </span>
                <span className="bg-[var(--brand-light)] text-[var(--brand-hover)] px-2.5 py-0.5 rounded-full text-xs font-bold capitalize border border-[var(--brand-hover)]">
                  {pe.role.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="flex items-center gap-4 sm:gap-6 mt-3 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 px-2.5 py-1 rounded-lg border border-slate-100 dark:border-white/10">
                  <Mail size={13} className="text-slate-400 dark:text-slate-500" />
                  <a href={`mailto:${pe.email}`} className="font-semibold text-slate-700 dark:text-slate-300 hover:text-[var(--brand-hover)]">
                    {pe.email}
                  </a>
                </div>
                {pe.phone && (
                  <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 px-2.5 py-1 rounded-lg border border-slate-100 dark:border-white/10">
                    <Phone size={13} className="text-slate-400 dark:text-slate-500" />
                    <a href={`tel:${pe.phone}`} className="font-semibold text-slate-700 dark:text-slate-300 hover:text-[var(--brand-hover)]">
                      {pe.phone}
                    </a>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-slate-400 dark:text-slate-500">
                  <Clock size={13} />
                  <span>Joined {new Date(pe.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </div>
                <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500 font-mono text-[11px]">
                  <span>ID: #{pe.id}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start lg:self-center">
            <div className="text-left lg:text-right px-4 py-2 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 tracking-wider">Performance Rating</div>
              <div className="text-lg font-black text-[var(--brand-hover)] flex items-center gap-1 lg:justify-end">
                <span>{successRate}% Completion</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── KPI Stat Filter Cards (Wide Grid) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          {
            key: 'all',
            label: 'Total Assigned',
            value: myShipments.length,
            sub: 'All-time volume',
            color: 'stat-card--indigo',
            icon: Package,
            iconBg: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
          },
          {
            key: 'active',
            label: 'Active Jobs',
            value: active.length,
            sub: 'Moving & In Progress',
            color: 'stat-card--sky',
            icon: Truck,
            iconBg: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
          },
          {
            key: 'pending',
            label: 'Pending Pickup',
            value: pendingPickup.length,
            sub: 'Awaiting Hub Collection',
            color: 'stat-card--amber',
            icon: Clock,
            iconBg: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
          },
          {
            key: 'delivered',
            label: 'Delivered',
            value: completed.length,
            sub: `${successRate}% Success Rate`,
            color: 'stat-card--emerald',
            icon: CheckCircle2,
            iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          },
          {
            key: 'cod',
            label: 'Cash Pending',
            value: `₹${cashPending.toLocaleString('en-IN')}`,
            sub: `${codShipments.length} COD Shipments`,
            color: 'stat-card--rose',
            icon: Banknote,
            iconBg: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
          },
        ].map(card => {
          const isSelected = statusTab === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusTab(card.key)}
              className={`stat-card ${card.color} text-left transition-all duration-200 hover:scale-[1.02] cursor-pointer relative ${
                isSelected
                  ? 'ring-2 ring-[var(--brand-primary)] shadow-md bg-[var(--brand-light)]/40 border-[var(--brand-primary)]'
                  : 'hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              {isSelected && (
                <div className="absolute top-2.5 right-2.5 bg-[var(--brand-primary)] text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                  Active
                </div>
              )}
              <div className="flex items-center gap-3 mb-2">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                  <card.icon size={18} strokeWidth={2.5} />
                </div>
                <div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">{card.value}</div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400">{card.label}</div>
                </div>
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 font-medium flex items-center justify-between">
                <span>{card.sub}</span>
                <Filter size={11} className={isSelected ? 'text-[var(--brand-primary)]' : 'text-slate-300 dark:text-slate-600'} />
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Main Two-Column Console Layout ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left / Main Column (Wide - 2 cols): Assigned Shipments Table */}
        <div className="lg:col-span-2 space-y-6">
          <div className="premium-bezel overflow-hidden">
            
            {/* Table Header & Status Filter Pills */}
            <div className="p-5 border-b border-slate-200 dark:border-white/10 space-y-4 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Package size={16} className="text-[var(--brand-hover)]" />
                    <span>Assigned Shipments Directory</span>
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--brand-light)] text-[var(--brand-hover)] font-bold text-xs">
                    {filteredShipments.length} {filteredShipments.length === 1 ? 'Shipment' : 'Shipments'}
                  </span>
                </div>

                {/* Search in executive shipments */}
                <div className="relative w-full sm:w-64">
                  <input
                    type="search"
                    placeholder="Search bookings, routes, cities…"
                    value={shipmentSearch}
                    onChange={e => setShipmentSearch(e.target.value)}
                    className="border border-slate-200 dark:border-white/10 rounded-lg shadow-sm bg-white dark:bg-[var(--bg-card)] w-full text-xs pl-8 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 focus:border-[var(--brand-primary)]"
                  />
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400 dark:text-slate-500 pointer-events-none" />
                </div>
              </div>

              {/* Status Filter Tab Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                {[
                  { key: 'all', label: 'All', count: myShipments.length },
                  { key: 'pending', label: 'Pending Pickup', count: pendingPickup.length },
                  { key: 'transit', label: 'In Transit', count: inTransit.length },
                  { key: 'delivered', label: 'Delivered', count: completed.length },
                  { key: 'cod', label: 'COD / Cash', count: codShipments.length },
                  { key: 'cancelled', label: 'Cancelled / Returned', count: cancelled.length },
                ].map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusTab(tab.key)}
                    className={`border border-slate-200 dark:border-white/10 rounded-lg shadow-sm px-3 py-1.5 font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${ statusTab === tab.key ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]' : 'bg-white dark:bg-[var(--bg-card)] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-500/15 dark:hover:bg-white/5' }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      statusTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-500/15 dark:bg-white/5 text-slate-500 dark:text-slate-400'
                    }`}>
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Shipments Full Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-900 text-slate-300 font-bold uppercase tracking-wider text-[10px]">
                    <th
                      onClick={() => {
                        setShipmentSortField('booking_number');
                        setShipmentSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                      }}
                      className="px-4 py-3.5 text-left cursor-pointer hover:text-white transition-colors"
                    >
                      AWB # {shipmentSortField === 'booking_number' ? (shipmentSortOrder === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th className="px-4 py-3.5 text-left">Customer / Sender</th>
                    <th className="px-4 py-3.5 text-left">Route (Origin → Dest)</th>
                    <th
                      onClick={() => {
                        setShipmentSortField('date');
                        setShipmentSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                      }}
                      className="px-4 py-3.5 text-left cursor-pointer hover:text-white transition-colors"
                    >
                      Pickup / Date {shipmentSortField === 'date' ? (shipmentSortOrder === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th
                      onClick={() => {
                        setShipmentSortField('amount');
                        setShipmentSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                      }}
                      className="px-4 py-3.5 text-right cursor-pointer hover:text-white transition-colors"
                    >
                      Amount & Mode {shipmentSortField === 'amount' ? (shipmentSortOrder === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th
                      onClick={() => {
                        setShipmentSortField('status');
                        setShipmentSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                      }}
                      className="px-4 py-3.5 text-center cursor-pointer hover:text-white transition-colors"
                    >
                      Status {shipmentSortField === 'status' ? (shipmentSortOrder === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-white/10 bg-white dark:bg-[var(--bg-card)]">
                  {filteredShipments.map(s => {
                    const isCod = ['cash', 'cod'].includes((s.payment_mode || '').toLowerCase());
                    return (
                      <tr key={s.id} className="hover:bg-slate-50 dark:bg-slate-500/15 dark:hover:bg-white/5 transition-colors">
                        <td className="px-4 py-3.5 font-mono font-bold text-[var(--brand-hover)] whitespace-nowrap">
                          {s.booking_number}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-slate-800 dark:text-white">{s.sender_name || '—'}</div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[140px]">
                            To: {s.receiver_name}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <span>{s.sender_city || 'Origin'}</span>
                            <span className="text-slate-300 dark:text-slate-600">→</span>
                            <span className="text-[var(--brand-hover)]">{s.receiver_city || s.receiver_country}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="font-medium text-slate-800 dark:text-white flex items-center gap-1">
                              <Clock size={11} className="text-[var(--brand-hover)]" />
                              {s.pickup_date ? new Date(s.pickup_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Immediate'}
                            </span>
                            {s.pickup_slot && (
                              <span className="text-[10px] text-slate-400 dark:text-slate-500">{s.pickup_slot}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {s.total_price ? `₹${s.total_price.toLocaleString('en-IN')}` : '—'}
                          </div>
                          <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                            {isCod ? (
                              <span className="text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 px-1.5 py-0.5 rounded font-bold">COD / Cash</span>
                            ) : (
                              <span>Prepaid</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          {statusBadge(s.status)}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setTrackingShipment(s)}
                            className="px-2.5 py-1 bg-[var(--brand-light)] hover:bg-[var(--brand-hover)] text-[var(--brand-hover)] rounded-lg font-bold text-[11px] transition-colors cursor-pointer shadow-2xs inline-flex items-center gap-1"
                          >
                            <Eye size={12} />
                            <span>Track / Status</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredShipments.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-16 text-center text-slate-400 dark:text-slate-500">
                        <Package size={36} className="mx-auto text-slate-200 dark:text-slate-700 mb-2" />
                        <p className="font-medium">No shipments match the selected filter</p>
                        <button
                          type="button"
                          onClick={() => { setStatusTab('all'); setShipmentSearch(''); }}
                          className="mt-2 text-xs text-[var(--brand-hover)] font-bold underline hover:no-underline cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Showing {filteredShipments.length} of {myShipments.length} assigned shipments</span>
              <div className="text-slate-400 dark:text-slate-500">Total Value: <strong className="text-slate-700 dark:text-slate-300">₹{totalValue.toLocaleString('en-IN')}</strong></div>
            </div>
          </div>
        </div>

        {/* Right Column (1 col): Quick Dispatch & Operational Details */}
        <div className="space-y-6">
          
          {/* Quick Dispatch / Assign Pending Shipment Box */}
          <div className="premium-bezel p-6 (--brand-tint-border,var(--brand-hover))] relative overflow-hidden">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-8 h-8 rounded-xl bg-[var(--brand-light)] text-[var(--brand-hover)] flex items-center justify-center shadow-xs">
                <UserCheck size={16} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Assign Pending Shipment</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Dispatch unassigned job to {pe.full_name || pe.email}</p>
              </div>
            </div>

            {assignMsg && (
              <div className={`p-3 rounded-xl text-xs font-semibold mb-3 flex items-center gap-2 ${
                assignMsg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
              }`}>
                {assignMsg.type === 'success' ? <CheckCircle2 size={14} className="shrink-0" /> : <AlertCircle size={14} className="shrink-0" />}
                <span>{assignMsg.text}</span>
              </div>
            )}

            {unassigned.length === 0 ? (
              <div className="bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/10 text-center text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle2 size={20} className="mx-auto text-emerald-500 mb-1" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">All shipments dispatched!</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">No unassigned pending shipments available at this time.</p>
              </div>
            ) : (
              <form onSubmit={handleAssignShipment} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Select Available Shipment ({unassigned.length} pending)
                  </label>
                  <select
                    value={selectedShipmentToAssign}
                    onChange={e => handleSelectShipmentToAssign(e.target.value)}
                    className="premium-bezel w-full px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/40 focus:border-[var(--brand-primary)]"
                    required
                  >
                    <option value="">Choose pending shipment…</option>
                    {unassigned.map(s => {
                      const isAddrPending = Boolean(s.is_address_pending);
                      return (
                        <option key={s.id} value={s.id} disabled={isAddrPending}>
                          {s.booking_number} — {s.sender_city || s.sender_name} → {s.receiver_country} (₹{s.total_price || 0}){isAddrPending ? ' ⚠️ [Address Pending]' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedShipmentToAssign && (() => {
                  const s = unassigned.find(item => String(item.id) === selectedShipmentToAssign);
                  if (s?.is_address_pending) {
                    return (
                      <div className="p-2.5 rounded-xl text-xs bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 flex items-start gap-2">
                        <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-600" />
                        <div>
                          <p className="font-bold">Address Incomplete</p>
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                            Sender or receiver address details are missing. Please complete the address before assigning a pickup rider.
                          </p>
                        </div>
                      </div>
                    );
                  }
                  return null;
                })()}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                      Scheduled Date
                    </label>
                    <input
                      type="date"
                      value={assignPickupDate}
                      onChange={e => setAssignPickupDate(e.target.value)}
                      className="premium-bezel w-full px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/40"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                      Pickup Slot
                    </label>
                    <select
                      value={assignSlot}
                      onChange={e => setAssignSlot(e.target.value)}
                      className="premium-bezel w-full px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/40"
                    >
                      <option value="Morning (09:00 - 12:00)">Morning (09-12)</option>
                      <option value="Afternoon (12:00 - 16:00)">Afternoon (12-16)</option>
                      <option value="Evening (16:00 - 19:00)">Evening (16-19)</option>
                      <option value="Express Pickup">Express</option>
                    </select>
                  </div>
                </div>

                <div>
                  <input
                    type="text"
                    placeholder="Pickup instructions or notes (optional)…"
                    value={assignNotes}
                    onChange={e => setAssignNotes(e.target.value)}
                    className="premium-bezel w-full px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/40"
                  />
                </div>

                <button
                  type="submit"
                  disabled={assigning || !selectedShipmentToAssign || Boolean(unassigned.find(item => String(item.id) === selectedShipmentToAssign)?.is_address_pending)}
                  className="w-full bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-xs flex items-center justify-center gap-2"
                >
                  {assigning ? <RefreshCw size={13} className="animate-spin" /> : <UserCheck size={14} />}
                  <span>{assigning ? 'Dispatching & Assigning…' : 'Dispatch to Executive'}</span>
                </button>
              </form>
            )}
          </div>

          {/* Top Routes & Territory Breakdown */}
          <div className="premium-bezel p-6">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <MapPin size={16} className="text-[var(--brand-hover)]" />
              <span>Top Assigned Routes & Lanes</span>
            </h3>
            {routeBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 italic">No route statistics yet.</p>
            ) : (
              <div className="space-y-2.5">
                {routeBreakdown.map(([route, count]) => {
                  const pct = myShipments.length > 0 ? Math.round((count / myShipments.length) * 100) : 0;
                  return (
                    <div key={route} className="p-2.5 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/10">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-white mb-1">
                        <span>{route}</span>
                        <span className="text-slate-500 dark:text-slate-400">{count} ({pct}%)</span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-white/10 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-[var(--brand-primary)] h-full rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Executive Contact & Account Summary Card */}
          <div className="premium-bezel p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield size={16} className="text-[var(--brand-hover)]" />
              <span>Executive Security & Status</span>
            </h3>
            
            <div className="divide-y divide-slate-100 dark:divide-white/10 text-xs">
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Field Role</span>
                <span className="font-bold text-slate-900 dark:text-white capitalize">{pe.role.replace(/_/g, ' ')}</span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Account Status</span>
                <span className={`font-bold ${pe.is_active ? 'text-emerald-600' : 'text-rose-600 dark:text-rose-400'}`}>
                  {pe.is_active ? 'Active (Can login)' : 'Deactivated'}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Verification</span>
                <span className="font-bold text-emerald-600 flex items-center gap-1">
                  <CheckCircle2 size={12} /> Verified Staff
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">System ID</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">PE-UID-{pe.id}</span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* ── Tracking & Status Progression Modal ── */}
      {trackingShipment && (
        <ShipmentTrackingDetailModal
          shipment={trackingShipment}
          pe={pe}
          onClose={() => setTrackingShipment(null)}
          onUpdated={() => {
            if (onRefresh) onRefresh();
          }}
        />
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

// Roles that may view this page (enforced by AdminLayout — this is defence in depth)
const ALLOWED_ROLES = ['admin', 'superadmin', 'operations'];

type PESortKey = 'full_name' | 'phone' | 'role' | 'activeJobs' | 'delivered' | 'is_active' | 'created_at';

export default function PickupExecutivesPage() {
  const { user } = useAuth();
  const [pes, setPes] = useState<PE[]>([]);
  const [allShipments, setAllShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Column Filters State
  const [colFilters, setColFilters] = useState({
    executive: '',
    contact: '',
    role: '',
    activeJobs: '',
    delivered: '',
    status: '',
    joined: '',
  });

  // Sort State
  const [sortConfig, setSortConfig] = useState<{ key: PESortKey; dir: 'asc' | 'desc' } | null>(null);

  // Modal/drawer state
  const [showCreate, setShowCreate] = useState(false);
  const [editPE, setEditPE] = useState<PE | null>(null);
  const [selectedPE, setSelectedPE] = useState<PE | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<{ pe: PE; message: string } | null>(null);
  const [resolutionMode, setResolutionMode] = useState<'unassign' | 'reassign'>('unassign');
  const [reassignToId, setReassignToId] = useState<string>('');
  const [resolvingDeactivate, setResolvingDeactivating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [usersRaw, shipmentsRaw] = await Promise.all([
        apiFetch<PE[]>('/api/admin/users?limit=300'),
        apiFetch<Shipment[]>('/api/admin/shipments?limit=500'),
      ]);
      // Field staff only
      setPes(usersRaw.filter(u => FIELD_ROLES.includes(u.role)));
      setAllShipments(shipmentsRaw);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Per-PE shipment count
  const peShipmentCount = useCallback((peId: number) => {
    return allShipments.filter(s =>
      s.assigned_rider_id === peId && ['pending', 'transit'].includes(STATUS_JOB_GROUP[s.status])
    ).length;
  }, [allShipments]);

  const peCompletedCount = useCallback((peId: number) => {
    return allShipments.filter(s => s.assigned_rider_id === peId && s.status === 'delivered').length;
  }, [allShipments]);

  // ── Derived stats ──
  const totalActive = pes.filter(p => p.is_active).length;
  const totalInactive = pes.filter(p => !p.is_active).length;
  const pendingPickups = allShipments.filter(s =>
    s.assigned_rider_id && s.status === 'pickup_assigned'
  ).length;
  const activeJobs = allShipments.filter(s =>
    s.assigned_rider_id && ['pending', 'transit'].includes(STATUS_JOB_GROUP[s.status])
  ).length;

  // ── Filtered & Sorted list ──
  const filtered = useMemo(() => {
    return pes
      .filter(p => statusFilter === 'all' ? true : statusFilter === 'active' ? p.is_active : !p.is_active)
      .filter(p => !roleFilter || p.role === roleFilter)
      .filter(p => {
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          (p.full_name || '').toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.phone || '').includes(q)
        );
      })
      // Per-column filters
      .filter(p => {
        if (colFilters.executive) {
          const q = colFilters.executive.toLowerCase();
          const matchesName = (p.full_name || '').toLowerCase().includes(q);
          const matchesEmail = p.email.toLowerCase().includes(q);
          if (!matchesName && !matchesEmail) return false;
        }
        if (colFilters.contact) {
          const q = colFilters.contact.toLowerCase();
          if (!(p.phone || '').toLowerCase().includes(q)) return false;
        }
        if (colFilters.role) {
          const q = colFilters.role.toLowerCase();
          const roleLabel = p.role.replace(/_/g, ' ').toLowerCase();
          if (!p.role.toLowerCase().includes(q) && !roleLabel.includes(q)) return false;
        }
        if (colFilters.activeJobs) {
          const count = peShipmentCount(p.id);
          const q = colFilters.activeJobs.trim();
          if (!String(count).includes(q)) return false;
        }
        if (colFilters.delivered) {
          const count = peCompletedCount(p.id);
          const q = colFilters.delivered.trim();
          if (!String(count).includes(q)) return false;
        }
        if (colFilters.status) {
          const q = colFilters.status.toLowerCase();
          const statusText = p.is_active ? 'active' : 'inactive';
          if (!statusText.includes(q)) return false;
        }
        if (colFilters.joined) {
          const q = colFilters.joined.toLowerCase();
          const dateStr = new Date(p.created_at).toLocaleDateString('en-IN', {
            day: 'numeric', month: 'short', year: 'numeric'
          }).toLowerCase();
          const dateStrShort = new Date(p.created_at).toLocaleDateString('en-IN', {
            day: 'numeric', month: 'short', year: '2-digit'
          }).toLowerCase();
          if (!dateStr.includes(q) && !dateStrShort.includes(q) && !p.created_at.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (!sortConfig) return 0;
        let valA: any;
        let valB: any;
        if (sortConfig.key === 'activeJobs') {
          valA = peShipmentCount(a.id);
          valB = peShipmentCount(b.id);
        } else if (sortConfig.key === 'delivered') {
          valA = peCompletedCount(a.id);
          valB = peCompletedCount(b.id);
        } else if (sortConfig.key === 'is_active') {
          valA = a.is_active ? 1 : 0;
          valB = b.is_active ? 1 : 0;
        } else {
          valA = a[sortConfig.key as keyof PE] ?? '';
          valB = b[sortConfig.key as keyof PE] ?? '';
        }

        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
        }
        const strA = String(valA).toLowerCase();
        const strB = String(valB).toLowerCase();
        return sortConfig.dir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
      });
  }, [pes, statusFilter, roleFilter, search, colFilters, sortConfig, peShipmentCount, peCompletedCount]);

  const groupedFiltered = useMemo(() => {
    const groups: Record<string, PE[]> = {};
    filtered.forEach(pe => {
      const hub = pe.hub_name || 'Unassigned Hub';
      if (!groups[hub]) groups[hub] = [];
      groups[hub].push(pe);
    });
    return Object.entries(groups).sort((a, b) => {
      if (a[0] === 'Unassigned Hub') return 1;
      if (b[0] === 'Unassigned Hub') return -1;
      return a[0].localeCompare(b[0]);
    });
  }, [filtered]);

  const activeFilterCount = useMemo(() => {
    let cnt = 0;
    if (search) cnt++;
    if (roleFilter) cnt++;
    if (statusFilter !== 'all') cnt++;
    if (colFilters.executive) cnt++;
    if (colFilters.contact) cnt++;
    if (colFilters.role) cnt++;
    if (colFilters.activeJobs) cnt++;
    if (colFilters.delivered) cnt++;
    if (colFilters.status) cnt++;
    if (colFilters.joined) cnt++;
    return cnt;
  }, [search, roleFilter, statusFilter, colFilters]);

  const clearAllFilters = () => {
    setSearch('');
    setRoleFilter('');
    setStatusFilter('all');
    setColFilters({
      executive: '',
      contact: '',
      role: '',
      activeJobs: '',
      delivered: '',
      status: '',
      joined: '',
    });
  };

  const handleSort = (key: PESortKey) => {
    setSortConfig(current => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const renderSortIcon = (key: PESortKey) => {
    if (!sortConfig || sortConfig.key !== key) {
      return <ArrowUpDown size={11} className="text-gray-400 dark:text-slate-500 opacity-60 group-hover:opacity-100" />;
    }
    return sortConfig.dir === 'asc'
      ? <ArrowUp size={11} className="text-[var(--brand-hover)] font-bold" />
      : <ArrowDown size={11} className="text-[var(--brand-hover)] font-bold" />;
  };

  const handleSaved = useCallback(async () => {
    setShowCreate(false);
    setEditPE(null);
    await load();
    if (selectedPE) {
      try {
        const usersRaw = await apiFetch<PE[]>('/api/admin/users?limit=300');
        const updated = usersRaw.find(u => u.id === selectedPE.id);
        if (updated) setSelectedPE(updated);
      } catch {}
    }
  }, [load, selectedPE]);

  if (user && !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-500 dark:text-slate-400 font-semibold">
        Access restricted to operations and admin roles.
      </div>
    );
  }

  // If an executive is selected, render the dedicated wide Full Page console
  if (selectedPE) {
    return (
      <div>
        <ExecutiveFullPageView
          pe={selectedPE}
          shipments={allShipments}
          onBack={() => setSelectedPE(null)}
          onEdit={() => { setEditPE(selectedPE); }}
          onRefresh={load}
        />
        {(showCreate || editPE) && (
          <PEModal
            pe={editPE}
            onClose={() => { setShowCreate(false); setEditPE(null); }}
            onSaved={handleSaved}
          />
        )}
      </div>
    );
  }

  return (
    <OperationsPageHeader
      title="Pickup Executives"
      description="Manage field pickup staff, monitor their live workload, and see how each one is performing."
      actions={
        <>
          <Button
            variant="outline"
            className="btn-compact"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
          <Button
            variant="primary"
            className="btn-compact"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={14} aria-hidden="true" />
            Add Executive
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <SectionOpsAIAssistant
          section="fleet"
          onActionCompleted={() => {
            void load();
          }}
        />

      {error && (
        <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl p-4 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
          <AlertCircle size={16} />{error}
        </div>
      )}

      {/* ── Stats cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Total Field Staff', value: pes.length,
            icon: <Users size={20} />, color: 'bg-[var(--brand-light)] dark:bg-emerald-500/15 text-[var(--brand-hover)] dark:text-emerald-300', ring: 'border-[var(--brand-hover)] dark:border-emerald-400/30',
          },
          {
            label: 'Active', value: totalActive,
            icon: <CheckCircle2 size={20} />, color: 'bg-green-50/15 dark:bg-green-500 text-green-600 dark:text-green-300', ring: 'border-green-100/30 dark:border-green-400',
          },
          {
            label: 'Pending Pickups', value: pendingPickups,
            icon: <Clock size={20} />, color: 'bg-[var(--brand-light)] dark:bg-emerald-500/15 text-[var(--brand-hover)] dark:text-emerald-300', ring: 'border-[var(--brand-hover)] dark:border-emerald-400/30',
          },
          {
            label: 'Active Jobs', value: activeJobs,
            icon: <Activity size={20} />, color: 'bg-[var(--brand-light)] dark:bg-emerald-500/15 text-[var(--brand-hover)] dark:text-emerald-300', ring: 'border-[var(--brand-hover)] dark:border-emerald-400/30',
          },
        ].map(({ label, value, icon, color, ring }) => (
          <div key={label} className={`bg-white dark:bg-[var(--bg-card)] rounded-2xl border ${ring} shadow-sm p-4 flex items-center gap-3`}>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>{icon}</div>
            <div>
              <div className="text-2xl font-black text-gray-900 dark:text-white">{value}</div>
              <div className="text-xs text-gray-500 dark:text-slate-400 font-medium">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Top Filters Bar ── */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input
          type="search" placeholder="Search by name, email, phone…"
          value={search} onChange={e => setSearch(e.target.value)}
          className="border border-slate-200 dark:border-white/10 rounded-lg shadow-sm pl-3 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 w-64 max-sm:w-full bg-white dark:bg-[var(--bg-card)] text-slate-800 dark:text-white placeholder:text-slate-400 font-medium"
        />
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}
          className="border border-slate-200 dark:border-white/10 rounded-lg shadow-sm px-3 py-2 text-sm focus:outline-none bg-white dark:bg-[var(--bg-card)] font-medium text-slate-700 dark:text-slate-300">
          <option value="">All roles</option>
          <option value="pickup_executive">Pickup Executive</option>
          <option value="driver">Driver</option>
          <option value="operations">Operations</option>
        </select>
        {(['all', 'active', 'inactive'] as const).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`border border-slate-200 dark:border-white/10 rounded-lg shadow-sm px-4 py-2 text-sm font-bold capitalize transition-colors cursor-pointer ${ statusFilter === s ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]' : 'bg-white dark:bg-[var(--bg-card)] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-500/15 dark:hover:bg-white/5' }`}>
            {s}
          </button>
        ))}
        {activeFilterCount > 0 && (
          <button
            onClick={clearAllFilters}
            className="ml-auto text-xs font-bold text-red-600 dark:text-red-400 hover:text-red-800 flex items-center gap-1 cursor-pointer px-2 py-1"
          >
            <X size={13} /> Clear all filters ({activeFilterCount})
          </button>
        )}
      </div>

      {/* ── Active Filter Chips ── */}
      {activeFilterCount > 0 && (
        <div className="px-4 py-2.5 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-100 dark:border-white/10 rounded-xl mb-4 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-gray-500 dark:text-slate-400 flex items-center gap-1">
              <Filter size={12} /> Active Filters:
            </span>
            {search && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Search: "{search}"
                <button onClick={() => setSearch('')} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {roleFilter && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Role: {roleFilter.replace(/_/g, ' ')}
                <button onClick={() => setRoleFilter('')} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300 capitalize">
                Status: {statusFilter}
                <button onClick={() => setStatusFilter('all')} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.executive && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Executive: "{colFilters.executive}"
                <button onClick={() => setColFilters(f => ({ ...f, executive: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.contact && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Contact: "{colFilters.contact}"
                <button onClick={() => setColFilters(f => ({ ...f, contact: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.role && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Role Col: "{colFilters.role}"
                <button onClick={() => setColFilters(f => ({ ...f, role: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.activeJobs && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Active Jobs: "{colFilters.activeJobs}"
                <button onClick={() => setColFilters(f => ({ ...f, activeJobs: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.delivered && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Delivered: "{colFilters.delivered}"
                <button onClick={() => setColFilters(f => ({ ...f, delivered: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.status && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Status Col: "{colFilters.status}"
                <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.joined && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                Joined: "{colFilters.joined}"
                <button onClick={() => setColFilters(f => ({ ...f, joined: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Table ── */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <RefreshCw size={28} className="text-[var(--brand-hover)] animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="premium-bezel text-center py-16">
          <Truck size={36} className="mx-auto text-gray-200 dark:text-slate-700 mb-3" />
          <p className="text-gray-400 dark:text-slate-500 text-sm">No matching pickup executives found</p>
          <button onClick={clearAllFilters}
            className="mt-3 text-[var(--brand-hover)] text-xs font-bold hover:underline cursor-pointer">
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-[var(--bg-card)] rounded-[2rem] border border-gray-100 dark:border-white/10 shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#131720] text-[10px] text-white uppercase tracking-[0.15em]">
                  <th className="px-5 py-3.5 text-left cursor-pointer select-none group" onClick={() => handleSort('full_name')}>
                    <div className="flex items-center gap-1.5">
                      <span>Executive</span>
                      {renderSortIcon('full_name')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-left cursor-pointer select-none group" onClick={() => handleSort('phone')}>
                    <div className="flex items-center gap-1.5">
                      <span>Contact</span>
                      {renderSortIcon('phone')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-left cursor-pointer select-none group" onClick={() => handleSort('role')}>
                    <div className="flex items-center gap-1.5">
                      <span>Role</span>
                      {renderSortIcon('role')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-center cursor-pointer select-none group" onClick={() => handleSort('activeJobs')}>
                    <div className="flex items-center justify-center gap-1.5">
                      <span>Active Jobs</span>
                      {renderSortIcon('activeJobs')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-center cursor-pointer select-none group" onClick={() => handleSort('delivered')}>
                    <div className="flex items-center justify-center gap-1.5">
                      <span>Delivered</span>
                      {renderSortIcon('delivered')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-left cursor-pointer select-none group" onClick={() => handleSort('is_active')}>
                    <div className="flex items-center gap-1.5">
                      <span>Status</span>
                      {renderSortIcon('is_active')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-left cursor-pointer select-none group" onClick={() => handleSort('created_at')}>
                    <div className="flex items-center gap-1.5">
                      <span>Joined</span>
                      {renderSortIcon('created_at')}
                    </div>
                  </th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>

                {/* Per-column filter inputs row */}
                <tr className="bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border-t border-b border-gray-200 dark:border-white/10">
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter executive…"
                      value={colFilters.executive}
                      onChange={e => setColFilters(f => ({ ...f, executive: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-hover)]/40 focus:border-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter contact…"
                      value={colFilters.contact}
                      onChange={e => setColFilters(f => ({ ...f, contact: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-hover)]/40 focus:border-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={colFilters.role}
                      onChange={e => setColFilters(f => ({ ...f, role: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-hover)]/40 focus:border-[var(--brand-primary)] outline-none"
                    >
                      <option value="">All</option>
                      <option value="pickup_executive">Pickup Executive</option>
                      <option value="driver">Driver</option>
                      <option value="operations">Operations</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter jobs…"
                      value={colFilters.activeJobs}
                      onChange={e => setColFilters(f => ({ ...f, activeJobs: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 text-center focus:border-[var(--brand-primary)] focus:ring-1 focus:ring-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter deliv…"
                      value={colFilters.delivered}
                      onChange={e => setColFilters(f => ({ ...f, delivered: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 text-center focus:border-[var(--brand-primary)] focus:ring-1 focus:ring-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-md text-xs font-semibold text-slate-800 dark:text-white focus:border-[var(--brand-primary)] focus:ring-1 focus:ring-[var(--brand-primary)] outline-none"
                    >
                      <option value="">All</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter date…"
                      value={colFilters.joined}
                      onChange={e => setColFilters(f => ({ ...f, joined: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-hover)]/40 focus:border-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    {activeFilterCount > 0 && (
                      <button
                        onClick={e => { e.stopPropagation(); clearAllFilters(); }}
                        className="px-2 py-1 text-xs text-[var(--brand-hover)] hover:bg-gray-100 dark:bg-gray-500/15 dark:hover:bg-white/5 rounded-lg font-bold transition-colors cursor-pointer"
                        title="Clear all filters"
                      >
                        Reset
                      </button>
                    )}
                  </td>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {groupedFiltered.map(([hubName, hubPes]) => (
                  <React.Fragment key={hubName}>
                    {/* Hub Group Header */}
                    <tr className="bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 border-t-2 border-slate-200 dark:border-white/10">
                      <td colSpan={8} className="px-5 py-2.5">
                        <div className="flex items-center gap-2">
                          <MapPin size={15} className="text-slate-400 dark:text-slate-500" />
                          <span className="font-bold text-slate-700 dark:text-slate-300 text-xs uppercase tracking-wider">{hubName}</span>
                          <span className="bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-[10px] font-black px-2 py-0.5 rounded-full">{hubPes.length}</span>
                        </div>
                      </td>
                    </tr>
                    
                    {/* Hub Executives */}
                    {hubPes.map(pe => {
                      const activeCount = peShipmentCount(pe.id);
                      const doneCount = peCompletedCount(pe.id);
                      return (
                        <tr key={pe.id}
                          className="hover:bg-[var(--brand-light)]/30 transition-colors cursor-pointer"
                          onClick={() => setSelectedPE(pe)}
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm flex-shrink-0 ${
                                pe.is_active ? 'bg-[var(--brand-primary)]' : 'bg-gray-300 dark:bg-white/10'
                              }`}>
                                {(pe.full_name || pe.email)[0].toUpperCase()}
                              </div>
                              <div>
                                <div className="font-semibold text-gray-900 dark:text-white">
                                  {pe.full_name || <span className="text-gray-400 dark:text-slate-500 italic">No name</span>}
                                </div>
                                <div className="text-xs text-gray-400 dark:text-slate-500">{pe.email}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-gray-600 dark:text-slate-400">
                            {pe.phone ? (
                              <a href={`tel:${pe.phone}`} onClick={e => e.stopPropagation()}
                                className="flex items-center gap-1.5 hover:text-[var(--brand-hover)] transition-colors">
                                <Phone size={12} className="text-gray-400 dark:text-slate-500" />
                                {pe.phone}
                              </a>
                            ) : (
                              <span className="text-gray-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <span className="bg-slate-100 dark:bg-slate-500/15 dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 px-2 py-1 rounded-md text-[11px] font-bold tracking-wide capitalize">
                              {pe.role.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-center">
                            {activeCount > 0 ? (
                              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[var(--brand-light)] text-[var(--brand-hover)] text-xs font-black">
                                {activeCount}
                              </span>
                            ) : (
                              <span className="text-gray-300 dark:text-slate-600 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-center">
                            {doneCount > 0 ? (
                              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-black">
                                {doneCount}
                              </span>
                            ) : (
                              <span className="text-gray-300 dark:text-slate-600 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            {pe.is_active ? (
                              <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold text-xs">
                                <CheckCircle2 size={14} /> Active
                              </span>
                            ) : (
                              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold text-xs">
                                <XCircle size={14} /> Inactive
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-gray-400 dark:text-slate-500 text-xs">
                            {new Date(pe.created_at).toLocaleDateString('en-IN', {
                              day: 'numeric', month: 'short', year: '2-digit'
                            })}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
                              <button
                                onClick={() => setSelectedPE(pe)}
                                title="View details"
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[var(--brand-primary)] hover:bg-[var(--brand-light)] rounded-md transition-colors cursor-pointer"
                              >
                                <Eye size={16} />
                              </button>
                              <button
                                onClick={() => { setEditPE(pe); }}
                                title="Edit"
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:bg-slate-500/15 dark:hover:bg-white/5 rounded-md transition-colors cursor-pointer"
                              >
                                <Edit2 size={16} />
                              </button>
                              <button
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/admin/users/${pe.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ is_active: !pe.is_active }),
                                    });
                                    load();
                                  } catch (err: unknown) {
                                    const msg = err instanceof Error ? err.message : 'Failed to update user status';
                                    if (pe.is_active && msg.toLowerCase().includes('reassignment or unassignment')) {
                                      setResolutionMode('unassign');
                                      setReassignToId('');
                                      setDeactivateTarget({ pe, message: msg });
                                    } else {
                                      setError(msg);
                                    }
                                  }
                                }}
                                title={pe.is_active ? 'Deactivate' : 'Activate'}
                                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                                  pe.is_active
                                    ? 'text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:bg-rose-500/15'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:bg-emerald-500/15'
                                }`}
                              >
                                {pe.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-gray-50 text-xs text-gray-400 dark:text-slate-500 flex items-center justify-between">
            <span>Showing {filtered.length} of {pes.length} field staff</span>
            {activeFilterCount > 0 && (
              <span className="text-gray-500 dark:text-slate-400 font-medium">({pes.length - filtered.length} filtered out)</span>
            )}
          </div>
        </div>
      )}

      {/* ── Modals ── */}
      {(showCreate || editPE) && (
        <PEModal
          pe={editPE}
          onClose={() => { setShowCreate(false); setEditPE(null); }}
          onSaved={handleSaved}
        />
      )}
      {deactivateTarget && (
        <PortalModal onClose={() => setDeactivateTarget(null)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Open Pickups Impact Check
                </h3>
                <p className="mt-1 text-xs text-gray-600 dark:text-slate-300">
                  {deactivateTarget.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeactivateTarget(null)}
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-white/10 p-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="resMode"
                  checked={resolutionMode === 'unassign'}
                  onChange={() => setResolutionMode('unassign')}
                />
                <span className="text-gray-800 dark:text-slate-200">
                  Unassign open pickups and return them to the hub queue
                </span>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-white/10 p-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="resMode"
                  checked={resolutionMode === 'reassign'}
                  onChange={() => setResolutionMode('reassign')}
                />
                <span className="text-gray-800 dark:text-slate-200">
                  Reassign open pickups to another active executive
                </span>
              </label>

              {resolutionMode === 'reassign' && (
                <select
                  value={reassignToId}
                  onChange={(e) => setReassignToId(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D131F] px-3 py-2 text-xs text-gray-900 dark:text-white"
                >
                  <option value="">Select active executive...</option>
                  {pes
                    .filter(
                      (p) =>
                        p.is_active &&
                        p.id !== deactivateTarget.pe.id &&
                        (p.role === 'pickup_executive' || p.role === 'driver'),
                    )
                    .map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.full_name || p.email} ({p.role})
                      </option>
                    ))}
                </select>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" size="sm" onClick={() => setDeactivateTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={resolvingDeactivate || (resolutionMode === 'reassign' && !reassignToId)}
                onClick={async () => {
                  setResolvingDeactivating(true);
                  try {
                    await apiFetch(`/api/admin/users/${deactivateTarget.pe.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        is_active: false,
                        deactivation_resolution: resolutionMode,
                        reassign_to_executive_id:
                          resolutionMode === 'reassign' && reassignToId ? Number(reassignToId) : undefined,
                      }),
                    });
                    setDeactivateTarget(null);
                    load();
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : 'Failed to deactivate executive');
                  } finally {
                    setResolvingDeactivating(false);
                  }
                }}
              >
                {resolvingDeactivate ? 'Applying...' : 'Confirm Deactivation'}
              </Button>
            </div>
          </div>
        </PortalModal>
      )}
      </div>
    </OperationsPageHeader>
  );
}
