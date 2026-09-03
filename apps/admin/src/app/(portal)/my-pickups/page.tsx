'use client';

import { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

// Roles that may view this page (enforced by AdminLayout — this is defence in depth)
const ALLOWED_ROLES = ['pickup_executive', 'driver', 'admin', 'superadmin', 'operations'];

const PENDING_STATUSES = ['booked', 'pending', 'pickup_assigned'];

interface ShipmentItem {
  id: number;
  booking_number: string;
  awb_number: string | null;
  sender_name: string;
  sender_phone?: string | null;
  sender_address?: string | null;
  sender_city?: string | null;
  sender_pincode?: string | null;
  status: string;
  payment_mode?: string | null;
  payment_status?: string | null;
  is_pickup_otp_verified?: boolean | null;
  declared_value?: number | null;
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

const STATUS_LABEL: Record<string, string> = {
  booked: 'Booked',
  pending: 'Pending',
  pickup_assigned: 'Pickup Assigned',
  picked_up: 'Picked Up',
};

export default function MyPickupsPage() {
  const { user, token } = useAuth();
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<ShipmentItem | null>(null);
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
      const data = await apiFetch<ShipmentItem[]>(
        `/api/operations/my-shipments?status=${PENDING_STATUSES.join(',')}&limit=100`,
        token,
      );
      setShipments(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your pickups.');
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
      const param = /^\d+$/.test(needle) || /awb/i.test(needle) ? 'awb' : 'booking_number';
      // Try both — awb first, fall back to booking number.
      let found: ShipmentItem | null = null;
      try {
        found = await apiFetch<ShipmentItem>(`/api/operations/shipments/lookup?awb=${encodeURIComponent(needle)}`, token);
      } catch {
        found = await apiFetch<ShipmentItem>(`/api/operations/shipments/lookup?booking_number=${encodeURIComponent(needle)}`, token);
      }
      void param;
      setSelected(found);
    } catch (e) {
      setError(e instanceof Error ? e.message : `No shipment found for "${needle}".`);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-blue-600" /> My Pickups
          </h1>
          <p className="text-sm text-gray-500">Shipments assigned to you for pickup today.</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* AWB / booking lookup */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleLookup(); }}
            placeholder="Look up by AWB or booking number…"
            className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <button
          onClick={handleLookup}
          disabled={searching || !searchQuery.trim()}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
        >
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Find'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">{error}</div>
      )}

      {selected && (
        <PickupDetail
          shipment={selected}
          token={token}
          onClose={() => setSelected(null)}
          onUpdated={(updated) => {
            setSelected(updated);
            setShipments((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          }}
          onCompleted={() => { setSelected(null); load(); }}
        />
      )}

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : shipments.length === 0 ? (
        <div className="text-center py-16 text-sm text-gray-400">
          No pickups assigned to you right now.
        </div>
      ) : (
        <div className="space-y-3">
          {shipments.map((s) => (
            <button
              key={s.id}
              onClick={() => setSelected(s)}
              className="w-full text-left bg-white border border-gray-200 rounded-2xl p-4 hover:border-blue-300 hover:shadow-sm transition flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <Package className="w-4 h-4 text-blue-500 shrink-0" />
                  <span className="font-semibold text-gray-900 truncate">{s.booking_number}</span>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                    {STATUS_LABEL[s.status] || s.status}
                  </span>
                  {s.payment_mode === 'cash_on_pickup' && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 flex items-center gap-1">
                      <Banknote className="w-3 h-3" /> COD
                    </span>
                  )}
                </div>
                <div className="text-sm text-gray-600 truncate">{s.sender_name}</div>
                <div className="text-xs text-gray-400 flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 shrink-0" />
                  {[s.sender_address, s.sender_city, s.sender_pincode].filter(Boolean).join(', ') || 'No address on file'}
                </div>
              </div>
              {s.sender_phone && (
                <a
                  href={`tel:${s.sender_phone}`}
                  onClick={(e) => e.stopPropagation()}
                  className="shrink-0 flex items-center gap-1 text-xs font-semibold text-blue-600 border border-blue-200 rounded-lg px-2.5 py-1.5 hover:bg-blue-50"
                >
                  <Phone className="w-3.5 h-3.5" /> Call
                </a>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PickupDetail({
  shipment,
  token,
  onClose,
  onUpdated,
  onCompleted,
}: {
  shipment: ShipmentItem;
  token: string | null;
  onClose: () => void;
  onUpdated: (s: ShipmentItem) => void;
  onCompleted: () => void;
}) {
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [otpVerified, setOtpVerified] = useState(!!shipment.is_pickup_otp_verified);
  const [cashBusy, setCashBusy] = useState(false);
  const [cashSent, setCashSent] = useState(false);
  const [cashOtpValue, setCashOtpValue] = useState('');
  const [cashCollected, setCashCollected] = useState(shipment.payment_status === 'paid');
  const [completing, setCompleting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const isCod = shipment.payment_mode === 'cash_on_pickup';
  const canComplete = otpVerified && (!isCod || cashCollected);

  const sendPickupOtp = async () => {
    setOtpBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${shipment.id}/pickup-otp`, token, { method: 'POST' });
      setOtpSent(true);
      setMsg('Pickup OTP sent to the customer.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send pickup OTP.');
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyPickupOtp = async () => {
    if (!otpValue.trim()) return;
    setOtpBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${shipment.id}/verify-pickup-otp`, token, {
        method: 'POST',
        body: JSON.stringify({ otp: otpValue.trim() }),
      });
      setOtpVerified(true);
      setMsg('Pickup OTP verified.');
      onUpdated({ ...shipment, is_pickup_otp_verified: true });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Invalid or expired OTP.');
    } finally {
      setOtpBusy(false);
    }
  };

  const sendCashOtp = async () => {
    setCashBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${shipment.id}/cash-otp`, token, { method: 'POST' });
      setCashSent(true);
      setMsg('Cash verification OTP sent to the customer.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send cash OTP.');
    } finally {
      setCashBusy(false);
    }
  };

  const verifyCashOtp = async () => {
    if (!cashOtpValue.trim()) return;
    setCashBusy(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${shipment.id}/verify-cash-otp`, token, {
        method: 'POST',
        body: JSON.stringify({ otp: cashOtpValue.trim() }),
      });
      setCashCollected(true);
      setMsg('Cash collection verified.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Invalid or expired cash OTP.');
    } finally {
      setCashBusy(false);
    }
  };

  const completePickup = async () => {
    setCompleting(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/shipments/${shipment.id}/complete-pickup`, token, { method: 'POST' });
      setMsg('Pickup completed.');
      onCompleted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not complete pickup.');
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="bg-white border border-blue-200 rounded-2xl p-5 space-y-4 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-bold text-gray-900">{shipment.booking_number}</div>
          <div className="text-sm text-gray-500">{shipment.sender_name}</div>
        </div>
        <button onClick={onClose} className="text-xs font-medium text-gray-400 hover:text-gray-700">Close</button>
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg p-2.5 text-sm">{msg}</div>}
      {err && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-2.5 text-sm">{err}</div>}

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
            <button
              onClick={sendPickupOtp}
              disabled={otpBusy}
              className="px-3 py-2 text-xs font-semibold bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 disabled:opacity-50"
            >
              {otpSent ? 'Resend OTP' : 'Send OTP'}
            </button>
            <input
              value={otpValue}
              onChange={(e) => setOtpValue(e.target.value)}
              placeholder="Enter OTP"
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg w-32"
            />
            <button
              onClick={verifyPickupOtp}
              disabled={otpBusy || !otpValue.trim()}
              className="px-3 py-2 text-xs font-semibold bg-gray-900 text-white rounded-lg disabled:opacity-50"
            >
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
            Cash Collection {cashCollected && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
          </div>
          {cashCollected ? (
            <p className="text-xs text-gray-500">Cash collection verified.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={sendCashOtp}
                disabled={cashBusy}
                className="px-3 py-2 text-xs font-semibold bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 disabled:opacity-50"
              >
                {cashSent ? 'Resend OTP' : 'Send Cash OTP'}
              </button>
              <input
                value={cashOtpValue}
                onChange={(e) => setCashOtpValue(e.target.value)}
                placeholder="Enter OTP"
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg w-32"
              />
              <button
                onClick={verifyCashOtp}
                disabled={cashBusy || !cashOtpValue.trim()}
                className="px-3 py-2 text-xs font-semibold bg-gray-900 text-white rounded-lg disabled:opacity-50"
              >
                Verify
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Complete */}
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
    </div>
  );
}
