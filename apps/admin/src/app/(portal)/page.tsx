'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { getApiBaseUrl, isDevelopmentEnvironment, supportApi, SupportTicket, couponsApi, Coupon, pricingAdminApi, PricingConfig, deliveryPartnersApi, documentsApi, operationsApi } from '@/lib/api';
import { validateFullName, validateEmail, validatePhone, validatePassword } from '@/lib/validation';
import { Button } from '@uniex/shared-ui';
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
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import DashboardSection from './components/DashboardSection';
import { IconChip } from './components/crm/CrmDashboardPanels';
import PageIntro from './components/PageIntro';
import ShipmentDetailModal from './components/ShipmentDetailModal';
import Customer360Modal from './components/crm/Customer360Modal';
import PortalModal from './components/PortalModal';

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
  booked: 'bg-slate-100 text-slate-800 border-slate-300',
  confirmed: 'bg-slate-100 text-slate-800 border-slate-300',
  pickup_assigned: 'bg-slate-100 text-slate-800 border-slate-300',
  assigned: 'bg-slate-100 text-slate-800 border-slate-300',
  picked_up: 'bg-slate-100 text-slate-800 border-slate-300',
  received_hub: 'bg-slate-100 text-slate-800 border-slate-300',
  weight_verified: 'bg-lime-100 text-lime-700 border-lime-200',
  awb_generated: 'bg-emerald-100 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  vendor_allocated: 'bg-slate-100 text-slate-800 border-slate-300',
  dispatched: 'bg-slate-100 text-slate-800 border-slate-300',
  in_transit: 'bg-slate-100 text-slate-800 border-slate-300',
  customs_cleared: 'bg-slate-100 text-slate-800 border-slate-300',
  out_for_delivery: 'bg-slate-100 text-slate-800 border-slate-300',
  delivered: 'bg-green-100 text-green-700 border-green-200',
  ndr: 'bg-rose-100 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  returned: 'bg-red-100 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30',
  return_to_origin: 'bg-red-100 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30',
  on_hold: 'bg-slate-100 text-slate-800 border-slate-300',
  cancelled: 'bg-gray-100 text-gray-600 border-gray-200',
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
  superadmin: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  admin: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  operations: 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
  marketing: 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30',
  crm: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  finance: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  hub_manager: 'bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
  pickup_executive: 'bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30',
  driver: 'bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
  vendor: 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30',
  customer: 'bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-white/10',
};

const STAFF_ROLES = [
  'admin',
  'operations',
  'marketing',
  'crm',
  'finance',
  'hub_manager',
  'pickup_executive',
  'driver',
  'vendor',
];

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: 'Full administrator access to all portal features and employee credential management',
  operations: 'Operations staff: Shipments, booking, dispatch, pickups, tracking, manifest, hubs, and deliveries',
  marketing: 'Marketing staff: CRM leads, marketing campaigns, promo coupons, blog articles, and content',
  crm: 'CRM sales staff: Leads, prospects, sales pipeline, follow-ups, quotations, and customer support',
  finance: 'Finance staff: Invoices, payments, vendor bills, wallet, pricing console, and financial reports',
  hub_manager: 'Hub manager: Manages staff roster, inwarding, and dispatch for their assigned hub',
  pickup_executive: 'Field rider: Pickup execution, run sheets, and cash handover',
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
    <div className="premium-bezel ,0,0,0.03)] p-6 flex items-start space-x-4 hover:,0,0,0.06)] hover:-translate-y-1 transition-all duration-300">
      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 bg-gradient-to-br ${color} shadow-inner`}>
        {icon}
      </div>
      <div className="min-w-0 pt-1">
        <div className="text-3xl font-bold text-[#171A17] tracking-tight truncate">{value}</div>
        <div className="text-[11px] uppercase tracking-widest text-gray-500 font-bold mt-1">{label}</div>
        {sub && <div className="text-xs text-[var(--brand-primary)] font-semibold mt-1">{sub}</div>}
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
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`premium-bezel relative /95 w-full ${wide ? 'max-w-2xl' : 'max-w-md'} p-8 max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
          <h3 className="text-xl font-bold text-[#171A17] tracking-tight">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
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
          <label className="block text-sm font-medium text-gray-700 mb-1">Status *</label>
          <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]">
            <option value="">Select status…</option>
            {STATUSES.map((s) => <option key={s} value={s}>{formatLabel(s)}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
          <input type="text" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
            placeholder="e.g. Mumbai Hub"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <textarea rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Optional notes…"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] resize-none" />
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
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
          <label className="block text-sm font-medium text-gray-700 mb-1">AWB Number *</label>
          <input type="text" value={form.awb_number} onChange={(e) => setForm((f) => ({ ...f, awb_number: e.target.value }))}
            placeholder="e.g. 1234567890"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Courier Name</label>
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
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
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
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" />
          )}
        </div>
        {error && <p className="text-red-500 text-sm flex items-center space-x-1"><AlertCircle size={14} /><span>{error}</span></p>}
        <div className="flex space-x-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-200 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">Cancel</button>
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
      <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3.5 mb-4 text-xs text-emerald-950">
        <div className="flex items-center justify-between font-bold mb-1">
          <div className="flex items-center gap-1.5 text-emerald-900 dark:text-emerald-300">
            <MapPin size={14} className="text-[var(--brand-primary)]" />
            <span>{shipment.sender_name} ({shipment.sender_phone || 'No phone'})</span>
          </div>
          <span className="bg-[var(--brand-primary)] text-white px-2 py-0.5 rounded text-[10px] uppercase font-mono">
            {shipment.status}
          </span>
        </div>
        <div className="text-gray-600 flex flex-wrap items-center justify-between gap-2">
          <div>
            <b>Pickup:</b> {shipment.sender_address || shipment.sender_city || 'Origin'} ➔ <b>Destination:</b> {shipment.receiver_country}
          </div>
          {shipment.sender_city && (
            <span className="bg-emerald-100 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold px-2 py-0.5 rounded">
              Hub Location: {shipment.sender_city}
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Pickup Partner Dropdown */}
        <div>
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
            Select Tenant Pickup Partner (Prioritized by Nearest Hub) *
          </label>
          {loadingPartners ? (
            <div className="flex items-center gap-2 text-xs text-gray-500 py-2">
              <RefreshCw size={14} className="animate-spin text-[var(--brand-primary)]" /> Loading tenant pickup partners…
            </div>
          ) : (
            <select
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
              className="w-full border-2 border-gray-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] shadow-sm"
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
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              External Partner / Driver Name *
            </label>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Ramesh Express Fleet"
              className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
              required
            />
          </div>
        )}

        {/* Pickup Date & Slot Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Scheduled Pickup Date
            </label>
            <input
              type="date"
              value={pickupDate}
              onChange={(e) => setPickupDate(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Time Slot
            </label>
            <select
              value={pickupSlot}
              onChange={(e) => setPickupSlot(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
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
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
            Driver Instructions / Remarks
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Call sender before reaching, bring weighing scale & security bags…"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] resize-none"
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
            className="flex-1 border border-gray-200 text-gray-700 py-2.5 rounded-xl text-xs font-bold hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-md hover:shadow-lg disabled:opacity-60 flex items-center justify-center space-x-2"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <UserCheck size={14} />}
            <span>{saving ? 'Assigning Partner…' : 'Confirm Pickup Assignment'}</span>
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
          full_name: form.full_name.trim() || null,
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
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-sm mb-1">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>Login Credentials Ready</span>
            </div>
            <p className="text-xs text-emerald-700 dark:text-emerald-300">
              The employee account has been created. You can share these credentials with the team member to log in to their assigned operations dashboard.
            </p>
          </div>

          <div className="bg-slate-900 text-slate-100 p-4 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-slate-400">Email:</span>
              <span className="font-bold text-white select-all">{createdInfo.email}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-slate-400">Password:</span>
              <span className="font-bold text-emerald-400 select-all">{createdInfo.password}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-slate-400">Role:</span>
              <span className="capitalize font-bold text-blue-300">{createdInfo.role.replace(/_/g, ' ')}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-slate-400">Portal:</span>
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
              className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold"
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
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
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
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide">
              Login Password <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={handleGeneratePassword}
              className="text-[11px] font-semibold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
            >
              <Sparkles size={12} />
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
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                  : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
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
            <p className="text-gray-400 text-[11px] mt-1">Must be at least 8 characters with 1 uppercase letter and 1 number.</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Full Name</label>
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
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                  : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Phone Number</label>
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
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                  : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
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
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
                {r === 'vendor' && 'Vendor / Partner — (Partner portal access)'}
              </option>
            ))}
          </select>
          {ROLE_DESCRIPTIONS[form.role] && (
            <p className="text-[11px] text-gray-500 mt-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
              <strong className="text-gray-700">Access Scope:</strong> {ROLE_DESCRIPTIONS[form.role]}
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
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
            Assigned Hub (Optional / Required for Hub Staff & Riders)
          </label>
          <select
            value={form.hub_id ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }))}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
          >
            <option value="">No specific hub / Organisation-wide</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.code}) — {h.city}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-gray-500 mt-1">
            Pickup executives and riders attached to this hub are prioritised during auto & manual assignment for shipments in this city/hub.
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
            className="flex-1 border border-gray-200 text-gray-700 py-2.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-colors"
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
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-sm mb-1">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>Password Changed Successfully</span>
            </div>
            <p className="text-xs text-emerald-700 dark:text-emerald-300">{successInfo}</p>
          </div>

          <div className="bg-slate-900 text-slate-100 p-4 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-slate-400">Email:</span>
              <span className="font-bold text-white select-all">{form.email}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <span className="text-slate-400">New Password:</span>
              <span className="font-bold text-emerald-400 select-all">{form.password}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-slate-400">Role:</span>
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
              className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold"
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
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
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
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={changePassword}
                onChange={(e) => {
                  setChangePassword(e.target.checked);
                  if (!e.target.checked) setForm(f => ({ ...f, password: '' }));
                }}
                className="w-4 h-4 text-[var(--brand-primary)] border-gray-300 rounded"
              />
              <KeyRound size={14} className="text-amber-600 dark:text-amber-400" />
              <span>Reset / Change Login Password</span>
            </label>
            {changePassword && (
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="text-[11px] font-semibold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
              >
                <Sparkles size={12} />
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
                  className={`w-full border rounded-xl pl-3 pr-10 py-2 text-sm font-mono focus:outline-none focus:ring-2 transition-colors bg-white ${
                    fieldErrors.password
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20'
                      : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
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
                <p className="text-gray-400 text-[11px] mt-1">Leave blank to keep existing password.</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Full Name</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                  : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              className={`w-full border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                  : 'border-gray-200 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]'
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
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Assigned Role</label>
          <select
            value={form.role}
            onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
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
                {r === 'vendor' && 'Vendor / Partner — (Partner portal access)'}
                {r === 'customer' && 'Customer Account'}
              </option>
            ))}
          </select>
          {ROLE_DESCRIPTIONS[form.role] && (
            <p className="text-[11px] text-gray-500 mt-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
              <strong className="text-gray-700">Access Scope:</strong> {ROLE_DESCRIPTIONS[form.role]}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
            Assigned Hub
          </label>
          <select
            value={form.hub_id ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, hub_id: e.target.value ? Number(e.target.value) : null }))}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
          >
            <option value="">No specific hub / Organisation-wide</option>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.code}) — {h.city}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-gray-500 mt-1">
            Staff and pickup executives attached to this hub handle pickups and operations specifically for this region.
          </p>
        </div>

        <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl">
          <div>
            <label htmlFor="is_active_toggle" className="text-xs font-bold text-gray-800 block cursor-pointer">Account Status</label>
            <span className="text-[11px] text-gray-500">Active accounts can log in; deactivated accounts are immediately locked out.</span>
          </div>
          <input
            type="checkbox"
            id="is_active_toggle"
            checked={form.is_active}
            onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            className="w-5 h-5 text-[var(--brand-primary)] border-gray-300 rounded cursor-pointer"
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
            className="flex-1 border border-gray-200 text-gray-700 py-2.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-colors"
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
        className="flex items-center justify-center p-2 rounded-lg text-sm bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60"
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
            : 'bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30'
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
        return 'bg-slate-200 text-slate-800';
      case 'delivered':
        return 'bg-slate-800 text-white';
      default:
        return 'bg-slate-100 text-slate-700 border border-slate-200';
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
              <span className="text-slate-400">→</span>
              <span className="font-semibold text-slate-900">{shipment.receiver_country}</span>
            </div>
            {shipment.receiver_address_pending && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 px-1.5 py-0.2 rounded w-fit mt-0.5 shadow-2xs">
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
          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border shadow-2xs ${getStatusBadgeColor(shipment.status)}`}>
            {formatLabel(shipment.status)}
          </span>
        </td>
        <td>
          <div className="flex items-center justify-end gap-1.5">
            <button
              onClick={() => setShowDetail(true)}
              className="p-1.5 text-slate-500 hover:text-[var(--brand-primary)] hover:bg-[var(--brand-light)] rounded-md transition-colors"
              title="View Details"
            >
              <FileText size={16} />
            </button>
            <button onClick={() => setShowTracking(true)}
              className="p-1.5 text-slate-500 hover:text-[var(--brand-primary)] hover:bg-[var(--brand-light)] rounded-md transition-colors"
              title="Add Tracking Event"
            >
              <Plus size={16} />
            </button>

            {/* Print Dropdown Menu */}
            <div className="relative inline-block" ref={printMenuRef}>
              <button
                type="button"
                onClick={() => setShowPrintMenu(prev => !prev)}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors flex items-center"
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
                <div className="premium-bezel absolute right-0 top-full mt-1.5 w-64 z-50 py-1.5 text-xs text-slate-800 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Shipment Documents
                  </div>
                  
                  {/* 1. All Documents Combined */}
                  <button
                    type="button"
                    onClick={handleDownloadAllDocuments}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--brand-light)] text-slate-900 font-black flex items-center justify-between transition-colors border-b border-slate-100 cursor-pointer"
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
                    className="w-full text-left px-3 py-2 hover:bg-amber-50 text-amber-950 font-semibold flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Tag size={13} className="text-amber-600 dark:text-amber-400" />
                      <span>Thermal Shipping Label (4x6)</span>
                    </div>
                    <span className="text-[9px] bg-amber-100 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded font-bold">Sticker</span>
                  </button>

                  {/* 3. AWB / Aero-Bill */}
                  <button
                    type="button"
                    onClick={handleDownloadAwb}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2 transition-colors font-semibold cursor-pointer"
                  >
                    <FileText size={13} className="text-slate-500" />
                    <span>Aero-Bill / AWB Shipping Label</span>
                  </button>

                  {/* 4. Performa Invoice */}
                  <button
                    type="button"
                    onClick={() => handleDownloadInvoice('proforma')}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2 transition-colors font-semibold cursor-pointer"
                  >
                    <FileText size={13} className="text-slate-500" />
                    <span>Performa Invoice</span>
                  </button>

                  {/* 5. KYC Documents */}
                  <button
                    type="button"
                    onClick={handleDownloadKYC}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2 transition-colors font-semibold border-t border-slate-100 text-indigo-900 cursor-pointer"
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

export function ShipmentsSection({ userRole }: { userRole: string }) {
  const [shipments, setShipments] = useState<AdminShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // ── Per-column filter & sort state ──────────────────────────────
  const [colFilters, setColFilters] = useState({
    bookingNumber: '',
    customer: '',
    route: '',
    courier: '',
    weight: '',
    awbNumber: '',
    date: '',
    total: '',
    status: '',
  });

  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [showColFilterRow, setShowColFilterRow] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkDispatching, setBulkDispatching] = useState(false);

  const handleBulkDispatch = async (carrierCode: string) => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Are you sure you want to dispatch ${selectedIds.length} shipments to ${carrierCode.toUpperCase()}?`)) return;
    
    setBulkDispatching(true);
    try {
      const res = await apiFetch<{ results: any[] }>('/api/carriers/shipments/bulk/create', {
        method: 'POST',
        body: JSON.stringify({ shipment_ids: selectedIds, carrier_code: carrierCode })
      });
      
      const successCount = res.results.filter((r: any) => r.success).length;
      alert(`Successfully dispatched ${successCount} out of ${selectedIds.length} shipments.`);
      setSelectedIds([]);
      load();
    } catch (err: any) {
      alert(`Bulk dispatch failed: ${err.message}`);
    } finally {
      setBulkDispatching(false);
    }
  };


  const endpoint = userRole === 'superadmin' ? '/api/admin/shipments?limit=500' : '/api/operations/shipments?limit=200';

  const load = useCallback(() => {
    setLoading(true); setError('');
    const base = endpoint.includes('?') ? endpoint : `${endpoint}?`;
    const url = statusFilter ? `${base}&status=${statusFilter}` : base;
    apiFetch<AdminShipment[]>(url)
      .then((data) => {
        setShipments(data || []);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [endpoint, statusFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQ, pageSize, colFilters]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const clearAllFilters = () => {
    setColFilters({
      bookingNumber: '',
      customer: '',
      route: '',
      courier: '',
      weight: '',
      awbNumber: '',
      date: '',
      total: '',
      status: '',
    });
    setSearchQ('');
    setStatusFilter('');
  };

  const filtered = shipments.filter((s) => {
    const matchesStatus = !statusFilter || s.status === statusFilter ||
      (statusFilter === 'assigned' && (s.status === 'pickup_assigned' || s.status === 'assigned')) ||
      (statusFilter === 'returned' && (s.status === 'return_to_origin' || s.status === 'returned'));

    const matchesSearch = !searchQ ||
      s.booking_number.toLowerCase().includes(searchQ.toLowerCase()) ||
      (s.user_email ?? '').toLowerCase().includes(searchQ.toLowerCase()) ||
      (s.receiver_country ?? '').toLowerCase().includes(searchQ.toLowerCase()) ||
      (s.sender_name ?? '').toLowerCase().includes(searchQ.toLowerCase()) ||
      (s.receiver_name ?? '').toLowerCase().includes(searchQ.toLowerCase()) ||
      (s.awb_number ?? '').toLowerCase().includes(searchQ.toLowerCase());

    if (colFilters.bookingNumber && !s.booking_number.toLowerCase().includes(colFilters.bookingNumber.toLowerCase())) return false;
    if (colFilters.customer && !((s.user_email ?? '') + (s.sender_name ?? '') + (s.receiver_name ?? '')).toLowerCase().includes(colFilters.customer.toLowerCase())) return false;
    if (colFilters.route && !((s.sender_city ?? '') + (s.receiver_city ?? '') + (s.receiver_country ?? '')).toLowerCase().includes(colFilters.route.toLowerCase())) return false;
    if (colFilters.courier && !(s.courier_name ?? '').toLowerCase().includes(colFilters.courier.toLowerCase())) return false;
    if (colFilters.weight && !String(s.chargeable_weight ?? s.actual_weight ?? '').toLowerCase().includes(colFilters.weight.toLowerCase())) return false;
    if (colFilters.awbNumber && !(s.awb_number ?? '').toLowerCase().includes(colFilters.awbNumber.toLowerCase())) return false;
    if (colFilters.date && !new Date(s.created_at).toLocaleDateString('en-IN').toLowerCase().includes(colFilters.date.toLowerCase())) return false;
    if (colFilters.total && !String(s.total_price ?? '').toLowerCase().includes(colFilters.total.toLowerCase())) return false;
    if (colFilters.status && s.status !== colFilters.status) return false;

    return matchesStatus && matchesSearch;
  });

  const sortedShipments = [...filtered].sort((a, b) => {
    let valA: any = '';
    let valB: any = '';

    switch (sortField) {
      case 'booking_number': valA = a.booking_number; valB = b.booking_number; break;
      case 'customer': valA = a.user_email || a.sender_name || ''; valB = b.user_email || b.sender_name || ''; break;
      case 'route': valA = (a.sender_city || '') + (a.receiver_country || ''); valB = (b.sender_city || '') + (b.receiver_country || ''); break;
      case 'courier': valA = a.courier_name || ''; valB = b.courier_name || ''; break;
      case 'weight': valA = a.chargeable_weight ?? a.actual_weight ?? 0; valB = b.chargeable_weight ?? b.actual_weight ?? 0; break;
      case 'awb': valA = a.awb_number || ''; valB = b.awb_number || ''; break;
      case 'date': valA = new Date(a.created_at).getTime(); valB = new Date(b.created_at).getTime(); break;
      case 'total': valA = a.total_price || 0; valB = b.total_price || 0; break;
      case 'status': valA = a.status; valB = b.status; break;
      default: valA = new Date(a.created_at).getTime(); valB = new Date(b.created_at).getTime();
    }

    if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
    if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(sortedShipments.length / pageSize));
  const startIndex = (page - 1) * pageSize;
  const paginatedShipments = sortedShipments.slice(startIndex, startIndex + pageSize);

  const activeColFilterCount = Object.values(colFilters).filter(Boolean).length;

  const handleExportCSV = () => {
    if (sortedShipments.length === 0) {
      alert('No shipment data to export.');
      return;
    }
    const headers = ['Booking Number', 'AWB Number', 'Status', 'Sender', 'Sender City', 'Receiver', 'Destination Country', 'Courier', 'Weight (kg)', 'Total Price (INR)', 'Created Date'];
    const rows = sortedShipments.map(s => {
      const dateStr = s.created_at ? new Date(s.created_at).toISOString().split('T')[0] : '';
      return [
        `"${s.booking_number}"`,
        `"${s.awb_number || ''}"`,
        `"${s.status}"`,
        `"${(s.sender_name || '').replace(/"/g, '""')}"`,
        `"${(s.sender_city || '').replace(/"/g, '""')}"`,
        `"${(s.receiver_name || '').replace(/"/g, '""')}"`,
        `"${(s.receiver_country || '').replace(/"/g, '""')}"`,
        `"${(s.courier_name || '').replace(/"/g, '""')}"`,
        s.actual_weight || 0,
        s.total_price || 0,
        `"${dateStr}"`
      ];
    });
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `uniex_shipments_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      <PageIntro
        icon={Package}
        title="Shipments Directory"
        description="Browse, search, and filter every shipment with column-level search, status sorting, and complete 360-degree tracking."
        stat={`${sortedShipments.length} matching shipments`}
      />

      {/* Primary Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="relative">
            <input 
              type="text" 
              value={searchQ} 
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Global search (AWB, customer, city...)"
              className="border border-[var(--border-strong)] rounded-lg pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] w-72 bg-white transition-all shadow-sm" 
            />
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          
          <div className="relative">
            <select 
              value={statusFilter} 
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-[var(--border-strong)] rounded-lg pl-3 pr-8 py-1.5 bg-white appearance-none focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] shadow-sm font-medium"
            >
              <option value="">All Statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{formatLabel(s)}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowColFilterRow(v => !v)}
            className={`flex items-center space-x-1.5 border px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors shadow-sm ${
              showColFilterRow || activeColFilterCount > 0
                ? 'bg-[var(--brand-light)] border-[var(--brand-primary)] text-[var(--brand-primary)]'
                : 'bg-white border-[var(--border-strong)] text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Filter size={14} />
            <span>Filters {activeColFilterCount > 0 ? `(${activeColFilterCount})` : ''}</span>
          </button>

          <button 
            onClick={handleExportCSV}
            className="flex items-center space-x-1.5 text-slate-700 bg-white border border-[var(--border-strong)] shadow-sm hover:bg-slate-50 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors"
            title="Export CSV"
          >
            <Download size={14} />
            <span>Export</span>
          </button>

          <button 
            onClick={load} 
            className="flex items-center space-x-1.5 text-slate-700 bg-white border border-[var(--border-strong)] shadow-sm hover:bg-slate-50 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Active Filter Chips */}
      {(activeColFilterCount > 0 || searchQ || statusFilter) && (
        <div className="flex items-center gap-2.5 flex-wrap bg-slate-100/90 p-3 rounded-xl border border-slate-200 text-sm">
          <span className="text-slate-600 font-bold text-xs uppercase tracking-wider">Active Filters:</span>
          {searchQ && (
            <span className="bg-white border border-slate-300 text-slate-900 px-3 py-1 rounded-lg flex items-center gap-2 font-semibold shadow-2xs">
              Search: "{searchQ}"
              <X size={13} className="cursor-pointer text-slate-500 hover:text-slate-800" onClick={() => setSearchQ('')} />
            </span>
          )}
          {statusFilter && (
            <span className="bg-white border border-slate-300 text-slate-900 px-3 py-1 rounded-lg flex items-center gap-2 font-semibold shadow-2xs">
              Status: {formatLabel(statusFilter)}
              <X size={13} className="cursor-pointer text-slate-500 hover:text-slate-800" onClick={() => setStatusFilter('')} />
            </span>
          )}
          {colFilters.bookingNumber && (
            <span className="bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-lg flex items-center gap-2 font-bold shadow-2xs">
              Booking: {colFilters.bookingNumber}
              <X size={13} className="cursor-pointer text-[var(--brand-hover)] hover:text-[var(--brand-primary)]" onClick={() => setColFilters(f => ({ ...f, bookingNumber: '' }))} />
            </span>
          )}
          {colFilters.customer && (
            <span className="bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-lg flex items-center gap-2 font-bold shadow-2xs">
              Customer: {colFilters.customer}
              <X size={13} className="cursor-pointer text-[var(--brand-hover)] hover:text-[var(--brand-primary)]" onClick={() => setColFilters(f => ({ ...f, customer: '' }))} />
            </span>
          )}
          {colFilters.route && (
            <span className="bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-lg flex items-center gap-2 font-bold shadow-2xs">
              Route: {colFilters.route}
              <X size={13} className="cursor-pointer text-[var(--brand-hover)] hover:text-[var(--brand-primary)]" onClick={() => setColFilters(f => ({ ...f, route: '' }))} />
            </span>
          )}
          {colFilters.courier && (
            <span className="bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-lg flex items-center gap-2 font-bold shadow-2xs">
              Courier: {colFilters.courier}
              <X size={13} className="cursor-pointer text-[var(--brand-hover)] hover:text-[var(--brand-primary)]" onClick={() => setColFilters(f => ({ ...f, courier: '' }))} />
            </span>
          )}
          {colFilters.awbNumber && (
            <span className="bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-lg flex items-center gap-2 font-bold shadow-2xs">
              AWB: {colFilters.awbNumber}
              <X size={13} className="cursor-pointer text-[var(--brand-hover)] hover:text-[var(--brand-primary)]" onClick={() => setColFilters(f => ({ ...f, awbNumber: '' }))} />
            </span>
          )}
          {colFilters.status && (
            <span className="bg-slate-100 border border-slate-300 text-slate-800 px-3 py-1 rounded-lg flex items-center gap-2 font-bold shadow-2xs">
              Col Status: {colFilters.status}
              <X size={13} className="cursor-pointer text-[var(--brand-hover)] hover:text-[var(--brand-primary)]" onClick={() => setColFilters(f => ({ ...f, status: '' }))} />
            </span>
          )}
          <button
            onClick={clearAllFilters}
            className="text-sm font-bold text-rose-600 dark:text-rose-400 hover:text-rose-800 underline ml-auto cursor-pointer"
          >
            Clear All
          </button>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl p-4 text-rose-700 dark:text-rose-300 text-sm font-semibold flex items-center space-x-2">
          <AlertCircle size={18} /><span>{error}</span>
        </div>
      )}

      {/* Main Table */}
      <div className="bg-white border border-[var(--border-default)] rounded-xl shadow-sm overflow-hidden scroll-mt-6">
        {loading ? (
          <div className="flex items-center justify-center h-56"><RefreshCw size={28} className="text-[var(--brand-hover)] animate-spin" /></div>
        ) : sortedShipments.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-56 text-slate-400">
            <Package size={40} className="mb-3 text-slate-300" />
            <p className="font-semibold text-slate-700 text-base">No shipments match your column filter criteria</p>
            <p className="text-sm text-slate-400 mt-1">Try modifying or resetting individual column filter fields</p>
            <button
              onClick={clearAllFilters}
              className="mt-3 text-sm font-bold text-[var(--brand-hover)] hover:text-[var(--brand-hover)] border border-[var(--brand-hover)] bg-[var(--brand-light)] px-4 py-2 rounded-xl cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th onClick={() => handleSort('booking_number')} className="is-sortable">AWB # {sortField === 'booking_number' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('customer')} className="is-sortable">Customer {sortField === 'customer' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('route')} className="is-sortable">Route {sortField === 'route' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('courier')} className="is-sortable">Courier {sortField === 'courier' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('weight')} className="is-sortable">Weight {sortField === 'weight' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('date')} className="is-sortable">Date {sortField === 'date' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('total')} className="is-sortable">Total {sortField === 'total' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th onClick={() => handleSort('status')} className="is-sortable">Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}</th>
                  <th>Actions</th>
                </tr>

                {/* Per-Column Input Filter Controls Header Row */}
                {showColFilterRow && (
                  <tr className="bg-slate-50/70 border-t border-b border-slate-200">
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter AWB #..."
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
                        placeholder="Filter route..."
                        value={colFilters.route}
                        onChange={e => setColFilters(f => ({ ...f, route: e.target.value }))}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter courier..."
                        value={colFilters.courier}
                        onChange={e => setColFilters(f => ({ ...f, courier: e.target.value }))}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter weight..."
                        value={colFilters.weight}
                        onChange={e => setColFilters(f => ({ ...f, weight: e.target.value }))}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter date..."
                        value={colFilters.date}
                        onChange={e => setColFilters(f => ({ ...f, date: e.target.value }))}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter total..."
                        value={colFilters.total}
                        onChange={e => setColFilters(f => ({ ...f, total: e.target.value }))}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                      />
                    </th>
                    <th className="p-1.5">
                      <select
                        value={colFilters.status}
                        onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                        className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"
                      >
                        <option value="">All Statuses</option>
                        {STATUSES.map(s => <option key={s} value={s}>{formatLabel(s)}</option>)}
                      </select>
                    </th>
                    <th className="p-1.5 text-center">
                      <button
                        onClick={() => setColFilters({ bookingNumber: '', customer: '', route: '', courier: '', weight: '', awbNumber: '', date: '', total: '', status: '' })}
                        className="text-xs text-slate-500 hover:text-rose-600 underline font-semibold cursor-pointer"
                      >
                        Reset
                      </button>
                    </th>
                  </tr>
                )}
              </thead>
              <tbody>
                {paginatedShipments.map((s) => <ShipmentRow key={s.id} shipment={s} onRefresh={load} />)}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!loading && sortedShipments.length > 0 && (
          <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-sm text-slate-700 font-semibold">
              <span>
                {totalPages <= 1 ? (
                  <>Showing all <b>{sortedShipments.length}</b> {sortedShipments.length === 1 ? 'shipment' : 'shipments'}</>
                ) : (
                  <>Showing <b>{startIndex + 1}–{Math.min(startIndex + pageSize, sortedShipments.length)}</b> of <b>{sortedShipments.length}</b> shipments</>
                )}
              </span>
              <div className="flex items-center gap-1.5 ml-2">
                <span className="text-slate-500 font-medium">Rows per page:</span>
                <select 
                  value={pageSize} 
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-sm font-bold text-slate-800 focus:outline-none shadow-2xs"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 transition-all shadow-2xs cursor-pointer"
                >
                  <ChevronLeft size={16} /> Previous
                </button>

                <span className="px-3.5 py-1.5 text-sm font-bold text-slate-800 bg-white border border-slate-300 rounded-lg shadow-2xs">
                  Page {page} of {totalPages}
                </span>

                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 transition-all shadow-2xs cursor-pointer"
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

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
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Financial Reports
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Revenue, shipment volume, and performance trends.
            {overview && ` ${fmtCurr(overview.total_revenue)} all-time revenue.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* ── Left Side Date Range Filter (From / To) ── */}
          <div className="premium-bezel flex items-center gap-1.5 px-3 py-1.5 text-xs">
            <Calendar size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  if (e.target.value && toDate) setIsCustomRange(true);
                }}
                className="text-xs font-semibold text-slate-800 dark:text-white bg-transparent focus:outline-none cursor-pointer"
              />
            </div>
            <span className="text-slate-300 dark:text-slate-400 font-bold">→</span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">To</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  if (fromDate && e.target.value) setIsCustomRange(true);
                }}
                className="text-xs font-semibold text-slate-800 dark:text-white bg-transparent focus:outline-none cursor-pointer"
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
                className="text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 font-bold px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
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

          <Button variant="outline" className="btn-compact" onClick={load}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
        </div>
      </header>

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
          <div className="@container">
            <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
              <li className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-amber-800 to-amber-700">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">
                      {isCustomRange ? 'Selected Range Revenue' : `${period.toUpperCase()} Period Revenue`}
                    </span>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                      <DollarSign size={16} aria-hidden="true" />
                    </span>
                  </span>
                  <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                    {shipmentReport?.total_revenue != null ? fmtCurr(shipmentReport.total_revenue) : (overview ? fmtCurr(overview.total_revenue) : '₹0')}
                  </span>
                  <span className="mt-2 text-xs font-medium text-white/80">
                    {isCustomRange ? `${fromDate} to ${toDate}` : `${period} active window`}
                  </span>
                </div>
              </li>
              <li className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Orders / Shipments</span>
                    <IconChip icon={Package} tone="sky" />
                  </span>
                  <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                    {shipmentReport?.total_count != null ? shipmentReport.total_count : (overview?.total_shipments || 0)}
                  </span>
                  <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">Booked in selected timeframe</span>
                </div>
              </li>
              <li className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-indigo-50 dark:bg-indigo-500/10">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">All-Time Gross Volume</span>
                    <IconChip icon={TrendingUp} tone="indigo" />
                  </span>
                  <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                    {overview ? fmtCurr(overview.total_revenue) : '₹0'}
                  </span>
                  <span className="mt-2 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                    {overview?.total_shipments || 0} total shipments network-wide
                  </span>
                </div>
              </li>
              <li className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-violet-50 dark:bg-violet-500/10">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Top Active Destination</span>
                    <IconChip icon={Globe} tone="violet" />
                  </span>
                  <span className="mt-2 truncate text-[28px] font-semibold leading-none tracking-tight text-[var(--text-primary)]">
                    {shipmentReport?.by_country?.[0]?.country || 'United States'}
                  </span>
                  <span className="mt-2 text-xs font-medium text-violet-700 dark:text-violet-300">
                    {shipmentReport?.by_country?.[0]?.count || 0} shipments ({fmtCurr(shipmentReport?.by_country?.[0]?.revenue || 0)})
                  </span>
                </div>
              </li>
            </ul>
          </div>

          {/* Country and Courier tables */}
          {shipmentReport && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* By Country */}
              <div className="table-card">
                <div className="table-card__toolbar">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Globe size={15} className="text-[var(--brand-hover)]" /> Revenue By Destination
                  </h3>
                </div>
                {shipmentReport.by_country.length === 0 ? (
                  <div className="p-6 text-center text-gray-400 dark:text-slate-500 text-sm">No shipments in this selected date range</div>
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
                            <td className="font-medium text-gray-800 dark:text-white">{r.country}</td>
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
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Truck size={15} className="text-[var(--brand-hover)]" /> Revenue By Carrier / Courier
                  </h3>
                </div>
                {shipmentReport.by_courier.length === 0 ? (
                  <div className="p-6 text-center text-gray-400 dark:text-slate-500 text-sm">No carrier activity in this selected date range</div>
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
                            <td className="font-medium text-gray-800 dark:text-white">{r.courier}</td>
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
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <BarChart3 size={15} className="text-[var(--brand-hover)]" /> Status Breakdown in Range
                </h3>
              </div>
              <div className="p-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {shipmentReport.by_status.map((r) => (
                    <div key={r.status} className="stat-card !p-3 text-center">
                      <div className="text-xl font-extrabold text-gray-900 dark:text-white tabular-nums">{r.count}</div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 capitalize mt-0.5">{r.status.replace(/_/g, ' ')}</div>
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
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Orders in Selected Date Range ({filteredOrders.length})
                  </h3>
                </div>
                <div className="relative w-full sm:w-64">
                  <input
                    type="search"
                    placeholder="Search AWB #, sender, country…"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    className="w-full text-xs pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 focus:border-[var(--brand-primary)]"
                  />
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400 dark:text-slate-500 pointer-events-none" />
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
                          <div className="font-semibold text-slate-800 dark:text-white">{o.sender_name}</div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">{o.sender_city || 'Origin'}</div>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800 dark:text-white">{o.receiver_name}</div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">{o.receiver_country}</div>
                        </td>
                        <td className="text-slate-600 dark:text-slate-300 font-medium">{o.courier_name || 'Standard'}</td>
                        <td className="text-slate-500 dark:text-slate-400 whitespace-nowrap text-xs">
                          {o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="cell-num font-bold text-slate-900 dark:text-white">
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

  const customers = filtered.filter((u) => u.role === 'customer');
  const activeFilterCount = Object.values(colFilters).filter(Boolean).length;

  return (
    <div className="flex flex-col gap-5">
      <PageIntro
        icon={UserCog}
        title="Staff Management"
        description="Create and manage internal staff accounts, assign organisation roles, and activate or deactivate access."
        stat={`${sortedStaff.length} staff`}
        actions={
          <>
            <div className="relative">
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
                className="input py-2 pl-3 pr-8 text-sm">
                <option value="">All roles</option>
                {[...STAFF_ROLES, 'customer'].map((r) => <option key={r} value={r}>{formatLabel(r)}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500 pointer-events-none" />
            </div>
            {activeFilterCount > 0 && (
              <button
                onClick={() => setColFilters({ email: '', name: '', phone: '', role: '', status: '' })}
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
              >
                Clear Column Filters
              </button>
            )}
            <button onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button onClick={() => setShowCreate(true)} className="btn-primary">
              <Plus size={14} /> Add Staff
            </button>
          </>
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
        <div className="space-y-5">
          {/* Staff table */}
          {(roleFilter === '' || roleFilter !== 'customer') && (
            <div className="table-card">
              <div className="table-card__toolbar">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Shield size={15} className="text-[var(--brand-hover)]" /> Organisation Staff ({sortedStaff.length})
                </h3>
              </div>
              {sortedStaff.length === 0 ? (
                <div className="p-10 text-center text-gray-400 dark:text-slate-500">
                  <UserCog size={32} className="mx-auto mb-2 text-gray-300" />
                  <p className="text-sm">No staff members match the selected filter criteria</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th onClick={() => handleSort('email')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                          Email {sortField === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                        </th>
                        <th onClick={() => handleSort('name')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                          Name {sortField === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                        </th>
                        <th onClick={() => handleSort('phone')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                          Phone {sortField === 'phone' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                        </th>
                        <th onClick={() => handleSort('role')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                          Role {sortField === 'role' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                        </th>
                        <th>Assigned Hub</th>
                        <th onClick={() => handleSort('status')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                          Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                        </th>
                        <th onClick={() => handleSort('created_at')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                          Joined {sortField === 'created_at' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                        </th>
                        <th>Actions</th>
                      </tr>

                      {/* Per-Column Input Filter Controls Row */}
                      <tr className="bg-slate-100 dark:bg-white/5 border-b border-slate-200 dark:border-white/10">
                        <th className="p-1.5">
                          <input
                            type="text"
                            placeholder="Filter email..."
                            value={colFilters.email}
                            onChange={e => setColFilters(f => ({ ...f, email: e.target.value }))}
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                          />
                        </th>
                        <th className="p-1.5">
                          <input
                            type="text"
                            placeholder="Filter name..."
                            value={colFilters.name}
                            onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                          />
                        </th>
                        <th className="p-1.5">
                          <input
                            type="text"
                            placeholder="Filter phone..."
                            value={colFilters.phone}
                            onChange={e => setColFilters(f => ({ ...f, phone: e.target.value }))}
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                          />
                        </th>
                        <th className="p-1.5">
                          <select
                            value={colFilters.role}
                            onChange={e => setColFilters(f => ({ ...f, role: e.target.value }))}
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white focus:outline-none"
                          >
                            <option value="">All Roles</option>
                            {STAFF_ROLES.map(r => <option key={r} value={r}>{formatLabel(r)}</option>)}
                          </select>
                        </th>
                        <th className="p-1.5"></th>
                        <th className="p-1.5">
                          <select
                            value={colFilters.status}
                            onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white focus:outline-none"
                          >
                            <option value="">All Statuses</option>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                          </select>
                        </th>
                        <th className="p-1.5"></th>
                        <th className="p-1.5"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedStaff.map((u) => (
                        <tr key={u.id}>
                          <td className="font-medium text-gray-900 dark:text-white">{u.email}</td>
                          <td className="text-gray-600 dark:text-slate-400">{u.full_name ?? '—'}</td>
                          <td className="text-gray-600 dark:text-slate-400">{u.phone ?? '—'}</td>
                          <td><RoleBadge role={u.role} /></td>
                          <td>
                            {u.hub_name ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 px-2 py-0.5 rounded-md">
                                <Building2 size={11} className="text-sky-600 shrink-0" />
                                <span>{u.hub_name}</span>
                                <span className="text-[10px] text-sky-500 font-mono">({u.hub_code})</span>
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400 dark:text-slate-500">—</span>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="text-xs text-gray-500 dark:text-slate-400">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                          <td>
                            <button onClick={() => setEditUser(u)} className="text-xs font-medium text-[var(--brand-hover)] hover:underline">
                              Edit
                            </button>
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
            <div className="table-card">
              <div className="table-card__toolbar">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Users size={15} className="text-gray-400 dark:text-slate-500" /> Customer Accounts ({customers.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Status</th>
                      <th>Joined</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((u) => (
                      <tr key={u.id}>
                        <td className="font-medium text-gray-900 dark:text-white">{u.email}</td>
                        <td className="text-gray-600 dark:text-slate-400">{u.full_name ?? '—'}</td>
                        <td className="text-gray-600 dark:text-slate-400">{u.phone ?? '—'}</td>
                        <td>
                          <span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="text-xs text-gray-500 dark:text-slate-400">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                        <td>
                          <button onClick={() => setEditUser(u)} className="text-xs font-medium text-[var(--brand-hover)] hover:underline">
                            Edit
                          </button>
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

export function CustomersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQ, setSearchQ] = useState('');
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

  const filtered = users.filter((u) => {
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

  return (
    <div className="flex flex-col gap-5">
      <PageIntro
        icon={Users}
        title="Customers Directory"
        description="Browse all registered customer accounts, search by email or phone, and manage customer access."
        stat={`${users.length} customers`}
        actions={
          <>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Global customer search…"
                className="w-56 pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] placeholder:text-slate-400"
              />
            </div>
            {activeFilterCount > 0 && (
              <button
                onClick={() => setColFilters({ email: '', name: '', phone: '', status: '' })}
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
              >
                Clear Column Filters
              </button>
            )}
            <button onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      {error && (
        <div className="alert alert-error flex items-center gap-2">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      <div className="table-card scroll-mt-6">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <RefreshCw size={22} className="text-[var(--brand-hover)] animate-spin" />
          </div>
        ) : sortedCustomers.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400 dark:text-slate-500">
            <Users size={36} className="mb-3 text-gray-300" />
            <p className="font-medium text-sm">{searchQ || activeFilterCount > 0 ? 'No matching customers' : 'No customers yet'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th onClick={() => handleSort('email')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                    Email {sortField === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('name')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                    Name {sortField === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('phone')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                    Phone {sortField === 'phone' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('status')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                    Status {sortField === 'status' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th onClick={() => handleSort('created_at')} className="cursor-pointer hover:text-[var(--brand-hover)]">
                    Joined {sortField === 'created_at' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
                  </th>
                  <th>Actions</th>
                </tr>

                {/* Per-Column Filter Input Controls Row */}
                <tr className="bg-slate-100 dark:bg-white/5 border-b border-slate-200 dark:border-white/10">
                  <th className="p-1.5"></th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter email..."
                      value={colFilters.email}
                      onChange={e => setColFilters(f => ({ ...f, email: e.target.value }))}
                      className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                    />
                  </th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter name..."
                      value={colFilters.name}
                      onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                      className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                    />
                  </th>
                  <th className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter phone..."
                      value={colFilters.phone}
                      onChange={e => setColFilters(f => ({ ...f, phone: e.target.value }))}
                      className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                    />
                  </th>
                  <th className="p-1.5">
                    <select
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full text-xs px-2 py-1 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded text-slate-900 dark:text-white focus:outline-none"
                    >
                      <option value="">All Statuses</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </th>
                  <th className="p-1.5"></th>
                  <th className="p-1.5"></th>
                </tr>
              </thead>
              <tbody>
                {sortedCustomers.map((u, idx) => (
                  <tr key={u.id}>
                    <td className="text-xs text-gray-400 dark:text-slate-500 font-mono">{idx + 1}</td>
                    <td className="font-medium text-gray-900 dark:text-white">{u.email}</td>
                    <td className="text-gray-600 dark:text-slate-400">{u.full_name ?? '—'}</td>
                    <td className="text-gray-600 dark:text-slate-400">{u.phone ?? '—'}</td>
                    <td>
                      <span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-xs text-gray-500 dark:text-slate-400">{new Date(u.created_at).toLocaleDateString('en-IN')}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedCustomerId(u.id)}
                          className="btn-outline text-xs py-1 px-2.5"
                        >
                          Customer 360
                        </button>
                        <button
                          onClick={() => handleToggleActive(u)}
                          disabled={togglingId === u.id}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                            u.is_active
                              ? 'border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50'
                              : 'border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50'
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
        
        {!loading && filtered.length > 0 && (
          <div className="table-card__footer">
            <span>Showing {filtered.length} of {users.length} records</span>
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

      <div className="table-card">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <RefreshCw size={22} className="text-[var(--brand-hover)] animate-spin" />
          </div>
        ) : error ? (
          <div className="alert alert-error m-4 text-center">{error}</div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400 dark:text-slate-500">
            <MessageSquare size={36} className="mb-3 text-gray-300" />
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
                      <div className="font-semibold text-gray-900 dark:text-white">{t.user_name || 'Customer'}</div>
                      <div className="cell-sub">{t.user_email || (t.user_id ? `#${t.user_id}` : 'Guest')}</div>
                    </td>
                    <td>
                      {t.user_phone ? (
                        <div className="text-xs font-medium text-gray-700 dark:text-slate-300">{t.user_phone}</div>
                      ) : (
                        <span className="text-xs text-gray-400 dark:text-slate-500 italic">No phone</span>
                      )}
                    </td>
                    <td className="font-medium text-gray-800 max-w-xs truncate">{t.subject}</td>
                    <td>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-slate-300">
                        {t.source ? t.source.replace(/_/g, ' ') : 'Contact'}
                      </span>
                    </td>
                    <td>
                      <span className={`text-xs font-bold uppercase ${t.priority === 'urgent' || t.priority === 'critical' ? 'text-red-600 dark:text-red-400 font-black' : t.priority === 'high' ? 'text-[var(--brand-hover)]' : 'text-gray-600 dark:text-slate-400'}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${t.status === 'resolved' || t.status === 'closed' ? 'badge-green' : t.status === 'in_progress' ? 'badge-blue' : 'badge-amber'}`}>
                        {t.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="text-xs text-gray-400 dark:text-slate-500">{new Date(t.updated_at).toLocaleDateString('en-IN')}</td>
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
                  <span className="text-xs text-gray-400 dark:text-slate-500 font-bold uppercase">Customer: {activeTicket.user_name || 'Guest'}</span>
                  {activeTicket.source && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                      {activeTicket.source.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                <h4 className="text-base font-bold text-gray-900 dark:text-white mt-0.5">{activeTicket.subject}</h4>
                <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-slate-400 mt-1">
                  {activeTicket.user_email && <span>Email: <a href={`mailto:${activeTicket.user_email}`} className="text-blue-600 underline font-medium">{activeTicket.user_email}</a></span>}
                  {activeTicket.user_phone && <span>Phone: <a href={`tel:${activeTicket.user_phone}`} className="text-emerald-700 dark:text-emerald-300 underline font-medium">{activeTicket.user_phone}</a></span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  disabled={updatingStatus}
                  value={activeTicket.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className="premium-bezel text-xs px-2.5 py-1.5 font-bold text-gray-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            <div className="bg-gray-50 dark:bg-white/5 p-4 rounded-2xl border border-gray-100 dark:border-white/10">
              <div className="text-[10px] font-bold uppercase text-gray-400 dark:text-slate-500 mb-1">Customer Message / Query:</div>
              <p className="text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">{activeTicket.message}</p>
            </div>

            {/* Reply thread */}
            <div className="space-y-2.5 max-h-56 overflow-y-auto">
              <div className="text-[10px] font-bold uppercase text-gray-400 dark:text-slate-500 tracking-wider">Responses ({activeTicket.replies.length})</div>
              {activeTicket.replies.length === 0 ? (
                <p className="text-xs text-gray-400 dark:text-slate-500 italic">No responses recorded yet.</p>
              ) : (
                activeTicket.replies.map((r: any) => (
                  <div
                    key={r.id}
                    className={`p-3 rounded-xl text-xs ${r.is_staff_reply
                      ? 'bg-[var(--brand-light)] text-[#171A17] ml-6 border border-[var(--brand-primary)]/20'
                      : 'bg-gray-100 dark:bg-white/5 text-gray-800 mr-6'
                      }`}
                  >
                    <div className="flex items-center justify-between font-bold mb-1">
                      <span>{r.is_staff_reply ? 'UniEx Staff Desk' : 'Customer'}</span>
                      <span className="text-[10px] font-normal text-gray-500 dark:text-slate-400">{new Date(r.created_at).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="leading-relaxed">{r.message}</p>
                  </div>
                ))
              )}
            </div>

            {ticketActionError && (
              <div className="flex items-center gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300">
                <AlertCircle size={13} className="flex-shrink-0" /> {ticketActionError}
              </div>
            )}

            {/* Staff Reply Box */}
            {activeTicket.status === 'closed' ? (
              <div className="pt-3 border-t border-gray-100 dark:border-white/10 flex items-center justify-between p-3 bg-gray-50 dark:bg-white/5 rounded-xl text-xs text-gray-500 dark:text-slate-400">
                <span className="font-medium">This ticket is marked as <strong>Closed</strong>.</span>
                <span className="text-[11px] text-gray-400 dark:text-slate-500">Change status to &quot;Open&quot; or &quot;In Progress&quot; above to send more replies.</span>
              </div>
            ) : (
              <form onSubmit={handleSendReply} className="pt-3 border-t border-gray-100 dark:border-white/10 flex gap-2">
                <input
                  type="text"
                  required
                  value={staffReply}
                  onChange={(e) => setStaffReply(e.target.value)}
                  placeholder="Type response to customer…"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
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
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-gray-500">Loading pricing rules...</div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="premium-bezel p-6 space-y-4">
            <h3 className="font-bold text-gray-900 text-base border-b border-gray-100 pb-3 flex items-center gap-2">
              <Percent size={18} className="text-[var(--brand-primary)]" /> Global Tax Defaults
            </h3>

            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase mb-1">GST Tax Rate (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={gst}
                    onChange={e => setGst(Number(e.target.value))}
                    className="w-full border-2 border-gray-200 rounded-xl px-4 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Fuel Surcharge (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={fuel}
                    onChange={e => setFuel(Number(e.target.value))}
                    className="w-full border-2 border-gray-200 rounded-xl px-4 py-2.5 text-sm font-semibold"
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
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
                <Globe size={18} className="text-[var(--brand-primary)]" /> Country Rate Overrides
              </h3>
              <input
                type="text"
                placeholder="Filter country..."
                value={overrideSearch}
                onChange={e => setOverrideSearch(e.target.value)}
                className="px-3 py-1 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium"
              />
            </div>

            <form onSubmit={handleAddOverride} className="flex gap-3">
              <input
                type="text"
                placeholder="Country Name (e.g. United States)"
                value={countryName}
                onChange={e => setCountryName(e.target.value)}
                className="flex-1 border-2 border-gray-200 rounded-xl px-4 py-2.5 text-sm font-semibold"
                required
              />
              <input
                type="number"
                placeholder="Base Rate ₹/kg"
                value={perKgRate}
                onChange={e => setPerKgRate(Number(e.target.value))}
                className="w-32 border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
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

            <div className="divide-y divide-gray-100 max-h-80 overflow-y-auto pr-1">
              {filteredOverrides.length > 0 ? (
                filteredOverrides.map(o => (
                  <div key={o.id} className="py-3 flex items-center justify-between group">
                    <div>
                      <p className="font-bold text-sm text-gray-900">{o.country_name}</p>
                      <p className="text-xs text-gray-500">{o.estimated_days}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-sm text-[var(--brand-primary)]">₹{o.per_kg_rate} / kg</span>
                      <button
                        onClick={() => handleDeleteOverride(o.id, o.country_name)}
                        className="text-gray-400 hover:text-red-600 transition-colors p-1"
                        title="Delete override"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-400 py-6 text-center">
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
  const [creating, setCreating] = useState(false);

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
      await couponsApi.adminCreate({
        code: code.trim().toUpperCase(),
        description,
        discount_type: discountType,
        discount_value: Number(discountValue),
        min_order_amount: Math.max(0, Number(minOrder)),
        max_discount_amount: maxDiscount !== '' ? Math.max(0, Number(maxDiscount)) : undefined,
      });
      setMsg({ type: 'success', text: `Promo code ${code.toUpperCase()} created successfully!` });
      setShowModal(false);
      setCode('');
      setDescription('');
      setMinOrder(0);
      setMaxDiscount('');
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
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">Coupons & Promo Codes Manager</h2>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">Manage promotional discount codes for marketing campaigns and referral offers.</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all"
        >
          <Plus size={16} /> Create Promo Code
        </button>
      </div>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-gray-500 dark:text-slate-400">Loading coupons...</div>
      ) : coupons.length === 0 ? (
        <div className="premium-bezel p-10 text-center">
          <Tag size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="font-bold text-gray-900 dark:text-white text-base">No active promo codes</h3>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">Create discount codes to offer special rates for first-time customers or seasonal sales.</p>
          <button
            onClick={() => setShowModal(true)}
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
                  <span className="font-mono font-bold text-base text-[var(--brand-primary)] bg-[var(--brand-light)] px-3 py-1 rounded-lg">
                    {c.code}
                  </span>
                  <button
                    onClick={() => handleToggleActive(c)}
                    className={`text-xs font-bold px-2.5 py-1 rounded-full ${c.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-slate-400'}`}
                  >
                    {c.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
                {c.description && <p className="text-xs text-gray-600 dark:text-slate-400 mt-1">{c.description}</p>}
                <div className="mt-3 text-xs space-y-1 text-gray-500 dark:text-slate-400">
                  <p><strong>Discount:</strong> {c.discount_type === 'percentage' ? `${c.discount_value}% OFF` : `₹${c.discount_value} OFF`}</p>
                  {c.min_order_amount > 0 && <p><strong>Min Order:</strong> ₹{c.min_order_amount}</p>}
                  {c.max_discount_amount && <p><strong>Max Cap:</strong> ₹{c.max_discount_amount}</p>}
                  <p><strong>Total Uses:</strong> {c.usage_count} times</p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 dark:border-white/10 flex justify-end gap-2">
                {deletingId === c.id ? (
                  <>
                    <button
                      onClick={() => setDeletingId(null)}
                      className="text-xs text-gray-500 dark:text-slate-400 font-semibold hover:underline"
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
                    className="text-xs text-red-600 dark:text-red-400 font-semibold hover:underline"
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
        <PortalModal onClose={() => setShowModal(false)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-3xl p-6 w-full max-w-md shadow-2xl relative">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-gray-400 dark:text-slate-500 hover:text-gray-600">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">Create Promo Code</h3>
            <p className="text-xs text-gray-500 dark:text-slate-400 mb-5">Set discount terms for marketing campaigns.</p>

            <form onSubmit={handleCreateCoupon} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Coupon Code *</label>
                <input
                  type="text"
                  placeholder="e.g. UNIEX10 or FREESHIP"
                  value={code}
                  onChange={e => setCode(e.target.value.toUpperCase())}
                  className="w-full border-2 border-gray-200 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm font-mono font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. 10% discount for first booking"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full border-2 border-gray-200 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Discount Type</label>
                  <select
                    value={discountType}
                    onChange={e => setDiscountType(e.target.value as 'percentage' | 'flat')}
                    className="w-full border-2 border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm bg-white dark:bg-[var(--bg-card)]"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">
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
                    className="w-full border-2 border-gray-200 dark:border-white/10 rounded-xl px-4 py-2 text-sm font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Min Order (₹)</label>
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
                    className="w-full border-2 border-gray-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 dark:text-slate-400 uppercase mb-1">Max Cap (₹)</label>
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
                    className="w-full border-2 border-gray-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="pt-3 flex gap-3">
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold py-3 rounded-xl text-sm"
                >
                  {creating ? 'Creating...' : 'Create Promo Code'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-3 bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-slate-400 font-semibold text-sm rounded-xl"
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
