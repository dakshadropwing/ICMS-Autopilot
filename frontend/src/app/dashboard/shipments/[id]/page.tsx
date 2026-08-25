'use client';

import { use, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { trackingApi, ShipmentOut } from '@/lib/api';
import {
  ArrowLeft, CheckCircle, Package, MapPin, User, Phone, Mail,
  Scale, Calendar, Clock, AlertCircle, Hash,
} from 'lucide-react';

// ─── Step config ──────────────────────────────────────────────────────────────

const STEPS = ['Booking Confirmed', 'Pickup Scheduled', 'Picked Up', 'In Transit', 'Delivered'];

function statusToStep(status: string): number {
  const map: Record<string, number> = {
    booked:              0,
    pending:             0,
    confirmed:           1,
    assigned:            1,
    picked_up:           2,
    in_transit:          3,
    dispatched:          3,
    out_for_delivery:    3,
    delivered:           4,
  };
  return map[status?.toLowerCase()] ?? 0;
}

// ─── Status badge ─────────────────────────────────────────────────────────────

const STATUS_CFG: Record<string, { label: string; cls: string }> = {
  pending:           { label: 'Pending',         cls: 'bg-yellow-100 text-yellow-800 ring-1 ring-yellow-200' },
  booked:            { label: 'Pending',         cls: 'bg-yellow-100 text-yellow-800 ring-1 ring-yellow-200' },
  confirmed:         { label: 'Confirmed',       cls: 'bg-blue-100 text-blue-800 ring-1 ring-blue-200' },
  assigned:          { label: 'Confirmed',       cls: 'bg-blue-100 text-blue-800 ring-1 ring-blue-200' },
  picked_up:         { label: 'Picked Up',       cls: 'bg-purple-100 text-purple-800 ring-1 ring-purple-200' },
  in_transit:        { label: 'In Transit',      cls: 'bg-orange-100 text-orange-800 ring-1 ring-orange-200' },
  dispatched:        { label: 'Dispatched',      cls: 'bg-orange-100 text-orange-800 ring-1 ring-orange-200' },
  out_for_delivery:  { label: 'Out for Delivery',cls: 'bg-blue-100 text-blue-800 ring-1 ring-blue-200' },
  delivered:         { label: 'Delivered',       cls: 'bg-green-100 text-green-800 ring-1 ring-green-200' },
  cancelled:         { label: 'Cancelled',       cls: 'bg-red-100 text-red-800 ring-1 ring-red-200' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status] ?? { label: status.replace(/_/g, ' '), cls: 'bg-gray-100 text-gray-700 ring-1 ring-gray-200' };
  return <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-semibold capitalize ${cfg.cls}`}>{cfg.label}</span>;
}

// ─── Info row ─────────────────────────────────────────────────────────────────

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value?: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <Icon size={15} className="text-gray-400 mt-0.5 shrink-0" />
      <div>
        <span className="text-xs text-gray-400 uppercase tracking-wide font-medium block">{label}</span>
        <span className="text-sm text-gray-800 font-medium">{value}</span>
      </div>
    </div>
  );
}

function fmtDate(ts: string) {
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    });
  } catch { return ts; }
}

// ─── Skeletons ────────────────────────────────────────────────────────────────

function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 animate-pulse">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 bg-gray-200 rounded-full" />
          <div className="space-y-2"><div className="h-6 w-48 bg-gray-200 rounded" /><div className="h-4 w-32 bg-gray-200 rounded" /></div>
        </div>
        <div className="h-12 bg-gray-100 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map(i => (
          <div key={i} className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 animate-pulse space-y-3">
            <div className="h-4 w-24 bg-gray-200 rounded" />
            {[1, 2, 3].map(j => <div key={j} className="h-3 w-full bg-gray-100 rounded" />)}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function ShipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = use(params);
  const bookingNumber = decodeURIComponent(rawId);

  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();

  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError]   = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  useEffect(() => {
    if (!isLoggedIn) return;
    setFetching(true);
    trackingApi.get(bookingNumber)
      .then(setShipment)
      .catch((e: Error) => setError(e.message || 'Failed to load shipment.'))
      .finally(() => setFetching(false));
  }, [isLoggedIn, bookingNumber]);

  if (loading || (!isLoggedIn && !error)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <span className="w-5 h-5 border-2 border-[#125A33] border-t-transparent rounded-full animate-spin inline-block" />
      </div>
    );
  }

  const stepIndex = shipment ? statusToStep(shipment.status) : 0;

  // Sort events newest-first
  const events = shipment?.tracking_events
    ? [...shipment.tracking_events].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">

        <div className="mb-6 flex items-center justify-between">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors font-medium">
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
          {shipment && (
            <Link
              href={`/receipt?booking=${shipment.booking_number}`}
              className="inline-flex items-center gap-1.5 text-sm bg-white border border-gray-200 hover:border-[#125A33]/50 text-gray-700 hover:text-[#125A33] px-4 py-2 rounded-lg font-medium transition-colors"
            >
              <Hash size={15} /> View Receipt
            </Link>
          )}
        </div>

        {/* Error state */}
        {error ? (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
            <AlertCircle size={40} className="text-red-400 mx-auto mb-4" />
            <h2 className="text-lg font-bold text-gray-800 mb-1">Shipment Not Found</h2>
            <p className="text-gray-500 text-sm mb-6">{error}</p>
            <Link href="/dashboard" className="inline-flex items-center gap-2 bg-[#125A33] hover:bg-[#0F4728] text-white px-5 py-2.5 rounded-lg font-semibold text-sm transition-colors">
              <ArrowLeft size={16} /> Back to Dashboard
            </Link>
          </div>
        ) : fetching ? (
          <LoadingSkeleton />
        ) : shipment ? (
          <div className="space-y-6">

            {/* ── Header card ── */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className={`px-8 py-6 border-b ${shipment.status === 'delivered' ? 'bg-green-50 border-green-100' : 'bg-gray-50 border-gray-100'}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 ${shipment.status === 'delivered' ? 'bg-green-100' : 'bg-[#125A33]/10'}`}>
                      <CheckCircle size={30} className={shipment.status === 'delivered' ? 'text-green-600' : 'text-[#125A33]'} />
                    </div>
                    <div>
                      <h1 className="text-xl font-extrabold text-gray-900">
                        {shipment.status === 'delivered' ? 'Shipment Delivered' : 'Booking Confirmed'}
                      </h1>
                      <p className="text-gray-500 text-sm mt-0.5">
                        {shipment.status === 'delivered'
                          ? 'Your package has been successfully delivered.'
                          : 'Your shipment is booked. Our team will handle the rest.'}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={shipment.status} />
                </div>
              </div>
              <div className="px-8 py-5">
                <div className="flex flex-wrap gap-6">
                  <div>
                    <span className="text-xs text-gray-400 uppercase tracking-wider font-medium block mb-0.5">Booking Number</span>
                    <span className="font-mono text-lg font-black text-[#125A33]">{shipment.booking_number}</span>
                  </div>
                  {shipment.awb_number && (
                    <div>
                      <span className="text-xs text-gray-400 uppercase tracking-wider font-medium block mb-0.5">AWB Number</span>
                      <span className="font-mono text-lg font-bold text-gray-700">{shipment.awb_number}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-xs text-gray-400 uppercase tracking-wider font-medium block mb-0.5">Route</span>
                    <span className="text-base font-semibold text-gray-800">
                      {shipment.sender_city ?? 'India'} → {shipment.receiver_city ? `${shipment.receiver_city}, ` : ''}{shipment.receiver_country}
                    </span>
                  </div>
                  {shipment.courier_name && (
                    <div>
                      <span className="text-xs text-gray-400 uppercase tracking-wider font-medium block mb-0.5">Courier</span>
                      <span className="text-base font-semibold text-gray-800">{shipment.courier_name}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-xs text-gray-400 uppercase tracking-wider font-medium block mb-0.5">Booked On</span>
                    <span className="text-base font-semibold text-gray-800">
                      {new Date(shipment.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Order details grid ── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Sender */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2"><MapPin size={13} /> Sender Details</h3>
                <div className="space-y-1">
                  <InfoRow icon={User}   label="Name"    value={shipment.sender_name} />
                  <InfoRow icon={Phone}  label="Phone"   value={shipment.sender_phone ?? undefined} />
                  <InfoRow icon={Mail}   label="Email"   value={shipment.sender_email ?? undefined} />
                  <InfoRow icon={MapPin} label="Address" value={[shipment.sender_address, shipment.sender_city, shipment.sender_state, shipment.sender_pincode].filter(Boolean).join(', ') || undefined} />
                </div>
              </div>

              {/* Receiver */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2"><MapPin size={13} /> Receiver Details</h3>
                <div className="space-y-1">
                  <InfoRow icon={User}   label="Name"    value={shipment.receiver_name} />
                  <InfoRow icon={Phone}  label="Phone"   value={shipment.receiver_phone ?? undefined} />
                  <InfoRow icon={MapPin} label="Address" value={[shipment.receiver_address, shipment.receiver_city, shipment.receiver_country].filter(Boolean).join(', ') || undefined} />
                </div>
              </div>

              {/* Package & Pricing */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2"><Package size={13} /> Package & Pricing</h3>
                <div className="space-y-1">
                  <InfoRow icon={Scale}    label="Actual Weight"     value={`${shipment.actual_weight} kg`} />
                  {shipment.chargeable_weight != null && <InfoRow icon={Scale} label="Chargeable Weight" value={`${shipment.chargeable_weight} kg`} />}
                  {shipment.category      && <InfoRow icon={Hash}     label="Category"          value={shipment.category} />}
                  {shipment.pickup_date   && <InfoRow icon={Calendar} label="Pickup Date"        value={new Date(shipment.pickup_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })} />}
                  {shipment.pickup_slot   && <InfoRow icon={Clock}    label="Pickup Slot"        value={shipment.pickup_slot} />}
                </div>
                {shipment.total_price != null && (
                  <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between">
                    <span className="text-sm font-semibold text-gray-600">Total Amount</span>
                    <div className="text-right">
                      <span className="text-xl font-black text-[#125A33]">₹{shipment.total_price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                      <p className="text-xs text-gray-400">incl. GST</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Tracking timeline ── */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 sm:p-8">
              <h3 className="font-bold text-gray-900 text-base mb-8">Shipment Tracking</h3>

              {/* Progress bar */}
              <div className="flex items-start justify-between mb-10 relative">
                <div className="absolute top-5 left-0 right-0 h-0.5 bg-gray-200 z-0" />
                <div
                  className="absolute top-5 left-0 h-0.5 bg-[#125A33] z-0 transition-all duration-700"
                  style={{ width: stepIndex >= 0 ? `${(stepIndex / (STEPS.length - 1)) * 100}%` : '0%' }}
                />
                {STEPS.map((step, i) => {
                  const done = i < stepIndex;
                  const active = i === stepIndex;
                  return (
                    <div key={step} className="flex flex-col items-center relative z-10 flex-1">
                      <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center mb-2 transition-all ${done || active ? 'bg-[#125A33] border-[#125A33] text-white' : 'bg-white border-gray-300 text-gray-400'}`}>
                        {done ? (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                        ) : active ? (
                          <div className="w-3 h-3 bg-white rounded-full" />
                        ) : (
                          <span className="text-xs font-bold">{i + 1}</span>
                        )}
                      </div>
                      <span className="text-[10px] sm:text-xs font-semibold text-gray-600 text-center leading-tight max-w-[72px]">{step}</span>
                    </div>
                  );
                })}
              </div>

              {/* Tracking events */}
              {events.length > 0 ? (
                <div>
                  <h4 className="text-sm font-bold text-gray-700 mb-4">Tracking History</h4>
                  <div className="space-y-0">
                    {events.map((event, i) => (
                      <div key={event.id ?? i} className="flex gap-4">
                        <div className="flex flex-col items-center">
                          <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 ${i === 0 ? 'bg-[#125A33]' : 'bg-gray-300'}`} />
                          {i < events.length - 1 && <div className="w-0.5 bg-gray-200 flex-1 mt-1 min-h-[28px]" />}
                        </div>
                        <div className="pb-5">
                          <p className={`text-sm font-semibold ${i === 0 ? 'text-gray-900' : 'text-gray-600'}`}>
                            {event.description ?? event.status.replace(/_/g, ' ')}
                          </p>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {event.location && <span>{event.location} · </span>}
                            {fmtDate(event.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-gray-400 text-sm">
                  No tracking events yet. Check back after pickup is scheduled.
                </div>
              )}

              {/* WhatsApp for updates */}
              <div className="mt-6 bg-green-50 border border-green-200 rounded-xl p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold text-gray-900 text-sm">Get live updates on WhatsApp</div>
                  <div className="text-xs text-gray-500 mt-0.5">Reply with your booking number for instant status updates.</div>
                </div>
                <a
                  href={`https://wa.me/919600879666?text=${encodeURIComponent(`Hi, I want tracking updates for booking: ${shipment.booking_number}`)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="shrink-0 bg-[#25D366] hover:bg-[#20b558] text-white px-4 py-2 rounded-lg font-bold text-xs transition-colors whitespace-nowrap"
                >
                  WhatsApp →
                </a>
              </div>
            </div>

          </div>
        ) : null}
      </div>

      {/* WhatsApp floating */}
      <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25D366] hover:bg-[#20b558] rounded-full shadow-xl flex items-center justify-center transition-transform hover:scale-110">
        <svg width="28" height="28" viewBox="0 0 32 32" fill="white">
          <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6z"/>
        </svg>
      </a>
    </div>
  );
}
