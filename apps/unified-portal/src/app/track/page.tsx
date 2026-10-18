'use client';

import React, { useState, Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { 
  Loader2, Search, Package, MapPin, Calendar, Weight, CheckCircle2, 
  ArrowRight, ShieldCheck, Clock, MessageCircle, Phone, Plane, Truck, Lock, UserCheck, KeyRound,
  AlertCircle, ShieldAlert
} from 'lucide-react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import WhatsAppButton, { WhatsAppIcon } from '@/components/WhatsAppButton';
import { getApiBaseUrl } from '@/lib/api';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useAuth } from '@/contexts/AuthContext';

const API_URL = getApiBaseUrl();

interface TrackingEvent {
  id?: number;
  status: string;
  location?: string | null;
  description?: string | null;
  timestamp?: string;
}

interface ShipmentOut {
  id?: number;
  booking_number: string;
  status: string;
  customer_id?: number | null;
  is_owner?: boolean | null;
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
  receiver_name_masked?: string | null;
  created_at?: string;
  events?: TrackingEvent[];
  tracking_events?: TrackingEvent[];
}

const STEPS = [
  { label: 'Booking Confirmed', statuses: ['pending', 'booked', 'confirmed'] },
  { label: 'Pickup Scheduled',  statuses: ['pickup_assigned', 'assigned', 'driver_assigned'] },
  { label: 'Picked Up',         statuses: ['picked_up', 'received_hub', 'weight_verified', 'awb_generated', 'vendor_allocated', 'manifested'] },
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

function parseDate(ts: string | Date | null | undefined): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return isNaN(ts.getTime()) ? null : ts;
  let str = String(ts).trim();
  if (!str) return null;
  if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
    str = `${str}Z`;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function fmtDate(ts: string) {
  try {
    const d = parseDate(ts);
    if (!d) return ts;
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    });
  } catch { return ts; }
}

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  booked:              { label: 'Booking Confirmed', cls: 'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)] border border-[var(--status-confirmed)]/20' },
  pending:             { label: 'Booking Confirmed (Pending)', cls: 'bg-[var(--status-pending-bg)] text-[var(--status-pending)] border border-[var(--status-pending)]/20' },
  confirmed:           { label: 'Booking Confirmed', cls: 'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)] border border-[var(--status-confirmed)]/20' },
  pickup_assigned:     { label: 'Pickup Scheduled', cls: 'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)] border border-[var(--status-confirmed)]/20' },
  assigned:            { label: 'Pickup Scheduled', cls: 'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)] border border-[var(--status-confirmed)]/20' },
  driver_assigned:     { label: 'Pickup Scheduled', cls: 'bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed)] border border-[var(--status-confirmed)]/20' },
  picked_up:           { label: 'Picked Up', cls: 'bg-[var(--status-picked-bg)] text-[var(--status-picked)] border border-[var(--status-picked)]/20' },
  received_hub:        { label: 'Picked Up (Hub Ingestion)', cls: 'bg-[var(--status-picked-bg)] text-[var(--status-picked)] border border-[var(--status-picked)]/20' },
  weight_verified:     { label: 'Picked Up (Weight Verified)', cls: 'bg-[var(--status-picked-bg)] text-[var(--status-picked)] border border-[var(--status-picked)]/20' },
  awb_generated:       { label: 'AWB Generated', cls: 'bg-[var(--status-picked-bg)] text-[var(--status-picked)] border border-[var(--status-picked)]/20' },
  vendor_allocated:    { label: 'Carrier Allocated', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  manifested:          { label: 'Picked Up (Manifested)', cls: 'bg-[var(--status-picked-bg)] text-[var(--status-picked)] border border-[var(--status-picked)]/20' },
  dispatched:          { label: 'In Transit (Dispatched)', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  in_transit:          { label: 'In Transit', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  arrived_destination: { label: 'In Transit (Arrived Dest Hub)', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  customs_delay:       { label: 'Customs Delay', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  customs_issue:       { label: 'Customs Delay', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  customs_hold:        { label: 'Customs Delay', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  on_hold:             { label: 'Customs Delay (On Hold)', cls: 'bg-[var(--status-pending-bg)] text-[var(--status-pending)] border border-[var(--status-pending)]/20' },
  customs_cleared:     { label: 'Customs Cleared', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  out_for_delivery:    { label: 'Out for Delivery', cls: 'bg-[var(--status-transit-bg)] text-[var(--status-transit)] border border-[var(--status-transit)]/20' },
  delivered:           { label: 'Delivered', cls: 'bg-[var(--status-delivered-bg)] text-[var(--status-delivered)] border border-[var(--status-delivered)]/20' },
  cancelled:           { label: 'Cancelled', cls: 'bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled)] border border-[var(--status-cancelled)]/20' },
  ndr:                 { label: 'Non-Delivery Report (NDR)', cls: 'bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled)] border border-[var(--status-cancelled)]/20' },
  return_to_origin:    { label: 'Return to Origin (RTO)', cls: 'bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled)] border border-[var(--status-cancelled)]/20' },
  returned:            { label: 'Returned', cls: 'bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled)] border border-[var(--status-cancelled)]/20' },
};

function TrackContent() {
  const params  = useSearchParams();
  const initial = params.get('q') ?? params.get('id') ?? params.get('awb') ?? params.get('num') ?? params.get('booking') ?? '';
  const { config } = useTenantConfig();
  const { isLoggedIn, user } = useAuth();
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
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const headers: Record<string, string> = {
        'x-tenant-slug': process.env.NEXT_PUBLIC_TENANT_SLUG || 'uniex'
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch(`${API_URL}/api/tracking/${encodeURIComponent(q)}`, { headers });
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

  const redirectUrl = encodeURIComponent(`/track?q=${trackingId || result?.booking_number || ''}`);

  return (
    <div className="min-h-dvh bg-white flex flex-col font-sans">
      <WhatsAppButton message={result ? `Hi${companyName ? ` ${companyName}` : ''}, I want updates for booking: ${result.booking_number}` : undefined} />

      {/* ── HERO TRACKING SEARCH SECTION ───────────────────────────────────── */}
      <section className="relative py-12 text-white overflow-hidden bg-[#0A1F0D] fx fx-dark-mesh fx-grain fx-drift">
        {/* Animated Mesh & Grain */}
        <div className="absolute inset-0 z-0 opacity-40">
          <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-brand rounded-full blur-[100px] opacity-70" aria-hidden="true" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-brand-dark rounded-full blur-[120px] opacity-70" aria-hidden="true" />
        </div>

        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10">
          
          <div className="glass-dark-strong inline-flex items-center gap-2 text-emerald-200 text-[11px] font-medium uppercase tracking-widest px-4 py-1.5 rounded-full mb-7">
            <ShieldCheck size={14} className="text-[var(--accent-primary)]" /> Live air courier tracking
          </div>

          <h1 className="h1-hero text-white mb-4">
            Track your <span className="gradient-text-accent">shipment.</span>
          </h1>
          <p className="text-emerald-100/70 text-sm sm:text-base max-w-lg mx-auto mb-10 font-normal">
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
              className="bg-white hover:bg-emerald-50 disabled:opacity-60 text-[#0A1F0D] px-8 min-h-12 rounded-md font-medium text-sm flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 active:scale-[0.98] shrink-0"
            >
              {loading ? <Loader2 size={18} className="animate-spin text-brand" aria-hidden="true" /> : null}
              {loading ? 'Searching' : 'Track'}
            </button>
          </form>

          {error && (
            <div role="alert" className="mt-4 max-w-xl mx-auto bg-red-950/60 backdrop-blur-xl border border-red-400/40 rounded-md px-5 py-3 text-red-100 text-xs font-normal">
              {error}
            </div>
          )}

        </div>
      </section>

      {/* ── EMPTY STATE ───────────────────────────────────────────────────── */}
      {!result && !loading && (
        <section className="py-14 bg-[#F9FBF9] fx fx-mesh">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">

            {/* What you'll see */}
            <div className="bg-white rounded-2xl border border-[#E1E6E1] p-8 sm:p-10 mb-6 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center mx-auto mb-5">
                <Package size={26} strokeWidth={1.75} />
              </div>
              <h2 className="text-xl font-medium text-[#171A17] mb-2 tracking-tight">Track your shipment</h2>
              <p className="text-sm text-[#565C56] font-normal max-w-md mx-auto mb-8 leading-relaxed">
                Enter your AWB number or booking reference above to see the latest shipment status.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-lg mx-auto">
                {[
                  { Icon: CheckCircle2, label: 'Shipment status' },
                  { Icon: MapPin,       label: 'Current location' },
                  { Icon: Clock,        label: 'Transit milestones' },
                  { Icon: Plane,        label: 'Estimated delivery' },
                ].map(({ Icon, label }) => (
                  <div key={label} className="flex flex-col items-center gap-2 bg-[#F9FBF9] rounded-xl border border-[#E1E6E1] p-4">
                    <Icon size={18} className="text-[#2C6E35]" strokeWidth={2} />
                    <span className="text-[11px] font-medium text-[#565C56] text-center leading-tight">{label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Supported carriers */}
            <div className="bg-white rounded-2xl border border-[#E1E6E1] p-6 mb-6">
              <p className="text-[11px] font-medium text-[#565C56] uppercase tracking-widest text-center mb-5">Supported Courier Partners</p>
              <div className="flex flex-wrap justify-center gap-3">
                {['DHL Express', 'FedEx', 'UPS', 'Aramex', 'Atlantic'].map((carrier) => (
                  <span key={carrier} className="px-4 py-2 rounded-lg border border-[#CBD2CB] bg-[#F9FBF9] text-xs font-medium text-[#171A17]">
                    {carrier}
                  </span>
                ))}
              </div>
            </div>

            {/* Support CTA */}
            <div className="bg-[#0A1D0D] rounded-2xl p-7 text-center">
              <p className="text-xs font-medium text-[#84E184] uppercase tracking-widest mb-2">Need Help?</p>
              <h3 className="text-lg font-medium text-white mb-1 tracking-tight">Can&apos;t find your shipment?</h3>
              <p className="text-sm text-white/70 mb-5 font-normal">Our support team is ready to help within minutes.</p>
              <div className="flex flex-wrap justify-center gap-3">
                <a
                  href="https://wa.me/919600879666"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#20b558] text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors"
                >
                  <WhatsAppIcon size={16} /> WhatsApp Us
                </a>
                <a
                  href="tel:+919600879666"
                  className="inline-flex items-center gap-2 border border-white/25 hover:border-white/50 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-all bg-white/5 hover:bg-white/10"
                >
                  <Phone size={15} /> Call Us
                </a>
              </div>
            </div>

          </div>
        </section>
      )}

      {/* ── SHIPMENT RESULT CARD ───────────────────────────────────────────── */}
      {result && (
        <section className="py-12 sm:py-16 bg-[#F9FBF9] border-b border-[#E1E6E1] flex-1 relative fx fx-mesh-alt fx-edge-top">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 relative z-10">

            {/* 1. Summary card (Public Overview) */}
            <div className="card rounded-2xl p-6 sm:p-10 mb-8 relative overflow-hidden shadow-sm">
              <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-[#2C6E35] to-[#84E184]" />
              
              <div className="flex items-start justify-between flex-wrap gap-4 mb-6 border-b border-gray-100 pb-6">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#565C56] uppercase tracking-[0.2em] mb-1.5">Air Waybill (AWB) Number</p>
                  <p className="font-mono font-medium text-[#171A17] text-2xl sm:text-3xl tracking-tight break-all">{result.awb_number || result.booking_number}</p>
                </div>
                {statusCfg && (
                  <span className={`px-4 py-1.5 rounded-full text-xs font-medium ${statusCfg.cls}`}>
                    {statusCfg.label}
                  </span>
                )}
              </div>

              {/* High-level route & carrier summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs sm:text-sm [&>*]:min-w-0">
                <div>
                  <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">Carrier</p>
                  <p className="font-bold text-sm sm:text-base text-[#171A17] break-words">{result.courier_name ?? 'Direct Express'}</p>
                </div>
                <div>
                  <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">AWB Tracking Code</p>
                  <p className="font-mono font-bold text-sm sm:text-base text-[#2C6E35] break-all">{result.awb_number || result.booking_number}</p>
                </div>
                <div>
                  <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">Route</p>
                  <p className="font-bold text-sm sm:text-base text-[#171A17] break-words">
                    {(() => {
                      const PLACEHOLDER_FRAGS = ['pending ops', 'to be filled', 'ops entry', 'admin/ops'];
                      const city = result.origin_city || '';
                      const isPlaceholder = PLACEHOLDER_FRAGS.some(f => city.toLowerCase().includes(f));
                      return isPlaceholder || !city ? 'India' : city;
                    })()} &rarr; {result.destination_country || result.receiver_country || (result.destination_city ? `${result.destination_city}` : 'International')}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">Recipient</p>
                  <p className="font-bold text-sm sm:text-base text-[#171A17]">
                    {(() => {
                      const name = result.receiver_name_masked || '';
                      const PLACEHOLDER_FRAGS = ['to be', 'filled', 'admin', 'ops', 'confirmed'];
                      const isPlaceholder = PLACEHOLDER_FRAGS.some(f => name.toLowerCase().includes(f));
                      return isPlaceholder || !name ? 'Verified Recipient' : name;
                    })()}
                  </p>
                </div>
              </div>
            </div>

            {/* 2. Ownership & Authentication Conditional Display */}
            {(() => {
              const isStaff = Boolean(user?.role && ['admin', 'superadmin', 'operations', 'field_executive', 'hub_manager'].includes(user.role));
              const isOwner = isLoggedIn && (
                isStaff ||
                result.is_owner === true ||
                (result.customer_id != null && user?.id != null && result.customer_id === user.id)
              );
              const isDifferentAccount = isLoggedIn && !isOwner;

              if (isOwner) {
                return (
                  <>
                    {/* Logged-in Owner Quick Actions Banner */}
                    <div className="bg-[#EAF5EB] border border-[#2C6E35]/30 rounded-2xl p-4 sm:p-5 mb-8 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
                      <div className="flex items-center gap-3 text-left w-full sm:w-auto">
                        <div className="w-10 h-10 rounded-xl bg-[#2C6E35] text-white flex items-center justify-center shrink-0">
                          <UserCheck size={20} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs sm:text-sm font-bold text-[#171A17]">
                              Verified Customer Account
                            </p>
                            <span className="text-[11px] font-bold text-[#2C6E35] bg-white px-2.5 py-0.5 rounded-full border border-[#2C6E35]/20">
                              {user?.email || (user as any)?.full_name || (user as any)?.name || 'Logged In'}
                            </span>
                          </div>
                          <p className="text-xs text-[#565C56] font-medium">
                            Full tracking unlocked for this booking.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                        {result.id ? (
                          <Link
                            href={`/dashboard/shipments/${result.id}`}
                            className="bg-[#2C6E35] hover:bg-[#23582a] text-white px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                          >
                            Manage in Dashboard <ArrowRight size={14} />
                          </Link>
                        ) : (
                          <Link
                            href="/dashboard"
                            className="bg-[#2C6E35] hover:bg-[#23582a] text-white px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                          >
                            View All Shipments <ArrowRight size={14} />
                          </Link>
                        )}
                      </div>
                    </div>

                      {/* Delivery Milestone Timeline */}
                      <div className="card rounded-2xl p-4 sm:p-8 mb-8 shadow-sm">
                        <div className="flex items-center justify-between mb-6">
                          <p className="text-xs sm:text-sm font-bold text-[#171A17] uppercase tracking-wider">Delivery Milestone Timeline</p>
                          <span className="text-xs font-bold text-[#2C6E35] bg-[#EAF5EB] px-3 py-1 rounded-full flex items-center gap-1.5">
                            <ShieldCheck size={14} /> Full Access Unlocked
                          </span>
                        </div>

                        {/* Desktop Horizontal Milestone Grid (lg+) */}
                        <div className="hidden lg:grid grid-cols-7 gap-2.5">
                          {STEPS.map((st, i) => {
                            const isDone   = i < currentStep;
                            const isCurrent= i === currentStep;
                            return (
                              <div
                                key={st.label}
                                className={`p-3 rounded-xl border text-center transition-all ${
                                  isCurrent
                                    ? 'border-[#2C6E35] bg-[#EAF5EB] text-[#2C6E35] font-bold shadow-xs ring-1 ring-[#2C6E35]'
                                    : isDone
                                    ? 'border-[#CBD2CB] bg-emerald-50/40 text-[#171A17] font-bold'
                                    : 'border-gray-200 text-gray-400 font-medium opacity-60'
                                }`}
                              >
                                <div className="flex justify-center mb-1.5">
                                  {isDone ? (
                                    <CheckCircle2 size={18} className="text-[#2C6E35]" />
                                  ) : (
                                    <div className={`w-4 h-4 rounded-full border-2 ${isCurrent ? 'border-[#2C6E35] bg-white ring-2 ring-[#2C6E35]/30' : 'border-gray-300'}`} />
                                  )}
                                </div>
                                <p className="text-xs leading-tight font-semibold">{st.label}</p>
                              </div>
                            );
                          })}
                        </div>

                        {/* Mobile & Tablet Vertical Milestone Stepper (< lg) */}
                        <div className="block lg:hidden space-y-3 relative pl-6 border-l-2 border-emerald-100 ml-3 py-1">
                          {STEPS.map((st, i) => {
                            const isDone   = i < currentStep;
                            const isCurrent= i === currentStep;
                            return (
                              <div key={st.label} className="relative flex items-center gap-3">
                                <div className={`absolute -left-[33px] w-6 h-6 rounded-full flex items-center justify-center ${
                                  isDone
                                    ? 'bg-[#2C6E35] text-white shadow-xs'
                                    : isCurrent
                                    ? 'bg-[#2C6E35] text-white ring-4 ring-[#EAF5EB] shadow-xs'
                                    : 'bg-gray-200 text-gray-500'
                                }`}>
                                  {isDone ? <CheckCircle2 size={14} /> : <div className="w-2 h-2 rounded-full bg-white" />}
                                </div>
                                <div className={`flex-1 p-3 rounded-xl border text-xs ${
                                  isCurrent
                                    ? 'border-[#2C6E35] bg-[#EAF5EB] text-[#2C6E35] font-bold'
                                    : isDone
                                    ? 'border-emerald-200 bg-emerald-50/40 text-[#171A17] font-medium'
                                    : 'border-gray-200 text-gray-400 font-medium opacity-70'
                                }`}>
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold">{st.label}</span>
                                    {isCurrent && <span className="text-[10px] uppercase font-bold text-brand bg-white px-2 py-0.5 rounded shadow-2xs">Active</span>}
                                    {isDone && <span className="text-[10px] text-emerald-700 font-semibold">Completed</span>}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                      {/* Additional verified specs */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-6 mt-6 border-t border-gray-100 text-xs sm:text-sm">
                        <div>
                          <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">Billed Chargeable Weight</p>
                          <p className="font-bold text-sm sm:text-base text-[#171A17]">{result.chargeable_weight ?? result.actual_weight ?? 1} kg</p>
                        </div>
                        <div>
                          <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">Actual Scale Weight</p>
                          <p className="font-bold text-sm sm:text-base text-[#171A17]">{result.actual_weight ?? result.chargeable_weight ?? 1} kg</p>
                        </div>
                        <div>
                          <p className="text-gray-500 font-semibold mb-1 text-[11px] uppercase tracking-wider">Destination City / State</p>
                          <p className="font-bold text-sm sm:text-base text-[#171A17]">{result.destination_city || result.receiver_city || result.destination_country || 'Destination Hub'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Detailed Tracking Events History Logs */}
                    {((result.events && result.events.length > 0) || (result.tracking_events && result.tracking_events.length > 0)) && (
                      <div className="bg-white rounded-3xl border border-[#CBD2CB] p-6 sm:p-8 shadow-sm">
                        <h3 className="text-base sm:text-lg font-bold text-[#171A17] mb-6 tracking-wide flex items-center gap-2">
                          <Clock size={19} className="text-[#2C6E35]" /> Tracking Events History
                        </h3>
                        <div className="space-y-4">
                          {(result.events || result.tracking_events || []).map((evt, idx) => (
                            <div key={evt.id ?? idx} className="flex items-start gap-4 p-4 rounded-2xl bg-[#F9FBF9] border border-gray-100">
                              <div className="w-8 h-8 rounded-xl bg-[#EAF5EB] text-[#2C6E35] flex items-center justify-center shrink-0 font-bold text-xs sm:text-sm">
                                {idx + 1}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
                                  <p className="text-xs sm:text-sm font-bold text-[#171A17]">{(evt.status || 'UPDATE').replace(/_/g, ' ').toUpperCase()}</p>
                                  {evt.timestamp && <span className="text-xs text-gray-500 font-mono font-semibold">{fmtDate(evt.timestamp)}</span>}
                                </div>
                                {(() => {
                                  const loc = evt.location || '';
                                  // Suppress placeholder and country-only location values
                                  const SUPPRESS = ['india', 'pending ops', 'to be filled', 'ops entry', ''];
                                  const show = loc && !SUPPRESS.some(s => loc.toLowerCase().trim() === s) &&
                                    !['pending', 'admin/ops'].some(s => loc.toLowerCase().includes(s));
                                  return show ? (
                                    <p className="text-xs sm:text-sm text-[#2C6E35] font-bold mb-0.5 break-words flex items-center gap-1.5">
                                      <MapPin size={14} className="shrink-0 text-[#2C6E35]" />
                                      <span>{loc}</span>
                                    </p>
                                  ) : null;
                                })()}
                                {evt.description && <p className="text-xs sm:text-sm text-[#353B36] font-medium break-words">{evt.description}</p>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              }

              if (isDifferentAccount) {
                return (
                  /* Account Mismatch State */
                  <div className="rounded-3xl border border-amber-300/80 bg-white p-6 sm:p-10 shadow-sm text-center relative overflow-hidden">
                    <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto mb-4 shadow-sm">
                      <ShieldAlert size={28} />
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-300 px-3.5 py-1 rounded-full uppercase tracking-wider mb-3">
                      <AlertCircle size={14} /> Order Not From This Account
                    </div>

                    <h3 className="text-xl sm:text-2xl font-medium text-[#171A17] mb-2 tracking-tight">
                      This order does not belong to your account
                    </h3>
                    <p className="text-sm text-[#565C56] max-w-lg mx-auto mb-6 leading-relaxed">
                      You are currently signed in as <span className="font-medium text-[#171A17]">{user?.email || (user as any)?.full_name || (user as any)?.name}</span>. Full milestone timestamps, transit airport hub logs, verified scale weights, and official documentation are only accessible to the account that placed this booking.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 max-w-md mx-auto">
                      <Link
                        href="/dashboard"
                        className="w-full bg-[#2C6E35] hover:bg-[#23582a] text-white px-5 py-3 rounded-xl font-medium text-xs transition-all shadow-xs flex items-center justify-center gap-2 active:scale-[0.98]"
                      >
                        Go to My Shipments <ArrowRight size={15} />
                      </Link>
                      <Link
                        href={`/login?redirect=${redirectUrl}`}
                        className="w-full bg-white hover:bg-gray-50 text-[#171A17] border border-gray-300 px-5 py-3 rounded-xl font-medium text-xs transition-all flex items-center justify-center"
                      >
                        Sign in with Another Account
                      </Link>
                    </div>
                  </div>
                );
              }

              /* Unauthenticated Gated Lock State */
              return (
                <div className="relative rounded-3xl overflow-hidden border border-[#CBD2CB] bg-white p-6 sm:p-10 shadow-sm">
                  {/* Blurred teaser background */}
                  <div className="filter blur-sm select-none pointer-events-none opacity-35" aria-hidden="true">
                    <p className="text-xs font-medium text-[#171A17] uppercase tracking-wider mb-6">Delivery Milestone Timeline</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mb-8">
                      {STEPS.map((st) => (
                        <div key={st.label} className="p-3 rounded-xl border border-gray-200 text-center bg-gray-50">
                          <div className="w-4 h-4 rounded-full bg-emerald-300 mx-auto mb-1.5" />
                          <p className="text-[11px] leading-tight font-normal text-gray-500">{st.label}</p>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-3">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="flex items-start gap-4 p-4 rounded-2xl bg-[#F9FBF9] border border-gray-100">
                          <div className="w-8 h-8 rounded-xl bg-emerald-100" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 bg-gray-300 rounded w-1/4" />
                            <div className="h-3 bg-gray-200 rounded w-1/2" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Lock Overlay Modal Container */}
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 sm:p-8 text-center bg-white/80 backdrop-blur-[2px]">
                    <div className="w-14 h-14 rounded-2xl bg-[#EAF5EB] text-[#2C6E35] border border-emerald-200 flex items-center justify-center mb-4 shadow-sm">
                      <Lock size={26} strokeWidth={2.2} />
                    </div>
                    
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2C6E35] bg-[#EAF5EB] border border-emerald-300/40 px-3.5 py-1 rounded-full uppercase tracking-wider mb-3">
                      <ShieldCheck size={14} /> Full Tracking Requires Sign In
                    </div>

                    <h3 className="text-xl sm:text-2xl font-medium text-[#171A17] mb-2 tracking-tight">
                      Sign in to view complete tracking logs
                    </h3>
                    <p className="text-sm text-[#565C56] max-w-md mb-6 leading-relaxed">
                      Detailed checkpoint timestamps, transit airport hub logs, verified weights, and delivery milestones are restricted to authenticated customer accounts.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-sm">
                      <Link
                        href={`/login?redirect=${redirectUrl}`}
                        className="w-full bg-[#2C6E35] hover:bg-[#23582a] text-white px-6 py-3 rounded-xl font-medium text-sm shadow-md transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
                      >
                        Sign In to View Full Tracking <ArrowRight size={16} />
                      </Link>
                      <Link
                        href={`/register?redirect=${redirectUrl}`}
                        className="w-full bg-white hover:bg-gray-50 text-[#171A17] border border-gray-300 px-6 py-3 rounded-xl font-medium text-sm transition-all flex items-center justify-center"
                      >
                        Create Account
                      </Link>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-[#565C56]">
                      <span className="flex items-center gap-1.5 font-normal text-emerald-800">✓ Detailed Checkpoint Timestamps</span>
                      <span className="flex items-center gap-1.5 font-normal text-emerald-800">✓ Real-time Hub Logs</span>
                      <span className="flex items-center gap-1.5 font-normal text-emerald-800">✓ Digital Weight Receipts</span>
                    </div>
                  </div>
                </div>
              );
            })()}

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
