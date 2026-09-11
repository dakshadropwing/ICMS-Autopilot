'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getApiBaseUrl } from '@/lib/api';
import { validateFullName, validateEmail, validatePhone, validatePassword } from '@/lib/validation';
import {
  Truck, User, UserCheck, Phone, Mail, Shield, Plus, RefreshCw, AlertCircle,
  CheckCircle2, XCircle, Package, Clock, Banknote, Eye, Edit2,
  ToggleLeft, ToggleRight, X, Save, ChevronRight, MapPin,
  TrendingUp, Activity, Users, Hash, ArrowUpDown, ArrowUp, ArrowDown, Filter
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PE {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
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
  total_price: number | null;
  currency: string;
  payment_mode?: string | null;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
  const base = getApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  booked: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  pickup_assigned: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  picked_up: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  received_hub: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  weight_verified: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  in_transit: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  out_for_delivery: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]',
  delivered: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
  ndr: 'bg-rose-100 text-rose-700',
};

function statusBadge(s: string) {
  const cls = STATUS_COLORS[s] || 'bg-gray-100 text-gray-600';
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
    password: '',
    is_active: pe?.is_active ?? true,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="font-bold text-gray-900 text-base">
            {pe ? 'Edit Pickup Executive' : 'Add Pickup Executive'}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-red-600 text-sm flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-gray-500 mb-1">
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
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                    : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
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
                <label className="block text-xs font-semibold text-gray-500 mb-1">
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
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                      : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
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
              <label className="block text-xs font-semibold text-gray-500 mb-1">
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
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                    : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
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
              <label className="block text-xs font-semibold text-gray-500 mb-1">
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
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                    : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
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

            {!pe && (
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-gray-500 mb-1">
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
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                      : 'border-gray-200 focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-[var(--brand-tint-border,#C6E6C9)]/20'
                  }`}
                />
                {fieldErrors.password ? (
                  <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle size={12} className="shrink-0" />
                    <span>{fieldErrors.password}</span>
                  </p>
                ) : (
                  <p className="text-gray-400 text-[11px] mt-1">Must be at least 8 characters with 1 uppercase letter and 1 number.</p>
                )}
              </div>
            )}

            {pe && (
              <div className="col-span-2 flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-gray-700">Account Status</div>
                  <div className="text-xs text-gray-400">{form.is_active ? 'Active — can log in' : 'Deactivated — blocked'}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
                  className={`transition-colors ${form.is_active ? 'text-green-600' : 'text-gray-400'}`}
                >
                  {form.is_active ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
                </button>
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 border border-gray-200 text-gray-600 hover:bg-gray-50 py-2.5 rounded-xl text-sm font-semibold transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="flex-1 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2">
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {pe ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </PortalModal>
  );
}

// ─── PE Detail Drawer ─────────────────────────────────────────────────────────

function PEDrawer({
  pe, shipments, onClose, onEdit, onRefresh,
}: {
  pe: PE;
  shipments: Shipment[];
  onClose: () => void;
  onEdit: () => void;
  onRefresh?: () => void;
}) {
  const [selectedShipmentToAssign, setSelectedShipmentToAssign] = useState<string>('');
  const [assigning, setAssigning] = useState(false);
  const [assignMsg, setAssignMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const unassigned = shipments.filter(s => !s.assigned_rider_id && ['booked', 'pending', 'confirmed'].includes(s.status));
  const myShipments = shipments.filter(s => s.assigned_rider_id === pe.id);
  const active = myShipments.filter(s => !['delivered', 'cancelled', 'return_to_origin'].includes(s.status));
  const completed = myShipments.filter(s => s.status === 'delivered');
  const cashPending = myShipments
    .filter(s => ['cash', 'cod'].includes((s.payment_mode || '').toLowerCase()) && s.status !== 'delivered')
    .reduce((acc, s) => acc + (s.total_price || 0), 0);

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
        }),
      });
      setAssignMsg({ type: 'success', text: `Shipment assigned to ${pe.full_name || pe.email}!` });
      setSelectedShipmentToAssign('');
      if (onRefresh) onRefresh();
    } catch (err: unknown) {
      setAssignMsg({ type: 'error', text: err instanceof Error ? err.message : 'Assignment failed' });
    } finally {
      setAssigning(false);
    }
  };

  return (
    <PortalModal onClose={onClose} backdropClassName="bg-black/30" className="flex justify-end p-0">
      <div className="relative w-full max-w-lg bg-white h-full overflow-y-auto shadow-2xl flex flex-col z-10">
        {/* Header */}
        <div className="px-6 py-5 border-b border-gray-100 flex items-start justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--brand-primary,#2C6E35)] flex items-center justify-center text-white font-black text-lg shadow-md">
              {(pe.full_name || pe.email)[0].toUpperCase()}
            </div>
            <div>
              <div className="font-bold text-gray-900 text-base">{pe.full_name || '—'}</div>
              <div className="text-xs text-gray-400 capitalize">{pe.role.replace(/_/g, ' ')}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onEdit}
              className="flex items-center gap-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">
              <Edit2 size={12} /> Edit
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Contact Info */}
        <div className="px-6 py-4 border-b border-gray-50">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <Mail size={14} className="text-gray-400 flex-shrink-0" />
              <span className="truncate">{pe.email}</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <Phone size={14} className="text-gray-400 flex-shrink-0" />
              <span>{pe.phone || '—'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <Shield size={14} className="text-gray-400 flex-shrink-0" />
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                pe.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
              }`}>
                {pe.is_active ? 'Active' : 'Deactivated'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <Clock size={14} className="text-gray-400 flex-shrink-0" />
              <span>Joined {new Date(pe.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="px-6 py-4 border-b border-gray-50 grid grid-cols-3 gap-3">
          {[
            { label: 'Active Jobs', value: active.length, color: 'text-[var(--brand-dark,#1A4A22)]', bg: 'bg-[var(--brand-light,#EAF5EB)]' },
            { label: 'Delivered', value: completed.length, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Cash Pending', value: `₹${cashPending.toFixed(0)}`, color: 'text-[var(--brand-dark,#1A4A22)]', bg: 'bg-[var(--brand-light,#EAF5EB)]' },
          ].map(({ label, value, color, bg }) => (
            <div key={label} className={`${bg} rounded-xl p-3 text-center`}>
              <div className={`text-xl font-black ${color}`}>{value}</div>
              <div className="text-[10px] text-gray-500 font-semibold mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {/* Quick Assign Shipment to this Executive */}
        <div className="px-6 py-4 border-b border-gray-100 bg-[var(--brand-light,#EAF5EB)]/50">
          <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <UserCheck size={14} className="text-[var(--brand-dark,#1A4A22)]" /> Assign Pending Shipment
          </h4>
          {assignMsg && (
            <div className={`p-2 rounded-lg text-xs font-semibold mb-2 ${
              assignMsg.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
            }`}>
              {assignMsg.text}
            </div>
          )}
          {unassigned.length === 0 ? (
            <p className="text-xs text-gray-500 italic">No unassigned shipments available to dispatch.</p>
          ) : (
            <form onSubmit={handleAssignShipment} className="flex gap-2">
              <select
                value={selectedShipmentToAssign}
                onChange={e => setSelectedShipmentToAssign(e.target.value)}
                className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20"
                required
              >
                <option value="">Select unassigned shipment ({unassigned.length} available)…</option>
                {unassigned.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.booking_number} — {s.sender_city || s.sender_name} ➔ {s.receiver_country}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={assigning || !selectedShipmentToAssign}
                className="bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] text-white px-3.5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shrink-0"
              >
                {assigning ? 'Assigning…' : 'Assign'}
              </button>
            </form>
          )}
        </div>

        {/* Shipments */}
        <div className="px-6 py-4 flex-1">
          <h4 className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-3">
            Assigned Shipments ({myShipments.length})
          </h4>
          {myShipments.length === 0 ? (
            <div className="text-center py-12">
              <Package size={32} className="mx-auto text-gray-200 mb-2" />
              <p className="text-sm text-gray-400">No shipments assigned yet</p>
            </div>
          ) : (
            <div className="space-y-2">
              {myShipments.map(s => (
                <div key={s.id} className="bg-gray-50 rounded-xl p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-gray-700 font-mono">{s.booking_number}</div>
                      <div className="text-xs text-gray-500 mt-0.5 truncate">
                        {s.sender_city || s.sender_name} → {s.receiver_city || s.receiver_country}
                      </div>
                    </div>
                    <div className="flex-shrink-0">
                      {statusBadge(s.status)}
                    </div>
                  </div>
                  {s.pickup_date && (
                    <div className="flex items-center gap-1 mt-1.5 text-[10px] text-gray-400">
                      <Clock size={10} />
                      <span>Pickup: {new Date(s.pickup_date).toLocaleDateString('en-IN')}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalModal>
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
      s.assigned_rider_id === peId && !['delivered', 'cancelled'].includes(s.status)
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
    s.assigned_rider_id && !['delivered', 'cancelled', 'return_to_origin'].includes(s.status)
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
      return <ArrowUpDown size={11} className="text-gray-400 opacity-60 group-hover:opacity-100" />;
    }
    return sortConfig.dir === 'asc'
      ? <ArrowUp size={11} className="text-[var(--brand-dark,#1A4A22)] font-bold" />
      : <ArrowDown size={11} className="text-[var(--brand-dark,#1A4A22)] font-bold" />;
  };

  const handleSaved = useCallback(() => {
    setShowCreate(false);
    setEditPE(null);
    load();
  }, [load]);

  if (user && !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-500 font-semibold">
        Access restricted to operations and admin roles.
      </div>
    );
  }

  return (
    <div>
      <PageIntro
        icon={Truck}
        title="Pickup Executives"
        description="Manage field pickup staff, monitor their live workload, and see how each one is performing."
        stat={`${pes.length} executives`}
      />
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between mb-6 gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Truck size={20} className="text-[var(--brand-dark,#1A4A22)]" />
            Pickup Executives
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Monitor field staff, assignments, and live pickup activity
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load}
            className="flex items-center gap-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] text-white px-3 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer">
            <Plus size={14} />
            <span>Add Executive</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center gap-2 mb-4">
          <AlertCircle size={16} />{error}
        </div>
      )}

      {/* ── Stats cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[
          {
            label: 'Total Field Staff', value: pes.length,
            icon: <Users size={20} />, color: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]', ring: 'border-[var(--brand-tint-border,#C6E6C9)]',
          },
          {
            label: 'Active', value: totalActive,
            icon: <CheckCircle2 size={20} />, color: 'bg-green-50 text-green-600', ring: 'border-green-100',
          },
          {
            label: 'Pending Pickups', value: pendingPickups,
            icon: <Clock size={20} />, color: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]', ring: 'border-[var(--brand-tint-border,#C6E6C9)]',
          },
          {
            label: 'Active Jobs', value: activeJobs,
            icon: <Activity size={20} />, color: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]', ring: 'border-[var(--brand-tint-border,#C6E6C9)]',
          },
        ].map(({ label, value, icon, color, ring }) => (
          <div key={label} className={`bg-white rounded-2xl border ${ring} shadow-sm p-4 flex items-center gap-3`}>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>{icon}</div>
            <div>
              <div className="text-2xl font-black text-gray-900">{value}</div>
              <div className="text-xs text-gray-500 font-medium">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Top Filters Bar ── */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input
          type="search" placeholder="Search by name, email, phone…"
          value={search} onChange={e => setSearch(e.target.value)}
          className="border border-gray-200 rounded-xl pl-3 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 w-64 bg-white"
        />
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}
          className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none bg-white">
          <option value="">All roles</option>
          <option value="pickup_executive">Pickup Executive</option>
          <option value="driver">Driver</option>
          <option value="operations">Operations</option>
        </select>
        {(['all', 'active', 'inactive'] as const).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-2 rounded-xl text-sm font-semibold capitalize transition-colors cursor-pointer ${
              statusFilter === s
                ? 'bg-[var(--brand-primary,#2C6E35)] text-white'
                : 'border border-gray-200 text-gray-600 hover:bg-gray-50 bg-white'
            }`}>
            {s}
          </button>
        ))}
        {activeFilterCount > 0 && (
          <button
            onClick={clearAllFilters}
            className="ml-auto text-xs font-bold text-red-600 hover:text-red-800 flex items-center gap-1 cursor-pointer px-2 py-1"
          >
            <X size={13} /> Clear all filters ({activeFilterCount})
          </button>
        )}
      </div>

      {/* ── Active Filter Chips ── */}
      {activeFilterCount > 0 && (
        <div className="px-4 py-2.5 bg-gray-50/80 border border-gray-100 rounded-xl mb-4 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-gray-500 flex items-center gap-1">
              <Filter size={12} /> Active Filters:
            </span>
            {search && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Search: "{search}"
                <button onClick={() => setSearch('')} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {roleFilter && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Role: {roleFilter.replace(/_/g, ' ')}
                <button onClick={() => setRoleFilter('')} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700 capitalize">
                Status: {statusFilter}
                <button onClick={() => setStatusFilter('all')} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.executive && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Executive: "{colFilters.executive}"
                <button onClick={() => setColFilters(f => ({ ...f, executive: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.contact && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Contact: "{colFilters.contact}"
                <button onClick={() => setColFilters(f => ({ ...f, contact: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.role && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Role Col: "{colFilters.role}"
                <button onClick={() => setColFilters(f => ({ ...f, role: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.activeJobs && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Active Jobs: "{colFilters.activeJobs}"
                <button onClick={() => setColFilters(f => ({ ...f, activeJobs: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.delivered && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Delivered: "{colFilters.delivered}"
                <button onClick={() => setColFilters(f => ({ ...f, delivered: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.status && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Status Col: "{colFilters.status}"
                <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
            {colFilters.joined && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Joined: "{colFilters.joined}"
                <button onClick={() => setColFilters(f => ({ ...f, joined: '' }))} className="text-gray-400 hover:text-red-500"><X size={11} /></button>
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Table ── */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <RefreshCw size={28} className="text-[var(--brand-dark,#1A4A22)] animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm text-center py-16">
          <Truck size={36} className="mx-auto text-gray-200 mb-3" />
          <p className="text-gray-400 text-sm">No matching pickup executives found</p>
          <button onClick={clearAllFilters}
            className="mt-3 text-[var(--brand-dark,#1A4A22)] text-xs font-bold hover:underline cursor-pointer">
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-[2rem] border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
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
                <tr className="bg-gray-50/90 border-t border-b border-gray-200">
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter executive…"
                      value={colFilters.executive}
                      onChange={e => setColFilters(f => ({ ...f, executive: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter contact…"
                      value={colFilters.contact}
                      onChange={e => setColFilters(f => ({ ...f, contact: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={colFilters.role}
                      onChange={e => setColFilters(f => ({ ...f, role: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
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
                      className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal text-center focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      placeholder="Filter deliv…"
                      value={colFilters.delivered}
                      onChange={e => setColFilters(f => ({ ...f, delivered: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal text-center focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      onClick={e => e.stopPropagation()}
                      className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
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
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-normal focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/40 focus:border-[var(--brand-primary,#2C6E35)] outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    {activeFilterCount > 0 && (
                      <button
                        onClick={e => { e.stopPropagation(); clearAllFilters(); }}
                        className="px-2 py-1 text-xs text-[var(--brand-dark,#1A4A22)] hover:bg-gray-100 rounded-lg font-bold transition-colors cursor-pointer"
                        title="Clear all filters"
                      >
                        Reset
                      </button>
                    )}
                  </td>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map(pe => {
                  const activeCount = peShipmentCount(pe.id);
                  const doneCount = peCompletedCount(pe.id);
                  return (
                    <tr key={pe.id}
                      className="hover:bg-[var(--brand-light,#EAF5EB)]/30 transition-colors cursor-pointer"
                      onClick={() => setSelectedPE(pe)}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm flex-shrink-0 ${
                            pe.is_active ? 'bg-[var(--brand-primary,#2C6E35)]' : 'bg-gray-300'
                          }`}>
                            {(pe.full_name || pe.email)[0].toUpperCase()}
                          </div>
                          <div>
                            <div className="font-semibold text-gray-900">
                              {pe.full_name || <span className="text-gray-400 italic">No name</span>}
                            </div>
                            <div className="text-xs text-gray-400">{pe.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-gray-600">
                        {pe.phone ? (
                          <a href={`tel:${pe.phone}`} onClick={e => e.stopPropagation()}
                            className="flex items-center gap-1.5 hover:text-[var(--brand-dark,#1A4A22)] transition-colors">
                            <Phone size={12} className="text-gray-400" />
                            {pe.phone}
                          </a>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] px-2.5 py-1 rounded-lg text-xs font-bold capitalize">
                          {pe.role.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        {activeCount > 0 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] text-xs font-black">
                            {activeCount}
                          </span>
                        ) : (
                          <span className="text-gray-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        {doneCount > 0 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-green-100 text-green-700 text-xs font-black">
                            {doneCount}
                          </span>
                        ) : (
                          <span className="text-gray-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        {pe.is_active ? (
                          <span className="flex items-center gap-1.5 text-green-600 font-semibold text-xs">
                            <CheckCircle2 size={14} /> Active
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5 text-gray-400 font-semibold text-xs">
                            <XCircle size={14} /> Inactive
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-gray-400 text-xs">
                        {new Date(pe.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric', month: 'short', year: '2-digit'
                        })}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => setSelectedPE(pe)}
                            title="View details"
                            className="p-1.5 text-gray-400 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-[var(--brand-light,#EAF5EB)] rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            onClick={() => { setEditPE(pe); }}
                            title="Edit"
                            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit2 size={14} />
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
                                setError(err instanceof Error ? err.message : 'Failed to update user status');
                              }
                            }}
                            title={pe.is_active ? 'Deactivate' : 'Activate'}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              pe.is_active
                                ? 'text-gray-400 hover:text-red-600 hover:bg-red-50'
                                : 'text-gray-400 hover:text-green-600 hover:bg-green-50'
                            }`}
                          >
                            {pe.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-gray-50 text-xs text-gray-400 flex items-center justify-between">
            <span>Showing {filtered.length} of {pes.length} field staff</span>
            {activeFilterCount > 0 && (
              <span className="text-gray-500 font-medium">({pes.length - filtered.length} filtered out)</span>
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

      {selectedPE && (
        <PEDrawer
          pe={selectedPE}
          shipments={allShipments}
          onClose={() => setSelectedPE(null)}
          onEdit={() => { setEditPE(selectedPE); setSelectedPE(null); }}
          onRefresh={load}
        />
      )}
    </div>
  );
}
