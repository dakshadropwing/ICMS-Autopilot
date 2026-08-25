'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  Users,
  UserCog,
  Truck,
  BarChart3,
  ChevronDown,
  X,
  Save,
  Plus,
  RefreshCw,
  TrendingUp,
  CheckCircle,
  Clock,
  AlertCircle,
  DollarSign,
  Menu,
  Globe,
  Shield,
  UserCheck,
  Ban,
  MapPin,
  ArrowRight,
  FileText,
  LogOut,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AdminStats {
  total_shipments: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  total_revenue: number;
}

interface ReportsOverview {
  total_revenue: number;
  monthly_revenue: number;
  total_shipments: number;
  monthly_shipments: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  cancelled_count: number;
  top_countries: { country: string; count: number }[];
  revenue_by_status: { status: string; revenue: number }[];
}

interface ReportsShipments {
  by_country: { country: string; count: number; revenue: number }[];
  by_courier: { courier: string; count: number; revenue: number }[];
  by_status: { status: string; count: number }[];
  period: string;
}

interface AdminShipment {
  id: number;
  booking_number: string;
  user_email?: string | null;
  customer_id: number;
  sender_name: string;
  sender_city: string | null;
  sender_state: string | null;
  receiver_name: string;
  receiver_city: string | null;
  receiver_country: string;
  actual_weight: number;
  chargeable_weight: number | null;
  courier_name: string | null;
  service_name: string | null;
  total_price: number | null;
  currency: string;
  status: string;
  awb_number: string | null;
  pickup_date: string | null;
  created_at: string;
  tracking_events: TrackingEvent[];
}

interface TrackingEvent {
  id: number;
  status: string;
  location: string | null;
  description: string | null;
  timestamp: string;
}

interface AdminUser {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const STATUSES = [
  'booked',
  'confirmed',
  'assigned',
  'picked_up',
  'dispatched',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'returned',
  'cancelled',
];

const STATUS_COLORS: Record<string, string> = {
  booked: 'bg-blue-100 text-blue-700 border-blue-200',
  confirmed: 'bg-teal-100 text-teal-700 border-teal-200',
  assigned: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  picked_up: 'bg-orange-100 text-orange-700 border-orange-200',
  dispatched: 'bg-purple-100 text-purple-700 border-purple-200',
  in_transit: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  out_for_delivery: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  delivered: 'bg-green-100 text-green-700 border-green-200',
  returned: 'bg-red-100 text-red-700 border-red-200',
  cancelled: 'bg-gray-100 text-gray-600 border-gray-200',
};

const ROLE_COLORS: Record<string, string> = {
  superadmin: 'bg-purple-100 text-purple-700 border-purple-200',
  operations: 'bg-blue-100 text-blue-700 border-blue-200',
  finance: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  crm: 'bg-orange-100 text-orange-700 border-orange-200',
  pickup_executive: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  driver: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  vendor: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  customer: 'bg-gray-100 text-gray-600 border-gray-200',
};

const STAFF_ROLES = ['superadmin', 'operations', 'finance', 'crm', 'pickup_executive', 'driver', 'vendor'];

// Sections accessible by role
const ROLE_SECTIONS: Record<string, string[]> = {
  superadmin: ['dashboard', 'shipments', 'staff', 'pickup', 'reports', 'customers'],
  operations: ['dashboard', 'shipments', 'pickup'],
  finance: ['dashboard', 'reports'],
  crm: ['dashboard', 'customers'],
};

// ─── API helpers ──────────────────────────────────────────────────────────────

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('icms_token');
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || JSON.stringify(err);
    } catch {}
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({
  icon,
  label,
  value,
  sub,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  color: string;
}) {
  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-[0_4px_20px_rgb(0,0,0,0.03)] p-6 flex items-start space-x-4 hover:shadow-[0_8px_30px_rgb(0,0,0,0.06)] hover:-translate-y-1 transition-all duration-300">
      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 bg-gradient-to-br ${color} shadow-inner`}>
        {icon}
      </div>
      <div className="min-w-0 pt-1">
        <div className="text-3xl font-bold text-[#171A17] tracking-tight truncate">{value}</div>
        <div className="text-[11px] uppercase tracking-widest text-gray-500 font-bold mt-1">{label}</div>
        {sub && <div className="text-xs text-[#2C6E35] font-semibold mt-1">{sub}</div>}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_COLORS[status] ?? 'bg-gray-100 text-gray-600 border-gray-200';
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] uppercase tracking-widest font-bold border ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

function RoleBadge({ role }: { role: string }) {
  const cls = ROLE_COLORS[role] ?? 'bg-gray-100 text-gray-600 border-gray-200';
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] uppercase tracking-widest font-bold border ${cls}`}>
      {role.replace(/_/g, ' ')}
    </span>
  );
}

function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 w-full ${wide ? 'max-w-2xl' : 'max-w-md'} p-8 max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
          <h3 className="text-xl font-bold text-[#171A17] tracking-tight">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── Add Tracking Modal ───────────────────────────────────────────────────────

function AddTrackingModal({
  shipmentId,
  bookingNumber,
  onClose,
  onDone,
}: {
  shipmentId: number;
  bookingNumber: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [form, setForm] = useState({ status: '', location: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.status.trim()) { setError('Status is required'); return; }
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/api/shipments/${shipmentId}/tracking`, {
        method: 'POST',
        body: JSON.stringify({ status: form.status, location: form.location || null, description: form.description || null }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to add tracking event');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Add Tracking — ${bookingNumber}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Status *</label>
          <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]">
            <option value="">Select status…</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
          <input type="text" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
            placeholder="e.g. Mumbai Hub"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <textarea rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Optional notes…"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35] resize-none" />
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
            <span>{saving ? 'Saving…' : 'Add Event'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Set AWB Modal ────────────────────────────────────────────────────────────

function SetAWBModal({
  shipmentId, bookingNumber, currentAWB, currentCourier, onClose, onDone,
}: {
  shipmentId: number; bookingNumber: string; currentAWB: string | null; currentCourier: string | null;
  onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({ awb_number: currentAWB ?? '', courier_name: currentCourier ?? '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.awb_number.trim()) { setError('AWB number is required'); return; }
    setSaving(true); setError('');
    try {
      await apiFetch(`/api/shipments/${shipmentId}/awb`, {
        method: 'PATCH',
        body: JSON.stringify({ awb_number: form.awb_number, courier_name: form.courier_name || null }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to set AWB');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Set AWB — ${bookingNumber}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">AWB Number *</label>
          <input type="text" value={form.awb_number} onChange={(e) => setForm((f) => ({ ...f, awb_number: e.target.value }))}
            placeholder="e.g. 1234567890"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Courier Name</label>
          <input type="text" value={form.courier_name} onChange={(e) => setForm((f) => ({ ...f, courier_name: e.target.value }))}
            placeholder="e.g. DHL, FedEx"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving…' : 'Save AWB'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Assign Pickup Modal ──────────────────────────────────────────────────────

function AssignPickupModal({
  shipment, onClose, onDone,
}: {
  shipment: AdminShipment; onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({ executive_name: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.executive_name.trim()) { setError('Executive name is required'); return; }
    setSaving(true); setError('');
    try {
      await apiFetch(`/api/admin/shipments/${shipment.id}/assign-pickup`, {
        method: 'PATCH',
        body: JSON.stringify({ executive_name: form.executive_name, notes: form.notes || null }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to assign pickup');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Assign Pickup — ${shipment.booking_number}`} onClose={onClose}>
      <div className="bg-gray-50 rounded-lg p-3 mb-4 text-sm text-gray-600">
        <div className="flex items-center space-x-1.5 mb-1">
          <MapPin size={13} className="text-gray-400" />
          <span className="font-medium">{shipment.sender_name}</span>
        </div>
        <div className="text-xs text-gray-400">{shipment.sender_city ?? 'Unknown city'} → {shipment.receiver_country}</div>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Pickup Executive Name *</label>
          <input type="text" value={form.executive_name} onChange={(e) => setForm((f) => ({ ...f, executive_name: e.target.value }))}
            placeholder="e.g. Rajesh Kumar"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
          <textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Optional pickup instructions…"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35] resize-none" />
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <UserCheck size={14} />}
            <span>{saving ? 'Assigning…' : 'Assign Pickup'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Create Staff Modal ───────────────────────────────────────────────────────

function CreateStaffModal({
  onClose, onDone,
}: {
  onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({ email: '', password: '', full_name: '', phone: '', role: 'operations' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.email.trim() || !form.password.trim()) { setError('Email and password are required'); return; }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return; }
    setSaving(true); setError('');
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ email: form.email, password: form.password, full_name: form.full_name || null, phone: form.phone || null, role: form.role }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create staff');
    } finally { setSaving(false); }
  };

  return (
    <Modal title="Add Staff Member" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
          <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            placeholder="staff@uniex.in"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Password *</label>
          <input type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            placeholder="Min 6 characters"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input type="text" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              placeholder="Full name"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input type="text" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+91 98765 43210"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Role *</label>
          <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]">
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
          </select>
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
            <span>{saving ? 'Creating…' : 'Create Staff'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Edit Staff Modal ─────────────────────────────────────────────────────────

function EditStaffModal({
  user, onClose, onDone,
}: {
  user: AdminUser; onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({ full_name: user.full_name ?? '', phone: user.phone ?? '', role: user.role, is_active: user.is_active });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ full_name: form.full_name || null, phone: form.phone || null, role: form.role, is_active: form.is_active }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update user');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Edit — ${user.email}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input type="text" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input type="text" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
          <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]">
            {[...STAFF_ROLES, 'customer'].map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
          </select>
        </div>
        <div className="flex items-center space-x-3">
          <input type="checkbox" id="is_active" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            className="w-4 h-4 text-[#2C6E35] border-gray-300 rounded focus:ring-[#2C6E35]" />
          <label htmlFor="is_active" className="text-sm font-medium text-gray-700">Account Active</label>
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving…' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Shipment Row ─────────────────────────────────────────────────────────────

function ShipmentRow({ shipment, onRefresh }: { shipment: AdminShipment; onRefresh: () => void }) {
  const [selectedStatus, setSelectedStatus] = useState(shipment.status);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [showTracking, setShowTracking] = useState(false);
  const [showAWB, setShowAWB] = useState(false);

  const handleStatusSave = async () => {
    if (selectedStatus === shipment.status) return;
    setSavingStatus(true); setStatusError('');
    try {
      await apiFetch(`/api/shipments/${shipment.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: selectedStatus }) });
      onRefresh();
    } catch (e: unknown) {
      setStatusError(e instanceof Error ? e.message : 'Failed');
      setSelectedStatus(shipment.status);
    } finally { setSavingStatus(false); }
  };

  return (
    <>
      <tr className="hover:bg-[#2C6E35]/5 transition-colors even:bg-gray-50/50">
        <td className="px-4 py-3 whitespace-nowrap">
          <span className="font-mono text-xs font-semibold text-[#2C6E35]">{shipment.booking_number}</span>
        </td>
        <td className="px-4 py-3 text-xs text-gray-600 max-w-[140px] truncate">{shipment.user_email ?? `#${shipment.customer_id}`}</td>
        <td className="px-4 py-3 text-xs text-gray-700 whitespace-nowrap">{shipment.sender_city ?? '—'} → {shipment.receiver_country}</td>
        <td className="px-4 py-3 text-xs text-gray-700">{shipment.courier_name ?? '—'}</td>
        <td className="px-4 py-3 text-xs text-gray-700">{shipment.actual_weight} kg</td>
        <td className="px-4 py-3 text-xs font-mono text-gray-600">{shipment.awb_number ?? <span className="text-gray-300 italic">none</span>}</td>
        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{new Date(shipment.created_at).toLocaleDateString('en-IN')}</td>
        <td className="px-4 py-3 text-xs font-semibold text-gray-900">
          {shipment.total_price != null ? `₹${shipment.total_price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '—'}
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center space-x-1.5">
            <div className="relative">
              <select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}
                className="text-xs border border-gray-200 rounded-lg pl-2 pr-7 py-1.5 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30">
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
            {selectedStatus !== shipment.status && (
              <button onClick={handleStatusSave} disabled={savingStatus}
                className="bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 flex items-center space-x-1">
                {savingStatus ? <RefreshCw size={10} className="animate-spin" /> : <Save size={10} />}
                <span>Save</span>
              </button>
            )}
          </div>
          {statusError && <p className="text-red-500 text-xs mt-1">{statusError}</p>}
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center space-x-1.5">
            <button onClick={() => setShowTracking(true)}
              className="flex items-center space-x-1 text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-1.5 rounded-lg transition-colors font-medium">
              <Plus size={11} /><span>Track</span>
            </button>
            <button onClick={() => setShowAWB(true)}
              className="flex items-center space-x-1 text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-1.5 rounded-lg transition-colors font-medium">
              <TrendingUp size={11} /><span>AWB</span>
            </button>
          </div>
        </td>
      </tr>
      {showTracking && <AddTrackingModal shipmentId={shipment.id} bookingNumber={shipment.booking_number} onClose={() => setShowTracking(false)} onDone={onRefresh} />}
      {showAWB && <SetAWBModal shipmentId={shipment.id} bookingNumber={shipment.booking_number} currentAWB={shipment.awb_number} currentCourier={shipment.courier_name} onClose={() => setShowAWB(false)} onDone={onRefresh} />}
    </>
  );
}

// ─── Dashboard Section ────────────────────────────────────────────────────────

function DashboardSection({ userRole }: { userRole: string }) {
  const [overview, setOverview] = useState<ReportsOverview | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    // Try reports/overview first (superadmin or finance), fallback to stats
    apiFetch<ReportsOverview>('/api/admin/reports/overview')
      .then(setOverview)
      .catch(() => {
        // fallback to legacy stats (works for operations too)
        apiFetch<AdminStats>('/api/admin/stats')
          .then(setStats)
          .catch((e) => setError(e.message));
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="flex items-center justify-center h-48">
      <RefreshCw size={24} className="text-[#2C6E35] animate-spin" />
    </div>
  );

  if (error) return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-red-600 flex items-center space-x-2">
      <AlertCircle size={18} /><span>{error}</span>
    </div>
  );

  // Use overview if available, else fall back to legacy stats
  const total = overview?.total_shipments ?? stats?.total_shipments ?? 0;
  const pending = overview?.pending_count ?? stats?.pending_count ?? 0;
  const inTransit = overview?.in_transit_count ?? stats?.in_transit_count ?? 0;
  const delivered = overview?.delivered_count ?? stats?.delivered_count ?? 0;
  const totalRevenue = overview?.total_revenue ?? stats?.total_revenue ?? 0;
  const monthlyRevenue = overview?.monthly_revenue;
  const monthlyShipments = overview?.monthly_shipments;

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <StatCard icon={<Package size={22} className="text-blue-600" />} label="Total Shipments" value={total}
          sub={monthlyShipments !== undefined ? `+${monthlyShipments} this month` : undefined} color="bg-blue-50" />
        <StatCard icon={<Clock size={22} className="text-yellow-600" />} label="Pending" value={pending} color="bg-yellow-50" />
        <StatCard icon={<Truck size={22} className="text-indigo-600" />} label="In Transit" value={inTransit} color="bg-indigo-50" />
        <StatCard icon={<CheckCircle size={22} className="text-green-600" />} label="Delivered" value={delivered} color="bg-green-50" />
        <StatCard icon={<DollarSign size={22} className="text-[#2C6E35]" />} label="Total Revenue"
          value={`₹${totalRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          sub={monthlyRevenue !== undefined ? `₹${monthlyRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })} this month` : undefined}
          color="bg-emerald-50" />
      </div>

      {/* Top countries + revenue by status (if overview available) */}
      {overview && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 className="text-sm font-bold text-gray-700 mb-4 flex items-center space-x-2">
              <Globe size={16} className="text-[#2C6E35]" /><span>Top Destination Countries</span>
            </h3>
            <div className="space-y-3">
              {overview.top_countries.length === 0 ? (
                <p className="text-gray-400 text-sm">No data yet</p>
              ) : (
                overview.top_countries.map((c, i) => {
                  const maxCount = overview.top_countries[0]?.count || 1;
                  const pct = Math.round((c.count / maxCount) * 100);
                  return (
                    <div key={c.country}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-gray-700">{c.country}</span>
                        <span className="text-gray-500">{c.count} shipments</span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-2">
                        <div className="h-2 rounded-full bg-[#2C6E35]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 className="text-sm font-bold text-gray-700 mb-4 flex items-center space-x-2">
              <BarChart3 size={16} className="text-[#2C6E35]" /><span>Shipment Status Breakdown</span>
            </h3>
            <div className="space-y-2">
              {[
                { label: 'Pending', value: pending, color: 'bg-yellow-400' },
                { label: 'In Transit', value: inTransit, color: 'bg-indigo-400' },
                { label: 'Delivered', value: delivered, color: 'bg-green-500' },
                { label: 'Cancelled', value: overview.cancelled_count, color: 'bg-red-400' },
              ].map((item) => (
                <div key={item.label} className="flex items-center space-x-3">
                  <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${item.color}`} />
                  <span className="text-sm text-gray-600 flex-1">{item.label}</span>
                  <span className="text-sm font-semibold text-gray-900">{item.value}</span>
                  <span className="text-xs text-gray-400 w-10 text-right">
                    {total > 0 ? `${Math.round((item.value / total) * 100)}%` : '0%'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Shipments Section ────────────────────────────────────────────────────────

function ShipmentsSection({ userRole }: { userRole: string }) {
  const [shipments, setShipments] = useState<AdminShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');

  const endpoint = userRole === 'superadmin' ? '/api/admin/shipments' : '/api/operations/shipments';

  const load = useCallback(() => {
    setLoading(true); setError('');
    const url = statusFilter ? `${endpoint}?status=${statusFilter}` : endpoint;
    apiFetch<AdminShipment[]>(url)
      .then(setShipments)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [endpoint, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const filtered = searchQ
    ? shipments.filter((s) =>
        s.booking_number.toLowerCase().includes(searchQ.toLowerCase()) ||
        (s.user_email ?? '').toLowerCase().includes(searchQ.toLowerCase()) ||
        (s.receiver_country ?? '').toLowerCase().includes(searchQ.toLowerCase())
      )
    : shipments;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-end mb-5 gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input type="text" value={searchQ} onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search booking, email…"
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 w-48" />
          <div className="relative">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg pl-3 pr-8 py-2 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30">
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <button onClick={load} className="flex items-center space-x-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /><span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center space-x-2 mb-4">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48"><RefreshCw size={24} className="text-[#2C6E35] animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400">
            <Package size={36} className="mb-3 text-gray-300" />
            <p className="font-medium">No shipments found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em] border-b border-[#171A17]">
                  <th className="px-4 py-3 text-left font-semibold">Booking #</th>
                  <th className="px-4 py-3 text-left font-semibold">Customer</th>
                  <th className="px-4 py-3 text-left font-semibold">Route</th>
                  <th className="px-4 py-3 text-left font-semibold">Courier</th>
                  <th className="px-4 py-3 text-left font-semibold">Weight</th>
                  <th className="px-4 py-3 text-left font-semibold">AWB</th>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-left font-semibold">Total</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-left font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map((s) => <ShipmentRow key={s.id} shipment={s} onRefresh={load} />)}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!loading && filtered.length > 0 && (
        <p className="text-xs text-gray-400 mt-2 text-right">
          Showing {filtered.length} of {shipments.length} shipments
        </p>
      )}
    </div>
  );
}

// ─── Pickup Management Section ────────────────────────────────────────────────

function PickupSection() {
  const [shipments, setShipments] = useState<AdminShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState<AdminShipment | null>(null);

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminShipment[]>('/api/admin/shipments/pending-pickups')
      .then(setShipments)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Pickup Management</h2>
          <p className="text-sm text-gray-500 mt-0.5">Shipments awaiting pickup assignment</p>
        </div>
        <button onClick={load} className="flex items-center space-x-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /><span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center space-x-2 mb-4">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48"><RefreshCw size={24} className="text-[#2C6E35] animate-spin" /></div>
      ) : shipments.length === 0 ? (
        <div className="bg-green-50 border border-green-100 rounded-xl p-10 text-center">
          <CheckCircle size={36} className="text-green-400 mx-auto mb-3" />
          <h3 className="font-semibold text-gray-700">All caught up!</h3>
          <p className="text-sm text-gray-500 mt-1">No pending pickups at the moment.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shipments.map((s) => (
            <div key={s.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 hover:border-[#2C6E35]/30 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <span className="font-mono text-xs font-semibold text-[#2C6E35] bg-[#2C6E35]/5 px-2 py-1 rounded">
                  {s.booking_number}
                </span>
                <StatusBadge status={s.status} />
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex items-center space-x-2 text-gray-600">
                  <Users size={13} className="text-gray-400 flex-shrink-0" />
                  <span className="truncate">{s.sender_name}</span>
                </div>
                <div className="flex items-center space-x-2 text-gray-600">
                  <MapPin size={13} className="text-gray-400 flex-shrink-0" />
                  <span>{s.sender_city ?? 'Unknown'}</span>
                  <ArrowRight size={12} className="text-gray-300" />
                  <span className="font-medium text-gray-700">{s.receiver_country}</span>
                </div>
                {s.user_email && (
                  <div className="text-xs text-gray-400 truncate">{s.user_email}</div>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-gray-50 flex items-center justify-between">
                <div className="text-xs text-gray-400">
                  {new Date(s.created_at).toLocaleDateString('en-IN')}
                </div>
                <button onClick={() => setAssigning(s)}
                  className="flex items-center space-x-1.5 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">
                  <UserCheck size={13} /><span>Assign Pickup</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {assigning && (
        <AssignPickupModal shipment={assigning} onClose={() => setAssigning(null)} onDone={load} />
      )}
    </div>
  );
}

// ─── Reports Section ──────────────────────────────────────────────────────────

function ReportsSection() {
  const [period, setPeriod] = useState('30d');
  const [overview, setOverview] = useState<ReportsOverview | null>(null);
  const [shipmentReport, setShipmentReport] = useState<ReportsShipments | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true); setError('');
    Promise.all([
      apiFetch<ReportsOverview>('/api/admin/reports/overview'),
      apiFetch<ReportsShipments>(`/api/admin/reports/shipments?period=${period}`),
    ])
      .then(([ov, sr]) => { setOverview(ov); setShipmentReport(sr); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period]);

  useEffect(() => { load(); }, [load]);

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-end mb-5 gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <select value={period} onChange={(e) => setPeriod(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg pl-3 pr-8 py-2 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30">
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="all">All time</option>
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <button onClick={load} className="flex items-center space-x-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /><span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center space-x-2 mb-4">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48"><RefreshCw size={24} className="text-[#2C6E35] animate-spin" /></div>
      ) : (
        <div className="space-y-5">
          {/* Revenue KPIs */}
          {overview && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <div className="text-xs text-gray-500 mb-1">Total Revenue</div>
                <div className="text-2xl font-bold text-gray-900">{fmtCurr(overview.total_revenue)}</div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <div className="text-xs text-gray-500 mb-1">This Month</div>
                <div className="text-2xl font-bold text-[#2C6E35]">{fmtCurr(overview.monthly_revenue)}</div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <div className="text-xs text-gray-500 mb-1">Total Shipments</div>
                <div className="text-2xl font-bold text-gray-900">{overview.total_shipments}</div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <div className="text-xs text-gray-500 mb-1">This Month</div>
                <div className="text-2xl font-bold text-[#2C6E35]">{overview.monthly_shipments}</div>
              </div>
            </div>
          )}

          {/* Country and Courier tables */}
          {shipmentReport && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* By Country */}
              <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-50">
                  <h3 className="text-sm font-bold text-gray-700 flex items-center space-x-2">
                    <Globe size={15} className="text-[#2C6E35]" /><span>By Destination Country</span>
                  </h3>
                </div>
                {shipmentReport.by_country.length === 0 ? (
                  <div className="p-5 text-center text-gray-400 text-sm">No data for this period</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead><tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em]">
                      <th className="px-5 py-2 text-left">Country</th>
                      <th className="px-5 py-2 text-right">Shipments</th>
                      <th className="px-5 py-2 text-right">Revenue</th>
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {shipmentReport.by_country.slice(0, 10).map((r) => (
                        <tr key={r.country} className="hover:bg-[#2C6E35]/5 transition-colors duration-300">
                          <td className="px-5 py-2.5 font-medium text-gray-800">{r.country}</td>
                          <td className="px-5 py-2.5 text-right text-gray-600">{r.count}</td>
                          <td className="px-5 py-2.5 text-right font-semibold text-gray-900">{fmtCurr(r.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* By Courier */}
              <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-50">
                  <h3 className="text-sm font-bold text-gray-700 flex items-center space-x-2">
                    <Truck size={15} className="text-[#2C6E35]" /><span>By Courier</span>
                  </h3>
                </div>
                {shipmentReport.by_courier.length === 0 ? (
                  <div className="p-5 text-center text-gray-400 text-sm">No data for this period</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead><tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em]">
                      <th className="px-5 py-2 text-left">Courier</th>
                      <th className="px-5 py-2 text-right">Shipments</th>
                      <th className="px-5 py-2 text-right">Revenue</th>
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {shipmentReport.by_courier.map((r) => (
                        <tr key={r.courier} className="hover:bg-[#2C6E35]/5 transition-colors duration-300">
                          <td className="px-5 py-2.5 font-medium text-gray-800">{r.courier}</td>
                          <td className="px-5 py-2.5 text-right text-gray-600">{r.count}</td>
                          <td className="px-5 py-2.5 text-right font-semibold text-gray-900">{fmtCurr(r.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Status breakdown */}
          {shipmentReport && shipmentReport.by_status.length > 0 && (
            <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50">
                <h3 className="text-sm font-bold text-gray-700 flex items-center space-x-2">
                  <BarChart3 size={15} className="text-[#2C6E35]" /><span>Status Breakdown (Selected Period)</span>
                </h3>
              </div>
              <div className="p-5">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {shipmentReport.by_status.map((r) => (
                    <div key={r.status} className="text-center p-3 bg-gray-50 rounded-lg">
                      <div className="text-xl font-bold text-gray-900">{r.count}</div>
                      <div className="text-xs text-gray-500 capitalize mt-1">{r.status.replace(/_/g, ' ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Staff Management Section ─────────────────────────────────────────────────

function StaffSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [roleFilter, setRoleFilter] = useState('');

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminUser[]>('/api/admin/users')
      .then(setUsers)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = roleFilter ? users.filter((u) => u.role === roleFilter) : users;
  const staffOnly = filtered.filter((u) => u.role !== 'customer');
  const customers = filtered.filter((u) => u.role === 'customer');

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-5 gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Staff Management</h2>
          <p className="text-sm text-gray-500 mt-0.5">Manage org roles, create and deactivate accounts</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg pl-3 pr-8 py-2 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30">
              <option value="">All roles</option>
              {[...STAFF_ROLES, 'customer'].map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <button onClick={load} className="flex items-center space-x-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /><span>Refresh</span>
          </button>
          <button onClick={() => setShowCreate(true)}
            className="flex items-center space-x-1.5 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-3 py-2 rounded-lg text-sm font-semibold transition-colors">
            <Plus size={14} /><span>Add Staff</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center space-x-2 mb-4">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48"><RefreshCw size={24} className="text-[#2C6E35] animate-spin" /></div>
      ) : (
        <div className="space-y-5">
          {/* Staff table */}
          {(roleFilter === '' || roleFilter !== 'customer') && (
            <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50 flex items-center space-x-2">
                <Shield size={15} className="text-[#2C6E35]" />
                <h3 className="text-sm font-bold text-gray-700">Organisation Staff ({staffOnly.length})</h3>
              </div>
              {staffOnly.length === 0 ? (
                <div className="p-10 text-center text-gray-400">
                  <UserCog size={32} className="mx-auto mb-2 text-gray-300" />
                  <p className="text-sm">No staff members found</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em] border-b border-[#171A17]">
                      <th className="px-5 py-3 text-left">Email</th>
                      <th className="px-5 py-3 text-left">Name</th>
                      <th className="px-5 py-3 text-left">Phone</th>
                      <th className="px-5 py-3 text-left">Role</th>
                      <th className="px-5 py-3 text-left">Status</th>
                      <th className="px-5 py-3 text-left">Joined</th>
                      <th className="px-5 py-3 text-left">Actions</th>
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {staffOnly.map((u) => (
                        <tr key={u.id} className="hover:bg-[#2C6E35]/5 transition-colors even:bg-gray-50/30">
                          <td className="px-5 py-3 font-medium text-gray-900">{u.email}</td>
                          <td className="px-5 py-3 text-gray-600">{u.full_name ?? '—'}</td>
                          <td className="px-5 py-3 text-gray-600">{u.phone ?? '—'}</td>
                          <td className="px-5 py-3"><RoleBadge role={u.role} /></td>
                          <td className="px-5 py-3">
                            <span className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${u.is_active ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                              {u.is_active ? <CheckCircle size={11} /> : <Ban size={11} />}
                              <span>{u.is_active ? 'Active' : 'Inactive'}</span>
                            </span>
                          </td>
                          <td className="px-5 py-3 text-gray-500">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                          <td className="px-5 py-3">
                            <button onClick={() => setEditUser(u)}
                              className="text-xs text-[#2C6E35] hover:underline font-medium">Edit</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Customer accounts */}
          {(roleFilter === '' || roleFilter === 'customer') && customers.length > 0 && (
            <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50 flex items-center space-x-2">
                <Users size={15} className="text-gray-500" />
                <h3 className="text-sm font-bold text-gray-700">Customer Accounts ({customers.length})</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em] border-b border-[#171A17]">
                    <th className="px-5 py-3 text-left">Email</th>
                    <th className="px-5 py-3 text-left">Name</th>
                    <th className="px-5 py-3 text-left">Phone</th>
                    <th className="px-5 py-3 text-left">Status</th>
                    <th className="px-5 py-3 text-left">Joined</th>
                    <th className="px-5 py-3 text-left">Actions</th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-50">
                    {customers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#2C6E35]/5 transition-colors duration-300 even:bg-gray-50/20">
                        <td className="px-5 py-3 text-gray-900">{u.email}</td>
                        <td className="px-5 py-3 text-gray-600">{u.full_name ?? '—'}</td>
                        <td className="px-5 py-3 text-gray-600">{u.phone ?? '—'}</td>
                        <td className="px-5 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${u.is_active ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-gray-500">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                        <td className="px-5 py-3">
                          <button onClick={() => setEditUser(u)} className="text-xs text-[#2C6E35] hover:underline font-medium">Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {showCreate && <CreateStaffModal onClose={() => setShowCreate(false)} onDone={load} />}
      {editUser && <EditStaffModal user={editUser} onClose={() => setEditUser(null)} onDone={load} />}
    </div>
  );
}

// ─── Customers Section ────────────────────────────────────────────────────────

function CustomersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminUser[]>('/api/admin/users')
      .then((all) => setUsers(all.filter((u) => u.role === 'customer')))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Customers</h2>
          <p className="text-sm text-gray-500 mt-0.5">All registered customer accounts</p>
        </div>
        <button onClick={load} className="flex items-center space-x-1.5 border border-gray-200 text-gray-600 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /><span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center space-x-2 mb-4">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48"><RefreshCw size={24} className="text-[#2C6E35] animate-spin" /></div>
        ) : users.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400">
            <Users size={36} className="mb-3 text-gray-300" />
            <p className="font-medium">No customers yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em] border-b border-[#171A17]">
                <th className="px-6 py-3 text-left font-semibold">#</th>
                <th className="px-6 py-3 text-left font-semibold">Email</th>
                <th className="px-6 py-3 text-left font-semibold">Name</th>
                <th className="px-6 py-3 text-left font-semibold">Phone</th>
                <th className="px-6 py-3 text-left font-semibold">Status</th>
                <th className="px-6 py-3 text-left font-semibold">Joined</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {users.map((u, idx) => (
                  <tr key={u.id} className="hover:bg-[#2C6E35]/5 transition-colors even:bg-gray-50/30">
                    <td className="px-6 py-3 text-xs text-gray-400">{idx + 1}</td>
                    <td className="px-6 py-3 font-medium text-gray-900">{u.email}</td>
                    <td className="px-6 py-3 text-gray-600">{u.full_name ?? '—'}</td>
                    <td className="px-6 py-3 text-gray-600">{u.phone ?? '—'}</td>
                    <td className="px-6 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${u.is_active ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-gray-500">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!loading && users.length > 0 && (
        <p className="text-xs text-gray-400 mt-2 text-right">{users.length} customers</p>
      )}
    </div>
  );
}

// ─── Nav config ───────────────────────────────────────────────────────────────

type SectionKey = 'dashboard' | 'shipments' | 'staff' | 'pickup' | 'reports' | 'customers';

interface NavItem {
  id: SectionKey;
  label: string;
  icon: React.ReactNode;
  description: string;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} />, description: 'KPIs and stats' },
  { id: 'shipments', label: 'Shipments', icon: <Package size={18} />, description: 'All shipments' },
  { id: 'staff', label: 'Staff', icon: <UserCog size={18} />, description: 'Manage team' },
  { id: 'pickup', label: 'Pickup', icon: <Truck size={18} />, description: 'Assign pickups' },
  { id: 'reports', label: 'Reports', icon: <BarChart3 size={18} />, description: 'Analytics' },
  { id: 'customers', label: 'Customers', icon: <Users size={18} />, description: 'Customer accounts' },
];

// Roles that are allowed to see the admin panel at all
const ADMIN_PANEL_ROLES = ['superadmin', 'operations', 'finance', 'crm'];

// ─── Main Admin Page ──────────────────────────────────────────────────────────

export default function AdminPage() {
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<SectionKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Determine accessible sections for this role
  const accessibleSections = user?.role
    ? (ROLE_SECTIONS[user.role] ?? [])
    : [];

  const visibleNavItems = ALL_NAV_ITEMS.filter((n) => accessibleSections.includes(n.id));

  // Auth guard
  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (user && !ADMIN_PANEL_ROLES.includes(user.role)) { router.replace('/'); }
  }, [loading, isLoggedIn, user, router]);

  // Ensure active section is accessible
  useEffect(() => {
    if (accessibleSections.length > 0 && !accessibleSections.includes(activeSection)) {
      setActiveSection(accessibleSections[0] as SectionKey);
    }
  }, [accessibleSections, activeSection]);

  if (loading || !isLoggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center space-y-3">
          <RefreshCw size={28} className="text-[#2C6E35] animate-spin" />
          <p className="text-gray-500 text-sm">Loading…</p>
        </div>
      </div>
    );
  }

  if (user && !ADMIN_PANEL_ROLES.includes(user.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <AlertCircle size={40} className="text-red-400 mx-auto mb-3" />
          <h2 className="text-xl font-bold text-gray-900 mb-1">Access Denied</h2>
          <p className="text-gray-500 text-sm">You do not have permission to view this page.</p>
          <button onClick={() => router.replace('/')}
            className="mt-4 bg-[#2C6E35] text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-[#1A4A22] transition-colors">
            Go Home
          </button>
        </div>
      </div>
    );
  }

  const roleTitle = user?.role === 'superadmin' ? 'Super Admin'
    : user?.role === 'operations' ? 'Operations'
    : user?.role === 'finance' ? 'Finance'
    : user?.role === 'crm' ? 'CRM'
    : 'Admin';

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`fixed top-0 left-0 h-full z-40 w-80 bg-white flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] shadow-[4px_0_24px_rgba(0,0,0,0.02)] border-r border-gray-200
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:flex relative overflow-hidden`}>

        {/* Brand */}
        <div className="px-6 py-8 border-b border-gray-100 relative z-10">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 bg-[#2C6E35] rounded-2xl flex items-center justify-center flex-shrink-0 shadow-[0_8px_16px_rgba(44,110,53,0.3)]">
              <Package size={22} className="text-white" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-gray-900 font-bold text-lg tracking-tight leading-none">UniEx Admin</div>
              <div className="text-[#2C6E35] font-bold text-[10px] mt-1.5 uppercase tracking-[0.2em]">{roleTitle}</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto custom-scrollbar relative z-10">
          {visibleNavItems.map((item) => (
            <button key={item.id} onClick={() => { setActiveSection(item.id); setSidebarOpen(false); }}
              className={`w-full flex items-center space-x-4 px-4 py-3.5 rounded-2xl text-sm transition-all duration-300 text-left group
                ${activeSection === item.id 
                  ? 'bg-[#EAF5EB] shadow-sm border border-[#2C6E35]/10' 
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'}`}>
              <div className={`p-2 rounded-xl transition-colors ${activeSection === item.id ? 'bg-[#2C6E35] text-white shadow-md shadow-green-900/20' : 'bg-transparent text-gray-400 group-hover:bg-gray-200 group-hover:text-gray-700'}`}>
                 {item.icon}
              </div>
              <div className="flex-1">
                <div className={`font-bold tracking-wide ${activeSection === item.id ? 'text-[#1A4A22]' : 'text-gray-600 group-hover:text-gray-900'}`}>{item.label}</div>
                <div className={`text-[10px] uppercase tracking-widest font-bold mt-0.5 ${activeSection === item.id ? 'text-[#2C6E35]' : 'text-gray-400'}`}>
                  {item.description}
                </div>
              </div>
            </button>
          ))}
        </nav>

        {/* User + logout */}
        <div className="px-6 py-6 border-t border-gray-100 bg-gray-50/50">
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-[#171A17] rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0 shadow-inner">
              {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-gray-900 text-sm font-bold truncate">{user?.full_name ?? user?.email}</div>
              <div className="text-[#2C6E35] text-[10px] uppercase tracking-widest font-bold truncate">{user?.role}</div>
            </div>
          </div>
          <button onClick={logout} className="w-full flex items-center justify-center space-x-2 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold uppercase tracking-widest py-3 rounded-xl transition-colors border border-gray-200 shadow-sm">
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 bg-gray-50/80">
        {/* Top bar */}
        <header className="bg-white border-b border-gray-200 shadow-sm px-6 lg:px-10 py-5 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center space-x-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-gray-500 hover:text-[#171A17] transition-colors bg-gray-50 p-2 rounded-xl">
              <Menu size={24} />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-[#171A17] tracking-tight">
                {ALL_NAV_ITEMS.find((n) => n.id === activeSection)?.label}
              </h1>
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest hidden sm:block mt-1">UniEx Secure Portal</p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            <div className="hidden sm:block text-right">
              <div className="text-sm font-medium text-gray-700">{user?.full_name ?? user?.email}</div>
              <div className="text-xs text-gray-400 capitalize">{roleTitle}</div>
            </div>
            <div className="w-9 h-9 bg-[#2C6E35] rounded-full flex items-center justify-center text-white text-sm font-bold">
              {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-auto">
          {activeSection === 'dashboard' && <DashboardSection userRole={user?.role ?? ''} />}
          {activeSection === 'shipments' && <ShipmentsSection userRole={user?.role ?? ''} />}
          {activeSection === 'staff' && accessibleSections.includes('staff') && <StaffSection />}
          {activeSection === 'pickup' && <PickupSection />}
          {activeSection === 'reports' && <ReportsSection />}
          {activeSection === 'customers' && <CustomersSection />}
        </main>
      </div>
    </div>
  );
}
