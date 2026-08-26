'use client';

import { use, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { trackingApi, documentsApi, ShipmentOut } from '@/lib/api';
import {
  ArrowLeft, CheckCircle, Package, MapPin, User, Phone, Mail,
  Scale, Calendar, Clock, AlertCircle, Hash, Download, FileText,
  CreditCard, MessageSquare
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
  pending:           { label: 'Pending',         cls: 'bg-amber-100 text-amber-800' },
  booked:            { label: 'Pending',         cls: 'bg-amber-100 text-amber-800' },
  confirmed:         { label: 'Confirmed',       cls: 'bg-blue-100 text-blue-800' },
  assigned:          { label: 'Confirmed',       cls: 'bg-blue-100 text-blue-800' },
  picked_up:         { label: 'Picked Up',       cls: 'bg-purple-100 text-purple-800' },
  in_transit:        { label: 'In Transit',      cls: 'bg-orange-100 text-orange-800' },
  dispatched:        { label: 'Dispatched',      cls: 'bg-orange-100 text-orange-800' },
  out_for_delivery:  { label: 'Out for Delivery',cls: 'bg-sky-100 text-sky-800' },
  delivered:         { label: 'Delivered',       cls: 'bg-[#EAF5EB] text-[#2C6E35]' },
  cancelled:         { label: 'Cancelled',       cls: 'bg-red-100 text-red-800' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status] ?? { label: status.replace(/_/g, ' '), cls: 'bg-gray-100 text-gray-700' };
  return <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${cfg.cls}`}>{cfg.label}</span>;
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
      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 animate-pulse">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 bg-gray-200 rounded-full" />
          <div className="space-y-2"><div className="h-6 w-48 bg-gray-200 rounded" /><div className="h-4 w-32 bg-gray-200 rounded" /></div>
        </div>
        <div className="h-12 bg-gray-100 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map(i => (
          <div key={i} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 animate-pulse space-y-3">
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
  const [error, setError]       = useState('');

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
      <div className="min-h-screen flex items-center justify-center bg-white">
        <span className="w-6 h-6 border-2 border-[#2C6E35] border-t-transparent rounded-full animate-spin inline-block" />
      </div>
    );
  }

  const stepIndex = shipment ? statusToStep(shipment.status) : 0;

  // Sort events newest-first
  const events = shipment?.tracking_events
    ? [...shipment.tracking_events].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  return (
    <div className="min-h-screen bg-[#F8FAF8] pb-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">

        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors font-medium">
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
          {shipment && (
            <div className="flex flex-wrap items-center gap-2">
              {/* Official AWB Label PDF */}
              <a
                href={documentsApi.awbUrl(shipment.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs bg-white border border-gray-200 hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] px-3.5 py-2 rounded-xl font-bold transition-all shadow-sm"
              >
                <Download size={14} /> Download AWB Label
              </a>

              {/* Commercial Invoice PDF */}
              <a
                href={documentsApi.invoiceUrl(shipment.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs bg-white border border-gray-200 hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] px-3.5 py-2 rounded-xl font-bold transition-all shadow-sm"
              >
                <FileText size={14} /> Commercial Invoice
              </a>

              {/* View Tax Receipt */}
              <Link
                href={`/receipt?booking=${shipment.booking_number}`}
                className="inline-flex items-center gap-1.5 text-xs bg-white border border-gray-200 hover:border-[#2C6E35] text-[#171A17] hover:text-[#2C6E35] px-3.5 py-2 rounded-xl font-bold transition-all shadow-sm"
              >
                <Hash size={14} /> Tax Receipt
              </Link>
            </div>
          )}
        </div>

        {/* Error state */}
        {error ? (
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-12 text-center">
            <AlertCircle size={40} className="text-red-400 mx-auto mb-4" />
            <h2 className="text-lg font-bold text-gray-800 mb-1">Shipment Not Found</h2>
            <p className="text-gray-500 text-sm mb-6">{error}</p>
            <Link href="/dashboard" className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors">
              <ArrowLeft size={16} /> Back to Dashboard
            </Link>
          </div>
        ) : fetching ? (
          <LoadingSkeleton />
        ) : shipment ? (
          <div className="space-y-6">

            {/* ── Header card ── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
              <div className={`px-8 py-6 border-b ${shipment.status === 'delivered' ? 'bg-[#EAF5EB]/60 border-[#2C6E35]/20' : 'bg-[#F9FBF9] border-gray-100'}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${shipment.status === 'delivered' ? 'bg-[#2C6E35] text-white' : 'bg-[#EAF5EB] text-[#2C6E35]'}`}>
                      <CheckCircle size={28} />
                    </div>
                    <div>
                      <h1 className="text-xl font-bold text-gray-900">
                        {shipment.status === 'delivered' ? 'Shipment Delivered' : 'Booking Confirmed'}
                      </h1>
                      <p className="text-gray-500 text-sm mt-0.5">
                        {shipment.status === 'delivered'
                          ? 'Your package has been successfully delivered.'
                          : 'Your consignment is registered in the UniEx global network.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={shipment.status} />
                  </div>
                </div>
              </div>
              <div className="px-8 py-5">
                <div className="flex flex-wrap gap-6">
                  <div>
                    <span className="text-xs text-gray-400 uppercase tracking-wider font-bold block mb-0.5">Booking Number</span>
                    <span className="font-mono text-lg font-bold text-[#2C6E35]">{shipment.booking_number}</span>
                  </div>
                  {shipment.awb_number && (
                    <div>
                      <span className="text-xs text-gray-400 uppercase tracking-wider font-bold block mb-0.5">Air Waybill (AWB)</span>
                      <span className="font-mono text-lg font-bold text-gray-800">{shipment.awb_number}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-xs text-gray-400 uppercase tracking-wider font-bold block mb-0.5">Route</span>
                    <span className="text-base font-semibold text-gray-800">
                      {shipment.sender_city ?? 'India'} → {shipment.receiver_city ? `${shipment.receiver_city}, ` : ''}{shipment.receiver_country}
                    </span>
                  </div>
                  {shipment.courier_name && (
                    <div>
                      <span className="text-xs text-gray-400 uppercase tracking-wider font-bold block mb-0.5">Courier Carrier</span>
                      <span className="text-base font-semibold text-gray-800">{shipment.courier_name}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-xs text-gray-400 uppercase tracking-wider font-bold block mb-0.5">Booked On</span>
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
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2"><MapPin size={13} /> Sender Details</h3>
                <div className="space-y-1">
                  <InfoRow icon={User}   label="Name"    value={shipment.sender_name} />
                  <InfoRow icon={Phone}  label="Phone"   value={shipment.sender_phone ?? undefined} />
                  <InfoRow icon={Mail}   label="Email"   value={shipment.sender_email ?? undefined} />
                  <InfoRow icon={MapPin} label="Address" value={[shipment.sender_address, shipment.sender_city, shipment.sender_state, shipment.sender_pincode].filter(Boolean).join(', ') || undefined} />
                </div>
              </div>

              {/* Receiver */}
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2"><MapPin size={13} /> Receiver Details</h3>
                <div className="space-y-1">
                  <InfoRow icon={User}   label="Name"    value={shipment.receiver_name} />
                  <InfoRow icon={Phone}  label="Phone"   value={shipment.receiver_phone ?? undefined} />
                  <InfoRow icon={MapPin} label="Address" value={[shipment.receiver_address, shipment.receiver_city, shipment.receiver_country].filter(Boolean).join(', ') || undefined} />
                </div>
              </div>

              {/* Package & Pricing */}
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2"><Package size={13} /> Package & Pricing</h3>
                  <div className="space-y-1">
                    <InfoRow icon={Scale}    label="Actual Weight"     value={`${shipment.actual_weight} kg`} />
                    {shipment.chargeable_weight != null && <InfoRow icon={Scale} label="Chargeable Weight" value={`${shipment.chargeable_weight} kg`} />}
                    {shipment.category      && <InfoRow icon={Hash}     label="Category"          value={shipment.category} />}
                    {shipment.pickup_date   && <InfoRow icon={Calendar} label="Pickup Date"        value={new Date(shipment.pickup_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })} />}
                    {shipment.pickup_slot   && <InfoRow icon={Clock}    label="Pickup Slot"        value={shipment.pickup_slot} />}
                  </div>
                </div>
                {shipment.total_price != null && (
                  <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between">
                    <span className="text-sm font-semibold text-gray-600">Total Paid</span>
                    <div className="text-right">
                      <span className="text-xl font-bold text-[#2C6E35]">₹{shipment.total_price.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                      <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">incl. GST & Fuel</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Tracking timeline ── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 sm:p-8">
              <h3 className="font-bold text-gray-900 text-lg mb-8">Consignment Status Timeline</h3>

              {/* Progress bar */}
              <div className="flex items-start justify-between mb-10 relative">
                <div className="absolute top-5 left-0 right-0 h-1 bg-gray-100 z-0" />
                <div
                  className="absolute top-5 left-0 h-1 bg-[#2C6E35] z-0 transition-all duration-700"
                  style={{ width: stepIndex >= 0 ? `${(stepIndex / (STEPS.length - 1)) * 100}%` : '0%' }}
                />
                {STEPS.map((step, i) => {
                  const done = i < stepIndex;
                  const active = i === stepIndex;
                  return (
                    <div key={step} className="flex flex-col items-center relative z-10 flex-1">
                      <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center mb-2 transition-all ${done || active ? 'bg-[#2C6E35] border-[#2C6E35] text-white shadow-md' : 'bg-white border-gray-200 text-gray-400'}`}>
                        {done ? (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                        ) : active ? (
                          <div className="w-3 h-3 bg-white rounded-full" />
                        ) : (
                          <span className="text-xs font-bold">{i + 1}</span>
                        )}
                      </div>
                      <span className="text-[11px] font-bold text-gray-700 text-center leading-tight max-w-[80px]">{step}</span>
                    </div>
                  );
                })}
              </div>

              {/* Tracking events */}
              {events.length > 0 ? (
                <div>
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4">Milestone Logs</h4>
                  <div className="space-y-0">
                    {events.map((event, i) => (
                      <div key={event.id ?? i} className="flex gap-4">
                        <div className="flex flex-col items-center">
                          <div className={`w-3.5 h-3.5 rounded-full mt-1 shrink-0 ${i === 0 ? 'bg-[#2C6E35] ring-4 ring-[#EAF5EB]' : 'bg-gray-300'}`} />
                          {i < events.length - 1 && <div className="w-0.5 bg-gray-200 flex-1 mt-1 min-h-[32px]" />}
                        </div>
                        <div className="pb-6">
                          <p className={`text-sm font-bold ${i === 0 ? 'text-gray-900' : 'text-gray-600'}`}>
                            {event.description ?? event.status.replace(/_/g, ' ')}
                          </p>
                          <p className="text-xs text-gray-400 mt-0.5 font-medium">
                            {event.location && <span>{event.location} · </span>}
                            {fmtDate(event.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400 text-sm bg-gray-50 rounded-2xl">
                  No tracking events recorded yet. Check back after pickup assignment.
                </div>
              )}

              {/* WhatsApp for updates */}
              <div className="mt-6 bg-[#EAF5EB]/60 border border-[#2C6E35]/20 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="font-bold text-gray-900 text-sm">Instant updates on WhatsApp</div>
                  <div className="text-xs text-gray-600 mt-0.5">Receive milestone notifications and delivery confirmation on your phone.</div>
                </div>
                <a
                  href={`https://wa.me/919600879666?text=${encodeURIComponent(`Hi, I need an update on my shipment: ${shipment.booking_number}`)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="shrink-0 bg-[#25D366] hover:bg-[#20b558] text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-colors whitespace-nowrap shadow-sm"
                >
                  WhatsApp Updates →
                </a>
              </div>
            </div>

          </div>
        ) : null}
      </div>
    </div>
  );
}
