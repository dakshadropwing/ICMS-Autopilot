'use client';

import React, { useState, Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8081';

const STEPS = [
  { label: 'Booking confirmed', statuses: ['pending', 'booked'] },
  { label: 'Pickup scheduled', statuses: ['confirmed'] },
  { label: 'Picked up',        statuses: ['picked_up'] },
  { label: 'In transit',       statuses: ['in_transit', 'out_for_delivery'] },
  { label: 'Delivered',        statuses: ['delivered'] },
];

function statusToStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = STEPS.length - 1; i >= 0; i--) {
    if (STEPS[i].statuses.includes(s)) return i;
  }
  return 0; // default: booking confirmed
}

function fmtDate(ts: string) {
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    });
  } catch { return ts; }
}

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

function TrackContent() {
  const params = useSearchParams();
  // Support both ?q= (from confirmation page) and ?id= (legacy)
  const initial = params.get('q') ?? params.get('id') ?? '';
  const [trackingId, setTrackingId] = useState(initial);
  const [loading, setLoading]     = useState(false);
  const [result, setResult]       = useState<ShipmentOut | null>(null);
  const [error, setError]         = useState('');

  const handleTrack = async (query?: string) => {
    const q = (query ?? trackingId).trim();
    if (!q) { setError('Please enter your booking number.'); return; }
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await fetch(`${API_URL}/api/tracking/${encodeURIComponent(q)}`);
      if (res.status === 404) throw new Error('Booking number not found. Please check and try again.');
      if (!res.ok) throw new Error(`Server error (${res.status}). Please try again later.`);
      const data: ShipmentOut = await res.json();
      setResult(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not retrieve tracking info.');
    } finally {
      setLoading(false);
    }
  };

  // Auto-search if query param provided
  useEffect(() => {
    if (initial) handleTrack(initial);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stepIndex = result ? statusToStepIndex(result.status) : -1;

  // Sort events newest-first for display
  const events = result?.tracking_events
    ? [...result.tracking_events].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  const statusLabel = result?.status
    ? result.status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : '';

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* WhatsApp */}
      <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-[#25D366] hover:bg-[#20b558] rounded-full shadow-xl flex items-center justify-center transition-transform hover:scale-110">
        <svg width="28" height="28" viewBox="0 0 32 32" fill="white">
          <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6z"/>
        </svg>
      </a>

      {/* Track section */}
      <div className="flex-1 flex flex-col items-center justify-start pt-20 pb-16 px-4">
        <h1 className="text-4xl font-black text-gray-900 mb-3 text-center">Track Your Shipment</h1>
        <p className="text-gray-500 text-sm mb-8 text-center max-w-md">
          Enter your UniEx booking number (e.g. <span className="font-mono font-semibold">ICMS-20250825-0001</span>) to get live updates.
        </p>

        {/* Search box */}
        <div className="w-full max-w-lg flex rounded-xl overflow-hidden shadow border border-gray-200">
          <input
            type="text"
            value={trackingId}
            onChange={e => setTrackingId(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleTrack()}
            placeholder="e.g. ICMS-20250825-0001"
            className="flex-1 px-5 py-4 text-sm text-gray-800 bg-white focus:outline-none"
          />
          <button
            onClick={() => handleTrack()}
            disabled={loading}
            className="bg-[#125A33] hover:bg-[#0F4728] disabled:opacity-60 text-white px-8 py-4 font-bold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : null}
            Track Now →
          </button>
        </div>

        {error && (
          <div className="mt-4 max-w-lg w-full bg-red-50 border border-red-200 rounded-xl px-5 py-3 text-red-600 text-sm text-center">
            {error}
          </div>
        )}

        {/* Result */}
        {result && (
          <div className="w-full max-w-2xl mt-12">

            {/* Summary card */}
            <div className="bg-gray-50 border border-gray-100 rounded-2xl p-5 mb-8">
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">Booking Number</div>
                  <div className="font-mono font-black text-[#125A33] text-lg">{result.booking_number}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">Status</div>
                  <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                    result.status === 'delivered'        ? 'bg-green-100 text-green-700' :
                    result.status === 'cancelled'        ? 'bg-red-100 text-red-600' :
                    result.status === 'in_transit' || result.status === 'out_for_delivery' ? 'bg-blue-100 text-blue-700' :
                    'bg-yellow-100 text-yellow-700'
                  }`}>{statusLabel}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-gray-200 text-xs">
                {result.courier_name   && <div><span className="text-gray-400 block">Courier</span><span className="font-semibold text-gray-800">{result.courier_name}</span></div>}
                {result.receiver_country && <div><span className="text-gray-400 block">Destination</span><span className="font-semibold text-gray-800">{result.receiver_country}</span></div>}
                {result.awb_number     && <div><span className="text-gray-400 block">AWB</span><span className="font-semibold font-mono text-gray-800">{result.awb_number}</span></div>}
                {result.actual_weight  && <div><span className="text-gray-400 block">Weight</span><span className="font-semibold text-gray-800">{result.actual_weight} kg</span></div>}
              </div>
            </div>

            {/* Step progress bar */}
            <div className="flex items-start justify-between mb-10 relative">
              <div className="absolute top-5 left-0 right-0 h-0.5 bg-gray-200 z-0" />
              <div
                className="absolute top-5 left-0 h-0.5 bg-[#125A33] z-0 transition-all duration-500"
                style={{ width: stepIndex >= 0 ? `${(stepIndex / (STEPS.length - 1)) * 100}%` : '0%' }}
              />
              {STEPS.map((step, i) => (
                <div key={step.label} className="flex flex-col items-center relative z-10 flex-1">
                  <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center mb-2 transition-colors ${i <= stepIndex ? 'bg-[#125A33] border-[#125A33] text-white' : 'bg-white border-gray-300 text-gray-400'}`}>
                    {i < stepIndex ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                    ) : i === stepIndex ? (
                      <div className="w-3 h-3 bg-white rounded-full" />
                    ) : (
                      <span className="text-xs font-bold">{i + 1}</span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-gray-600 text-center leading-tight max-w-[72px]">{step.label}</span>
                </div>
              ))}
            </div>

            {/* Tracking events */}
            {events.length > 0 ? (
              <div>
                <h3 className="text-base font-bold text-gray-900 mb-4">Tracking History</h3>
                <div className="space-y-0">
                  {events.map((event, i) => (
                    <div key={event.id ?? i} className="flex gap-4">
                      <div className="flex flex-col items-center">
                        <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 ${i === 0 ? 'bg-[#125A33]' : 'bg-gray-300'}`} />
                        {i < events.length - 1 && <div className="w-0.5 bg-gray-200 flex-1 mt-1 min-h-[32px]" />}
                      </div>
                      <div className="pb-5">
                        <p className={`text-sm font-semibold ${i === 0 ? 'text-gray-900' : 'text-gray-600'}`}>
                          {event.description ?? event.status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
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
              <div className="text-center py-8 text-gray-400 text-sm bg-gray-50 rounded-xl">
                No detailed tracking events yet. Your booking is confirmed — check back after pickup.
              </div>
            )}

            {/* WhatsApp for updates */}
            <div className="mt-8 bg-green-50 border border-green-200 rounded-xl p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-bold text-gray-900 text-sm">Get updates on WhatsApp</div>
                <div className="text-xs text-gray-500 mt-0.5">Message us your booking number and we'll update you instantly.</div>
              </div>
              <a
                href={`https://wa.me/919600879666?text=${encodeURIComponent(`Hi, I want tracking updates for booking: ${result.booking_number}`)}`}
                target="_blank" rel="noopener noreferrer"
                className="shrink-0 bg-[#25D366] hover:bg-[#20b558] text-white px-4 py-2 rounded-lg font-bold text-xs transition-colors"
              >
                WhatsApp →
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 py-10 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8">
          <div>
            <div className="text-xl font-black text-white mb-2">UniEx Courier</div>
            <p className="text-sm text-gray-400">uniex international courier and Freight Services Pvt Ltd</p>
          </div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">SERVICES</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/services" className="hover:text-white">International Courier</Link></li>
              <li><Link href="/services" className="hover:text-white">University Express</Link></li>
            </ul>
          </div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">COMPANY</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/" className="hover:text-white">Home</Link></li>
              <li><Link href="/about" className="hover:text-white">About Us</Link></li>
              <li><Link href="/contact" className="hover:text-white">Contact</Link></li>
            </ul>
          </div>
          <div><h4 className="text-white font-bold text-sm uppercase mb-3">CONTACT</h4>
            <ul className="space-y-2 text-sm">
              <li><a href="mailto:uniexam@gmail.com" className="hover:text-white">uniexam@gmail.com</a></li>
              <li><a href="tel:+919600879666" className="hover:text-white">+91 96008 79666</a></li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-[#125A33]" /></div>}>
      <TrackContent />
    </Suspense>
  );
}
