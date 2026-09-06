'use client';

import React, { useState, Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader2, Search, Package, MapPin, Calendar, Weight, CheckCircle2, ArrowRight, ShieldCheck, Clock } from 'lucide-react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { getApiBaseUrl } from '@/lib/api';
import { useTenantConfig } from '@/contexts/TenantConfigContext';

const API_URL = getApiBaseUrl();

interface TrackingEvent {
  id?: number;
  status: string;
  location?: string | null;
  description?: string | null;
  timestamp?: string;
}

interface ShipmentOut {
  booking_number: string;
  status: string;
  destination_country?: string;
  receiver_country?: string;
  destination_city?: string | null;
  receiver_city?: string | null;
  origin_city?: string | null;
  sender_city?: string | null;
  origin_country?: string;
  courier_name?: string | null;
  awb_number?: string | null;
  chargeable_weight?: number | null;
  actual_weight?: number | null;
  total_price?: number | null;
  created_at?: string;
  events?: TrackingEvent[];
  tracking_events?: TrackingEvent[];
}

const STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'manifested'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'arrived_destination'] },
  { label: 'Customs Delay',     statuses: ['customs_delay', 'customs_issue', 'customs_hold', 'on_hold', 'customs_cleared'] },
  { label: 'Out for Delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];

function statusToStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = STEPS.length - 1; i >= 0; i--) {
    if (STEPS[i].statuses.includes(s)) return i;
  }
  return 0;
}

function fmtDate(ts: string) {
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    });
  } catch { return ts; }
}

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  booked:              { label: 'Booking Confirmed', cls: 'bg-[#EAF5EB] text-[#2C6E35] border border-[#C6E6C9]' },
  pending:             { label: 'Booking Confirmed (Pending)', cls: 'bg-amber-50 text-amber-800 border border-amber-200' },
  confirmed:           { label: 'Booking Confirmed', cls: 'bg-emerald-50 text-emerald-800 border border-emerald-200' },
  pickup_assigned:     { label: 'Pickup Scheduled', cls: 'bg-blue-50 text-blue-800 border border-blue-200' },
  assigned:            { label: 'Pickup Scheduled', cls: 'bg-blue-50 text-blue-800 border border-blue-200' },
  driver_assigned:     { label: 'Pickup Scheduled', cls: 'bg-blue-50 text-blue-800 border border-blue-200' },
  picked_up:           { label: 'Picked Up', cls: 'bg-purple-50 text-purple-800 border border-purple-200' },
  received_hub:        { label: 'Picked Up (Hub Ingestion)', cls: 'bg-purple-50 text-purple-800 border border-purple-200' },
  weight_verified:     { label: 'Picked Up (Weight Verified)', cls: 'bg-purple-50 text-purple-800 border border-purple-200' },
  manifested:          { label: 'Picked Up (Manifested)', cls: 'bg-purple-50 text-purple-800 border border-purple-200' },
  dispatched:          { label: 'In Transit (Dispatched)', cls: 'bg-orange-50 text-orange-800 border border-orange-200' },
  in_transit:          { label: 'In Transit', cls: 'bg-orange-50 text-orange-800 border border-orange-200' },
  arrived_destination: { label: 'In Transit (Arrived Dest Hub)', cls: 'bg-orange-50 text-orange-800 border border-orange-200' },
  customs_delay:       { label: 'Customs Delay', cls: 'bg-rose-50 text-rose-800 border border-rose-200' },
  customs_issue:       { label: 'Customs Delay', cls: 'bg-rose-50 text-rose-800 border border-rose-200' },
  customs_hold:        { label: 'Customs Delay', cls: 'bg-rose-50 text-rose-800 border border-rose-200' },
  on_hold:             { label: 'Customs Delay (On Hold)', cls: 'bg-amber-50 text-amber-800 border border-amber-200' },
  customs_cleared:     { label: 'Customs Cleared', cls: 'bg-teal-50 text-teal-800 border border-teal-200' },
  out_for_delivery:    { label: 'Out for Delivery', cls: 'bg-sky-50 text-sky-800 border border-sky-200' },
  delivered:           { label: 'Delivered', cls: 'bg-[#EAF5EB] text-[#2C6E35] border border-[#C6E6C9]' },
  cancelled:           { label: 'Cancelled', cls: 'bg-red-50 text-red-800 border border-red-200' },
  ndr:                 { label: 'Non-Delivery Report (NDR)', cls: 'bg-rose-50 text-rose-800 border border-rose-200' },
};

function TrackContent() {
  const params  = useSearchParams();
  const initial = params.get('q') ?? params.get('id') ?? params.get('awb') ?? '';
  const { config } = useTenantConfig();
  const companyName = config?.branding?.white_label_portal_name || config?.company_name || '';

  const [trackingId, setTrackingId] = useState(initial);
  const [loading, setLoading]       = useState(false);
  const [result, setResult]         = useState<ShipmentOut | null>(null);
  const [error, setError]           = useState('');

  const handleTrack = async (query?: string) => {
    const q = (query ?? trackingId).trim();
    if (!q) { setError('Please enter your booking number or AWB code.'); return; }
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await fetch(`${API_URL}/api/shipments/track/${encodeURIComponent(q)}`);
      if (res.status === 404) {
        throw new Error(`Shipment "${q}" not found. Please check your booking reference.`);
      }
      if (!res.ok) throw new Error(`Server error (${res.status})`);
      const data: ShipmentOut = await res.json();
      setResult(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unknown error occurred.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initial && !result && !loading && !error) {
      handleTrack(initial);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const currentStep = result ? statusToStepIndex(result.status) : 0;
  const statusCfg   = result
    ? (STATUS_MAP[result.status] ?? { label: result.status.replace(/_/g, ' '), cls: 'bg-gray-100 text-gray-700' })
    : null;

  return (
    <div className="min-h-dvh bg-white flex flex-col font-sans">
      <WhatsAppButton message={result ? `Hi${companyName ? ` ${companyName}` : ''}, I want updates for booking: ${result.booking_number}` : undefined} />

      {/* ── HERO TRACKING SEARCH SECTION ───────────────────────────────────── */}
      <section className="relative py-16 text-white overflow-hidden bg-[#0A1F0D]">
        {/* Animated Mesh & Grain */}
        <div className="absolute inset-0 z-0 opacity-40">
          <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-brand rounded-full blur-[100px] opacity-70" aria-hidden="true" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-brand-dark rounded-full blur-[120px] opacity-70" aria-hidden="true" />
          <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 mix-blend-overlay"></div>
        </div>

        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10">
          
          <div className="glass-dark-strong inline-flex items-center gap-2 text-emerald-200 text-[11px] font-bold uppercase tracking-widest px-4 py-1.5 rounded-full mb-7">
            <ShieldCheck size={14} className="text-[var(--accent-primary)]" /> Live air courier tracking
          </div>

          <h1 className="h1-hero text-white mb-4">
            Track your <span className="gradient-text-accent">shipment.</span>
          </h1>
          <p className="text-emerald-100/70 text-sm sm:text-base max-w-lg mx-auto mb-10 font-medium">
            Enter your booking reference or carrier AWB number to get real-time updates.
          </p>

          {/* Search bar */}
          <form role="search" onSubmit={e => { e.preventDefault(); handleTrack(); }} className="glass-dark flex flex-col sm:flex-row rounded-2xl overflow-hidden p-2 max-w-xl mx-auto gap-2">
            <div className="flex-1 flex items-center px-4">
              <Search size={20} className="text-emerald-200 shrink-0 mr-3" />
              <label htmlFor="track-reference" className="sr-only">
                Booking number or AWB
              </label>
              <input
                id="track-reference"
                type="search"
                value={trackingId}
                onChange={e => setTrackingId(e.target.value)}
                placeholder="Enter booking number or AWB"
                className="w-full py-3 text-base text-white bg-transparent focus:outline-none placeholder-emerald-100/60"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="bg-white hover:bg-emerald-50 disabled:opacity-60 text-[#0A1F0D] px-8 min-h-12 rounded-md font-semibold text-sm flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 active:scale-[0.98] shrink-0"
            >
              {loading ? <Loader2 size={18} className="animate-spin text-brand" aria-hidden="true" /> : null}
              {loading ? 'Searching' : 'Track'}
            </button>
          </form>

          {error && (
            <div role="alert" className="mt-4 max-w-xl mx-auto bg-red-950/60 backdrop-blur-xl border border-red-400/40 rounded-md px-5 py-3 text-red-100 text-xs font-medium">
              {error}
            </div>
          )}

        </div>
      </section>

      {/* ── SHIPMENT RESULT CARD ───────────────────────────────────────────── */}
      {result && (
        <section className="py-16 bg-[#F9FBF9] border-b border-[#E1E6E1] flex-1 relative">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 relative z-10">

            {/* Summary card */}
            <div className="card rounded-2xl p-6 sm:p-10 mb-8 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-[#2C6E35] to-[#84E184]" />
              
              <div className="flex items-start justify-between flex-wrap gap-4 mb-8 border-b border-gray-100 pb-6">
                <div>
                  <p className="text-[11px] font-semibold text-[#565C56] uppercase tracking-[0.2em] mb-1.5">Booking Number</p>
                  <p className="font-mono font-bold text-[#171A17] text-3xl tracking-tight">{result.booking_number}</p>
                </div>
                {statusCfg && (
                  <span className={`px-4 py-1.5 rounded-full text-xs font-semibold ${statusCfg.cls}`}>
                    {statusCfg.label}
                  </span>
                )}
              </div>

              {/* Progress Milestones */}
              <div className="mb-8 pt-2">
                <p className="text-xs font-semibold text-[#171A17] uppercase tracking-wider mb-6">Delivery Milestone Timeline</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {STEPS.map((st, i) => {
                    const isDone   = i < currentStep;
                    const isCurrent= i === currentStep;
                    return (
                      <div
                        key={st.label}
                        className={`p-3 rounded-xl border text-center transition-all ${
                          isCurrent
                            ? 'border-[#2C6E35] bg-[#EAF5EB] text-[#2C6E35] font-semibold shadow-xs ring-1 ring-[#2C6E35]'
                            : isDone
                            ? 'border-[#CBD2CB] bg-emerald-50/40 text-[#171A17] font-semibold'
                            : 'border-gray-200 text-gray-400 font-normal opacity-60'
                        }`}
                      >
                        <div className="flex justify-center mb-1.5">
                          {isDone ? (
                            <CheckCircle2 size={16} className="text-[#2C6E35]" />
                          ) : (
                            <div className={`w-4 h-4 rounded-full border-2 ${isCurrent ? 'border-[#2C6E35] bg-white ring-2 ring-[#2C6E35]/30' : 'border-gray-300'}`} />
                          )}
                        </div>
                        <p className="text-[11px] leading-tight font-medium">{st.label}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Detail fields */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-gray-100 text-xs">
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">Carrier</p>
                  <p className="font-semibold text-[#171A17]">{result.courier_name ?? 'Direct Express'}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">AWB Tracking Code</p>
                  <p className="font-mono font-bold text-[#2C6E35]">{result.awb_number || result.booking_number}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">Destination Country</p>
                  <p className="font-bold text-[#171A17]">
                    {result.destination_country || result.receiver_country || (result.destination_city ? `${result.destination_city}, International` : 'International Destination')}
                  </p>
                </div>
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">Billed Weight</p>
                  <p className="font-bold text-[#171A17]">{result.chargeable_weight ?? result.actual_weight ?? 1} kg</p>
                </div>
              </div>
            </div>

            {/* Detailed Tracking Logs */}
            {((result.events && result.events.length > 0) || (result.tracking_events && result.tracking_events.length > 0)) && (
              <div className="bg-white rounded-3xl border border-[#CBD2CB] p-6 sm:p-8 shadow-sm">
                <h3 className="text-base font-bold text-[#171A17] mb-6 tracking-wide flex items-center gap-2">
                  <Clock size={18} className="text-[#2C6E35]" /> Tracking Events History
                </h3>
                <div className="space-y-4">
                  {(result.events || result.tracking_events || []).map((evt, idx, arr) => (
                    <div key={evt.id ?? idx} className="flex items-start gap-4 p-4 rounded-2xl bg-[#F9FBF9] border border-gray-100">
                      <div className="w-8 h-8 rounded-xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center shrink-0 font-bold text-xs">
                        {arr.length - idx}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
                          <p className="text-xs font-bold text-[#171A17]">{(evt.status || 'UPDATE').replace(/_/g, ' ').toUpperCase()}</p>
                          {evt.timestamp && <span className="text-[11px] text-gray-400 font-mono">{fmtDate(evt.timestamp)}</span>}
                        </div>
                        {evt.location && <p className="text-xs text-[#2C6E35] font-bold mb-0.5">📍 Location: {evt.location}</p>}
                        {evt.description && <p className="text-xs text-[#565C56] font-normal">{evt.description}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </section>
      )}

      <Footer />
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={
      <div className="min-h-dvh flex items-center justify-center gap-2 text-xs text-ink-soft">
        <Loader2 size={20} className="animate-spin text-brand" aria-hidden="true" />
        Loading tracking
      </div>
    }>
      <TrackContent />
    </Suspense>
  );
}
