'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useAppTheme } from '@/contexts/AppThemeContext';
import { useRouter } from 'next/navigation';
import { getApiBaseUrl, isDevelopmentEnvironment, supportApi, SupportTicket, couponsApi, Coupon, pricingAdminApi, PricingConfig, deliveryPartnersApi, documentsApi, operationsApi } from '@/lib/api';
import { validateFullName, validateEmail, validatePhone, validatePassword } from '@/lib/validation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Ban,
  BarChart2,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCircle,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  Filter,
  Globe,
  Key,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Package,
  Percent,
  PhoneCall,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  UserCheck,
  UserCog,
  UserX,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import DashboardSection from './components/DashboardSection';
import PageIntro from './components/PageIntro';
import ShipmentDetailModal from './components/ShipmentDetailModal';
import Customer360Modal from './components/crm/Customer360Modal';
import PortalModal from './components/PortalModal';
import { IconChip, Tone } from './components/crm/CrmDashboardPanels';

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
  sender_phone?: string | null;
  sender_email?: string | null;
  sender_address?: string | null;
  sender_pincode?: string | null;
  sender_city: string | null;
  sender_state: string | null;
  sender_lat?: number | null;
  sender_lng?: number | null;
  receiver_name: string;
  receiver_phone?: string | null;
  receiver_email?: string | null;
  receiver_address?: string | null;
  receiver_city: string | null;
  receiver_state?: string | null;
  sender_address_pending?: boolean | null;
  is_address_pending?: boolean;
  is_kyc_completed?: boolean;
  is_payment_pending?: boolean;
  kyc_status?: string | null;
  can_advance_status?: boolean;
  receiver_pincode?: string | null;
  receiver_country: string;
  receiver_address_pending?: boolean | null;
  receiver_lat?: number | null;
  receiver_lng?: number | null;
  actual_weight: number;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  volumetric_weight?: number | null;
  chargeable_weight: number | null;
  category?: string | null;
  item_description?: string | null;
  declared_value?: number | null;
  special_instructions?: string | null;
  insurance?: boolean | null;
  insurance_value?: number | null;
  boxes_detail?: string | null;
  courier_name: string | null;
  service_name: string | null;
  base_price?: number | null;
  fuel_surcharge?: number | null;
  remote_area_surcharge?: number | null;
  medicine_surcharge?: number | null;
  electronics_surcharge?: number | null;
  is_remote_area?: boolean | null;
  wallet_amount_used?: number | null;
  gst?: number | null;
  total_price: number | null;
  discount_amount?: number | null;
  coupon_code?: string | null;
  invoice_number?: string | null;
  estimated_days?: string | null;
  estimated_delivery_date?: string | null;
  currency: string;
  status: string;
  awb_number: string | null;
  carrier_awb?: string | null;
  pickup_date: string | null;
  pickup_slot?: string | null;
  payment_mode?: string | null;
  payment_status?: string | null;
  payment_id?: string | null;
  payment_reference?: string | null;
  razorpay_order_id?: string | null;
  is_pickup_otp_verified?: boolean;
  pickup_verified_at?: string | null;
  whatsapp_pickup_status?: string | null;
  whatsapp_pickup_msg_id?: string | null;
  assigned_rider_id?: number | null;
  assigned_rider_name?: string | null;
  verified_scale_weight?: number | null;
  weight_mismatch_pct?: number | null;
  scale_photo_url?: string | null;
  package_photo_url?: string | null;
  created_at: string;
  updated_at?: string;
  tracking_events: TrackingEvent[];
  has_kyc?: boolean;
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
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BASE_URL = getApiBaseUrl();

const STATUSES = [
  'booked',
  'confirmed',
  'pickup_assigned',
  'assigned',
  'picked_up',
  'received_hub',
  'weight_verified',
  'awb_generated',
  'vendor_allocated',
  'dispatched',
  'in_transit',
  'customs_cleared',
  'out_for_delivery',
  'delivered',
  'ndr',
  'returned',
  'return_to_origin',
  'on_hold',
  'cancelled',
];

const formatLabel = (s: string) => {
  if (!s) return '';
  const special: Record<string, string> = { 
    ndr: 'NDR', 
    awb_generated: 'AWB Generated',
    return_to_origin: 'Return to Origin',
    rto: 'RTO'
  };
  const key = s.toLowerCase();
  if (special[key]) return special[key];
  return s.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
};


const STATUS_COLORS: Record<string, string> = {
  booked: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  confirmed: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  pickup_assigned: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  assigned: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  picked_up: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  received_hub: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  weight_verified: 'bg-lime-100 dark:bg-lime-500/15 text-lime-700 dark:text-lime-400 border-lime-200 dark:border-lime-500/30',
  awb_generated: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
  vendor_allocated: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  dispatched: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  in_transit: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  customs_cleared: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  out_for_delivery: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  delivered: 'bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400 border-green-200 dark:border-green-500/30',
  ndr: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
  returned: 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30',
  return_to_origin: 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30',
  on_hold: 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]',
  cancelled: 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-[var(--text-muted)] border-gray-200 dark:border-white/10',
};

const ALLOWED_NEXT_STATUSES: Record<string, string[]> = {
  booked: ['booked', 'assigned', 'pickup_assigned', 'cancelled'],
  pending: ['pending', 'assigned', 'pickup_assigned', 'cancelled'],
  confirmed: ['confirmed', 'assigned', 'pickup_assigned', 'cancelled'],
  pickup_assigned: ['pickup_assigned', 'assigned', 'picked_up', 'ndr', 'on_hold', 'cancelled'],
  assigned: ['assigned', 'pickup_assigned', 'picked_up', 'ndr', 'on_hold', 'cancelled'],
  picked_up: ['picked_up', 'received_hub', 'on_hold', 'ndr', 'cancelled'],
  received_hub: ['received_hub', 'weight_verified', 'awb_generated', 'on_hold', 'cancelled'],
  weight_verified: ['weight_verified', 'awb_generated', 'vendor_allocated', 'on_hold', 'cancelled'],
  awb_generated: ['awb_generated', 'vendor_allocated', 'dispatched', 'on_hold', 'cancelled'],
  vendor_allocated: ['vendor_allocated', 'dispatched', 'in_transit', 'on_hold', 'cancelled'],
  dispatched: ['dispatched', 'in_transit', 'customs_cleared', 'on_hold', 'cancelled'],
  in_transit: ['in_transit', 'customs_cleared', 'out_for_delivery', 'on_hold', 'cancelled'],
  customs_cleared: ['customs_cleared', 'out_for_delivery', 'delivered', 'ndr', 'on_hold', 'cancelled'],
  out_for_delivery: ['out_for_delivery', 'delivered', 'ndr', 'returned', 'return_to_origin', 'on_hold'],
  ndr: ['ndr', 'assigned', 'pickup_assigned', 'picked_up', 'out_for_delivery', 'returned', 'return_to_origin', 'on_hold', 'cancelled'],
  on_hold: ['on_hold', 'assigned', 'pickup_assigned', 'picked_up', 'received_hub', 'in_transit', 'out_for_delivery', 'delivered', 'cancelled'],
  delivered: ['delivered'],
  returned: ['returned'],
  return_to_origin: ['return_to_origin'],
  cancelled: ['cancelled'],
};

const ROLE_COLORS: Record<string, string> = {
  superadmin: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
  admin: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
  operations: 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/30',
  marketing: 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-500/30',
  crm: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30',
  finance: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
  hub_manager: 'bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-500/30',
  pickup_executive: 'bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-200 dark:border-cyan-500/30',
  driver: 'bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-500/30',
  vendor: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-500/30',
  customer: 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-[var(--text-muted)] border-gray-200 dark:border-white/10',
};

// Kept in sync with the backend's VALID_ROLES (apps/admin's counterpart to
// app/api/admin.py) — a role listed here must also be wired into
// backend/app/core/rbac.py's SYSTEM_ROLES/ROLE_RANK/DEFAULT_ROLE_PERMISSIONS,
// otherwise accounts created with it silently get zero permissions.
// Roles that are reached and verified by phone in the field.
const FIELD_STAFF_ROLES = ['pickup_executive', 'driver'];

const STAFF_ROLES = [
  'admin',
  'operations',
  'marketing',
  'crm',
  'finance',
  'hub_manager',
  'pickup_executive',
  'driver',
];

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: 'Full administrator access to all portal features and employee credential management',
  operations: 'Operations staff: Shipments, booking, dispatch, pickups, tracking, manifest, hubs, and deliveries',
  marketing: 'Marketing staff: CRM leads, marketing campaigns, promo coupons, blog articles, and content',
  crm: 'CRM sales staff: Leads, prospects, sales pipeline, follow-ups, quotations, and customer support',
  finance: 'Finance staff: Invoices, payments, vendor bills, wallet lookup, pricing console, and financial reports',
  hub_manager: 'Hub manager: Manages staff roster, inwarding, and dispatch for their assigned hub',
  pickup_executive: 'Field rider: Pickup execution, run sheets, cash handover, and your incentive wallet',
  driver: 'Delivery driver: Delivery execution, run sheets, and POD submission',
  vendor: 'External partner / vendor access',
  customer: 'Customer account',
};

function generateSecurePassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  let pw = '';
  pw += upper[Math.floor(Math.random() * upper.length)];
  pw += lower[Math.floor(Math.random() * lower.length)];
  pw += digits[Math.floor(Math.random() * digits.length)];
  pw += symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 8; i++) {
    pw += all[Math.floor(Math.random() * all.length)];
  }
  return pw;
}

// Sections accessible by role
const ROLE_SECTIONS: Record<string, string[]> = {
  admin: ['dashboard', 'shipments', 'staff', 'pickup', 'kyc', 'support', 'reports', 'customers', 'pricing', 'coupons'],
  superadmin: ['dashboard', 'shipments', 'staff', 'pickup', 'kyc', 'support', 'reports', 'customers', 'pricing', 'coupons'],
  operations: ['dashboard', 'shipments', 'pickup', 'kyc', 'support', 'manifest', 'delivery', 'hubs'],
  marketing: ['dashboard', 'crm', 'coupons', 'blog', 'customers', 'support', 'analytics'],
  crm: ['dashboard', 'crm', 'customers', 'support', 'coupons', 'analytics'],
  finance: ['dashboard', 'finance', 'invoices', 'payments', 'vendor-bills', 'reports', 'pricing', 'wallet'],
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

  const primaryBaseUrl = getApiBaseUrl();
  const method = (options.method || 'GET').toUpperCase();
  const isSafeMethod = method === 'GET';

  let res: Response;
  try {
    res = await fetch(`${primaryBaseUrl}${path}`, { ...options, headers });
  } catch (primaryErr: any) {
    if (isSafeMethod && isDevelopmentEnvironment() && primaryBaseUrl !== 'http://localhost:8000') {
      try {
        res = await fetch(`http://localhost:8000${path}`, { ...options, headers });
      } catch {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === 'TypeError') {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
      throw primaryErr;
    }
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((d: any) => d.msg || JSON.stringify(d)).join(', ');
      } else if (err.detail && typeof err.detail === 'object') {
        detail = err.detail.msg || JSON.stringify(err.detail);
      } else {
        detail = err.message || JSON.stringify(err);
      }
    } catch { }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

export function StatCard({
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
    <div className="crm-smooth premium-bezel ,0,0,0.03)] p-6 flex items-start space-x-4 hover:,0,0,0.06)] hover:-translate-y-1 transition-all duration-300">
      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 bg-gradient-to-br ${color} shadow-inner`}>
        {icon}
      </div>
      <div className="min-w-0 pt-1">
        <div className="text-3xl font-bold text-[var(--text-primary)] tracking-tight truncate">{value}</div>
        <div className="text-[11px] uppercase tracking-widest text-[var(--text-muted)] font-bold mt-1">{label}</div>
        {sub && <div className="text-xs text-[var(--brand-primary)] font-semibold mt-1">{sub}</div>}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_COLORS[status] ?? 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-[var(--text-muted)] border-gray-200 dark:border-white/10';
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] uppercase tracking-widest font-bold border ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

function RoleBadge({ role }: { role: string }) {
  const cls = ROLE_COLORS[role] ?? 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-[var(--text-muted)] border-gray-200 dark:border-white/10';
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] uppercase tracking-widest font-bold border ${cls}`}>
      {formatLabel(role)}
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
  const [mounted, setMounted] = useState(false);
  const appTheme = useAppTheme();
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`premium-bezel relative /95 w-full ${wide ? 'max-w-2xl' : 'max-w-md'} p-5 sm:p-8 max-h-[90dvh] overflow-y-auto`}>
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100 dark:border-white/10">
          <h3 className="text-xl font-bold text-[var(--text-primary)] dark:text-white tracking-tight">{title}</h3>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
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
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">Status *</label>
          <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
            className="w-full border border-[var(--border-soft)] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]">
            <option value="">Select status…</option>
            {STATUSES.map((s) => <option key={s} value={s}>{formatLabel(s)}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">Location</label>
          <input type="text" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
            placeholder="e.g. Mumbai Hub"
            className="w-full border border-[var(--border-soft)] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">Description</label>
          <textarea rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Optional notes…"
            className="w-full border border-[var(--border-soft)] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] resize-none" />
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2 rounded-lg text-sm font-medium hover:bg-[var(--bg-surface)] transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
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
  const [partners, setPartners] = useState<Array<{ id: number; name: string; is_active: boolean }>>([]);
  const [courierMode, setCourierMode] = useState<'select' | 'custom'>('select');

  useEffect(() => {
    let mounted = true;
    deliveryPartnersApi.list()
      .then((data) => {
        if (!mounted) return;
        const active = (data || []).filter(p => p.is_active);
        setPartners(active);
        // If the shipment already has a courier that isn't in the active
        // partner list (a legacy/one-off name), keep it editable as custom
        // rather than silently dropping it from the field.
        if (currentCourier && !active.some(p => p.name === currentCourier)) {
          setCourierMode('custom');
        }
      })
      .catch(() => setCourierMode('custom'));
    return () => { mounted = false; };
  }, [currentCourier]);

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
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">AWB Number *</label>
          <input type="text" value={form.awb_number} onChange={(e) => setForm((f) => ({ ...f, awb_number: e.target.value }))}
            placeholder="e.g. 1234567890"
            className="w-full border border-[var(--border-soft)] rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">Courier Name</label>
          {courierMode === 'select' ? (
            <select
              value={form.courier_name}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setCourierMode('custom');
                  setForm((f) => ({ ...f, courier_name: '' }));
                } else {
                  setForm((f) => ({ ...f, courier_name: e.target.value }));
                }
              }}
              className="w-full border border-[var(--border-soft)] rounded-lg px-3 py-2 text-sm bg-[var(--bg-card)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
            >
              <option value="">Select courier partner…</option>
              {partners.map(p => (
                <option key={p.id} value={p.name}>{p.name}</option>
              ))}
              <option value="__custom__">Other (type manually)…</option>
            </select>
          ) : (
            <input type="text" value={form.courier_name} onChange={(e) => setForm((f) => ({ ...f, courier_name: e.target.value }))}
              placeholder="e.g. DHL, FedEx"
              autoFocus
              className="w-full border border-[var(--border-soft)] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" />
          )}
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2 rounded-lg text-sm font-medium hover:bg-[var(--bg-surface)] transition-colors">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving…' : 'Save AWB'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Assign Pickup Modal ──────────────────────────────────────────────────────

interface PickupPartnerItem {
  id: number;
  full_name?: string;
  email: string;
  phone?: string;
  role: string;
  hub_id?: number | null;
  hub_name?: string | null;
  hub_code?: string | null;
}

export function AssignPickupModal({
  shipment, onClose, onDone,
}: {
  shipment: AdminShipment; onClose: () => void; onDone: () => void;
}) {
  const [partners, setPartners] = useState<PickupPartnerItem[]>([]);
  const [loadingPartners, setLoadingPartners] = useState(true);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [customName, setCustomName] = useState('');
  const [pickupDate, setPickupDate] = useState(
    shipment.pickup_date || new Date(Date.now() + 86400000).toISOString().split('T')[0]
  );
  const [pickupSlot, setPickupSlot] = useState(shipment.pickup_slot || 'Morning (9 AM – 12 PM)');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    apiFetch<PickupPartnerItem[]>(`/api/admin/pickup-partners?shipment_id=${shipment.id}`)
      .then((data) => {
        if (!mounted) return;
        const list = data || [];
        setPartners(list);
        if (list.length > 0) {
          // If shipment already has an assigned rider in list, select that, otherwise select first prioritized hub rider
          if (shipment.assigned_rider_id && list.some(p => p.id === shipment.assigned_rider_id)) {
            setSelectedPartnerId(String(shipment.assigned_rider_id));
          } else {
            setSelectedPartnerId(String(list[0].id));
          }
        } else {
          setSelectedPartnerId('custom');
        }
      })
      .catch(() => {
        if (mounted) setSelectedPartnerId('custom');
      })
      .finally(() => {
        if (mounted) setLoadingPartners(false);
      });
    return () => {
      mounted = false;
    };
  }, [shipment.id, shipment.assigned_rider_id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let execName = '';
    let riderId: number | null = null;

    if (selectedPartnerId === 'custom') {
      if (!customName.trim()) {
        setError('Please enter the custom executive name');
        return;
      }
      execName = customName.trim();
    } else {
      const chosen = partners.find((p) => String(p.id) === selectedPartnerId);
      if (!chosen) {
        setError('Please select a pickup partner from the dropdown');
        return;
      }
      riderId = chosen.id;
      execName = chosen.full_name || chosen.email;
    }

    const isAddressPending = Boolean(
      shipment.sender_address_pending ||
      !shipment.sender_address ||
      shipment.sender_address.trim().length < 5
    );

    if (isAddressPending) {
      setError('Cannot assign rider: Sender pickup address is missing or pending. Please update the sender address first.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await apiFetch(`/api/admin/shipments/${shipment.id}/assign-pickup`, {
        method: 'PATCH',
        body: JSON.stringify({
          rider_id: riderId,
          executive_name: execName,
          pickup_date: pickupDate || null,
          slot: pickupSlot || null,
          notes: notes.trim() || null,
        }),
      });
      onDone();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to assign pickup');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Assign Pickup Partner — ${shipment.booking_number}`} onClose={onClose}>
      <div className="bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/60 dark:border-emerald-500/30 rounded-xl p-3.5 mb-4 text-xs text-emerald-950 dark:text-emerald-300">
        <div className="flex items-center justify-between font-bold mb-1">
          <div className="flex items-center gap-1.5 text-emerald-900">
            <MapPin size={14} className="text-[var(--brand-primary)]" />
            <span>{shipment.sender_name} ({shipment.sender_phone || 'No phone'})</span>
          </div>
          <span className="bg-[var(--brand-primary)] text-white px-2 py-0.5 rounded text-[10px] uppercase font-mono">
            {shipment.status}
          </span>
        </div>
        <div className="text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <b>Pickup:</b> {shipment.sender_address || shipment.sender_city || 'Origin'} ➔ <b>Destination:</b> {shipment.receiver_country}
          </div>
          {shipment.sender_city && (
            <span className="bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 text-[10px] font-semibold px-2 py-0.5 rounded">
              Hub Location: {shipment.sender_city}
            </span>
          )}
        </div>
      </div>

      {Boolean(shipment.is_address_pending || shipment.sender_address_pending || !shipment.sender_address || shipment.sender_address.trim().length < 5) && (
        <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl p-3.5 mb-4 text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
          <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Address Incomplete — Rider Assignment Blocked</div>
            <div className="mt-0.5 text-amber-800 dark:text-amber-400">
              Sender or receiver pickup address details are missing or incomplete. You must complete the address in shipment details before assigning a pickup executive.
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Pickup Partner Dropdown */}
        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
            Select Tenant Pickup Partner (Prioritized by Nearest Hub) *
          </label>
          {loadingPartners ? (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-2">
              <RefreshCw size={14} className="animate-spin text-[var(--brand-primary)]" /> Loading tenant pickup partners…
            </div>
          ) : (
            <select
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
              className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-card)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] shadow-sm"
              required
            >
              {partners.length === 0 && (
                <option value="">No pickup executives found for tenant</option>
              )}
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name ? `${p.full_name} (${p.email})` : p.email}
                  {p.hub_name ? ` — Hub: ${p.hub_name} (${p.hub_code || 'HUB'})` : ' — [No Hub Assigned]'}
                  {p.phone ? ` • ${p.phone}` : ''}
                </option>
              ))}
              <option value="custom">➕ Assign Other / External Partner Name…</option>
            </select>
          )}
        </div>

        {/* Custom Name input if "custom" selected */}
        {selectedPartnerId === 'custom' && (
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
              External Partner / Driver Name *
            </label>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Ramesh Express Fleet"
              className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
              required
            />
          </div>
        )}

        {/* Pickup Date & Slot Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
              Scheduled Pickup Date
            </label>
            <input
              type="date"
              value={pickupDate}
              onChange={(e) => setPickupDate(e.target.value)}
              className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
              Time Slot
            </label>
            <select
              value={pickupSlot}
              onChange={(e) => setPickupSlot(e.target.value)}
              className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
            >
              <option value="Morning (9 AM – 12 PM)">Morning (9 AM – 12 PM)</option>
              <option value="Afternoon (12 PM – 3 PM)">Afternoon (12 PM – 3 PM)</option>
              <option value="Evening (3 PM – 6 PM)">Evening (3 PM – 6 PM)</option>
              <option value="Immediate / Urgent">Immediate / Urgent Pickup</option>
            </select>
          </div>
        </div>

        {/* Instructions / Notes */}
        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
            Driver Instructions / Remarks
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Call sender before reaching, bring weighing scale & security bags…"
            className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] resize-none"
          />
        </div>

        {error && (
          <p className="text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-1 bg-red-50 dark:bg-red-500/10 p-2 rounded-lg border border-red-200 dark:border-red-500/30">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <div className="flex space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2.5 rounded-xl text-xs font-bold hover:bg-[var(--bg-surface)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || Boolean(shipment.is_address_pending || shipment.sender_address_pending || !shipment.sender_address || shipment.sender_address.trim().length < 5)}
            className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-md hover:shadow-lg disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <UserCheck size={14} />}
            <span>{saving ? 'Assigning Partner…' : (shipment.is_address_pending || shipment.sender_address_pending) ? 'Address Pending — Cannot Assign' : 'Confirm Pickup Assignment'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Create Staff Modal ───────────────────────────────────────────────────────

// ─── Create Staff Modal ───────────────────────────────────────────────────────

function CreateStaffModal({
  onClose, onDone,
}: {
  onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({
    email: '', password: '', full_name: '', phone: '', role: 'operations',
    hub_id: null as number | null,
  });
  const [hubs, setHubs] = useState<Array<{ id: number; name: string; code: string; city: string }>>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdInfo, setCreatedInfo] = useState<{ email: string; password: string; role: string } | null>(null);
  const [copied, setCopied] = useState(false);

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

  const handleGeneratePassword = () => {
    const newPw = generateSecurePassword();
    setForm(f => ({ ...f, password: newPw }));
    setShowPassword(true);
    clearFieldError('password');
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      errs.email = emailCheck.message || 'Valid email address is required.';
    }

    const passCheck = validatePassword(form.password, true);
    if (!passCheck.valid) {
      errs.password = passCheck.message || 'Password is required (min 8 chars, 1 uppercase, 1 digit).';
    }

    // Full name is shown in assignments, incentives and audit trails, so it is always required.
    const nameCheck = validateFullName(form.full_name, 'Full Name', true);
    if (!form.full_name.trim() || !nameCheck.valid) {
      errs.full_name = nameCheck.message || 'Full name is required.';
    }

    // Field staff are contacted and verified by phone; office roles may leave it blank.
    const phoneRequired = FIELD_STAFF_ROLES.includes(form.role);
    if (form.phone || phoneRequired) {
      const phoneCheck = validatePhone(form.phone, phoneRequired);
      if (!phoneCheck.valid) {
        errs.phone = phoneCheck.message || (phoneRequired ? 'Phone number is required for field staff.' : 'Please enter a valid phone number.');
      }
    }

    if (form.role === 'hub_manager' && !form.hub_id) {
      errs.hub_id = 'Select the hub this manager will run.';
    }

    if (!form.role || !STAFF_ROLES.includes(form.role)) {
      errs.role = 'Please select a valid role.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) return;

    setSaving(true);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password,
          full_name: form.full_name.trim(),
          phone: form.phone.trim() || null,
          role: form.role,
          hub_id: form.hub_id ? Number(form.hub_id) : null,
        }),
      });
      setCreatedInfo({
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      onDone();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create staff account');
    } finally { setSaving(false); }
  };

  const copyLoginDetails = () => {
    if (!createdInfo) return;
    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : 'Admin Portal';
    const text = `UNiEx Platform - Employee Login Credentials\n\nEmail: ${createdInfo.email}\nPassword: ${createdInfo.password}\nAssigned Role: ${createdInfo.role.replace(/_/g, ' ')}\nLogin URL: ${loginUrl}\n\nPlease keep these credentials secure and sign in to access your dashboard.`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (createdInfo) {
    return (
      <Modal title="Staff Account Created Successfully" onClose={onClose}>
        <div className="space-y-4">
          <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm mb-1">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>Login Credentials Ready</span>
            </div>
            <p className="text-xs text-emerald-700">
              The employee account has been created. You can share these credentials with the team member to log in to their assigned operations dashboard.
            </p>
          </div>

          <div className="bg-slate-900 text-slate-100 p-4 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Email:</span>
              <span className="font-bold text-white select-all">{createdInfo.email}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Password:</span>
              <span className="font-bold text-emerald-400 select-all">{createdInfo.password}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Role:</span>
              <span className="capitalize font-bold text-blue-300">{createdInfo.role.replace(/_/g, ' ')}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-[var(--text-muted)]">Portal:</span>
              <span className="text-slate-300">Operations Admin</span>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={copyLoginDetails}
              className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Credentials Copied!' : 'Copy Login Details'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-[var(--bg-surface-hover)] hover:bg-gray-200 dark:bg-white/10 text-[var(--text-secondary)] rounded-xl text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Create Employee Login & Access" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Login Email <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              clearFieldError('email');
            }}
            placeholder="employee@uniex.in"
            className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.email
                ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          />
          {fieldErrors.email && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.email}</span>
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
              Login Password <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={handleGeneratePassword}
              className="text-[11px] font-semibold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
            >
              <KeyRound size={12} />
              <span>Generate Strong Password</span>
            </button>
          </div>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => {
                setForm((f) => ({ ...f, password: e.target.value }));
                clearFieldError('password');
              }}
              placeholder="Enter strong password (min 8 characters)"
              className={`w-full border rounded-xl pl-3 pr-10 py-2 text-sm font-mono focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.password
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {fieldErrors.password ? (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.password}</span>
            </p>
          ) : (
            <p className="text-[var(--text-muted)] text-[11px] mt-1">Must be at least 8 characters with 1 uppercase letter and 1 number.</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Full Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              placeholder="e.g. Ramesh Kumar"
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.full_name && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.full_name}</span>
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
              Phone Number {FIELD_STAFF_ROLES.includes(form.role) && <span className="text-red-500">*</span>}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              placeholder="+91 98765 43210"
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.phone && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.phone}</span>
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Access Role & Login Type <span className="text-red-500">*</span>
          </label>
          <select
            value={form.role}
            onChange={(e) => {
              setForm((f) => ({ ...f, role: e.target.value }));
              clearFieldError('role');
            }}
            className={`w-full border rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.role
                ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          >
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {r === 'operations' && 'Operations Staff — (Shipments, Booking, Manifest, Tracking, Hubs)'}
                {r === 'marketing' && 'Marketing Staff — (CRM, Leads, Pipeline, Quotes, Coupons, Blog)'}
                {r === 'crm' && 'CRM Sales Staff — (Leads, Pipeline, Follow-ups, Quotations, Tasks)'}
                {r === 'finance' && 'Finance Officer — (Invoices, Payments, Vendor Bills, Pricing, Reports)'}
                {r === 'hub_manager' && 'Hub Manager — (Hub Staff, Shipments Inwarding & Dispatch)'}
                {r === 'pickup_executive' && 'Pickup Executive — (Field pickups and cash collection)'}
                {r === 'driver' && 'Delivery Rider — (Delivery execution & run sheets)'}
                {r === 'admin' && 'Tenant Administrator — (Full Organisation Control)'}
              </option>
            ))}
          </select>
          {ROLE_DESCRIPTIONS[form.role] && (
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 p-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg">
              <strong className="text-[var(--text-secondary)]">Access Scope:</strong> {ROLE_DESCRIPTIONS[form.role]}
            </p>
          )}
          {fieldErrors.role && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.role}</span>
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Assigned Hub {form.role === 'hub_manager' ? <span className="text-red-500">*</span> : <span className="normal-case font-medium text-[var(--text-muted)]">(optional)</span>}
          </label>
          <select
            value={form.hub_id ?? ''}
            onChange={(e) => {
              setForm((f) => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }));
              clearFieldError('hub_id');
            }}
            className={`w-full border rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 ${
              fieldErrors.hub_id
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          >
            <option value="">No specific hub / Organisation-wide</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.code}) — {h.city}
              </option>
            ))}
          </select>
          {fieldErrors.hub_id && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.hub_id}</span>
            </p>
          )}
          <p className="text-[11px] text-[var(--text-muted)] mt-1">
            Required for hub managers. Pickup executives and riders attached to a hub are prioritised for shipments in that hub; without one they are assigned by proximity.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2.5 rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-60 flex items-center justify-center space-x-2 shadow-sm"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
            <span>{saving ? 'Creating Employee…' : 'Create Staff Login'}</span>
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
  const [form, setForm] = useState({
    email: user.email,
    password: '',
    full_name: user.full_name ?? '',
    phone: user.phone ?? '',
    role: user.role,
    hub_id: user.hub_id ?? null as number | null,
    is_active: user.is_active,
  });
  const [hubs, setHubs] = useState<Array<{ id: number; name: string; code: string; city: string }>>([]);
  const [changePassword, setChangePassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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

  const handleGeneratePassword = () => {
    const newPw = generateSecurePassword();
    setForm(f => ({ ...f, password: newPw }));
    setShowPassword(true);
    clearFieldError('password');
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      errs.email = emailCheck.message || 'Valid email address is required.';
    }

    if (changePassword && form.password) {
      const passCheck = validatePassword(form.password, true);
      if (!passCheck.valid) {
        errs.password = passCheck.message || 'New password must be min 8 chars with 1 uppercase and 1 digit.';
      }
    }

    if (form.full_name) {
      const nameCheck = validateFullName(form.full_name, 'Full Name', false);
      if (!nameCheck.valid) {
        errs.full_name = nameCheck.message || 'Please enter a valid full name.';
      }
    }

    if (form.phone) {
      const phoneCheck = validatePhone(form.phone, false);
      if (!phoneCheck.valid) {
        errs.phone = phoneCheck.message || 'Please enter a valid phone number.';
      }
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) return;

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        email: form.email.trim().toLowerCase(),
        full_name: form.full_name.trim() || null,
        phone: form.phone.trim() || null,
        role: form.role,
        hub_id: form.hub_id ? Number(form.hub_id) : null,
        is_active: form.is_active,
      };

      if (changePassword && form.password.trim()) {
        payload.password = form.password.trim();
      }

      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (changePassword && form.password.trim()) {
        setSuccessInfo(`Login credentials updated successfully. New password has been set for ${form.email}.`);
      } else {
        onDone();
        onClose();
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update employee details');
    } finally { setSaving(false); }
  };

  const copyUpdatedDetails = () => {
    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : 'Admin Portal';
    const text = `UNiEx Platform - Updated Login Credentials\n\nEmail: ${form.email}\nPassword: ${form.password}\nRole: ${form.role.replace(/_/g, ' ')}\nLogin URL: ${loginUrl}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (successInfo) {
    return (
      <Modal title="Credentials Updated Successfully" onClose={() => { onDone(); onClose(); }}>
        <div className="space-y-4">
          <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm mb-1">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>Password Changed Successfully</span>
            </div>
            <p className="text-xs text-emerald-700">{successInfo}</p>
          </div>

          <div className="bg-slate-900 text-slate-100 p-4 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">Email:</span>
              <span className="font-bold text-white select-all">{form.email}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-[var(--text-muted)]">New Password:</span>
              <span className="font-bold text-emerald-400 select-all">{form.password}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-[var(--text-muted)]">Role:</span>
              <span className="capitalize font-bold text-blue-300">{form.role.replace(/_/g, ' ')}</span>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={copyUpdatedDetails}
              className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied!' : 'Copy New Credentials'}</span>
            </button>
            <button
              type="button"
              onClick={() => { onDone(); onClose(); }}
              className="px-4 py-2.5 bg-[var(--bg-surface-hover)] hover:bg-gray-200 dark:bg-white/10 text-[var(--text-secondary)] rounded-xl text-xs font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`Edit Staff Credentials — ${user.email}`} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Login Email <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              clearFieldError('email');
            }}
            className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.email
                ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
            }`}
          />
          {fieldErrors.email && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.email}</span>
            </p>
          )}
        </div>

        {/* Password reset section */}
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={changePassword}
                onChange={(e) => {
                  setChangePassword(e.target.checked);
                  if (!e.target.checked) setForm(f => ({ ...f, password: '' }));
                }}
                className="w-4 h-4 text-[var(--brand-primary)] border-[var(--border-strong)] rounded"
              />
              <KeyRound size={14} className="text-amber-600" />
              <span>Reset / Change Login Password</span>
            </label>
            {changePassword && (
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="text-[11px] font-semibold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
              >
                <KeyRound size={12} />
                <span>Generate Password</span>
              </button>
            )}
          </div>

          {changePassword && (
            <div className="pt-1">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, password: e.target.value }));
                    clearFieldError('password');
                  }}
                  placeholder="Enter new employee password"
                  className={`w-full border rounded-xl pl-3 pr-10 py-2 text-sm font-mono focus:outline-none focus:ring-2 transition-colors bg-[var(--bg-card)] ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20'
                      : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {fieldErrors.password ? (
                <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{fieldErrors.password}</span>
                </p>
              ) : (
                <p className="text-[var(--text-muted)] text-[11px] mt-1">Leave blank to keep existing password.</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Full Name</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.full_name && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.full_name}</span>
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 dark:border-red-500/50 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20 dark:bg-red-500/10'
                  : 'border-[var(--border-soft)] focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            {fieldErrors.phone && (
              <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.phone}</span>
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">Assigned Role</label>
          <select
            value={form.role}
            onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
          >
            {[...STAFF_ROLES, 'customer'].map((r) => (
              <option key={r} value={r}>
                {r === 'operations' && 'Operations Staff — (Shipments, Booking, Manifest, Tracking, Hubs)'}
                {r === 'marketing' && 'Marketing Staff — (CRM, Leads, Pipeline, Quotes, Coupons, Blog)'}
                {r === 'crm' && 'CRM Sales Staff — (Leads, Pipeline, Follow-ups, Quotations, Tasks)'}
                {r === 'finance' && 'Finance Officer — (Invoices, Payments, Vendor Bills, Pricing, Reports)'}
                {r === 'hub_manager' && 'Hub Manager — (Hub Staff, Shipments Inwarding & Dispatch)'}
                {r === 'pickup_executive' && 'Pickup Executive — (Field pickups and cash collection)'}
                {r === 'driver' && 'Delivery Rider — (Delivery execution & run sheets)'}
                {r === 'admin' && 'Tenant Administrator — (Full Organisation Control)'}
                {r === 'customer' && 'Customer Account'}
              </option>
            ))}
          </select>
          {ROLE_DESCRIPTIONS[form.role] && (
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 p-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg">
              <strong className="text-[var(--text-secondary)]">Access Scope:</strong> {ROLE_DESCRIPTIONS[form.role]}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide mb-1">
            Assigned Hub
          </label>
          <select
            value={form.hub_id ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }))}
            className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
          >
            <option value="">No specific hub / Organisation-wide</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.code}) — {h.city}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[var(--text-muted)] mt-1">
            Staff and pickup executives attached to this hub handle pickups and operations specifically for this region.
          </p>
        </div>

        <div className="flex items-center justify-between p-3 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl">
          <div>
            <label htmlFor="is_active_toggle" className="text-xs font-bold text-[var(--text-primary)] block cursor-pointer">Account Status</label>
            <span className="text-[11px] text-[var(--text-muted)]">Active accounts can log in; deactivated accounts are immediately locked out.</span>
          </div>
          <input
            type="checkbox"
            id="is_active_toggle"
            checked={form.is_active}
            onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            className="w-5 h-5 text-[var(--brand-primary)] border-[var(--border-strong)] rounded cursor-pointer"
          />
        </div>

        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-[var(--border-soft)] text-[var(--text-secondary)] py-2.5 rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-60 flex items-center justify-center space-x-2 shadow-sm"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            <span>{saving ? 'Saving Changes…' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Shipment Documents Dropdown ─────────────────────────────────────────────

function ShipmentDocumentsDropdown({ shipment }: { shipment: AdminShipment }) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!shipment.awb_number) {
    return (
      <button
        type="button"
        disabled
        title="AWB not yet assigned — documents unavailable"
        className="flex items-center justify-center p-2 rounded-lg text-sm bg-[var(--bg-surface-hover)] text-[var(--text-muted)] border border-[var(--border-soft)] cursor-not-allowed opacity-60"
      >
        <Download size={14} />
      </button>
    );
  }

  const handleDownload = async (type: 'label' | 'awb' | 'kyc' | 'merged' | 'proforma') => {
    setDownloading(type);
    try {
      if (type === 'label') {
        await documentsApi.downloadLabel(shipment.id, shipment.booking_number);
      } else if (type === 'proforma') {
        await documentsApi.downloadProformaInvoice(shipment.id, shipment.booking_number);
      } else if (type === 'awb') {
        await documentsApi.downloadAwb(shipment.id, shipment.booking_number);
      } else if (type === 'kyc') {
        await documentsApi.downloadKyc(shipment.id, shipment.booking_number);
      } else if (type === 'merged') {
        await documentsApi.downloadMerged(shipment.id, shipment.booking_number);
      }
      setOpen(false);
    } catch (e: any) {
      alert(e?.message || `Failed to download ${type}`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="relative inline-block text-left">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Download shipment documents"
        className={`flex items-center gap-1 p-2 rounded-lg text-sm font-bold border transition-colors cursor-pointer shadow-2xs ${
          open
            ? 'bg-emerald-700 text-white border-emerald-800'
            : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30'
        }`}
      >
        <Download size={14} className={downloading ? 'animate-bounce' : ''} />
        <ChevronDown size={11} className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={dropdownRef}
          className="absolute right-0 top-full mt-1.5 w-64 bg-[#191f2e] border border-[#2a3145] rounded-xl shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100"
        >
          <button
            type="button"
            onClick={() => handleDownload('label')}
            disabled={downloading !== null}
            className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <span className="w-5 text-center text-sm">🏷️</span>
            <span>Shipping Label (4×6)</span>
            {downloading === 'label' && <RefreshCw size={12} className="ml-auto animate-spin" />}
          </button>
          <button
            type="button"
            onClick={() => handleDownload('proforma')}
            disabled={downloading !== null}
            className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <span className="w-5 text-center text-sm">📄</span>
            <span>Performa Invoice</span>
            {downloading === 'proforma' && <RefreshCw size={12} className="ml-auto animate-spin" />}
          </button>
          <button
            type="button"
            onClick={() => handleDownload('awb')}
            disabled={downloading !== null}
            className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <span className="w-5 text-center text-sm">✈️</span>
            <span>Airway Bill (AWB)</span>
            {downloading === 'awb' && <RefreshCw size={12} className="ml-auto animate-spin" />}
          </button>
          {shipment.has_kyc ? (
            <button
              type="button"
              onClick={() => handleDownload('kyc')}
              disabled={downloading !== null}
              className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#dfe2ea] hover:text-white hover:bg-[#141926] font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <span className="w-5 text-center text-sm">🪪</span>
              <span>KYC Document</span>
              {downloading === 'kyc' && <RefreshCw size={12} className="ml-auto animate-spin" />}
            </button>
          ) : (
            <div className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#64748b] cursor-not-allowed select-none">
              <span className="w-5 text-center text-sm">🪪</span>
              <span>KYC Document — not submitted</span>
            </div>
          )}
          <div className="h-px bg-[#2a3145] my-1 mx-1" />
          <button
            type="button"
            onClick={() => handleDownload('merged')}
            disabled={downloading !== null}
            className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold text-[#0a0d16] bg-[#3ddc84] hover:bg-[#2ec773] transition-colors cursor-pointer mt-1 disabled:opacity-50 shadow-xs"
          >
            <Download size={14} className={downloading === 'merged' ? 'animate-bounce' : ''} />
            <span>Download All (merged PDF)</span>
            {downloading === 'merged' && <RefreshCw size={12} className="ml-auto animate-spin text-[#0a0d16]" />}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Shipment Row ─────────────────────────────────────────────────────────────

function ShipmentRow({ shipment, onRefresh }: { shipment: AdminShipment; onRefresh: () => void }) {
  const [showTracking, setShowTracking] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [showPrintMenu, setShowPrintMenu] = useState(false);
  const [downloadingDoc, setDownloadingDoc] = useState<string | null>(null);
  const printMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (printMenuRef.current && !printMenuRef.current.contains(event.target as Node)) {
        setShowPrintMenu(false);
      }
    }
    if (showPrintMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showPrintMenu]);

  const getStatusBadgeColor = (st: string) => {
    // Monochromatic aesthetic: avoid rainbow colors.
    // Use subtle slate for standard states, and a slightly darker slate for terminal states.
    switch (st?.toLowerCase()) {
      case 'cancelled':
      case 'return_to_origin':
      case 'ndr':
        return 'bg-slate-200 dark:bg-white/10 text-[var(--text-primary)]';
      case 'delivered':
        return 'bg-slate-800 text-white';
      default:
        return 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] border border-[var(--border-soft)]';
    }
  };

  const downloadFileFromUrl = async (url: string, filename: string) => {
    if (url.startsWith('data:')) {
      try {
        const parts = url.split(';base64,');
        const contentType = parts[0].split(':')[1];
        const raw = window.atob(parts[1]);
        const uInt8Array = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) uInt8Array[i] = raw.charCodeAt(i);
        const blob = new Blob([uInt8Array], { type: contentType });
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(blobUrl);
        return;
      } catch (e) {
        console.error('Error downloading data URL', e);
      }
    }
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const fullUrl = url.startsWith('http') ? url : `${getApiBaseUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
    const res = await fetch(fullUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Failed to download (${res.status})`);
    }
    const blob = await res.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
  };

  const handleDownloadThermalLabel = async () => {
    setDownloadingDoc('label');
    try {
      await downloadFileFromUrl(
        `/api/shipments/${shipment.id}/label?booking_number=${encodeURIComponent(shipment.booking_number)}`,
        `Thermal_Label_${shipment.booking_number}.pdf`
      );
    } catch (err: any) {
      alert('Could not download 4x6 Thermal Label: ' + (err.message || 'Error'));
    } finally {
      setDownloadingDoc(null);
      setShowPrintMenu(false);
    }
  };

  const handleDownloadAwb = async () => {
    setDownloadingDoc('awb');
    try {
      await downloadFileFromUrl(
        `/api/shipments/${shipment.id}/awb?booking_number=${encodeURIComponent(shipment.booking_number)}`,
        `AWB_AeroBill_${shipment.booking_number}.pdf`
      );
    } catch (err: any) {
      alert('Could not download AWB Aero-Bill: ' + (err.message || 'Error'));
    } finally {
      setDownloadingDoc(null);
      setShowPrintMenu(false);
    }
  };

  const handleDownloadInvoice = async (docType: 'proforma') => {
    setDownloadingDoc(docType);
    const prefix = 'Performa_Invoice';
    try {
      const endpoint = `/api/shipments/${shipment.id}/proforma-invoice?booking_number=${encodeURIComponent(shipment.booking_number)}`;

      await downloadFileFromUrl(
        endpoint,
        `${prefix}_${shipment.booking_number}.pdf`
      );
    } catch (err: any) {
      alert(`Could not download ${prefix.replace(/_/g, ' ')}: ` + (err.message || 'Error'));
    } finally {
      setDownloadingDoc(null);
      setShowPrintMenu(false);
    }
  };

  const handleDownloadKYC = async () => {
    setDownloadingDoc('kyc');
    try {
      // Download single multi-page PDF containing all verified KYC documents for the customer
      await downloadFileFromUrl(
        `/api/shipments/${shipment.id}/kyc?booking_number=${encodeURIComponent(shipment.booking_number)}`,
        `KYC_Verified_Documents_${shipment.booking_number}.pdf`
      );
    } catch (err: any) {
      alert('Failed to retrieve KYC documents: ' + (err.message || 'Error'));
    } finally {
      setDownloadingDoc(null);
      setShowPrintMenu(false);
    }
  };

  const handleDownloadAllDocuments = async () => {
    setDownloadingDoc('all');
    try {
      // Single unified multi-page PDF pack containing AWB + Invoice + All Customer KYC Docs
      await downloadFileFromUrl(
        `/api/shipments/${shipment.id}/all-documents?booking_number=${encodeURIComponent(shipment.booking_number)}`,
        `Complete_Shipment_Pack_${shipment.booking_number}.pdf`
      );
    } catch (err: any) {
      alert('Error downloading complete document pack: ' + (err.message || 'Error'));
    } finally {
      setDownloadingDoc(null);
      setShowPrintMenu(false);
    }
  };

  return (
    <>
      <tr>
        <td className="cell-mono whitespace-nowrap">
          <button
            type="button"
            onClick={() => setShowDetail(true)}
            className="hover:underline flex items-center gap-1 cursor-pointer"
            title="Click to view shipment details"
          >
            {shipment.awb_number || shipment.booking_number}
          </button>
        </td>
        <td className="max-w-[150px] truncate" title={shipment.user_email || undefined}>
          {shipment.user_email ?? `#${shipment.customer_id}`}
        </td>
        <td className="whitespace-nowrap">
          <div className="flex flex-col">
            <div className="flex items-center gap-1">
              <span>{shipment.sender_city ?? '—'}</span>
              <span className="text-[var(--text-muted)]">→</span>
              <span className="font-semibold text-[var(--text-primary)]">{shipment.receiver_country}</span>
            </div>
            {(shipment.receiver_address_pending || shipment.sender_address_pending || (shipment as any).is_address_pending) && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-800 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 px-1.5 py-0.2 rounded w-fit mt-0.5 shadow-2xs">
                ⚠️ Address Pending
              </span>
            )}
          </div>
        </td>
        <td>{shipment.courier_name ?? '—'}</td>
        <td className="cell-num">{shipment.chargeable_weight ?? shipment.actual_weight} kg</td>
        <td className="cell-sub whitespace-nowrap">{new Date(shipment.created_at).toLocaleDateString('en-IN')}</td>
        <td className="cell-num">
          {(shipment.total_price ?? shipment.declared_value) != null ? `₹${(shipment.total_price ?? shipment.declared_value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '—'}
        </td>
        <td className="whitespace-nowrap">
          <div className="flex flex-col items-start gap-1">
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border shadow-2xs ${getStatusBadgeColor(shipment.status)}`}>
              {formatLabel(shipment.status)}
            </span>
            {(() => {
              const isTerminal = ['delivered', 'cancelled', 'return_to_origin', 'returned'].includes(shipment.status);
              if (isTerminal) return null;

              const anyS = shipment as any;
              const addrPending = Boolean(anyS.is_address_pending || shipment.sender_address_pending || shipment.receiver_address_pending);
              const kycPending = anyS.is_kyc_completed === false || (shipment.kyc_status && shipment.kyc_status !== 'verified' && shipment.kyc_status !== 'approved');
              const isCash = ['cash_on_pickup', 'pay_on_pickup'].includes(shipment.payment_mode || '');
              const payPending = typeof anyS.is_payment_pending === 'boolean'
                ? anyS.is_payment_pending
                : (isCash ? !['paid', 'cash_collected'].includes(shipment.payment_status || '') : shipment.payment_status !== 'paid');

              if (!addrPending && !kycPending && !payPending) return null;

              return (
                <div className="flex flex-col gap-0.5 mt-0.5">
                  {addrPending && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block animate-pulse" />
                      Address Gated
                    </span>
                  )}
                  {kycPending && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
                      KYC Pending
                    </span>
                  )}
                  {payPending && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-600 dark:text-orange-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-500 inline-block" />
                      Payment Due
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
        </td>
        <td>
          <div className="flex items-center justify-end gap-1.5">
            <button
              onClick={() => setShowDetail(true)}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--brand-primary)] hover:bg-[var(--brand-light)] rounded-md transition-colors"
              title="View Details"
            >
              <FileText size={16} />
            </button>
            <button onClick={() => setShowTracking(true)}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--brand-primary)] hover:bg-[var(--brand-light)] rounded-md transition-colors"
              title="Add Tracking Event"
            >
              <Plus size={16} />
            </button>

            {/* Print Dropdown Menu */}
            <div className="relative inline-block" ref={printMenuRef}>
              <button
                type="button"
                onClick={() => setShowPrintMenu(prev => !prev)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-md transition-colors flex items-center"
                title="Print Documents"
              >
                {downloadingDoc ? (
                  <RefreshCw size={16} className="animate-spin text-[var(--brand-primary)]" />
                ) : (
                  <Printer size={16} />
                )}
                <ChevronDown size={12} className={`ml-0.5 opacity-60 transition-transform ${showPrintMenu ? 'rotate-180' : ''}`} />
              </button>

              {showPrintMenu && (
                <div className="premium-bezel absolute right-0 top-full mt-1.5 w-64 z-50 py-1.5 text-xs text-[var(--text-primary)] animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1.5 border-b border-slate-100 dark:border-white/10 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                    Shipment Documents
                  </div>
                  
                  {/* 1. All Documents Combined */}
                  <button
                    type="button"
                    onClick={handleDownloadAllDocuments}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--brand-light)] text-[var(--text-primary)] font-black flex items-center justify-between transition-colors border-b border-slate-100 dark:border-white/10 cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Layers size={13} className="text-[var(--brand-primary)]" />
                      <span>All Documents (Combined)</span>
                    </div>
                    <span className="text-[9px] bg-[var(--brand-light)] text-[var(--brand-hover)] px-1.5 py-0.5 rounded font-bold">PDF Pack</span>
                  </button>

                  {/* 2. 4x6 Thermal Label */}
                  <button
                    type="button"
                    onClick={handleDownloadThermalLabel}
                    className="w-full text-left px-3 py-2 hover:bg-amber-50 dark:bg-amber-500/15 dark:hover:bg-amber-500/10 text-amber-950 dark:text-amber-300 font-semibold flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Tag size={13} className="text-amber-600" />
                      <span>Thermal Shipping Label (4x6)</span>
                    </div>
                    <span className="text-[9px] bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-400 px-1.5 py-0.5 rounded font-bold">Sticker</span>
                  </button>

                  {/* 3. AWB / Aero-Bill */}
                  <button
                    type="button"
                    onClick={handleDownloadAwb}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--bg-surface)] flex items-center gap-2 transition-colors font-semibold cursor-pointer"
                  >
                    <FileText size={13} className="text-[var(--text-muted)]" />
                    <span>Aero-Bill / AWB Shipping Label</span>
                  </button>

                  {/* 4. Performa Invoice */}
                  <button
                    type="button"
                    onClick={() => handleDownloadInvoice('proforma')}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--bg-surface)] flex items-center gap-2 transition-colors font-semibold cursor-pointer"
                  >
                    <FileText size={13} className="text-[var(--text-muted)]" />
                    <span>Performa Invoice</span>
                  </button>

                  {/* 5. KYC Documents */}
                  <button
                    type="button"
                    onClick={handleDownloadKYC}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--bg-surface)] flex items-center gap-2 transition-colors font-semibold border-t border-slate-100 dark:border-white/10 text-indigo-900 cursor-pointer"
                  >
                    <ShieldCheck size={13} className="text-indigo-600" />
                    <span>Customer KYC Document</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          {showTracking && <AddTrackingModal shipmentId={shipment.id} bookingNumber={shipment.booking_number} onClose={() => setShowTracking(false)} onDone={onRefresh} />}
          {showDetail && <ShipmentDetailModal shipment={shipment} onClose={() => setShowDetail(false)} onRefresh={onRefresh} />}
        </td>
      </tr>
    </>
  );
}

// ─── Dashboard Section ────────────────────────────────────────────────────────


// ─── Shipments Section ────────────────────────────────────────────────────────

export { default as ShipmentsSection } from './components/ShipmentsSection';

// ─── Reports Section ──────────────────────────────────────────────────────────

export function ReportsSection() {
  const [period, setPeriod] = useState('30d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isCustomRange, setIsCustomRange] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');

  const [overview, setOverview] = useState<ReportsOverview | null>(null);
  const [shipmentReport, setShipmentReport] = useState<(ReportsShipments & { orders?: any[]; total_count?: number; total_revenue?: number }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true); setError('');
    const query = isCustomRange && fromDate && toDate
      ? `from_date=${fromDate}&to_date=${toDate}`
      : `period=${period}`;

    Promise.all([
      apiFetch<ReportsOverview>('/api/admin/reports/overview'),
      apiFetch<ReportsShipments & { orders?: any[]; total_count?: number; total_revenue?: number }>(`/api/admin/reports/shipments?${query}`),
    ])
      .then(([ov, sr]) => { setOverview(ov); setShipmentReport(sr); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [period, fromDate, toDate, isCustomRange]);

  useEffect(() => { load(); }, [load]);

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const periods = [
    { value: '7d', label: '7 days' },
    { value: '30d', label: '30 days' },
    { value: '90d', label: '90 days' },
    { value: 'all', label: 'All time' },
  ];

  const filteredOrders = (shipmentReport?.orders || []).filter(o => {
    if (!orderSearch.trim()) return true;
    const q = orderSearch.toLowerCase();
    return (
      (o.booking_number || '').toLowerCase().includes(q) ||
      (o.sender_name || '').toLowerCase().includes(q) ||
      (o.sender_city || '').toLowerCase().includes(q) ||
      (o.receiver_name || '').toLowerCase().includes(q) ||
      (o.receiver_country || '').toLowerCase().includes(q) ||
      (o.courier_name || '').toLowerCase().includes(q) ||
      (o.status || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col gap-5">
      <PageIntro
        icon={BarChart3}
        title="Financial Reports"
        description="Revenue, shipment volume, and performance trends"
        stat={overview ? `${fmtCurr(overview.total_revenue)} all-time revenue` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {/* ── Left Side Date Range Filter (From / To) ── */}
            <div className="premium-bezel flex items-center gap-1.5 px-3 py-1.5 text-xs">
              <Calendar size={14} className="text-[var(--text-muted)] shrink-0" />
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    if (e.target.value && toDate) setIsCustomRange(true);
                  }}
                  className="text-xs font-semibold text-[var(--text-primary)] bg-transparent focus:outline-none cursor-pointer"
                />
              </div>
              <span className="text-slate-300 dark:text-slate-600 font-bold">→</span>
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    if (fromDate && e.target.value) setIsCustomRange(true);
                  }}
                  className="text-xs font-semibold text-[var(--text-primary)] bg-transparent focus:outline-none cursor-pointer"
                />
              </div>
              {fromDate && toDate && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomRange(true);
                    load();
                  }}
                  className="ml-1 px-2.5 py-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer shadow-2xs"
                >
                  Apply Range
                </button>
              )}
              {(fromDate || toDate || isCustomRange) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setIsCustomRange(false);
                    setPeriod('30d');
                  }}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] font-bold px-1.5 py-0.5 rounded hover:bg-[var(--bg-surface-hover)] transition-colors"
                  title="Clear custom range"
                >
                  ✕
                </button>
              )}
            </div>

            {/* ── Preset Period Seg Control ── */}
            <div className="seg-control">
              {periods.map(p => (
                <button
                  key={p.value}
                  onClick={() => {
                    setIsCustomRange(false);
                    setPeriod(p.value);
                  }}
                  className={`seg-control__item ${!isCustomRange && period === p.value ? 'seg-control__item--active' : ''}`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        }
      />

      {error && (
        <div className="alert alert-error flex items-center gap-2">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <RefreshCw size={22} className="text-[var(--brand-hover)] animate-spin" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Revenue KPIs for Selected Date Range / Period */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="stat-card stat-card--emerald">
              <div className="text-xs font-medium text-[var(--text-muted)] mb-1">
                {isCustomRange ? 'Selected Range Revenue' : `${period.toUpperCase()} Period Revenue`}
              </div>
              <div className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                {shipmentReport?.total_revenue != null ? fmtCurr(shipmentReport.total_revenue) : (overview ? fmtCurr(overview.total_revenue) : '₹0')}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                {isCustomRange ? `${fromDate} to ${toDate}` : `${period} active window`}
              </div>
            </div>

            <div className="stat-card stat-card--sky">
              <div className="text-xs font-medium text-[var(--text-muted)] mb-1">Orders / Shipments</div>
              <div className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                {shipmentReport?.total_count != null ? shipmentReport.total_count : (overview?.total_shipments || 0)}
              </div>
              <div className="text-[11px] text-sky-700 font-semibold mt-1">Booked in selected timeframe</div>
            </div>

            <div className="stat-card stat-card--indigo">
              <div className="text-xs font-medium text-[var(--text-muted)] mb-1">All-Time Gross Volume</div>
              <div className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                {overview ? fmtCurr(overview.total_revenue) : '₹0'}
              </div>
              <div className="text-[11px] text-indigo-700 font-semibold mt-1">
                {overview?.total_shipments || 0} total shipments network-wide
              </div>
            </div>

            <div className="stat-card stat-card--amber">
              <div className="text-xs font-medium text-[var(--text-muted)] mb-1">Top Active Destination</div>
              <div className="text-2xl font-extrabold text-[var(--text-primary)] truncate">
                {shipmentReport?.by_country?.[0]?.country || 'United States'}
              </div>
              <div className="text-[11px] text-amber-700 font-semibold mt-1">
                {shipmentReport?.by_country?.[0]?.count || 0} shipments ({fmtCurr(shipmentReport?.by_country?.[0]?.revenue || 0)})
              </div>
            </div>
          </div>

          {/* Country and Courier tables */}
          {shipmentReport && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* By Country */}
              <div className="table-card">
                <div className="table-card__toolbar">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Globe size={15} className="text-[var(--brand-hover)]" /> Revenue By Destination
                  </h3>
                </div>
                {shipmentReport.by_country.length === 0 ? (
                  <div className="p-6 text-center text-[var(--text-muted)] text-sm">No shipments in this selected date range</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Country</th>
                          <th className="text-right">Shipments</th>
                          <th className="text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shipmentReport.by_country.slice(0, 10).map((r) => (
                          <tr key={r.country}>
                            <td className="font-medium text-[var(--text-primary)]">{r.country}</td>
                            <td className="cell-num">{r.count}</td>
                            <td className="cell-num">{fmtCurr(r.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* By Courier */}
              <div className="table-card">
                <div className="table-card__toolbar">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Truck size={15} className="text-[var(--brand-hover)]" /> Revenue By Carrier / Courier
                  </h3>
                </div>
                {shipmentReport.by_courier.length === 0 ? (
                  <div className="p-6 text-center text-[var(--text-muted)] text-sm">No carrier activity in this selected date range</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Courier</th>
                          <th className="text-right">Shipments</th>
                          <th className="text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shipmentReport.by_courier.map((r) => (
                          <tr key={r.courier}>
                            <td className="font-medium text-[var(--text-primary)]">{r.courier}</td>
                            <td className="cell-num">{r.count}</td>
                            <td className="cell-num">{fmtCurr(r.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Status breakdown */}
          {shipmentReport && shipmentReport.by_status.length > 0 && (
            <div className="table-card">
              <div className="table-card__toolbar">
                <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <BarChart3 size={15} className="text-[var(--brand-hover)]" /> Status Breakdown in Range
                </h3>
              </div>
              <div className="p-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {shipmentReport.by_status.map((r) => (
                    <div key={r.status} className="stat-card !p-3 text-center">
                      <div className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">{r.count}</div>
                      <div className="text-xs text-[var(--text-muted)] capitalize mt-0.5">{r.status.replace(/_/g, ' ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── Orders & Transactions in Selected Date Range ── */}
          {shipmentReport?.orders && shipmentReport.orders.length > 0 && (
            <div className="table-card">
              <div className="table-card__toolbar flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <Package size={16} className="text-[var(--brand-hover)]" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Orders in Selected Date Range ({filteredOrders.length})
                  </h3>
                </div>
                <div className="relative w-full sm:w-64">
                  <input
                    type="search"
                    placeholder="Search AWB #, sender, country…"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    className="w-full text-xs pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-soft)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 focus:border-[var(--brand-primary)]"
                  />
                  <Search size={13} className="absolute left-2.5 top-2.5 text-[var(--text-muted)] pointer-events-none" />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>AWB #</th>
                      <th>Sender / Origin</th>
                      <th>Consignee / Destination</th>
                      <th>Courier</th>
                      <th>Booking Date</th>
                      <th className="text-right">Amount</th>
                      <th className="text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="font-mono font-bold text-[var(--brand-hover)]">{o.booking_number}</td>
                        <td>
                          <div className="font-semibold text-[var(--text-primary)]">{o.sender_name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{o.sender_city || 'Origin'}</div>
                        </td>
                        <td>
                          <div className="font-semibold text-[var(--text-primary)]">{o.receiver_name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{o.receiver_country}</div>
                        </td>
                        <td className="text-[var(--text-secondary)] font-medium">{o.courier_name || 'Standard'}</td>
                        <td className="text-[var(--text-muted)] whitespace-nowrap text-xs">
                          {o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="cell-num font-bold text-[var(--text-primary)]">
                          {o.total_price ? fmtCurr(o.total_price) : '₹0'}
                        </td>
                        <td className="text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[var(--brand-light)] text-[var(--brand-hover)]">
                            {formatLabel(o.status || '')}
                          </span>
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
    </div>
  );
}


// ─── Staff Management Section ─────────────────────────────────────────────────

export function StaffSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [roleFilter, setRoleFilter] = useState('');

  const [colFilters, setColFilters] = useState({
    email: '',
    name: '',
    phone: '',
    role: '',
    status: '',
  });
  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminUser[]>('/api/admin/users')
      .then(setUsers)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const filtered = roleFilter ? users.filter((u) => u.role === roleFilter) : users;
  
  const staffOnly = filtered.filter((u) => {
    if (u.role === 'customer') return false;
    if (colFilters.email && !(u.email ?? '').toLowerCase().includes(colFilters.email.trim().toLowerCase())) return false;
    if (colFilters.name && !(u.full_name ?? '').toLowerCase().includes(colFilters.name.trim().toLowerCase())) return false;
    if (colFilters.phone && !(u.phone ?? '').toLowerCase().includes(colFilters.phone.trim().toLowerCase())) return false;
    if (colFilters.role && u.role !== colFilters.role) return false;
    if (colFilters.status && (colFilters.status === 'active' ? !u.is_active : u.is_active)) return false;
    return true;
  });

  const sortedStaff = [...staffOnly].sort((a, b) => {
    let valA: any;
    let valB: any;

    switch (sortField) {
      case 'email': valA = a.email || ''; valB = b.email || ''; break;
      case 'name': valA = a.full_name || ''; valB = b.full_name || ''; break;
      case 'phone': valA = a.phone || ''; valB = b.phone || ''; break;
      case 'role': valA = a.role || ''; valB = b.role || ''; break;
      case 'status': valA = a.is_active ? 1 : 0; valB = b.is_active ? 1 : 0; return sortOrder === 'asc' ? valA - valB : valB - valA;
      case 'created_at':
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

  const totalStaffCount = users.filter(u => u.role !== 'customer').length;
  const activeStaffCount = users.filter(u => u.role !== 'customer' && u.is_active).length;
  const opsStaffCount = users.filter(u => ['operations', 'pickup_executive', 'driver'].includes(u.role)).length;
  const hubAndAdminCount = users.filter(u => ['hub_manager', 'admin', 'superadmin', 'finance'].includes(u.role)).length;

  const staffKpis: { label: string; value: number; icon: any; tone: Tone }[] = [
    { label: 'Total Staff', value: totalStaffCount, icon: Users, tone: 'indigo' },
    { label: 'Active Staff', value: activeStaffCount, icon: CheckCircle, tone: 'brand' },
    { label: 'Operations & Field', value: opsStaffCount, icon: Truck, tone: 'sky' },
    { label: 'Hub Managers & Admin', value: hubAndAdminCount, icon: Building2, tone: 'violet' },
  ];

  const ROLE_TABS = [
    { id: '', label: 'All Staff' },
    { id: 'operations', label: 'Operations' },
    { id: 'hub_manager', label: 'Hub Managers' },
    { id: 'pickup_executive', label: 'Pickup Executives' },
    { id: 'driver', label: 'Drivers' },
    { id: 'finance', label: 'Finance' },
    { id: 'admin', label: 'Admins' },
  ];

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={UserCog}
        title="Staff & Internal Team"
        description="Create and manage internal staff accounts, assign organisation roles, and manage system access permissions."
        stat={`${sortedStaff.length} staff members`}
        actions={
          <div className="flex items-center gap-2">
            <button onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button onClick={() => setShowCreate(true)} className="btn-primary">
              <Plus size={14} />
              <span>Add Staff</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* ── CRM Contiguous KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {staffKpis.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : c.value}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card (CRM Design) ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        {/* Role Underline Navigation Tabs */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Role Tabs">
            {ROLE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  roleFilter === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {activeFilterCount > 0 && (
            <button
              onClick={() => setColFilters({ email: '', name: '', phone: '', role: '', status: '' })}
              className="text-xs text-[var(--brand-primary)] hover:underline font-semibold cursor-pointer shrink-0"
            >
              Clear Filters ({activeFilterCount})
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <RefreshCw size={26} className="text-[var(--brand-primary)] animate-spin" />
            <span className="text-xs font-medium">Loading staff directory...</span>
          </div>
        ) : sortedStaff.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <UserCog size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Staff Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">No staff members match the selected filter criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]">
                <tr>
                  <th onClick={() => handleSort('email')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Email {sortField === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('name')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Name {sortField === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('phone')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Phone {sortField === 'phone' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('role')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Role {sortField === 'role' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Assigned Hub</th>
                  <th onClick={() => handleSort('status')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('created_at')} className="px-3 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Joined {sortField === 'created_at' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap min-w-[100px]">Actions</th>
                </tr>

                {/* Inline filter inputs */}
                <tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter email..."
                      value={colFilters.email}
                      onChange={e => setColFilters(f => ({ ...f, email: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter name..."
                      value={colFilters.name}
                      onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter phone..."
                      value={colFilters.phone}
                      onChange={e => setColFilters(f => ({ ...f, phone: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <select
                      value={colFilters.role}
                      onChange={e => setColFilters(f => ({ ...f, role: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] outline-none"
                    >
                      <option value="">All Roles</option>
                      {STAFF_ROLES.map(r => <option key={r} value={r}>{formatLabel(r)}</option>)}
                    </select>
                  </td>
                  <td className="p-1.5"></td>
                  <td className="p-1.5">
                    <select
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] outline-none"
                    >
                      <option value="">All Statuses</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </td>
                  <td className="p-1.5"></td>
                  <td className="p-1.5"></td>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {sortedStaff.map((u) => (
                  <tr key={u.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{u.email}</td>
                    <td className="px-3 py-3 text-[var(--text-secondary)] whitespace-nowrap">{u.full_name ?? '—'}</td>
                    <td className="px-3 py-3 text-[var(--text-secondary)] text-xs font-mono whitespace-nowrap">{u.phone ?? '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap"><RoleBadge role={u.role} /></td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {u.hub_name ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 bg-sky-50 dark:bg-sky-500/10 dark:text-sky-300 border border-sky-200 dark:border-sky-500/20 px-2.5 py-0.5 rounded-full">
                          <Building2 size={11} className="text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>{u.hub_name}</span>
                          <span className="text-[10px] text-sky-500 font-mono">({u.hub_code})</span>
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        u.is_active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                          : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                      }`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--text-muted)] font-mono whitespace-nowrap tabular-nums">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap min-w-[100px]">
                      <button
                        onClick={() => setEditUser(u)}
                        className="text-xs font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && sortedStaff.length > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {sortedStaff.length} of {totalStaffCount} staff members</span>
          </div>
        )}
      </div>

      {showCreate && <CreateStaffModal onClose={() => setShowCreate(false)} onDone={load} />}
      {editUser && <EditStaffModal user={editUser} onClose={() => setEditUser(null)} onDone={load} />}
    </div>
  );
}

// ─── Customers Section ────────────────────────────────────────────────────────

export function CustomersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const [colFilters, setColFilters] = useState({
    email: '',
    name: '',
    phone: '',
    status: '',
  });
  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminUser[]>('/api/admin/users')
      .then((all) => setUsers(all.filter((u) => u.role === 'customer')))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const handleToggleActive = async (u: AdminUser) => {
    setTogglingId(u.id);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update customer status');
    } finally {
      setTogglingId(null);
    }
  };

  const totalCustomers = users.length;
  const activeCustomers = users.filter((u) => u.is_active).length;
  const inactiveCustomers = users.filter((u) => !u.is_active).length;
  const newCustomers = users.filter((u) => {
    if (!u.created_at) return false;
    const d = new Date(u.created_at);
    return Date.now() - d.getTime() < 30 * 24 * 60 * 60 * 1000;
  }).length;

  const customerKpis: { label: string; value: number; icon: any; tone: Tone }[] = [
    { label: 'Total Customers', value: totalCustomers, icon: Users, tone: 'indigo' },
    { label: 'Active Accounts', value: activeCustomers, icon: CheckCircle, tone: 'brand' },
    { label: 'Inactive / Suspended', value: inactiveCustomers, icon: UserX, tone: 'red' },
    { label: 'New (Last 30 Days)', value: newCustomers, icon: Clock, tone: 'sky' },
  ];

  const CUSTOMER_TABS: { id: 'all' | 'active' | 'inactive'; label: string; count: number }[] = [
    { id: 'all', label: 'All Customers', count: totalCustomers },
    { id: 'active', label: 'Active Accounts', count: activeCustomers },
    { id: 'inactive', label: 'Inactive / Suspended', count: inactiveCustomers },
  ];

  const filtered = users.filter((u) => {
    if (statusFilter === 'active' && !u.is_active) return false;
    if (statusFilter === 'inactive' && u.is_active) return false;
    if (searchQ && !((u.email ?? '') + (u.full_name ?? '') + (u.phone ?? '')).toLowerCase().includes(searchQ.trim().toLowerCase())) return false;
    if (colFilters.email && !(u.email ?? '').toLowerCase().includes(colFilters.email.trim().toLowerCase())) return false;
    if (colFilters.name && !(u.full_name ?? '').toLowerCase().includes(colFilters.name.trim().toLowerCase())) return false;
    if (colFilters.phone && !(u.phone ?? '').toLowerCase().includes(colFilters.phone.trim().toLowerCase())) return false;
    if (colFilters.status && (colFilters.status === 'active' ? !u.is_active : u.is_active)) return false;
    return true;
  });

  const sortedCustomers = [...filtered].sort((a, b) => {
    let valA: any;
    let valB: any;

    switch (sortField) {
      case 'email': valA = a.email || ''; valB = b.email || ''; break;
      case 'name': valA = a.full_name || ''; valB = b.full_name || ''; break;
      case 'phone': valA = a.phone || ''; valB = b.phone || ''; break;
      case 'status': valA = a.is_active ? 1 : 0; valB = b.is_active ? 1 : 0; return sortOrder === 'asc' ? valA - valB : valB - valA;
      case 'created_at':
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
  const activeCustomersCount = users.filter((u) => u.is_active).length;
  const inactiveCustomersCount = users.length - activeCustomersCount;

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={Users}
        title="Customers Directory"
        description="Browse registered customer accounts, view 360 customer profiles, and manage system access."
        stat={`${sortedCustomers.length} customers`}
        actions={
          <button onClick={load} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* ── CRM Contiguous KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {customerKpis.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : c.value}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card (CRM Design) ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        {/* Status Underline Navigation Tabs & Controls */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Customer Tabs">
            {CUSTOMER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors flex items-center gap-2 ${
                  statusFilter === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                    : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search customers..."
                className="w-56 pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
            {(activeFilterCount > 0 || searchQ) && (
              <button
                onClick={() => {
                  setSearchQ('');
                  setColFilters({ email: '', name: '', phone: '', status: '' });
                }}
                className="text-xs text-[var(--brand-primary)] hover:underline font-semibold cursor-pointer shrink-0"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <RefreshCw size={26} className="text-[var(--brand-primary)] animate-spin" />
            <span className="text-xs font-medium">Loading customer directory...</span>
          </div>
        ) : sortedCustomers.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <Users size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Customers Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
              {searchQ || activeFilterCount > 0
                ? 'No customer accounts match the current filter criteria.'
                : 'No customer accounts registered yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[54rem] text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]">
                <tr>
                  <th className="px-4 py-3 font-medium w-12 text-center">#</th>
                  <th onClick={() => handleSort('email')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Email {sortField === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('name')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Name {sortField === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('phone')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Phone {sortField === 'phone' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('status')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('created_at')} className="px-4 py-3 font-medium cursor-pointer hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                    Joined {sortField === 'created_at' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap min-w-[150px]">Actions</th>
                </tr>
                {/* Column Filter row */}
                <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/60">
                  <th className="p-1.5"></th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter email..."
                      value={colFilters.email}
                      onChange={e => setColFilters(f => ({ ...f, email: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter name..."
                      value={colFilters.name}
                      onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter phone..."
                      value={colFilters.phone}
                      onChange={e => setColFilters(f => ({ ...f, phone: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="p-1.5">
                    <select
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-xs focus:outline-none focus:border-[var(--brand-primary)] text-[var(--text-primary)]"
                    >
                      <option value="">All</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </th>
                  <th className="p-1.5"></th>
                  <th className="p-1.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {sortedCustomers.map((u, idx) => (
                  <tr key={u.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] font-mono text-center">{idx + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{u.email}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{u.full_name ?? '—'}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] font-mono whitespace-nowrap">{u.phone ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        u.is_active
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400'
                      }`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] font-mono whitespace-nowrap tabular-nums">
                      {new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap min-w-[150px]">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => setSelectedCustomerId(u.id)}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                        >
                          Customer 360
                        </button>
                        <button
                          onClick={() => handleToggleActive(u)}
                          disabled={togglingId === u.id}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-50 cursor-pointer ${
                            u.is_active
                              ? 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:bg-rose-500/15 dark:border-rose-900/40 dark:hover:bg-rose-900/20'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:bg-emerald-500/15 dark:border-emerald-900/40 dark:hover:bg-emerald-900/20'
                          }`}
                        >
                          {togglingId === u.id ? '…' : u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && sortedCustomers.length > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {sortedCustomers.length} of {totalCustomers} customers</span>
          </div>
        )}
      </div>

      {selectedCustomerId && (
        <Customer360Modal
          customerId={selectedCustomerId}
          onClose={() => setSelectedCustomerId(null)}
        />
      )}
    </div>
  );
}

// ─── Support Helpdesk Section ──────────────────────────────────────────────────

export function SupportSection() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [staffReply, setStaffReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [ticketActionError, setTicketActionError] = useState('');

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await supportApi.adminAll(filterStatus === 'all' ? undefined : filterStatus);
      setTickets(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !staffReply.trim()) return;
    setSendingReply(true);
    setTicketActionError('');
    try {
      await supportApi.reply(activeTicket.id, staffReply.trim());
      setStaffReply('');
      const updated = await supportApi.getTicket(activeTicket.id);
      setActiveTicket(updated);
      fetchTickets();
    } catch (e: unknown) {
      setTicketActionError(e instanceof Error ? e.message : 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!activeTicket) return;
    setUpdatingStatus(true);
    setTicketActionError('');
    try {
      const updated = await supportApi.adminUpdateStatus(activeTicket.id, newStatus);
      setActiveTicket(updated);
      fetchTickets();
    } catch (e: unknown) {
      setTicketActionError(e instanceof Error ? e.message : 'Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageIntro
        icon={MessageSquare}
        title="Support Helpdesk"
        description="Manage inquiries, claims, pickup issues, and reply to customers."
        actions={
          <>
            <div className="seg-control">
              {['open', 'in_progress', 'resolved', 'closed', 'all'].map((s) => (
                <button
                  key={s}
                  onClick={() => setFilterStatus(s)}
                  className={`seg-control__item ${filterStatus === s ? 'seg-control__item--active' : ''}`}
                >
                  {s.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            <button onClick={fetchTickets} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-fuchsia-800 to-fuchsia-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Tickets In View</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <MessageSquare size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : tickets.length}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">Matching current filter</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-rose-50 dark:bg-rose-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Urgent / High</span>
                <IconChip icon={AlertCircle} tone="rose" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : tickets.filter((t) => t.priority === 'urgent' || t.priority === 'critical' || t.priority === 'high').length}
              </span>
              <span className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">Needs priority handling</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">In Progress</span>
                <IconChip icon={RefreshCw} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : tickets.filter((t) => t.status === 'in_progress').length}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">Being worked on</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Resolved / Closed</span>
                <IconChip icon={CheckCircle2} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Done with customer</span>
            </div>
          </li>
        </ul>
      </div>

      <div className="table-card">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <RefreshCw size={22} className="text-[var(--brand-hover)] animate-spin" />
          </div>
        ) : error ? (
          <div className="alert alert-error m-4 text-center">{error}</div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-[var(--text-muted)]">
            <MessageSquare size={36} className="mb-3 text-[var(--text-muted)]" />
            <p className="font-medium text-sm">No {filterStatus !== 'all' ? filterStatus.replace(/_/g, ' ') : ''} tickets</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>Customer</th>
                  <th>Contact Info</th>
                  <th>Subject</th>
                  <th>Source</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id}>
                    <td className="cell-mono text-[var(--brand-hover)]">{t.ticket_number}</td>
                    <td>
                      <div className="font-semibold text-[var(--text-primary)]">{t.user_name || 'Customer'}</div>
                      <div className="cell-sub">{t.user_email || (t.user_id ? `#${t.user_id}` : 'Guest')}</div>
                    </td>
                    <td>
                      {t.user_phone ? (
                        <div className="text-xs font-medium text-[var(--text-secondary)]">{t.user_phone}</div>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)] italic">No phone</span>
                      )}
                    </td>
                    <td className="font-medium text-[var(--text-primary)] max-w-xs truncate">{t.subject}</td>
                    <td>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]">
                        {t.source ? t.source.replace(/_/g, ' ') : 'Contact'}
                      </span>
                    </td>
                    <td>
                      <span className={`text-xs font-bold uppercase ${t.priority === 'urgent' || t.priority === 'critical' ? 'text-red-600 font-black' : t.priority === 'high' ? 'text-[var(--brand-hover)]' : 'text-[var(--text-secondary)]'}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${t.status === 'resolved' || t.status === 'closed' ? 'badge-green' : t.status === 'in_progress' ? 'badge-blue' : 'badge-amber'}`}>
                        {t.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="text-xs text-[var(--text-muted)]">{new Date(t.updated_at).toLocaleDateString('en-IN')}</td>
                    <td className="text-right">
                      <button
                        onClick={() => { setActiveTicket(t); setTicketActionError(''); }}
                        className="btn-outline py-1.5 px-3 text-xs"
                      >
                        Respond ({t.replies.length})
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ticket Reply Modal */}
      {activeTicket && (
        <Modal wide title={`Support Desk — ${activeTicket.ticket_number}`} onClose={() => setActiveTicket(null)}>
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-white/10">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--text-muted)] font-bold uppercase">Customer: {activeTicket.user_name || 'Guest'}</span>
                  {activeTicket.source && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                      {activeTicket.source.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                <h4 className="text-base font-bold text-[var(--text-primary)] mt-0.5">{activeTicket.subject}</h4>
                <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)] mt-1">
                  {activeTicket.user_email && <span>Email: <a href={`mailto:${activeTicket.user_email}`} className="text-blue-600 underline font-medium">{activeTicket.user_email}</a></span>}
                  {activeTicket.user_phone && <span>Phone: <a href={`tel:${activeTicket.user_phone}`} className="text-emerald-700 underline font-medium">{activeTicket.user_phone}</a></span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  disabled={updatingStatus}
                  value={activeTicket.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className="premium-bezel text-xs px-2.5 py-1.5 font-bold text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] p-4 rounded-2xl border border-gray-100 dark:border-white/10">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)] mb-1">Customer Message / Query:</div>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">{activeTicket.message}</p>
            </div>

            {/* Reply thread */}
            <div className="space-y-2.5 max-h-56 overflow-y-auto">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)] tracking-wider">Responses ({activeTicket.replies.length})</div>
              {activeTicket.replies.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] italic">No responses recorded yet.</p>
              ) : (
                activeTicket.replies.map((r: any) => (
                  <div
                    key={r.id}
                    className={`p-3 rounded-xl text-xs ${r.is_staff_reply
                      ? 'bg-[var(--brand-light)] text-[var(--text-primary)] ml-6 border border-[var(--brand-primary)]/20'
                      : 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] mr-6'
                      }`}
                  >
                    <div className="flex items-center justify-between font-bold mb-1">
                      <span>{r.is_staff_reply ? 'UniEx Staff Desk' : 'Customer'}</span>
                      <span className="text-[10px] font-normal text-[var(--text-muted)]">{new Date(r.created_at).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="leading-relaxed">{r.message}</p>
                  </div>
                ))
              )}
            </div>

            {ticketActionError && (
              <div className="flex items-center gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-400">
                <AlertCircle size={13} className="flex-shrink-0" /> {ticketActionError}
              </div>
            )}

            {/* Staff Reply Box */}
            {activeTicket.status === 'closed' ? (
              <div className="pt-3 border-t border-gray-100 dark:border-white/10 flex items-center justify-between p-3 bg-[var(--bg-surface)] rounded-xl text-xs text-[var(--text-muted)]">
                <span className="font-medium">This ticket is marked as <strong>Closed</strong>.</span>
                <span className="text-[11px] text-[var(--text-muted)]">Change status to &quot;Open&quot; or &quot;In Progress&quot; above to send more replies.</span>
              </div>
            ) : (
              <form onSubmit={handleSendReply} className="pt-3 border-t border-gray-100 dark:border-white/10 flex gap-2">
                <input
                  type="text"
                  required
                  value={staffReply}
                  onChange={(e) => setStaffReply(e.target.value)}
                  placeholder="Type response to customer…"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-[var(--border-soft)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !staffReply.trim()}
                  className="bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white px-5 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Send size={14} />
                  <span>{sendingReply ? 'Sending…' : 'Send Reply'}</span>
                </button>
              </form>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Pricing & Rate Matrix Admin Section ────────────────────────────────────────

export function PricingAdminSection() {
  const [config, setConfig] = useState<PricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [gst, setGst] = useState(18.0);
  const [fuel, setFuel] = useState(18.0);

  const [countryName, setCountryName] = useState('');
  const [perKgRate, setPerKgRate] = useState(500);
  const [addingOverride, setAddingOverride] = useState(false);
  const [overrideSearch, setOverrideSearch] = useState('');

  const loadConfig = useCallback(() => {
    setLoading(true);
    pricingAdminApi.getConfig()
      .then(data => {
        setConfig(data);
        setGst(data.gst_percentage);
        setFuel(data.fuel_surcharge_percentage);
      })
      .catch(e => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await pricingAdminApi.updateConfig({
        gst_percentage: Number(gst),
        fuel_surcharge_percentage: Number(fuel),
      });
      setMsg({ type: 'success', text: 'Global pricing rules updated successfully!' });
      loadConfig();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to update pricing rules.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!countryName.trim()) return;
    setAddingOverride(true);
    setMsg(null);
    try {
      await pricingAdminApi.createOverride({
        country_name: countryName.trim(),
        per_kg_rate: Number(perKgRate),
      });
      setMsg({ type: 'success', text: `Rate override for ${countryName} saved!` });
      setCountryName('');
      setPerKgRate(500);
      loadConfig();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to save rate override.' });
    } finally {
      setAddingOverride(false);
    }
  };

  const handleDeleteOverride = async (id: number, country: string) => {
    if (!confirm(`Delete rate override for ${country}?`)) return;
    try {
      await pricingAdminApi.deleteOverride(id);
      setMsg({ type: 'success', text: `Rate override for ${country} deleted.` });
      loadConfig();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to delete override.' });
    }
  };

  const filteredOverrides = (config?.country_overrides || []).filter(o =>
    o.country_name.toLowerCase().includes(overrideSearch.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={DollarSign}
        title="Pricing Configuration"
        description="Set global GST and fuel surcharge rates, and manage country flat-rate overrides."
        actions={
          <button onClick={loadConfig} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30' : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-[var(--text-muted)]">Loading pricing rules...</div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="premium-bezel p-6 space-y-4">
            <h3 className="font-bold text-[var(--text-primary)] text-base border-b border-gray-100 dark:border-white/10 pb-3 flex items-center gap-2">
              <Percent size={18} className="text-[var(--brand-primary)]" /> Global Tax Defaults
            </h3>

            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">GST Tax Rate (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={gst}
                    onChange={e => setGst(Number(e.target.value))}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Fuel Surcharge (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={fuel}
                    onChange={e => setFuel(Number(e.target.value))}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold py-3 rounded-xl text-sm transition-all"
              >
                {saving ? 'Saving...' : 'Save Global Pricing Rules'}
              </button>
            </form>
          </div>

          <div className="premium-bezel p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/10 pb-3">
              <h3 className="font-bold text-[var(--text-primary)] text-base flex items-center gap-2">
                <Globe size={18} className="text-[var(--brand-primary)]" /> Country Rate Overrides
              </h3>
              <input
                type="text"
                placeholder="Filter country..."
                value={overrideSearch}
                onChange={e => setOverrideSearch(e.target.value)}
                className="px-3 py-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg text-xs font-medium"
              />
            </div>

            <form onSubmit={handleAddOverride} className="flex gap-3">
              <input
                type="text"
                placeholder="Country Name (e.g. United States)"
                value={countryName}
                onChange={e => setCountryName(e.target.value)}
                className="flex-1 border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm font-semibold"
                required
              />
              <input
                type="number"
                placeholder="Base Rate ₹/kg"
                value={perKgRate}
                onChange={e => setPerKgRate(Number(e.target.value))}
                className="w-32 border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                required
              />
              <button
                type="submit"
                disabled={addingOverride}
                className="px-4 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold rounded-xl text-xs whitespace-nowrap"
              >
                {addingOverride ? 'Saving...' : '+ Set Rate'}
              </button>
            </form>

            <div className="divide-y divide-gray-100 dark:divide-white/10 max-h-80 overflow-y-auto pr-1">
              {filteredOverrides.length > 0 ? (
                filteredOverrides.map(o => (
                  <div key={o.id} className="py-3 flex items-center justify-between group">
                    <div>
                      <p className="font-bold text-sm text-[var(--text-primary)]">{o.country_name}</p>
                      <p className="text-xs text-[var(--text-muted)]">{o.estimated_days}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-sm text-[var(--brand-primary)]">₹{o.per_kg_rate} / kg</span>
                      <button
                        onClick={() => handleDeleteOverride(o.id, o.country_name)}
                        className="text-[var(--text-muted)] hover:text-red-600 transition-colors p-1"
                        title="Delete override"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                  {overrideSearch ? 'No matching country overrides found.' : 'No custom country rate overrides set.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Coupons & Marketing Admin Section ────────────────────────────────────────

export function CouponsAdminSection() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState('percentage');
  const [discountValue, setDiscountValue] = useState(10);
  const [minOrder, setMinOrder] = useState(0);
  const [maxDiscount, setMaxDiscount] = useState<number | ''>('');
  const [maxUses, setMaxUses] = useState<number | ''>('');
  const [maxUsesPerUser, setMaxUsesPerUser] = useState<number | ''>('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);

  const loadCoupons = useCallback(() => {
    setLoading(true);
    couponsApi.adminList()
      .then(data => setCoupons(data))
      .catch(e => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const openCreateModal = () => {
    setEditingCoupon(null);
    setCode('');
    setDescription('');
    setDiscountType('percentage');
    setDiscountValue(10);
    setMinOrder(0);
    setMaxDiscount('');
    setMaxUses('');
    setMaxUsesPerUser('');
    setValidFrom('');
    setValidUntil('');
    setShowModal(true);
  };

  const openEditModal = (coupon: Coupon) => {
    setEditingCoupon(coupon);
    setCode(coupon.code);
    setDescription(coupon.description ?? '');
    setDiscountType(coupon.discount_type);
    setDiscountValue(coupon.discount_value);
    setMinOrder(coupon.min_order_amount ?? 0);
    setMaxDiscount(coupon.max_discount_amount ?? '');
    setMaxUses(coupon.max_uses ?? '');
    setMaxUsesPerUser(coupon.max_uses_per_user ?? '');
    setValidFrom(coupon.valid_from ? coupon.valid_from.split('T')[0] : '');
    setValidUntil(coupon.valid_until ? coupon.valid_until.split('T')[0] : '');
    setMsg(null);
    setShowModal(true);
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setMsg({ type: 'error', text: 'Coupon code is required.' });
      return;
    }
    if (discountValue <= 0) {
      setMsg({ type: 'error', text: 'Discount value must be greater than 0.' });
      return;
    }
    if (minOrder < 0) {
      setMsg({ type: 'error', text: 'Min order cannot be negative.' });
      return;
    }
    if (maxDiscount !== '' && Number(maxDiscount) < 0) {
      setMsg({ type: 'error', text: 'Max cap cannot be negative.' });
      return;
    }
    setCreating(true);
    setMsg(null);
    try {
      const payload: any = {
        description,
        discount_type: discountType,
        discount_value: Number(discountValue),
        min_order_amount: Math.max(0, Number(minOrder)),
        max_discount_amount: maxDiscount !== '' ? Math.max(0, Number(maxDiscount)) : null,
        max_uses: maxUses !== '' ? Math.max(1, Number(maxUses)) : null,
        max_uses_per_user: maxUsesPerUser !== '' ? Math.max(1, Number(maxUsesPerUser)) : null,
        valid_from: validFrom ? new Date(validFrom).toISOString() : null,
        valid_until: validUntil ? new Date(validUntil).toISOString() : null,
      };

      if (editingCoupon) {
        await couponsApi.adminUpdate(editingCoupon.id, payload);
        setMsg({ type: 'success', text: `Promo code ${editingCoupon.code} updated.` });
      } else {
        await couponsApi.adminCreate({
          code: code.trim().toUpperCase(),
          ...payload,
        });
        setMsg({ type: 'success', text: `Promo code ${code.toUpperCase()} created successfully!` });
      }
      setEditingCoupon(null);
      setShowModal(false);
      setCode('');
      setDescription('');
      setMinOrder(0);
      setMaxDiscount('');
      setMaxUses('');
      setMaxUsesPerUser('');
      setValidFrom('');
      setValidUntil('');
      loadCoupons();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to create coupon.' });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (coupon: Coupon) => {
    try {
      await couponsApi.adminUpdate(coupon.id, { is_active: !coupon.is_active });
      loadCoupons();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await couponsApi.adminDelete(id);
      setDeletingId(null);
      loadCoupons();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={Tag}
        title="Coupons & Promo Codes"
        description="Create and manage promotional discount codes for marketing campaigns and referral offers, and toggle them active or inactive."
        stat={`${coupons.length} promo codes`}
      />

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Coupons & Promo Codes Manager</h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">Manage promotional discount codes for marketing campaigns and referral offers.</p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all"
        >
          <Plus size={16} /> Create Promo Code
        </button>
      </div>

      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-fuchsia-800 to-fuchsia-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Promo Codes</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <Tag size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : coupons.length}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">All discount codes</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Active</span>
                <IconChip icon={CheckCircle2} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : coupons.filter((c) => c.is_active).length}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Usable at checkout</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Disabled</span>
                <IconChip icon={XCircle} tone="slate" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : coupons.filter((c) => !c.is_active).length}
              </span>
              <span className="mt-2 text-xs font-medium text-[var(--text-subtle)]">Not available</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Redemptions</span>
                <IconChip icon={TrendingUp} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : coupons.reduce((acc, c) => acc + (c.usage_count || 0), 0).toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">Times codes were used</span>
            </div>
          </li>
        </ul>
      </div>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30' : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-[var(--text-muted)]">Loading coupons...</div>
      ) : coupons.length === 0 ? (
        <div className="premium-bezel p-10 text-center">
          <Tag size={32} className="mx-auto text-[var(--text-muted)] mb-3" />
          <h3 className="font-bold text-[var(--text-primary)] text-base">No active promo codes</h3>
          <p className="text-xs text-[var(--text-muted)] mt-1">Create discount codes to offer special rates for first-time customers or seasonal sales.</p>
          <button
            onClick={openCreateModal}
            className="mt-4 px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded-xl"
          >
            Create first promo code
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map(c => (
            <div key={c.id} className="premium-bezel p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono font-bold text-base text-[var(--brand-primary)] dark:text-emerald-300 bg-[var(--brand-light)] dark:bg-emerald-500/10 px-3 py-1 rounded-lg">
                    {c.code}
                  </span>
                  <button
                    onClick={() => handleToggleActive(c)}
                    className={`text-xs font-bold px-2.5 py-1 rounded-full ${c.is_active ? 'bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400' : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'}`}
                  >
                    {c.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
                {c.description && <p className="text-xs text-[var(--text-secondary)] mt-1">{c.description}</p>}
                <div className="mt-3 text-xs space-y-1 text-[var(--text-muted)]">
                  <p><strong>Discount:</strong> {c.discount_type === 'percentage' ? `${c.discount_value}% OFF` : `₹${c.discount_value} OFF`}</p>
                  {c.min_order_amount > 0 && <p><strong>Min Order:</strong> ₹{c.min_order_amount}</p>}
                  {c.max_discount_amount && <p><strong>Max Cap:</strong> ₹{c.max_discount_amount}</p>}
                  <p><strong>Usage Limit:</strong> {c.usage_count} / {c.max_uses ? `${c.max_uses} max` : '∞'}</p>
                  {c.max_uses_per_user && <p><strong>Per Customer:</strong> {c.max_uses_per_user} max</p>}
                  <p>
                    <strong>Validity:</strong>{' '}
                    {c.valid_from ? new Date(c.valid_from).toLocaleDateString() : 'Immediate'}
                    {' → '}
                    {c.valid_until ? new Date(c.valid_until).toLocaleDateString() : 'No expiry'}
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 dark:border-white/10 flex justify-end gap-2">
                {deletingId !== c.id && (
                  <button
                    onClick={() => openEditModal(c)}
                    className="text-xs text-[var(--brand-hover)] font-semibold hover:underline"
                  >
                    Edit
                  </button>
                )}
                {deletingId === c.id ? (
                  <>
                    <button
                      onClick={() => setDeletingId(null)}
                      className="text-xs text-[var(--text-muted)] font-semibold hover:underline"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="text-xs bg-red-600 text-white font-bold px-3 py-1 rounded-lg hover:bg-red-700 transition-colors"
                    >
                      Confirm Delete
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setDeletingId(c.id)}
                    className="text-xs text-red-600 font-semibold hover:underline"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <PortalModal onClose={() => { setShowModal(false); setEditingCoupon(null); }}>
          <div className="bg-[var(--bg-card)] rounded-3xl p-6 w-full max-w-md shadow-2xl relative">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-1">{editingCoupon ? 'Edit Promo Code' : 'Create Promo Code'}</h3>
            <p className="text-xs text-[var(--text-muted)] mb-5">{editingCoupon ? 'Change the discount terms. The code itself cannot be renamed once issued.' : 'Set discount terms for marketing campaigns.'}</p>

            <form onSubmit={handleCreateCoupon} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Coupon Code *</label>
                <input
                  type="text"
                  placeholder="e.g. UNIEX10 or FREESHIP"
                  value={code}
                  onChange={e => setCode(e.target.value.toUpperCase())}
                  disabled={!!editingCoupon}
                  className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm font-mono font-bold disabled:opacity-60"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. 10% discount for first booking"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Discount Type</label>
                  <select
                    value={discountType}
                    onChange={e => setDiscountType(e.target.value as 'percentage' | 'flat')}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm bg-[var(--bg-card)]"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">
                    Value {discountType === 'percentage' ? '(%)' : '(₹)'} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder={discountType === 'percentage' ? '10' : '250'}
                    value={discountValue}
                    onChange={e => {
                      const val = parseFloat(e.target.value);
                      setDiscountValue(isNaN(val) ? 0 : Math.max(0, val));
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2 text-sm font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={minOrder}
                    onChange={e => {
                      const val = parseFloat(e.target.value);
                      setMinOrder(isNaN(val) ? 0 : Math.max(0, val));
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Max Cap (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Optional"
                    value={maxDiscount}
                    onChange={e => {
                      if (!e.target.value) {
                        setMaxDiscount('');
                      } else {
                        const val = parseFloat(e.target.value);
                        setMaxDiscount(isNaN(val) ? '' : Math.max(0, val));
                      }
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Max Total Uses</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={maxUses}
                    onChange={e => {
                      if (!e.target.value) setMaxUses('');
                      else {
                        const val = parseInt(e.target.value, 10);
                        setMaxUses(isNaN(val) ? '' : Math.max(1, val));
                      }
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Max Per Customer</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={maxUsesPerUser}
                    onChange={e => {
                      if (!e.target.value) setMaxUsesPerUser('');
                      else {
                        const val = parseInt(e.target.value, 10);
                        setMaxUsesPerUser(isNaN(val) ? '' : Math.max(1, val));
                      }
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Valid From (Start Date)</label>
                  <input
                    type="date"
                    value={validFrom}
                    onChange={e => setValidFrom(e.target.value)}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm bg-[var(--bg-card)] font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Valid Until (End Date)</label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={e => setValidUntil(e.target.value)}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm bg-[var(--bg-card)] font-semibold"
                  />
                </div>
              </div>

              <div className="pt-3 flex gap-3">
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold py-3 rounded-xl text-sm"
                >
                  {creating ? (editingCoupon ? 'Saving...' : 'Creating...') : (editingCoupon ? 'Save Changes' : 'Create Promo Code')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-3 bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-semibold text-sm rounded-xl"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  return <DashboardSection />;
}
