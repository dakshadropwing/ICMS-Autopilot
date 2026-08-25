'use client';

import React, { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader2, Search, Package, MapPin, Calendar, Weight, CheckCircle2, ArrowRight, ShieldCheck, Clock } from 'lucide-react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface TrackingEvent {
  id: number;
  status: string;
  location: string | null;
  description: string | null;
  timestamp: string;
}

interface ShipmentOut {
  booking_number: string;
  status: string;
  receiver_country: string;
  sender_city: string | null;
  courier_name: string | null;
  awb_number: string | null;
  actual_weight: number;
  total_price: number | null;
  created_at: string;
  tracking_events: TrackingEvent[];
}

const STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked'] },
  { label: 'Pickup Scheduled',  statuses: ['confirmed', 'assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up'] },
  { label: 'In Transit',        statuses: ['in_transit', 'dispatched', 'out_for_delivery'] },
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
  booked:           { label: 'Booking Confirmed', cls: 'bg-[#EAF5EB] text-[#2C6E35] border border-[#C6E6C9]' },
  pending:          { label: 'Pending Processing', cls: 'bg-amber-50 text-amber-800 border border-amber-200' },
  confirmed:        { label: 'Confirmed',         cls: 'bg-blue-50 text-blue-800 border border-blue-200' },
  assigned:         { label: 'Pickup Assigned',   cls: 'bg-blue-50 text-blue-800 border border-blue-200' },
  picked_up:        { label: 'Picked Up',         cls: 'bg-purple-50 text-purple-800 border border-purple-200' },
  dispatched:       { label: 'Dispatched to Airport', cls: 'bg-orange-50 text-orange-800 border border-orange-200' },
  in_transit:       { label: 'In International Transit', cls: 'bg-orange-50 text-orange-800 border border-orange-200' },
  out_for_delivery: { label: 'Out for Doorstep Delivery', cls: 'bg-sky-50 text-sky-800 border border-sky-200' },
  delivered:        { label: 'Delivered Successfully', cls: 'bg-[#EAF5EB] text-[#2C6E35] border border-[#C6E6C9]' },
  cancelled:        { label: 'Cancelled',         cls: 'bg-red-50 text-red-800 border border-red-200' },
};

function TrackContent() {
  const params  = useSearchParams();
  const initial = params.get('q') ?? params.get('id') ?? '';

  const [trackingId, setTrackingId] = useState(initial);
  const [loading, setLoading]       = useState(false);
  const [result, setResult]         = useState<ShipmentOut | null>(null);
  const [error, setError]           = useState('');

  const handleTrack = async (query?: string) => {
    const q = (query ?? trackingId).trim();
    if (!q) { setError('Please enter your UniEx booking number or AWB code.'); return; }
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

  const currentStep = result ? statusToStepIndex(result.status) : 0;
  const statusCfg   = result
    ? (STATUS_MAP[result.status] ?? { label: result.status.replace(/_/g, ' '), cls: 'bg-gray-100 text-gray-700' })
    : null;

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans">
      <WhatsAppButton message={result ? `Hi, I want updates for UniEx booking: ${result.booking_number}` : undefined} />

      {/* ── HERO TRACKING SEARCH SECTION ───────────────────────────────────── */}
      <section className="bg-gradient-to-b from-[#0F2B13] via-[#163D1C] to-[#1D4F24] py-16 text-white border-b border-[#E1E6E1] relative overflow-hidden">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10">
          
          <div className="inline-flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md border border-emerald-400/30 text-emerald-300 text-xs font-extrabold uppercase tracking-widest px-4 py-1.5 rounded-full mb-4 shadow-inner">
            <ShieldCheck size={14} className="text-amber-300" /> Live Air Courier Tracking
          </div>

          <h1 className="text-4xl sm:text-5xl font-black text-white leading-tight tracking-tight mb-3">
            Track Your Shipment Live
          </h1>
          <p className="text-emerald-100/80 text-sm sm:text-base max-w-lg mx-auto mb-8 font-normal">
            Enter your UniEx booking reference (e.g. <span className="font-mono font-bold text-amber-300">ICMS-20260825-0001</span>) or carrier AWB number to get real-time flight updates.
          </p>

          {/* Search bar */}
          <div className="flex flex-col sm:flex-row rounded-2xl overflow-hidden border-2 border-white/30 shadow-2xl bg-white p-2 max-w-xl mx-auto gap-2">
            <div className="flex-1 flex items-center px-3 bg-white">
              <Search size={18} className="text-gray-400 shrink-0 mr-2" />
              <input
                type="text"
                value={trackingId}
                onChange={e => setTrackingId(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleTrack()}
                placeholder="Enter booking number or AWB…"
                className="w-full py-3 text-sm text-[#171A17] font-bold focus:outline-none placeholder-gray-400"
              />
            </div>
            <button
              onClick={() => handleTrack()}
              disabled={loading}
              className="bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 text-white px-7 py-3.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all shadow-md shrink-0"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : null}
              {loading ? 'Locating…' : 'Track Now'}
            </button>
          </div>

          {error && (
            <div className="mt-4 max-w-xl mx-auto bg-red-500/20 border border-red-400/40 rounded-xl px-5 py-3 text-red-200 text-xs font-bold">
              {error}
            </div>
          )}

        </div>
      </section>

      {/* ── SHIPMENT RESULT CARD ───────────────────────────────────────────── */}
      {result && (
        <section className="py-12 bg-[#F9FBF9] border-b border-[#E1E6E1] flex-1">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">

            {/* Summary card */}
            <div className="bg-white rounded-3xl border border-[#CBD2CB] p-6 sm:p-8 mb-8 shadow-md">
              <div className="flex items-start justify-between flex-wrap gap-4 mb-6 border-b border-gray-100 pb-5">
                <div>
                  <p className="text-[10px] font-extrabold text-[#565C56] uppercase tracking-widest mb-1">Booking Number</p>
                  <p className="font-mono font-black text-[#2C6E35] text-2xl">{result.booking_number}</p>
                </div>
                {statusCfg && (
                  <span className={`px-4 py-1.5 rounded-full text-xs font-extrabold ${statusCfg.cls}`}>
                    {statusCfg.label}
                  </span>
                )}
              </div>

              {/* Progress Milestones */}
              <div className="mb-8 pt-2">
                <p className="text-xs font-extrabold text-[#171A17] uppercase tracking-wider mb-6">Delivery Milestone Timeline</p>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  {STEPS.map((st, i) => {
                    const isDone   = i < currentStep;
                    const isCurrent= i === currentStep;
                    return (
                      <div
                        key={st.label}
                        className={`p-3 rounded-xl border text-center transition-all ${
                          isCurrent
                            ? 'border-[#2C6E35] bg-[#EAF5EB] text-[#2C6E35] font-extrabold shadow-xs'
                            : isDone
                            ? 'border-[#CBD2CB] bg-gray-50 text-[#171A17] font-semibold'
                            : 'border-gray-200 text-gray-400 font-normal opacity-60'
                        }`}
                      >
                        <div className="flex justify-center mb-1">
                          {isDone ? (
                            <CheckCircle2 size={16} className="text-[#2C6E35]" />
                          ) : (
                            <div className={`w-4 h-4 rounded-full border-2 ${isCurrent ? 'border-[#2C6E35] bg-white' : 'border-gray-300'}`} />
                          )}
                        </div>
                        <p className="text-[11px] leading-tight">{st.label}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Detail fields */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-gray-100 text-xs">
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">Carrier</p>
                  <p className="font-extrabold text-[#171A17]">{result.courier_name ?? 'UniEx Direct Express'}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">AWB Tracking Code</p>
                  <p className="font-mono font-bold text-[#2C6E35]">{result.awb_number ?? 'Generating AWB…'}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">Destination Country</p>
                  <p className="font-bold text-[#171A17]">{result.receiver_country}</p>
                </div>
                <div>
                  <p className="text-gray-400 font-medium mb-0.5">Billed Weight</p>
                  <p className="font-bold text-[#171A17]">{result.actual_weight} kg</p>
                </div>
              </div>
            </div>

            {/* Detailed Tracking Logs */}
            {result.tracking_events && result.tracking_events.length > 0 && (
              <div className="bg-white rounded-3xl border border-[#CBD2CB] p-6 sm:p-8 shadow-sm">
                <h3 className="text-base font-black text-[#171A17] mb-6 tracking-tight flex items-center gap-2">
                  <Clock size={18} className="text-[#2C6E35]" /> Tracking Events History
                </h3>
                <div className="space-y-4">
                  {result.tracking_events.map((evt, idx) => (
                    <div key={evt.id ?? idx} className="flex items-start gap-4 p-4 rounded-2xl bg-[#F9FBF9] border border-gray-100">
                      <div className="w-8 h-8 rounded-xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center shrink-0 font-bold text-xs">
                        {result.tracking_events.length - idx}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
                          <p className="text-xs font-black text-[#171A17]">{evt.status.replace(/_/g, ' ').toUpperCase()}</p>
                          <span className="text-[11px] text-gray-400 font-mono">{fmtDate(evt.timestamp)}</span>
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
      <div className="min-h-screen flex items-center justify-center text-xs text-gray-500 font-bold">
        <Loader2 size={24} className="animate-spin text-[#2C6E35] mr-2" /> Loading UniEx Live Tracking…
      </div>
    }>
      <TrackContent />
    </Suspense>
  );
}
