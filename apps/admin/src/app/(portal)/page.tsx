'use client';

import { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { getApiBaseUrl, isDevelopmentEnvironment, kycApi, KYCDoc, supportApi, SupportTicket, couponsApi, Coupon, pricingAdminApi, PricingConfig } from '@/lib/api';
import { validateFullName, validateEmail, validatePhone, validatePassword } from '@/lib/validation';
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
  ShieldCheck,
  UserCheck,
  Ban,
  MapPin,
  ArrowRight,
  FileText,
  LogOut,
  MessageSquare,
  Send,
  Check,
  ExternalLink,
  AlertTriangle,
  Tag,
  Percent,
  Search,
  Bell,
  Calendar,
  PhoneCall,
  CheckSquare,
  BarChart2,
  Sparkles,
  Download,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import CreateBookingSection from './components/CreateBookingSection';
import OpsConsoleSection from './components/OpsConsoleSection';
import TrackingSection from './components/TrackingSection';
import RateCalculatorSection from './components/RateCalculatorSection';
import InvoicesSection from './components/InvoicesSection';
import PaymentsSection from './components/PaymentsSection';
import SenderMasterSection from './components/SenderMasterSection';
import ReceiverMasterSection from './components/ReceiverMasterSection';
import SettingsSection from './components/SettingsSection';
import DayEndReportSection from './components/DayEndReportSection';
import DashboardSection from './components/DashboardSection';
import CrmDashboardSection from './components/crm/CrmDashboardSection';
import LeadsSection from './components/crm/LeadsSection';
import PipelineSection from './components/crm/PipelineSection';
import FollowupsSection from './components/crm/FollowupsSection';
import TasksSection from './components/crm/TasksSection';
import QuotationsSection from './components/crm/QuotationsSection';
import CrmReportsSection from './components/crm/CrmReportsSection';
import ShipmentDetailModal from './components/ShipmentDetailModal';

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

const STATUS_COLORS: Record<string, string> = {
  booked: 'bg-blue-100 text-blue-700 border-blue-200',
  confirmed: 'bg-teal-100 text-teal-700 border-teal-200',
  pickup_assigned: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  assigned: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  picked_up: 'bg-orange-100 text-orange-700 border-orange-200',
  received_hub: 'bg-amber-100 text-amber-700 border-amber-200',
  weight_verified: 'bg-lime-100 text-lime-700 border-lime-200',
  awb_generated: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  vendor_allocated: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  dispatched: 'bg-purple-100 text-purple-700 border-purple-200',
  in_transit: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  customs_cleared: 'bg-sky-100 text-sky-700 border-sky-200',
  out_for_delivery: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  delivered: 'bg-green-100 text-green-700 border-green-200',
  ndr: 'bg-rose-100 text-rose-700 border-rose-200',
  returned: 'bg-red-100 text-red-700 border-red-200',
  return_to_origin: 'bg-red-100 text-red-700 border-red-200',
  on_hold: 'bg-amber-100 text-amber-700 border-amber-200',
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
  admin: ['dashboard', 'shipments', 'staff', 'pickup', 'kyc', 'support', 'reports', 'customers', 'pricing', 'coupons'],
  superadmin: ['dashboard', 'shipments', 'staff', 'pickup', 'kyc', 'support', 'reports', 'customers', 'pricing', 'coupons'],
  operations: ['dashboard', 'shipments', 'pickup', 'kyc', 'support'],
  finance: ['dashboard', 'reports', 'pricing'],
  crm: ['dashboard', 'customers', 'support', 'coupons'],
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
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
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

export function AssignPickupModal({
  shipment, onClose, onDone,
}: {
  shipment: AdminShipment; onClose: () => void; onDone: () => void;
}) {
  const [partners, setPartners] = useState<Array<{ id: number; full_name?: string; email: string; phone?: string; role: string }>>([]);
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
    apiFetch<Array<{ id: number; full_name?: string; email: string; phone?: string; role: string }>>('/api/admin/pickup-partners')
      .then((data) => {
        if (!mounted) return;
        const list = data || [];
        setPartners(list);
        if (list.length > 0) {
          setSelectedPartnerId(String(list[0].id));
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
  }, []);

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
      <div className="bg-emerald-50/70 border border-emerald-200/60 rounded-xl p-3.5 mb-4 text-xs text-emerald-950">
        <div className="flex items-center justify-between font-bold mb-1">
          <div className="flex items-center gap-1.5 text-emerald-900">
            <MapPin size={14} className="text-[#2C6E35]" />
            <span>{shipment.sender_name} ({shipment.sender_phone || 'No phone'})</span>
          </div>
          <span className="bg-[#2C6E35] text-white px-2 py-0.5 rounded text-[10px] uppercase font-mono">
            {shipment.status}
          </span>
        </div>
        <div className="text-gray-600">
          <b>Pickup:</b> {shipment.sender_address || shipment.sender_city || 'Origin'} ➔ <b>Destination:</b> {shipment.receiver_country}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Pickup Partner Dropdown */}
        <div>
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
            Select Tenant Pickup Partner *
          </label>
          {loadingPartners ? (
            <div className="flex items-center gap-2 text-xs text-gray-500 py-2">
              <RefreshCw size={14} className="animate-spin text-[#2C6E35]" /> Loading tenant pickup partners…
            </div>
          ) : (
            <select
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
              className="w-full border-2 border-gray-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35] shadow-sm"
              required
            >
              {partners.length === 0 && (
                <option value="">No pickup executives found for tenant</option>
              )}
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name ? `${p.full_name} (${p.email})` : p.email} — {p.phone ? p.phone : 'Field Executive'} [{p.role.replace('_', ' ').toUpperCase()}]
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
              className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]"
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
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Time Slot
            </label>
            <select
              value={pickupSlot}
              onChange={(e) => setPickupSlot(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]"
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
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35] resize-none"
          />
        </div>

        {error && (
          <p className="text-red-600 text-xs font-bold flex items-center gap-1 bg-red-50 p-2 rounded-lg border border-red-200">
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
            className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-md hover:shadow-lg disabled:opacity-60 flex items-center justify-center space-x-2"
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

function CreateStaffModal({
  onClose, onDone,
}: {
  onClose: () => void; onDone: () => void;
}) {
  const [form, setForm] = useState({ email: '', password: '', full_name: '', phone: '', role: 'operations' });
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

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      errs.email = emailCheck.message || 'Valid email address is required.';
    }

    const passCheck = validatePassword(form.password, true);
    if (!passCheck.valid) {
      errs.password = passCheck.message || 'Password is required.';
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
        }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create staff');
    } finally { setSaving(false); }
  };

  return (
    <Modal title="Add Staff Member" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Email <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              clearFieldError('email');
            }}
            placeholder="staff@uniex.in"
            className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.email
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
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
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Password <span className="text-red-500">*</span>
          </label>
          <input
            type="password"
            value={form.password}
            onChange={(e) => {
              setForm((f) => ({ ...f, password: e.target.value }));
              clearFieldError('password');
            }}
            placeholder="Min 8 chars, 1 uppercase, 1 digit"
            className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.password
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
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
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              placeholder="Full name"
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                  : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              placeholder="+91 98765 43210"
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                  : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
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
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Role <span className="text-red-500">*</span>
          </label>
          <select
            value={form.role}
            onChange={(e) => {
              setForm((f) => ({ ...f, role: e.target.value }));
              clearFieldError('role');
            }}
            className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
              fieldErrors.role
                ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
            }`}
          >
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
          </select>
          {fieldErrors.role && (
            <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
              <AlertCircle size={12} className="shrink-0" />
              <span>{fieldErrors.role}</span>
            </p>
          )}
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
      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: form.full_name.trim() || null,
          phone: form.phone.trim() || null,
          role: form.role,
          is_active: form.is_active,
        }),
      });
      onDone(); onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update user');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Edit — ${user.email}`} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => {
                setForm((f) => ({ ...f, full_name: e.target.value }));
                clearFieldError('full_name');
              }}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.full_name
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                  : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
                clearFieldError('phone');
              }}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition-colors ${
                fieldErrors.phone
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                  : 'border-gray-200 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]'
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
  const [showDetail, setShowDetail] = useState(false);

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
          <button 
            type="button" 
            onClick={() => setShowDetail(true)}
            className="font-mono text-xs font-bold text-[#2C6E35] hover:text-[#1A4A22] hover:underline flex items-center gap-1 cursor-pointer"
          >
            {shipment.booking_number}
          </button>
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
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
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
            <button 
              onClick={() => setShowDetail(true)}
              className="flex items-center space-x-1 text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1.5 rounded-lg transition-colors font-bold cursor-pointer"
              title="View Complete Shipment 360 Details"
            >
              <FileText size={12} /><span>Details</span>
            </button>
            <button onClick={() => setShowTracking(true)}
              className="flex items-center space-x-1 text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-1.5 rounded-lg transition-colors font-medium">
              <Plus size={11} /><span>Track</span>
            </button>
            <button onClick={() => setShowAWB(true)}
              className="flex items-center space-x-1 text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-1.5 rounded-lg transition-colors font-medium">
              <TrendingUp size={11} /><span>AWB</span>
            </button>
          </div>
          {showTracking && <AddTrackingModal shipmentId={shipment.id} bookingNumber={shipment.booking_number} onClose={() => setShowTracking(false)} onDone={onRefresh} />}
          {showAWB && <SetAWBModal shipmentId={shipment.id} bookingNumber={shipment.booking_number} currentAWB={shipment.awb_number} currentCourier={shipment.courier_name} onClose={() => setShowAWB(false)} onDone={onRefresh} />}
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
  }, [statusFilter, searchQ, pageSize]);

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

    return matchesStatus && matchesSearch;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const startIndex = (page - 1) * pageSize;
  const paginatedShipments = filtered.slice(startIndex, startIndex + pageSize);

  const handleExportCSV = () => {
    if (filtered.length === 0) {
      alert('No shipment data to export.');
      return;
    }
    const headers = ['Booking Number', 'AWB Number', 'Status', 'Sender', 'Sender City', 'Receiver', 'Destination Country', 'Courier', 'Weight (kg)', 'Total Price (INR)', 'Created Date'];
    const rows = filtered.map(s => [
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
      `"${s.created_at ? new Date(s.created_at).toISOString().split('T')[0] : ''}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `uniex_shipments_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-[#171A17]">Shipments Directory</h2>
          <span className="bg-emerald-100 text-[#2C6E35] text-xs px-2.5 py-0.5 rounded-full font-bold">
            {filtered.length} total
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input 
            type="text" 
            value={searchQ} 
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search booking, AWB, customer, city…"
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 w-64 bg-white" 
          />
          <div className="relative">
            <select 
              value={statusFilter} 
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg pl-3 pr-8 py-2 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30"
            >
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>

          <button 
            onClick={handleExportCSV}
            title="Export CSV"
            className="flex items-center space-x-1.5 border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 px-3 py-2 rounded-lg text-sm font-semibold transition-colors"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button 
            onClick={load} 
            className="flex items-center space-x-1.5 border border-gray-200 text-gray-600 bg-white hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center space-x-2">
          <AlertCircle size={16} /><span>{error}</span>
        </div>
      )}

      {/* Main Table */}
      <div className="bg-white rounded-[1.5rem] border border-[#E1E6E1] shadow-[0_4px_20px_rgb(0,0,0,0.04)] overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-56"><RefreshCw size={28} className="text-[#2C6E35] animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-56 text-gray-400">
            <Package size={40} className="mb-3 text-gray-300" />
            <p className="font-semibold text-gray-600">No shipments match your criteria</p>
            <p className="text-xs text-gray-400 mt-1">Try modifying your search or status filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#171A17] text-[10px] text-white uppercase tracking-[0.2em] border-b border-[#171A17]">
                  <th className="px-4 py-3.5 text-left font-semibold">Booking #</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Customer</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Route</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Courier</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Weight</th>
                  <th className="px-4 py-3.5 text-left font-semibold">AWB</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Date</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Total</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-left font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedShipments.map((s) => <ShipmentRow key={s.id} shipment={s} onRefresh={load} />)}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!loading && filtered.length > 0 && (
          <div className="px-6 py-4 bg-gray-50/70 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs text-gray-600 font-medium">
              <span>
                Showing <b>{startIndex + 1}</b> to <b>{Math.min(startIndex + pageSize, filtered.length)}</b> of <b>{filtered.length}</b> shipments
              </span>
              <div className="flex items-center gap-1.5 ml-2">
                <span className="text-gray-400">Rows per page:</span>
                <select 
                  value={pageSize} 
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="bg-white border border-gray-200 rounded px-2 py-1 text-xs font-semibold text-gray-700 focus:outline-none"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 transition-all"
              >
                <ChevronLeft size={14} /> Previous
              </button>

              <span className="px-3 py-1 text-xs font-bold text-gray-700 bg-white border border-gray-200 rounded-lg">
                Page {page} of {totalPages}
              </span>

              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 transition-all"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Pickup Management Section ────────────────────────────────────────────────

export function PickupSection() {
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

export function ReportsSection() {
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
                  <div className="overflow-x-auto">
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
                  </div>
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
                  <div className="overflow-x-auto">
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
                  </div>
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

export function StaffSection() {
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

export function CustomersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoading(true); setError('');
    apiFetch<AdminUser[]>('/api/admin/users')
      .then((all) => setUsers(all.filter((u) => u.role === 'customer')))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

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

  const filtered = searchQ
    ? users.filter((u) =>
        u.email.toLowerCase().includes(searchQ.toLowerCase()) ||
        (u.full_name ?? '').toLowerCase().includes(searchQ.toLowerCase()) ||
        (u.phone ?? '').includes(searchQ)
      )
    : users;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-5 gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Customers</h2>
          <p className="text-sm text-gray-500 mt-0.5">All registered customer accounts</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search email, name, phone…"
              className="pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 w-52"
            />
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
            <Users size={36} className="mb-3 text-gray-300" />
            <p className="font-medium">{searchQ ? 'No matching customers' : 'No customers yet'}</p>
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
                <th className="px-6 py-3 text-left font-semibold">Action</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map((u, idx) => (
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
                    <td className="px-6 py-3">
                      <button
                        onClick={() => handleToggleActive(u)}
                        disabled={togglingId === u.id}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                          u.is_active
                            ? 'border-red-200 text-red-600 hover:bg-red-50'
                            : 'border-green-200 text-green-700 hover:bg-green-50'
                        }`}
                      >
                        {togglingId === u.id ? '…' : u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!loading && (
        <p className="text-xs text-gray-400 mt-2 text-right">
          {filtered.length !== users.length ? `${filtered.length} of ${users.length}` : users.length} customers
        </p>
      )}
    </div>
  );
}

// ─── KYC Section ─────────────────────────────────────────────────────────────

function openDocInNewTab(fileUrl: string, fileName: string) {
  if (!fileUrl) return;
  if (fileUrl.startsWith('data:')) {
    try {
      const parts = fileUrl.split(';base64,');
      const contentType = parts[0].split(':')[1];
      const raw = window.atob(parts[1]);
      const rawLength = raw.length;
      const uInt8Array = new Uint8Array(rawLength);
      for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
      }
      const blob = new Blob([uInt8Array], { type: contentType });
      const blobUrl = URL.createObjectURL(blob);
      const win = window.open(blobUrl, '_blank');
      if (win) win.focus();
    } catch (e) {
      console.warn('Failed to parse base64 data URL', e);
      const win = window.open();
      if (win) {
        win.document.write(`<img src="${fileUrl}" style="max-width:100%;" alt="${fileName}"/>`);
      }
    }
  } else {
    window.open(fileUrl, '_blank');
  }
}

export function KYCSection() {
  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [filter, setFilter] = useState<string>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<KYCDoc | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [actionError, setActionError] = useState('');

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await kycApi.adminAll(filter === 'all' ? undefined : filter);
      setDocs(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load KYC records');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  const handleReview = async (status: 'approved' | 'rejected') => {
    if (!selectedDoc) return;
    if (status === 'rejected' && !rejectionReason.trim()) {
      setActionError('Please specify a rejection reason for the customer.');
      return;
    }
    setActionError('');
    setProcessing(true);
    try {
      await kycApi.adminReview(selectedDoc.id, {
        status,
        rejection_reason: status === 'rejected' ? rejectionReason.trim() : undefined,
      });
      setSelectedDoc(null);
      setRejectionReason('');
      fetchDocs();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Failed to update KYC status');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 tracking-tight">KYC Document Verification</h2>
          <p className="text-xs text-gray-500 mt-1">Review government ID proofs submitted by customers for export clearance.</p>
        </div>
        <div className="flex items-center gap-2">
          {['pending', 'approved', 'rejected', 'all'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-colors ${filter === f
                ? 'bg-[#2C6E35] text-white shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
            >
              {f}
            </button>
          ))}
          <button onClick={fetchDocs} className="p-2 text-gray-500 hover:text-gray-900 bg-white border border-gray-200 rounded-xl transition-colors">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw size={24} className="animate-spin text-[#2C6E35] mx-auto mb-2" />
            <p className="text-xs text-gray-400 font-bold uppercase">Loading KYC Submissions…</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-500 text-sm">{error}</div>
        ) : docs.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm">
            No {filter !== 'all' ? filter : ''} KYC records found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100 text-[10px] uppercase tracking-wider font-bold text-gray-400">
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Doc Type</th>
                  <th className="px-6 py-4">File Name / Link</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Submitted</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-bold text-gray-900">{doc.user_name || 'Customer'}</div>
                      <div className="text-xs text-gray-500">{doc.user_email || `User #${doc.user_id}`}</div>
                    </td>
                    <td className="px-6 py-4 uppercase font-bold text-xs text-[#2C6E35]">{doc.doc_type}</td>
                    <td className="px-6 py-4 text-xs font-mono text-gray-600">
                      {doc.file_url ? (
                        <button
                          type="button"
                          onClick={() => openDocInNewTab(doc.file_url, doc.file_name || 'KYC_Document')}
                          className="inline-flex items-center gap-1 text-[#2C6E35] hover:underline font-bold"
                        >
                          {doc.file_name || 'View File'} <ExternalLink size={12} />
                        </button>
                      ) : (
                        doc.file_name || '—'
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${doc.status === 'approved' ? 'bg-green-100 text-green-800' : doc.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                        {doc.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-400">{new Date(doc.created_at).toLocaleDateString('en-IN')}</td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => { setSelectedDoc(doc); setRejectionReason(doc.rejection_reason || ''); setActionError(''); }}
                        className="bg-[#171A17] hover:bg-[#2C6E35] text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-colors"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Modal */}
      {selectedDoc && (
        <Modal title={`Review KYC — ${selectedDoc.user_email || `User #${selectedDoc.user_id}`}`} onClose={() => setSelectedDoc(null)}>
          <div className="space-y-4">
            <div>
              <div className="text-xs font-bold uppercase text-gray-400 tracking-wider">Document Type</div>
              <div className="text-base font-bold text-gray-900 uppercase mt-0.5">{selectedDoc.doc_type}</div>
            </div>

            <div>
              <div className="text-xs font-bold uppercase text-gray-400 tracking-wider mb-2">Uploaded Document Preview</div>
              {selectedDoc.file_url ? (
                <div className="space-y-3">
                  <div className="bg-gray-900/5 p-3 rounded-2xl border border-gray-200 flex flex-col items-center justify-center min-h-[220px]">
                    {selectedDoc.file_url.startsWith('data:image') || selectedDoc.file_url.match(/\.(jpeg|jpg|png|gif|webp)$/i) || selectedDoc.file_name?.match(/\.(jpeg|jpg|png|gif|webp)$/i) ? (
                      <img
                        src={selectedDoc.file_url}
                        alt={selectedDoc.file_name || 'KYC Document'}
                        className="max-h-80 w-auto object-contain rounded-xl shadow-md"
                      />
                    ) : selectedDoc.file_url.startsWith('data:application/pdf') || selectedDoc.file_name?.endsWith('.pdf') ? (
                      <iframe
                        src={selectedDoc.file_url}
                        title={selectedDoc.file_name || 'PDF Document'}
                        className="w-full h-80 rounded-xl border border-gray-200"
                      />
                    ) : (
                      <div className="text-center p-6 text-xs text-gray-500">
                        <FileText size={40} className="mx-auto text-gray-400 mb-2" />
                        <p className="font-bold text-gray-700">{selectedDoc.file_name || 'Attached File'}</p>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openDocInNewTab(selectedDoc.file_url, selectedDoc.file_name || 'KYC_Document')}
                    className="w-full inline-flex items-center justify-center gap-1.5 bg-[#EAF5EB] border border-[#2C6E35]/20 px-4 py-2.5 rounded-xl text-xs font-bold text-[#2C6E35] hover:bg-[#2C6E35] hover:text-white transition-all shadow-sm"
                  >
                    <ExternalLink size={14} /> Open Full Size in New Tab: {selectedDoc.file_name || 'Attachment'}
                  </button>
                </div>
              ) : (
                <span className="text-xs text-gray-500 italic">No document file provided</span>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-gray-500 tracking-wider mb-1">Rejection Reason (if rejecting)</label>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Image blurry / Name mismatch with booking..."
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
              />
            </div>

            {actionError && (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-700">
                <AlertCircle size={14} className="flex-shrink-0" /> {actionError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => handleReview('rejected')}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl font-bold text-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <X size={14} /> {processing ? 'Processing…' : 'Reject Document'}
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => handleReview('approved')}
                className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white py-2.5 rounded-xl font-bold text-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-1 shadow-md"
              >
                <Check size={14} /> {processing ? 'Processing…' : 'Approve Document'}
              </button>
            </div>
          </div>
        </Modal>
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 tracking-tight">Customer Support Helpdesk</h2>
          <p className="text-xs text-gray-500 mt-1">Manage inquiries, claims, pickup issues, and reply to customers.</p>
        </div>
        <div className="flex items-center gap-2">
          {['open', 'in_progress', 'resolved', 'closed', 'all'].map((s) => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-colors ${filterStatus === s
                ? 'bg-[#2C6E35] text-white shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
            >
              {s.replace(/_/g, ' ')}
            </button>
          ))}
          <button onClick={fetchTickets} className="p-2 text-gray-500 hover:text-gray-900 bg-white border border-gray-200 rounded-xl transition-colors">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw size={24} className="animate-spin text-[#2C6E35] mx-auto mb-2" />
            <p className="text-xs text-gray-400 font-bold uppercase">Loading Support Tickets…</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-500 text-sm">{error}</div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm">
            No {filterStatus !== 'all' ? filterStatus.replace(/_/g, ' ') : ''} tickets found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100 text-[10px] uppercase tracking-wider font-bold text-gray-400">
                  <th className="px-6 py-4">Ticket #</th>
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Subject</th>
                  <th className="px-6 py-4">Category</th>
                  <th className="px-6 py-4">Priority</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Updated</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4 font-mono font-bold text-[#2C6E35]">{t.ticket_number}</td>
                    <td className="px-6 py-4">
                      <div className="font-bold text-gray-900">{t.user_name || 'Customer'}</div>
                      <div className="text-xs text-gray-500">{t.user_email || `#${t.user_id}`}</div>
                    </td>
                    <td className="px-6 py-4 font-medium text-gray-800 max-w-xs truncate">{t.subject}</td>
                    <td className="px-6 py-4 text-xs uppercase font-bold text-gray-500">{t.category}</td>
                    <td className="px-6 py-4">
                      <span className={`text-xs font-bold uppercase ${t.priority === 'urgent' ? 'text-red-600' : t.priority === 'high' ? 'text-orange-500' : 'text-gray-600'}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${t.status === 'resolved' || t.status === 'closed' ? 'bg-green-100 text-green-800' : t.status === 'in_progress' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                        {t.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-400">{new Date(t.updated_at).toLocaleDateString('en-IN')}</td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => { setActiveTicket(t); setTicketActionError(''); }}
                        className="bg-[#171A17] hover:bg-[#2C6E35] text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-colors"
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
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div>
                <div className="text-xs text-gray-400 font-bold uppercase">Customer: {activeTicket.user_email || `#${activeTicket.user_id}`}</div>
                <h4 className="text-base font-bold text-gray-900 mt-0.5">{activeTicket.subject}</h4>
              </div>
              <div className="flex items-center gap-2">
                <select
                  disabled={updatingStatus}
                  value={activeTicket.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className="text-xs border border-gray-200 rounded-xl px-2.5 py-1.5 bg-white font-bold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100">
              <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Customer Inquiry:</div>
              <p className="text-xs text-gray-800 leading-relaxed">{activeTicket.message}</p>
            </div>

            {/* Reply thread */}
            <div className="space-y-2.5 max-h-56 overflow-y-auto">
              <div className="text-[10px] font-bold uppercase text-gray-400 tracking-wider">Responses ({activeTicket.replies.length})</div>
              {activeTicket.replies.length === 0 ? (
                <p className="text-xs text-gray-400 italic">No responses recorded yet.</p>
              ) : (
                activeTicket.replies.map((r: any) => (
                  <div
                    key={r.id}
                    className={`p-3 rounded-xl text-xs ${r.is_staff_reply
                      ? 'bg-[#EAF5EB] text-[#171A17] ml-6 border border-[#2C6E35]/20'
                      : 'bg-gray-100 text-gray-800 mr-6'
                      }`}
                  >
                    <div className="flex items-center justify-between font-bold mb-1">
                      <span>{r.is_staff_reply ? 'UniEx Staff Desk' : 'Customer'}</span>
                      <span className="text-[10px] font-normal text-gray-500">{new Date(r.created_at).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="leading-relaxed">{r.message}</p>
                  </div>
                ))
              )}
            </div>

            {ticketActionError && (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs font-semibold text-red-700">
                <AlertCircle size={13} className="flex-shrink-0" /> {ticketActionError}
              </div>
            )}

            {/* Staff Reply Box */}
            <form onSubmit={handleSendReply} className="pt-3 border-t border-gray-100 flex gap-2">
              <input
                type="text"
                required
                value={staffReply}
                onChange={(e) => setStaffReply(e.target.value)}
                placeholder="Type response to customer…"
                className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2C6E35]"
              />
              <button
                type="submit"
                disabled={sendingReply || !staffReply.trim()}
                className="bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
              >
                <Send size={14} />
                <span>{sendingReply ? 'Sending…' : 'Send Reply'}</span>
              </button>
            </form>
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
  const [dhlMult, setDhlMult] = useState(1.0);
  const [fedexMult, setFedexMult] = useState(1.05);
  const [upsMult, setUpsMult] = useState(0.95);
  const [aramexMult, setAramexMult] = useState(0.88);

  const [countryName, setCountryName] = useState('');
  const [perKgRate, setPerKgRate] = useState(500);
  const [addingOverride, setAddingOverride] = useState(false);

  const loadConfig = useCallback(() => {
    setLoading(true);
    pricingAdminApi.getConfig()
      .then(data => {
        setConfig(data);
        setGst(data.gst_percentage);
        setFuel(data.fuel_surcharge_percentage);
        setDhlMult(data.dhl_multiplier);
        setFedexMult(data.fedex_multiplier);
        setUpsMult(data.ups_multiplier);
        setAramexMult(data.aramex_multiplier);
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
        dhl_multiplier: Number(dhlMult),
        fedex_multiplier: Number(fedexMult),
        ups_multiplier: Number(upsMult),
        aramex_multiplier: Number(aramexMult),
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Pricing & Rate Matrix Manager</h2>
          <p className="text-xs text-gray-500 mt-1">Configure global GST tax rates, fuel surcharges, courier multipliers, and per-country rate rules.</p>
        </div>
        <button onClick={loadConfig} className="p-2 hover:bg-gray-100 rounded-xl text-gray-600">
          <RefreshCw size={16} />
        </button>
      </div>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-gray-500">Loading pricing rules...</div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-4">
            <h3 className="font-bold text-gray-900 text-base border-b border-gray-100 pb-3 flex items-center gap-2">
              <Percent size={18} className="text-[#2C6E35]" /> Global Taxes & Multipliers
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

              <div className="pt-2 border-t border-gray-100">
                <p className="text-xs font-bold text-gray-500 uppercase mb-3">Courier Rate Multipliers</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-600">DHL Express Multiplier</label>
                    <input
                      type="number"
                      step="0.01"
                      value={dhlMult}
                      onChange={e => setDhlMult(Number(e.target.value))}
                      className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-600">FedEx Priority Multiplier</label>
                    <input
                      type="number"
                      step="0.01"
                      value={fedexMult}
                      onChange={e => setFedexMult(Number(e.target.value))}
                      className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-600">UPS Multiplier</label>
                    <input
                      type="number"
                      step="0.01"
                      value={upsMult}
                      onChange={e => setUpsMult(Number(e.target.value))}
                      className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-600">Aramex Multiplier</label>
                    <input
                      type="number"
                      step="0.01"
                      value={aramexMult}
                      onChange={e => setAramexMult(Number(e.target.value))}
                      className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold py-3 rounded-xl text-sm transition-all"
              >
                {saving ? 'Saving...' : 'Save Global Pricing Rules'}
              </button>
            </form>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-4">
            <h3 className="font-bold text-gray-900 text-base border-b border-gray-100 pb-3 flex items-center gap-2">
              <Globe size={18} className="text-[#2C6E35]" /> Per-Country Rate Overrides
            </h3>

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
                className="px-4 py-2.5 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold rounded-xl text-xs whitespace-nowrap"
              >
                {addingOverride ? 'Saving...' : '+ Set Rate'}
              </button>
            </form>

            <div className="divide-y divide-gray-100 max-h-80 overflow-y-auto pr-1">
              {config?.country_overrides && config.country_overrides.length > 0 ? (
                config.country_overrides.map(o => (
                  <div key={o.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-sm text-gray-900">{o.country_name}</p>
                      <p className="text-xs text-gray-500">{o.estimated_days}</p>
                    </div>
                    <span className="font-bold text-sm text-[#2C6E35]">₹{o.per_kg_rate} / kg</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-400 py-6 text-center">No custom country rate overrides set. Standard carrier rate tables active.</p>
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
    if (!code.trim() || discountValue <= 0) return;
    setCreating(true);
    setMsg(null);
    try {
      await couponsApi.adminCreate({
        code: code.trim().toUpperCase(),
        description,
        discount_type: discountType,
        discount_value: Number(discountValue),
        min_order_amount: Number(minOrder),
        max_discount_amount: maxDiscount !== '' ? Number(maxDiscount) : undefined,
      });
      setMsg({ type: 'success', text: `Promo code ${code.toUpperCase()} created successfully!` });
      setShowModal(false);
      setCode('');
      setDescription('');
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
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Coupons & Promo Codes Manager</h2>
          <p className="text-xs text-gray-500 mt-1">Manage promotional discount codes for marketing campaigns and referral offers.</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all"
        >
          <Plus size={16} /> Create Promo Code
        </button>
      </div>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-gray-500">Loading coupons...</div>
      ) : coupons.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center">
          <Tag size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="font-bold text-gray-900 text-base">No active promo codes</h3>
          <p className="text-xs text-gray-500 mt-1">Create discount codes to offer special rates for first-time customers or seasonal sales.</p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 px-4 py-2 bg-[#2C6E35] text-white text-xs font-bold rounded-xl"
          >
            Create first promo code
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map(c => (
            <div key={c.id} className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono font-bold text-base text-[#2C6E35] bg-[#EAF5EB] px-3 py-1 rounded-lg">
                    {c.code}
                  </span>
                  <button
                    onClick={() => handleToggleActive(c)}
                    className={`text-xs font-bold px-2.5 py-1 rounded-full ${c.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}
                  >
                    {c.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
                {c.description && <p className="text-xs text-gray-600 mt-1">{c.description}</p>}
                <div className="mt-3 text-xs space-y-1 text-gray-500">
                  <p><strong>Discount:</strong> {c.discount_type === 'percentage' ? `${c.discount_value}% OFF` : `₹${c.discount_value} OFF`}</p>
                  {c.min_order_amount > 0 && <p><strong>Min Order:</strong> ₹{c.min_order_amount}</p>}
                  {c.max_discount_amount && <p><strong>Max Cap:</strong> ₹{c.max_discount_amount}</p>}
                  <p><strong>Total Uses:</strong> {c.usage_count} times</p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 flex justify-end gap-2">
                {deletingId === c.id ? (
                  <>
                    <button
                      onClick={() => setDeletingId(null)}
                      className="text-xs text-gray-500 font-semibold hover:underline"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl relative">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-gray-900 mb-1">Create Promo Code</h3>
            <p className="text-xs text-gray-500 mb-5">Set discount terms for marketing campaigns.</p>

            <form onSubmit={handleCreateCoupon} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Coupon Code *</label>
                <input
                  type="text"
                  placeholder="e.g. UNIEX10 or FREESHIP"
                  value={code}
                  onChange={e => setCode(e.target.value.toUpperCase())}
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-2.5 text-sm font-mono font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. 10% discount for first booking"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Type</label>
                  <select
                    value={discountType}
                    onChange={e => setDiscountType(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Discount Value *</label>
                  <input
                    type="number"
                    value={discountValue}
                    onChange={e => setDiscountValue(Number(e.target.value))}
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    value={minOrder}
                    onChange={e => setMinOrder(Number(e.target.value))}
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Max Cap (₹)</label>
                  <input
                    type="number"
                    placeholder="Optional"
                    value={maxDiscount}
                    onChange={e => setMaxDiscount(e.target.value ? Number(e.target.value) : '')}
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="pt-3 flex gap-3">
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold py-3 rounded-xl text-sm"
                >
                  {creating ? 'Creating...' : 'Create Promo Code'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-3 bg-gray-100 text-gray-600 font-semibold text-sm rounded-xl"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

type SectionKey =
  | 'dashboard'
  | 'crm_dashboard'
  | 'crm_leads'
  | 'crm_pipeline'
  | 'crm_followups'
  | 'crm_tasks'
  | 'crm_quotes'
  | 'crm_reports'
  | 'shipments'
  | 'create_booking'
  | 'pickup'
  | 'tracking'
  | 'ops_console'
  | 'day_end_report'
  | 'rate_calculator'
  | 'invoices'
  | 'payments'
  | 'reports'
  | 'sender_master'
  | 'receiver_master'
  | 'customers'
  | 'staff'
  | 'kyc'
  | 'coupons'
  | 'settings'
  | 'support'
  | 'pricing';

interface NavItem {
  id: SectionKey;
  label: string;
  icon: React.ReactNode;
}

const NAV_CATEGORIES = [
  {
    name: "CRM & SALES",
    items: [
      { id: 'crm_dashboard', label: 'CRM Dashboard', icon: <TrendingUp size={16} /> },
      { id: 'crm_leads', label: 'Leads & Prospects', icon: <Users size={16} /> },
      { id: 'crm_pipeline', label: 'Pipeline (Kanban)', icon: <BarChart2 size={16} /> },
      { id: 'crm_followups', label: 'Follow-ups', icon: <PhoneCall size={16} /> },
      { id: 'crm_tasks', label: 'Sales Tasks', icon: <CheckSquare size={16} /> },
      { id: 'crm_quotes', label: 'Quotations', icon: <FileText size={16} /> },
      { id: 'crm_reports', label: 'CRM Analytics', icon: <BarChart3 size={16} /> },
    ] as NavItem[]
  },
  {
    name: "OPERATIONS",
    items: [
      { id: 'dashboard', label: 'Ops Dashboard', icon: <LayoutDashboard size={16} /> },
      { id: 'shipments', label: 'Shipments', icon: <Package size={16} /> },
      { id: 'create_booking', label: 'Create Booking', icon: <Plus size={16} /> },
      { id: 'pickup', label: 'Pending Pickups', icon: <Truck size={16} /> },
      { id: 'tracking', label: 'Tracking', icon: <MapPin size={16} /> },
      { id: 'ops_console', label: 'Ops Console', icon: <MessageSquare size={16} /> },
      { id: 'day_end_report', label: 'Day-End Report', icon: <FileText size={16} /> },
    ] as NavItem[]
  },
  {
    name: "FINANCE",
    items: [
      { id: 'pricing', label: 'Rate Calculator', icon: <Percent size={16} /> },
      { id: 'invoices', label: 'Invoices', icon: <FileText size={16} /> },
      { id: 'payments', label: 'Payments', icon: <DollarSign size={16} /> },
      { id: 'reports', label: 'Financial Reports', icon: <BarChart3 size={16} /> },
    ] as NavItem[]
  },
  {
    name: "MASTER DATA",
    items: [
      { id: 'sender_master', label: 'Sender Master', icon: <Users size={16} /> },
      { id: 'receiver_master', label: 'Receiver Master', icon: <UserCheck size={16} /> },
    ] as NavItem[]
  },
  {
    name: "PEOPLE",
    items: [
      { id: 'customers', label: 'Customers', icon: <Users size={16} /> },
      { id: 'staff', label: 'Staff', icon: <UserCog size={16} /> },
    ] as NavItem[]
  },
  {
    name: "SYSTEM",
    items: [
      { id: 'kyc', label: 'KYC', icon: <ShieldCheck size={16} /> },
      { id: 'coupons', label: 'Coupons', icon: <Tag size={16} /> },
      { id: 'settings', label: 'Settings', icon: <UserCog size={16} /> },
    ] as NavItem[]
  }
];

const ADMIN_PANEL_ROLES = ['superadmin', 'admin', 'operations', 'finance', 'crm', 'pickup_executive', 'driver'];



export default function AdminDashboardPage() {
  return <DashboardSection />;
}
