'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { getApiBaseUrl } from '@/lib/api';
import {
  Package,
  MapPin,
  Phone,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Banknote,
  Loader2,
  ClipboardList,
  Scale,
  Camera,
  Send,
  FileText,
  Truck,
  Wallet,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

// Roles that may view this page (enforced by AdminLayout — this is defence in depth)
const ALLOWED_ROLES = ['pickup_executive', 'driver', 'admin', 'superadmin', 'operations'];

// ── Types (mirrors backend/app/api/field.py RunSheetJob / FieldSummaryOut,
// backend/app/api/fulfilment.py CashTxnOut, backend/app/api/field.py HubManagerOut) ──

interface RunSheetJob {
  id: number;
  booking_number: string;
  awb_number: string | null;
  status: string;
  leg: 'pickup' | 'handover' | 'delivery';
  contact_name: string;
  contact_phone: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  country: string | null;
  counterparty_name: string | null;
  pickup_date: string | null;
  pickup_slot: string | null;
  actual_weight: number | null;
  chargeable_weight: number | null;
  category: string | null;
  special_instructions: string | null;
  is_pickup_otp_verified: boolean;
  whatsapp_pickup_status: string | null;
  is_cash: boolean;
  amount_due: number | null;
  is_cash_collected: boolean;
  currency: string;
  payment_mode: string | null;
  payment_status: string | null;
  is_pod_recorded: boolean;
  ndr_attempts: number;
  last_ndr_reason: string | null;
  booked_weight: number | null;
  measured_weight: number | null;
  is_weight_mismatched: boolean;
}

interface RunSheetOut {
  pickups: RunSheetJob[];
  handovers: RunSheetJob[];
  deliveries: RunSheetJob[];
  generated_at: string;
}

interface FieldSummary {
  pending_pickups: number;
  awaiting_handover: number;
  pending_deliveries: number;
  cash_to_collect: number;
  cash_collected_today: number;
  delivered_today: number;
  ndr_open: number;
}

interface CashTxn {
  id: number;
  transaction_ref: string;
  shipment_id: number;
  booking_number: string | null;
  awb_number: string | null;
  amount: number;
  is_handed_over: boolean;
  is_reconciled: boolean;
  collected_at: string;
}

interface HubManager {
  id: number;
  full_name: string | null;
  email: string;
  role: string;
}

async function apiFetch<T>(path: string, token: string | null, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      detail = body?.detail || detail;
    } catch { /* ignore non-JSON error body */ }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// Multipart uploads (photo capture) can't go through apiFetch's JSON header.
async function apiUpload(path: string, token: string | null, form: FormData): Promise<unknown> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) {
    let detail = `Upload failed (${res.status})`;
    try { detail = (await res.json())?.detail || detail; } catch { /* ignore */ }
    throw new Error(detail);
  }
  return res.json();
}

// PDF downloads need the Authorization header, so a plain <a href> won't
// work — fetch as a blob and open it in a new tab instead.
async function openPdf(path: string, token: string | null) {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Could not load document (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  // Give the new tab a moment to load the blob before revoking it.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const STATUS_LABEL: Record<string, string> = {
  booked: 'Booked',
  pending: 'Pending',
  confirmed: 'Confirmed',
  pickup_assigned: 'Pickup Assigned',
  picked_up: 'Picked Up',
  customs_cleared: 'Customs Cleared',
  out_for_delivery: 'Out for Delivery',
  ndr: 'NDR (Failed Attempt)',
};

type Tab = 'pickups' | 'handovers' | 'deliveries' | 'cash';

export default function MyPickupsPage() {
  const { user, token } = useAuth();
  const [tab, setTab] = useState<Tab>('pickups');
  const [runSheet, setRunSheet] = useState<RunSheetOut | null>(null);
  const [summary, setSummary] = useState<FieldSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<RunSheetJob | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);

  if (user && !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-500 font-semibold">
        Access restricted to field and operations roles.
      </div>
    );
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const isFieldRole = user?.role === 'pickup_executive' || user?.role === 'driver';
      const rsQuery = isFieldRole ? '?assigned_only=true&limit=200' : '?limit=200';
      const smQuery = isFieldRole ? '?mine=true' : '';
      
      const [rs, sm] = await Promise.all([
        apiFetch<RunSheetOut>(`/api/field/run-sheet${rsQuery}`, token),
        apiFetch<FieldSummary>(`/api/field/summary${smQuery}`, token),
      ]);
      setRunSheet(rs);
      setSummary(sm);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your run sheet.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const handleLookup = async () => {
    const needle = searchQuery.trim();
    if (!needle) return;
    setSearching(true);
    setError('');
    try {
      let found: RunSheetJob | null = null;
      try {
        const s = await apiFetch<Record<string, unknown>>(`/api/operations/shipments/lookup?awb=${encodeURIComponent(needle)}`, token);
        found = shipmentToJob(s);
      } catch {
        const s = await apiFetch<Record<string, unknown>>(`/api/operations/shipments/lookup?booking_number=${encodeURIComponent(needle)}`, token);
        found = shipmentToJob(s);
      }
      setSelected(found);
    } catch (e) {
      setError(e instanceof Error ? e.message : `No shipment found for "${needle}".`);
    } finally {
      setSearching(false);
    }
  };

  const jobs = runSheet
    ? tab === 'pickups' ? runSheet.pickups
      : tab === 'handovers' ? runSheet.handovers
      : tab === 'deliveries' ? runSheet.deliveries
      : []
    : [];

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-[var(--brand-dark,#1A4A22)]" /> My Pickups
          </h1>
          <p className="text-sm text-gray-500">Your run sheet, cash collections, and pickup actions for today.</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 text-sm font-medium text-[var(--brand-dark,#1A4A22)] hover:text-[var(--brand-dark,#1A4A22)] disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Summary stats */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Pending Pickups" value={summary.pending_pickups} icon={<Package className="w-4 h-4" />} />
          <StatCard label="Awaiting Handover" value={summary.awaiting_handover} icon={<Truck className="w-4 h-4" />} />
          <StatCard label="Cash to Collect" value={`₹${summary.cash_to_collect.toLocaleString('en-IN')}`} icon={<Banknote className="w-4 h-4" />} />
          <StatCard label="Cash Collected Today" value={`₹${summary.cash_collected_today.toLocaleString('en-IN')}`} icon={<Wallet className="w-4 h-4" />} accent />
        </div>
      )}

      {/* AWB / booking lookup */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleLookup(); }}
            placeholder="Look up by AWB or booking number…"
            className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]"
          />
        </div>
        <button
          onClick={handleLookup}
          disabled={searching || !searchQuery.trim()}
          className="px-4 py-2.5 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
        >
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Find'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">{error}</div>
      )}

      {selected && (
        <JobDetail
          job={selected}
          token={token}
          onClose={() => setSelected(null)}
          onUpdated={(updated) => setSelected(updated)}
          onCompleted={() => { setSelected(null); load(); }}
        />
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200">
        {([
          ['pickups', 'Pickups', runSheet?.pickups.length],
          ['handovers', 'Handovers', runSheet?.handovers.length],
          ['deliveries', 'Deliveries', runSheet?.deliveries.length],
          ['cash', 'Cash', undefined],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition ${
              tab === key ? 'border-[var(--brand-tint-border,#C6E6C9)] text-[var(--brand-dark,#1A4A22)]' : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {label}{typeof count === 'number' ? ` (${count})` : ''}
          </button>
        ))}
      </div>

      {tab === 'cash' ? (
        <CashTab token={token} />
      ) : loading ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : jobs.length === 0 ? (
        <div className="text-center py-16 text-sm text-gray-400">
          Nothing here right now.
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((j) => (
            <button
              key={`${j.leg}-${j.id}`}
              onClick={() => setSelected(j)}
              className="w-full text-left bg-white border border-gray-200 rounded-2xl p-4 hover:border-[var(--brand-tint-border,#C6E6C9)] hover:shadow-sm transition flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <Package className="w-4 h-4 text-[var(--brand-dark,#1A4A22)] shrink-0" />
                  <span className="font-semibold text-gray-900 truncate">{j.booking_number}</span>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]">
                    {STATUS_LABEL[j.status] || j.status}
                  </span>
                  {j.is_cash && !j.is_cash_collected && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 flex items-center gap-1">
                      <Banknote className="w-3 h-3" /> COD ₹{j.amount_due?.toLocaleString('en-IN')}
                    </span>
                  )}
                  {j.is_weight_mismatched && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Weight mismatch
                    </span>
                  )}
                  {j.ndr_attempts > 0 && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]">
                      NDR ×{j.ndr_attempts}
                    </span>
                  )}
                </div>
                <div className="text-sm text-gray-600 truncate">{j.contact_name}</div>
                <div className="text-xs text-gray-400 flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 shrink-0" />
                  {[j.address, j.city, j.pincode].filter(Boolean).join(', ') || 'No address on file'}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                {j.contact_phone && (
                  <a
                    href={`tel:${j.contact_phone}`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 text-xs font-semibold text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)] rounded-lg px-2.5 py-1.5 hover:bg-[var(--brand-light,#EAF5EB)]"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call
                  </a>
                )}
                <ChevronRight className="w-4 h-4 text-gray-300" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, icon, accent }: { label: string; value: string | number; icon: React.ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-3.5 ${accent ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-gray-200'}`}>
      <div className={`flex items-center gap-1.5 text-xs font-medium mb-1 ${accent ? 'text-emerald-700' : 'text-gray-500'}`}>
        {icon} {label}
      </div>
      <div className={`text-lg font-bold ${accent ? 'text-emerald-800' : 'text-gray-900'}`}>{value}</div>
    </div>
  );
}

// Adapts a full ShipmentAdminOut (from the AWB/booking lookup endpoint) into
// the flatter RunSheetJob shape the detail panel expects, so lookup results
// and run-sheet cards share one component.
function shipmentToJob(s: Record<string, unknown>): RunSheetJob {
  const leg = s.status === 'picked_up' ? 'handover'
    : ['customs_cleared', 'out_for_delivery'].includes(s.status as string) ? 'delivery'
    : 'pickup';
  return {
    id: s.id as number,
    booking_number: s.booking_number as string,
    awb_number: (s.awb_number as string) ?? null,
    status: s.status as string,
    leg,
    contact_name: (s.sender_name as string) ?? '',
    contact_phone: (s.sender_phone as string) ?? null,
    address: (s.sender_address as string) ?? null,
    city: (s.sender_city as string) ?? null,
    pincode: (s.sender_pincode as string) ?? null,
    country: null,
    counterparty_name: (s.receiver_name as string) ?? null,
    pickup_date: (s.pickup_date as string) ?? null,
    pickup_slot: (s.pickup_slot as string) ?? null,
    actual_weight: (s.actual_weight as number) ?? null,
    chargeable_weight: (s.chargeable_weight as number) ?? null,
    category: (s.category as string) ?? null,
    special_instructions: (s.special_instructions as string) ?? null,
    is_pickup_otp_verified: !!s.is_pickup_otp_verified,
    whatsapp_pickup_status: (s.whatsapp_pickup_status as string) ?? null,
    is_cash: (s.payment_mode as string) === 'cash_on_pickup',
    amount_due: (s.total_price as number) ?? null,
    is_cash_collected: s.payment_status === 'paid',
    currency: (s.currency as string) ?? 'INR',
    payment_mode: (s.payment_mode as string) ?? null,
    payment_status: (s.payment_status as string) ?? null,
    is_pod_recorded: false,
    ndr_attempts: 0,
    last_ndr_reason: null,
    booked_weight: (s.actual_weight as number) ?? null,
    measured_weight: (s.verified_scale_weight as number) ?? null,
    is_weight_mismatched: !!s.weight_mismatch_pct && (s.weight_mismatch_pct as number) > 0,
  };
}

function JobDetail({
  job,
  token,
  onClose,
  onUpdated,
  onCompleted,
}: {
  job: RunSheetJob;
  token: string | null;
  onClose: () => void;
  onUpdated: (j: RunSheetJob) => void;
  onCompleted: () => void;
}) {
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [otpVerified, setOtpVerified] = useState(job.is_pickup_otp_verified);
  const [cashBusy, setCashBusy] = useState(false);
  const [cashSent, setCashSent] = useState(false);
  const [cashOtpValue, setCashOtpValue] = useState('');
  const [cashCollected, setCashCollected] = useState(job.is_cash_collected);
  const [completing, setCompleting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Weight / photo capture
  const [actualWeight, setActualWeight] = useState(job.actual_weight?.toString() ?? '');
  const [chargeableWeight, setChargeableWeight] = useState(job.chargeable_weight?.toString() ?? '');
  const [weightBusy, setWeightBusy] = useState(false);
  const scaleInputRef = useRef<HTMLInputElement>(null);
  const packageInputRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [docsBusy, setDocsBusy] = useState(false);
  const [inwardBusy, setInwardBusy] = useState(false);

  const isPickupLeg = job.leg === 'pickup';
  const isHandoverLeg = job.leg === 'handover';
  const isCod = job.is_cash;
  const canComplete = otpVerified && (!isCod || cashCollected);
  const whatsappFailed = !!job.whatsapp_pickup_status && !['SENT', 'DELIVERED', 'NOT_CONFIGURED'].includes(job.whatsapp_pickup_status);

  const sendPickupOtp = async () => {
    setOtpBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${job.id}/pickup-otp`, token, { method: 'POST' });
      setOtpSent(true);
      setMsg('Pickup OTP sent to the customer.');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send pickup OTP.'); }
    finally { setOtpBusy(false); }
  };

  const verifyPickupOtp = async () => {
    if (!otpValue.trim()) return;
    setOtpBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${job.id}/verify-pickup-otp`, token, {
        method: 'POST', body: JSON.stringify({ otp: otpValue.trim() }),
      });
      setOtpVerified(true);
      setMsg('Pickup OTP verified.');
      onUpdated({ ...job, is_pickup_otp_verified: true });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Invalid or expired OTP.'); }
    finally { setOtpBusy(false); }
  };

  const sendCashOtp = async () => {
    setCashBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${job.id}/cash-otp`, token, { method: 'POST' });
      setCashSent(true);
      setMsg('Cash verification OTP sent to the customer.');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send cash OTP.'); }
    finally { setCashBusy(false); }
  };

  const verifyCashOtp = async () => {
    if (!cashOtpValue.trim()) return;
    setCashBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${job.id}/verify-cash-otp`, token, {
        method: 'POST', body: JSON.stringify({ otp: cashOtpValue.trim() }),
      });
      setCashCollected(true);
      setMsg('Cash collection verified.');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Invalid or expired cash OTP.'); }
    finally { setCashBusy(false); }
  };

  const completePickup = async () => {
    setCompleting(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${job.id}/complete-pickup`, token, { method: 'POST' });
      setMsg('Pickup completed.');
      onCompleted();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not complete pickup.'); }
    finally { setCompleting(false); }
  };

  const saveWeight = async () => {
    if (!actualWeight.trim()) return;
    setWeightBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${job.id}/measurements`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          actual_weight: parseFloat(actualWeight),
          chargeable_weight: chargeableWeight.trim() ? parseFloat(chargeableWeight) : undefined,
        }),
      });
      setMsg('Weight recorded.');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save weight.'); }
    finally { setWeightBusy(false); }
  };

  const uploadPhoto = async (kind: 'scale' | 'package', file: File) => {
    setPhotoBusy(true); setErr(''); setMsg('');
    try {
      const form = new FormData();
      form.append('file', file);
      if (kind === 'scale' && actualWeight.trim()) form.append('scale_weight', actualWeight.trim());
      await apiUpload(`/api/shipments/${job.id}/photos/${kind}`, token, form);
      setMsg(`${kind === 'scale' ? 'Scale' : 'Package'} photo uploaded.`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Photo upload failed.'); }
    finally { setPhotoBusy(false); }
  };

  const retryNotification = async () => {
    setNotifyBusy(true); setErr(''); setMsg('');
    try {
      const res = await apiFetch<{ whatsapp_status: string; error?: string }>(`/api/shipments/${job.id}/retry-notification`, token, { method: 'POST' });
      setMsg(res.error ? `Retry sent, but: ${res.error}` : 'Pickup confirmation re-sent to the customer.');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not resend notification.'); }
    finally { setNotifyBusy(false); }
  };

  const viewAwb = async () => {
    setDocsBusy(true); setErr('');
    try { await openPdf(`/api/shipments/${job.id}/awb`, token); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not open AWB label.'); }
    finally { setDocsBusy(false); }
  };

  const markHubInward = async () => {
    setInwardBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch('/api/field/hub-inward', token, {
        method: 'POST',
        body: JSON.stringify({
          booking_number: job.booking_number,
          actual_weight: actualWeight.trim() ? parseFloat(actualWeight) : job.actual_weight,
          hub_notes: 'Verified and inward-scanned in Admin Operations Hub console.',
        }),
      });
      setMsg('Shipment verified and received at Hub successfully.');
      onCompleted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not inward scan shipment.');
    } finally {
      setInwardBusy(false);
    }
  };

  return (
    <div className="bg-white border border-[var(--brand-tint-border,#C6E6C9)] rounded-2xl p-5 space-y-4 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-bold text-gray-900">{job.booking_number}</div>
          <div className="text-sm text-gray-500">{job.contact_name}</div>
          {job.address && (
            <div className="text-xs text-gray-400 mt-0.5">{[job.address, job.city, job.pincode].filter(Boolean).join(', ')}</div>
          )}
        </div>
        <button onClick={onClose} className="text-xs font-medium text-gray-400 hover:text-gray-700">Close</button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={viewAwb}
          disabled={docsBusy}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 disabled:opacity-50"
        >
          {docsBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} AWB Label
        </button>
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg p-2.5 text-sm">{msg}</div>}
      {err && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-2.5 text-sm">{err}</div>}

      {isPickupLeg && (
        <>
          {/* Step 1: Pickup OTP */}
          <div className="border border-gray-100 rounded-xl p-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 mb-2">
              <ShieldCheck className={`w-4 h-4 ${otpVerified ? 'text-emerald-500' : 'text-gray-400'}`} />
              Pickup OTP {otpVerified && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
            </div>
            {otpVerified ? (
              <p className="text-xs text-gray-500">Verified — customer identity confirmed for handover.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button onClick={sendPickupOtp} disabled={otpBusy}
                  className="px-3 py-2 text-xs font-semibold bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] rounded-lg hover:bg-[var(--brand-light,#EAF5EB)] disabled:opacity-50">
                  {otpSent ? 'Resend OTP' : 'Send OTP'}
                </button>
                <input value={otpValue} onChange={(e) => setOtpValue(e.target.value)} placeholder="Enter OTP"
                  className="px-3 py-2 text-sm border border-gray-200 rounded-lg w-32" />
                <button onClick={verifyPickupOtp} disabled={otpBusy || !otpValue.trim()}
                  className="px-3 py-2 text-xs font-semibold bg-gray-900 text-white rounded-lg disabled:opacity-50">
                  Verify
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Cash (COD only) */}
          {isCod && (
            <div className="border border-gray-100 rounded-xl p-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 mb-2">
                <Banknote className={`w-4 h-4 ${cashCollected ? 'text-emerald-500' : 'text-gray-400'}`} />
                Cash Collection {job.amount_due ? `— ₹${job.amount_due.toLocaleString('en-IN')}` : ''} {cashCollected && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
              </div>
              {cashCollected ? (
                <p className="text-xs text-gray-500">Cash collection verified.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button onClick={sendCashOtp} disabled={cashBusy}
                    className="px-3 py-2 text-xs font-semibold bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] rounded-lg hover:bg-[var(--brand-light,#EAF5EB)] disabled:opacity-50">
                    {cashSent ? 'Resend OTP' : 'Send Cash OTP'}
                  </button>
                  <input value={cashOtpValue} onChange={(e) => setCashOtpValue(e.target.value)} placeholder="Enter OTP"
                    className="px-3 py-2 text-sm border border-gray-200 rounded-lg w-32" />
                  <button onClick={verifyCashOtp} disabled={cashBusy || !cashOtpValue.trim()}
                    className="px-3 py-2 text-xs font-semibold bg-gray-900 text-white rounded-lg disabled:opacity-50">
                    Verify
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Weight & photo evidence */}
          <div className="border border-gray-100 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
              <Scale className="w-4 h-4 text-gray-400" /> Weight & Package Evidence
              {job.is_weight_mismatched && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Mismatch
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <input value={actualWeight} onChange={(e) => setActualWeight(e.target.value)} placeholder="Actual kg" type="number" step="0.01"
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg w-28" />
              <input value={chargeableWeight} onChange={(e) => setChargeableWeight(e.target.value)} placeholder="Chargeable kg" type="number" step="0.01"
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg w-32" />
              <button onClick={saveWeight} disabled={weightBusy || !actualWeight.trim()}
                className="px-3 py-2 text-xs font-semibold bg-gray-900 text-white rounded-lg disabled:opacity-50">
                {weightBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save Weight'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={scaleInputRef} type="file" accept="image/*" capture="environment" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto('scale', f); }} />
              <button onClick={() => scaleInputRef.current?.click()} disabled={photoBusy}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] rounded-lg hover:bg-[var(--brand-light,#EAF5EB)] disabled:opacity-50">
                <Camera className="w-3.5 h-3.5" /> Scale Photo
              </button>
              <input ref={packageInputRef} type="file" accept="image/*" capture="environment" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto('package', f); }} />
              <button onClick={() => packageInputRef.current?.click()} disabled={photoBusy}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] rounded-lg hover:bg-[var(--brand-light,#EAF5EB)] disabled:opacity-50">
                <Camera className="w-3.5 h-3.5" /> Package Photo
              </button>
            </div>
          </div>

          {/* Step 4: Complete */}
          <button
            onClick={completePickup}
            disabled={!canComplete || completing}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {completing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
            Mark Picked Up
          </button>
          {!canComplete && (
            <p className="text-xs text-center text-gray-400">
              {!otpVerified ? 'Verify the pickup OTP first.' : 'Verify cash collection first.'}
            </p>
          )}
        </>
      )}

      {isHandoverLeg && (
        <div className="border border-gray-100 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
            <Truck className="w-4 h-4 text-gray-400" /> Awaiting hub scan
          </div>
          <p className="text-xs text-gray-500">
            This shipment has been picked up and is waiting to be scanned in at the hub. WhatsApp status:{' '}
            <span className="font-medium">{job.whatsapp_pickup_status || 'Not configured'}</span>.
          </p>
          {whatsappFailed && (
            <button onClick={retryNotification} disabled={notifyBusy}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] rounded-lg hover:bg-[var(--brand-light,#EAF5EB)] disabled:opacity-50">
              {notifyBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Resend WhatsApp Confirmation
            </button>
          )}
          <button
            onClick={markHubInward}
            disabled={inwardBusy}
            className="w-full mt-2 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
          >
            {inwardBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Truck className="w-3.5 h-3.5" />}
            Confirm Hub Inward & Verified Weight
          </button>
        </div>
      )}

      {job.leg === 'delivery' && (
        <div className="border border-gray-100 rounded-xl p-3.5">
          <p className="text-xs text-gray-500">
            Delivery-leg shipment — proof-of-delivery and NDR capture aren't part of this pickup dashboard.
            {job.last_ndr_reason && <> Last failed-attempt reason: <span className="font-medium">{job.last_ndr_reason}</span>.</>}
          </p>
        </div>
      )}
    </div>
  );
}

function CashTab({ token }: { token: string | null }) {
  const [txns, setTxns] = useState<CashTxn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [hubManagers, setHubManagers] = useState<HubManager[]>([]);
  const [hubManagerId, setHubManagerId] = useState<number | ''>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [t, h] = await Promise.all([
        apiFetch<CashTxn[]>('/api/cash/my-transactions', token),
        apiFetch<HubManager[]>('/api/field/hub-managers', token),
      ]);
      setTxns(t);
      setHubManagers(h);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load cash transactions.'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const pending = txns.filter((t) => !t.is_handed_over);
  const toggle = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handover = async () => {
    if (selectedIds.size === 0 || !hubManagerId) return;
    setSubmitting(true); setError(''); setMsg('');
    try {
      await apiFetch('/api/cash/handover', token, {
        method: 'POST',
        body: JSON.stringify({
          transaction_ids: Array.from(selectedIds),
          hub_manager_id: hubManagerId,
          note: note.trim() || undefined,
        }),
      });
      setMsg('Cash handed over successfully.');
      setSelectedIds(new Set());
      setNote('');
      load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not hand over cash.'); }
    finally { setSubmitting(false); }
  };

  const selectedTotal = pending.filter((t) => selectedIds.has(t.id)).reduce((sum, t) => sum + t.amount, 0);

  if (loading) return <div className="flex items-center justify-center py-16 text-gray-400"><Loader2 className="w-6 h-6 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">{error}</div>}
      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl p-3 text-sm">{msg}</div>}

      {pending.length === 0 ? (
        <div className="text-center py-12 text-sm text-gray-400">No cash collections to hand over.</div>
      ) : (
        <div className="space-y-2">
          {pending.map((t) => (
            <label key={t.id} className="flex items-center gap-3 bg-white border border-gray-200 rounded-xl p-3 cursor-pointer hover:border-[var(--brand-tint-border,#C6E6C9)]">
              <input type="checkbox" checked={selectedIds.has(t.id)} onChange={() => toggle(t.id)} className="w-4 h-4" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-gray-900">{t.booking_number || t.transaction_ref}</div>
                <div className="text-xs text-gray-400">{new Date(t.collected_at).toLocaleString()}</div>
              </div>
              <div className="text-sm font-bold text-emerald-700">₹{t.amount.toLocaleString('en-IN')}</div>
            </label>
          ))}
        </div>
      )}

      {pending.length > 0 && (
        <div className="border border-[var(--brand-tint-border,#C6E6C9)] bg-[var(--brand-light,#EAF5EB)]/40 rounded-2xl p-4 space-y-3">
          <div className="text-sm font-semibold text-gray-800">
            Hand over selected cash {selectedIds.size > 0 && <>— ₹{selectedTotal.toLocaleString('en-IN')}</>}
          </div>
          <select value={hubManagerId} onChange={(e) => setHubManagerId(e.target.value ? Number(e.target.value) : '')}
            className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white">
            <option value="">Select hub manager…</option>
            {hubManagers.map((h) => (
              <option key={h.id} value={h.id}>{h.full_name || h.email} ({h.role})</option>
            ))}
          </select>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)"
            className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm" />
          <button onClick={handover} disabled={submitting || selectedIds.size === 0 || !hubManagerId}
            className="w-full py-2.5 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 flex items-center justify-center gap-2">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
            Hand Over Cash
          </button>
        </div>
      )}
    </div>
  );
}
