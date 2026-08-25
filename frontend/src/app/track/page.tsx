'use client';

import React, { useState, Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader2, Search, Package, MapPin, Calendar, Weight, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import WhatsAppButton from '@/components/WhatsAppButton';
import { staggerContainer, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8081';

// ─── Types ─────────────────────────────────────────────────────────────────────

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

// ─── Progress steps ────────────────────────────────────────────────────────────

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

function fmtDateShort(ts: string) {
  try {
    return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return ts; }
}

// ─── Status badge ──────────────────────────────────────────────────────────────

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  booked:           { label: 'Booking Confirmed', cls: 'bg-amber-50 text-amber-700' },
  pending:          { label: 'Pending',           cls: 'bg-amber-50 text-amber-700' },
  confirmed:        { label: 'Confirmed',         cls: 'bg-blue-50 text-blue-700' },
  assigned:         { label: 'Assigned',          cls: 'bg-blue-50 text-blue-700' },
  picked_up:        { label: 'Picked Up',         cls: 'bg-violet-50 text-violet-700' },
  dispatched:       { label: 'Dispatched',        cls: 'bg-orange-50 text-orange-700' },
  in_transit:       { label: 'In Transit',        cls: 'bg-orange-50 text-orange-700' },
  out_for_delivery: { label: 'Out for Delivery',  cls: 'bg-sky-50 text-sky-700' },
  delivered:        { label: 'Delivered',         cls: 'bg-[#EAF5EB] text-[#2C6E35]' },
  cancelled:        { label: 'Cancelled',         cls: 'bg-red-50 text-red-700' },
};

// ─── Main content ──────────────────────────────────────────────────────────────

function TrackContent() {
  const params  = useSearchParams();
  const initial = params.get('q') ?? params.get('id') ?? '';

  const [trackingId, setTrackingId] = useState(initial);
  const [loading, setLoading]       = useState(false);
  const [result, setResult]         = useState<ShipmentOut | null>(null);
  const [error, setError]           = useState('');

  const handleTrack = async (query?: string) => {
    const q = (query ?? trackingId).trim();
    if (!q) { setError('Please enter your booking number.'); return; }
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await fetch(`${API_URL}/api/tracking/${encodeURIComponent(q)}`);
      if (res.status === 404) throw new Error('Booking number not found. Please check and try again.');
      if (!res.ok) throw new Error(`Server error (${res.status}). Please try again later.`);
      setResult(await res.json());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not retrieve tracking info.');
    } finally { setLoading(false); }
  };

  useEffect(() => {
    if (initial) handleTrack(initial);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stepIndex = result ? statusToStepIndex(result.status) : -1;
  const isCancelled = result?.status === 'cancelled';

  const events = result?.tracking_events
    ? [...result.tracking_events].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  const statusCfg = result
    ? (STATUS_MAP[result.status] ?? { label: result.status.replace(/_/g, ' '), cls: 'bg-gray-100 text-gray-600' })
    : null;

  return (
    <div className="min-h-screen bg-[#F8FAF8] flex flex-col">
      <WhatsAppButton message={result ? `Hi, I want updates for booking: ${result.booking_number}` : undefined} />

      {/* ── Hero / search section ──────────────────────────────────────────── */}
      <section className="bg-white border-b border-[#E5E8E5] py-14">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <div className="w-12 h-12 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Package size={24} className="text-[#2C6E35]" strokeWidth={1.75} />
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#171A17] mb-3">
            Track Your Shipment
          </h1>
          <p className="text-[#6B716B] text-sm mb-8 max-w-md mx-auto">
            Enter your UniEx booking number (e.g.{' '}
            <span className="font-mono font-semibold text-[#171A17]">ICMS-20250825-0001</span>)
            to get live updates.
          </p>

          {/* Search bar */}
          <div className="flex rounded-xl overflow-hidden border border-[#E5E8E5] shadow-sm bg-white max-w-xl mx-auto">
            <div className="pl-4 flex items-center text-[#9CA39C]">
              <Search size={16} />
            </div>
            <input
              type="text"
              value={trackingId}
              onChange={e => setTrackingId(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleTrack()}
              placeholder="Enter booking number…"
              className="flex-1 px-3 py-4 text-sm text-[#171A17] bg-white focus:outline-none placeholder-[#9CA39C]"
            />
            <button
              onClick={() => handleTrack()}
              disabled={loading}
              className="bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 text-white px-7 py-4 font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : null}
              {loading ? 'Tracking…' : 'Track Now'}
            </button>
          </div>

          {error && (
            <div className="mt-4 max-w-xl mx-auto bg-red-50 border border-red-100 rounded-xl px-5 py-3 text-red-600 text-sm">
              {error}
            </div>
          )}
        </div>
      </section>

      {/* ── Result ────────────────────────────────────────────────────────── */}
      {result && (
        <section className="py-10 flex-1">
          <div className="max-w-3xl mx-auto px-4 sm:px-6">

            {/* Summary card */}
            <div className="bg-white rounded-2xl border border-[#E5E8E5] p-6 mb-6 shadow-sm">
              <div className="flex items-start justify-between flex-wrap gap-4 mb-5">
                <div>
                  <p className="text-[10px] font-bold text-[#9CA39C] uppercase tracking-widest mb-1">Booking Number</p>
                  <p className="font-mono font-extrabold text-[#2C6E35] text-xl">{result.booking_number}</p>
                </div>
                {statusCfg && (
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${statusCfg.cls}`}>
                    {statusCfg.label}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#F0F2F0]">
                {result.courier_name && (
                  <div>
                    <p className="text-[10px] text-[#9CA39C] mb-0.5">Courier</p>
                    <p className="text-sm font-semibold text-[#171A17]">{result.courier_name}</p>
                  </div>
                )}
                {result.receiver_country && (
                  <div className="flex items-start gap-1.5">
                    <MapPin size={12} className="text-[#9CA39C] mt-1 shrink-0" />
                    <div>
                      <p className="text-[10px] text-[#9CA39C] mb-0.5">Destination</p>
                      <p className="text-sm font-semibold text-[#171A17]">{result.receiver_country}</p>
                    </div>
                  </div>
                )}
                {result.awb_number && (
                  <div>
                    <p className="text-[10px] text-[#9CA39C] mb-0.5">AWB Number</p>
                    <p className="text-sm font-mono font-semibold text-[#171A17]">{result.awb_number}</p>
                  </div>
                )}
                <div className="flex items-start gap-1.5">
                  <Weight size={12} className="text-[#9CA39C] mt-1 shrink-0" />
                  <div>
                    <p className="text-[10px] text-[#9CA39C] mb-0.5">Weight</p>
                    <p className="text-sm font-semibold text-[#171A17]">{result.actual_weight} kg</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Progress bar (horizontal — 5 steps) */}
            {!isCancelled && (
              <div className="bg-white rounded-2xl border border-[#E5E8E5] p-6 mb-6 shadow-sm">
                <h3 className="text-sm font-bold text-[#171A17] mb-6">Shipment Progress</h3>
                <div className="relative flex items-start justify-between">
                  {/* Track line */}
                  <div className="absolute top-5 left-5 right-5 h-0.5 bg-[#E5E8E5] z-0" />
                  <div
                    className="absolute top-5 left-5 h-0.5 bg-[#2C6E35] z-0 transition-all duration-700"
                    style={{ width: stepIndex >= 0 ? `${(stepIndex / (STEPS.length - 1)) * (100 - (10 / STEPS.length))}%` : '0%' }}
                  />
                  {STEPS.map((step, i) => {
                    const done    = i < stepIndex;
                    const active  = i === stepIndex;
                    const pending = i > stepIndex;
                    return (
                      <div key={step.label} className="flex flex-col items-center relative z-10 flex-1">
                        <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center mb-2.5 transition-all ${
                          done   ? 'bg-[#2C6E35] border-[#2C6E35]' :
                          active ? 'bg-white border-[#2C6E35] shadow-md shadow-green-100' :
                                   'bg-white border-[#E5E8E5]'
                        }`}>
                          {done ? (
                            <CheckCircle2 size={16} className="text-white" strokeWidth={2.5} />
                          ) : active ? (
                            <div className="w-3 h-3 rounded-full bg-[#2C6E35]" />
                          ) : (
                            <span className="text-[11px] font-bold text-[#D0D5D0]">{i + 1}</span>
                          )}
                        </div>
                        <span className={`text-[10px] font-semibold text-center leading-tight max-w-[68px] ${
                          done || active ? 'text-[#171A17]' : 'text-[#9CA39C]'
                        }`}>
                          {step.label}
                        </span>
                        {active && (
                          <span className="text-[9px] text-[#2C6E35] font-semibold mt-0.5">Current</span>
                        )}
                        {pending && i < STEPS.length - 1 && (
                          <span className="text-[9px] text-[#D0D5D0] mt-0.5">Upcoming</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tracking timeline */}
            <div className="bg-white rounded-2xl border border-[#E5E8E5] p-6 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-sm font-bold text-[#171A17]">Tracking History</h3>
                {result.created_at && (
                  <div className="flex items-center gap-1.5 text-xs text-[#9CA39C]">
                    <Calendar size={12} />
                    Booked {fmtDateShort(result.created_at)}
                  </div>
                )}
              </div>

              {events.length > 0 ? (
                <motion.div
                  className="space-y-0"
                  variants={fastStagger}
                  initial="hidden"
                  animate="show"
                >
                  {events.map((event, i) => {
                    const isLatest = i === 0;
                    return (
                      <motion.div key={event.id ?? i} variants={staggerItem} className="flex gap-4">
                        {/* Timeline column */}
                        <div className="flex flex-col items-center shrink-0 pt-0.5">
                          <div className={`w-3.5 h-3.5 rounded-full shrink-0 transition-colors ${
                            isLatest
                              ? 'bg-[#2C6E35] ring-4 ring-[#EAF5EB]'
                              : 'bg-[#E5E8E5]'
                          }`} />
                          {i < events.length - 1 && (
                            <div className="w-px flex-1 bg-[#E5E8E5] mt-1.5 min-h-[32px]" />
                          )}
                        </div>
                        {/* Content */}
                        <div className="pb-6 flex-1 min-w-0">
                          <p className={`text-sm font-semibold leading-snug ${isLatest ? 'text-[#171A17]' : 'text-[#6B716B]'}`}>
                            {event.description
                              ?? event.status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                          </p>
                          <div className="flex items-center gap-2 mt-1 text-xs text-[#9CA39C]">
                            {event.location && (
                              <>
                                <MapPin size={11} className="shrink-0" />
                                <span>{event.location}</span>
                                <span>·</span>
                              </>
                            )}
                            <span>{fmtDate(event.timestamp)}</span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </motion.div>
              ) : (
                <div className="py-8 text-center bg-[#F8FAF8] rounded-xl">
                  <Package size={24} className="text-[#D0D5D0] mx-auto mb-2" />
                  <p className="text-[#9CA39C] text-sm">
                    No tracking events yet. Your booking is confirmed — check back after pickup.
                  </p>
                </div>
              )}
            </div>

            {/* WhatsApp updates */}
            <div className="mt-5 bg-[#EAF5EB] border border-green-200 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-[#171A17] text-sm">Get live updates on WhatsApp</p>
                <p className="text-xs text-[#6B716B] mt-0.5">
                  Message us your booking number for instant status notifications.
                </p>
              </div>
              <a
                href={`https://wa.me/919600879666?text=${encodeURIComponent(`Hi, I want tracking updates for booking: ${result.booking_number}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 bg-[#25D366] hover:bg-[#1ebe58] text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors whitespace-nowrap"
              >
                WhatsApp →
              </a>
            </div>

            {/* Login prompt for guests */}
            <div className="mt-4 text-center text-xs text-[#9CA39C]">
              Want to manage all your shipments?{' '}
              <Link href="/dashboard" className="text-[#2C6E35] font-semibold hover:underline">
                Go to Dashboard →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Empty state — no search yet */}
      {!result && !loading && !error && !initial && (
        <div className="flex-1 flex items-center justify-center py-16">
          <div className="text-center max-w-xs">
            <div className="w-16 h-16 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Package size={28} className="text-[#2C6E35]" strokeWidth={1.5} />
            </div>
            <p className="text-[#171A17] font-semibold mb-1">Enter your booking number</p>
            <p className="text-[#9CA39C] text-sm">
              Track any UniEx shipment using the search box above.
            </p>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAF8]">
        <Loader2 size={24} className="animate-spin text-[#2C6E35]" />
      </div>
    }>
      <TrackContent />
    </Suspense>
  );
}
