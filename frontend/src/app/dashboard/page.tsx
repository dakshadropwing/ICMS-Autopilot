'use client';

import { useEffect, useState, useCallback, type FormEvent } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { shipmentsApi, ShipmentOut } from '@/lib/api';
import {
  Package, ArrowRight, Search, ChevronRight,
  Phone, HelpCircle, AlertCircle, CheckCircle2,
  Truck, PackageSearch, RefreshCw, Send, MessageSquare,
  X, Clock, Sparkles,
} from 'lucide-react';
import WhatsAppButton from '@/components/WhatsAppButton';
import { fadeUp, staggerItem, fastStagger, VIEW_ONCE } from '@/lib/motion';

// ─── Constants ─────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = [
  'pending', 'booked', 'confirmed', 'assigned',
  'picked_up', 'dispatched', 'in_transit', 'out_for_delivery',
];

const JOURNEY_STEPS = [
  { label: 'Booking confirmed', statuses: ['pending', 'booked'] },
  { label: 'Pickup scheduled',  statuses: ['confirmed', 'assigned'] },
  { label: 'Picked up',         statuses: ['picked_up'] },
  { label: 'On the way',        statuses: ['in_transit', 'dispatched'] },
  { label: 'Out for delivery',  statuses: ['out_for_delivery'] },
  { label: 'Delivered',         statuses: ['delivered'] },
];

const STATUS_HUMAN: Record<string, string> = {
  pending:          'Waiting for pickup',
  booked:           'Booking confirmed',
  confirmed:        'Pickup scheduled',
  assigned:         'Pickup assigned',
  picked_up:        'Package picked up',
  dispatched:       'Heading to the airport',
  in_transit:       'Your package is on the way',
  out_for_delivery: 'Out for delivery — arriving soon',
  delivered:        'Successfully delivered  ✓',
  cancelled:        'Shipment cancelled',
};

const STATUS_PILL: Record<string, string> = {
  pending:          'bg-amber-50   text-amber-700',
  booked:           'bg-blue-50    text-blue-700',
  confirmed:        'bg-blue-50    text-blue-700',
  assigned:         'bg-blue-50    text-blue-700',
  picked_up:        'bg-violet-50  text-violet-700',
  dispatched:       'bg-orange-50  text-orange-700',
  in_transit:       'bg-orange-50  text-orange-700',
  out_for_delivery: 'bg-sky-50     text-sky-700',
  delivered:        'bg-[#EAF5EB]  text-[#2C6E35]',
  cancelled:        'bg-red-50     text-red-700',
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function statusToStepIndex(status: string): number {
  const s = status?.toLowerCase() ?? '';
  for (let i = JOURNEY_STEPS.length - 1; i >= 0; i--) {
    if (JOURNEY_STEPS[i].statuses.includes(s)) return i;
  }
  return 0;
}

function fmtDate(ts: string) {
  try {
    return new Date(ts).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return ''; }
}

// ─── Shipment progress bar ─────────────────────────────────────────────────────

function ShipmentProgress({ status }: { status: string }) {
  if (status === 'cancelled') {
    return (
      <div className="flex items-center gap-2 text-red-500 text-sm font-medium">
        <AlertCircle size={15} /> This shipment was cancelled
      </div>
    );
  }

  const currentIdx = statusToStepIndex(status);

  return (
    <div>
      {/* Progress rail */}
      <div className="flex items-center">
        {JOURNEY_STEPS.map((step, i) => {
          const done    = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex items-center flex-1 last:flex-none">
              {/* Dot */}
              <div
                className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                  done    ? 'bg-[#2C6E35]' :
                  current ? 'bg-[#2C6E35] ring-[3px] ring-[#EAF5EB]' :
                            'bg-gray-100'
                }`}
              >
                {done ? (
                  <CheckCircle2 size={12} className="text-white" strokeWidth={3} />
                ) : current ? (
                  <div className="w-2 h-2 bg-white rounded-full" />
                ) : null}
              </div>
              {/* Connector */}
              {i < JOURNEY_STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 transition-colors ${done ? 'bg-[#2C6E35]' : 'bg-gray-100'}`} />
              )}
            </div>
          );
        })}
      </div>

      {/* Labels — desktop */}
      <div className="hidden sm:flex mt-2">
        {JOURNEY_STEPS.map((step, i) => {
          const done    = i < currentIdx;
          const current = i === currentIdx;
          return (
            <div key={i} className="flex-1 last:flex-none text-center">
              <span className={`text-[10px] leading-tight font-medium ${
                current ? 'text-[#2C6E35] font-semibold' :
                done    ? 'text-gray-400' :
                          'text-gray-300'
              }`}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Current label — mobile only */}
      <p className="sm:hidden text-xs text-[#2C6E35] font-semibold mt-2 text-center">
        {JOURNEY_STEPS[currentIdx]?.label ?? ''}
      </p>
    </div>
  );
}

// ─── Active shipment card ──────────────────────────────────────────────────────

function ActiveShipmentCard({ shipment }: { shipment: ShipmentOut }) {
  const from = shipment.sender_city ?? 'India';
  const to   = shipment.receiver_country;
  const human = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill  = STATUS_PILL[shipment.status]  ?? 'bg-gray-50 text-gray-600';

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] overflow-hidden">
      {/* Top row */}
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-[#EAF5EB] rounded-xl flex items-center justify-center shrink-0">
            <Truck size={17} className="text-[#2C6E35]" strokeWidth={2} />
          </div>
          <div>
            <div className="flex items-center gap-1.5 font-bold text-[#171A17] text-base leading-tight">
              <span>{from}</span>
              <ChevronRight size={13} className="text-gray-300 shrink-0" strokeWidth={3} />
              <span>{to}</span>
            </div>
            <p className="text-xs text-[#9CA39C] font-medium mt-0.5">
              {[shipment.courier_name, `#${shipment.booking_number}`].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <span className={`text-xs font-semibold px-3 py-1 rounded-full shrink-0 ${pill}`}>
          {human}
        </span>
      </div>

      {/* Progress */}
      <div className="px-5 pb-4">
        <ShipmentProgress status={shipment.status} />
      </div>

      {/* ETA badge */}
      {shipment.estimated_days && (
        <div className="px-5 pb-3 flex items-center gap-1.5">
          <Clock size={12} className="text-[#2C6E35]" strokeWidth={2.5} />
          <span className="text-xs text-[#565C56] font-medium">
            Estimated delivery: <strong className="text-[#2C6E35]">{shipment.estimated_days}</strong>
          </span>
        </div>
      )}

      {/* Footer */}
      <div className="border-t border-gray-50 px-5 py-3.5 flex items-center justify-between gap-4">
        <p className="text-xs text-[#9CA39C] font-medium truncate">
          {shipment.awb_number
            ? <>AWB: <span className="font-mono text-[#565C56]">{shipment.awb_number}</span></>
            : <span className="italic">Tracking number not yet assigned</span>}
        </p>
        <Link
          href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
          className="shrink-0 inline-flex items-center gap-1.5 text-sm font-bold text-[#2C6E35] hover:text-[#1A4A22] transition-colors"
        >
          Track shipment <ArrowRight size={13} strokeWidth={2.5} />
        </Link>
      </div>
    </div>
  );
}

// ─── Recent shipment row ────────────────────────────────────────────────────────

function RecentShipmentRow({ shipment }: { shipment: ShipmentOut }) {
  const from  = shipment.sender_city ?? 'India';
  const to    = shipment.receiver_country;
  const human = STATUS_HUMAN[shipment.status] ?? shipment.status.replace(/_/g, ' ');
  const pill  = STATUS_PILL[shipment.status]  ?? 'bg-gray-50 text-gray-600';
  const isCompleted = shipment.status === 'delivered' || shipment.status === 'cancelled';

  // Build "Send again" prefill URL
  const sendAgainParams = new URLSearchParams({
    receiver_country: shipment.receiver_country,
    receiver_name: shipment.receiver_name,
    receiver_city: shipment.receiver_city ?? '',
  });

  return (
    <div className="group flex items-center gap-3 px-4 py-3.5 rounded-2xl hover:bg-white hover:shadow-[var(--shadow-card)] transition-all -mx-1">
      <Link
        href={`/track?q=${encodeURIComponent(shipment.booking_number)}`}
        className="flex items-center gap-3 flex-1 min-w-0"
      >
        <div className="w-8 h-8 bg-[#F9FBF9] rounded-xl flex items-center justify-center shrink-0 border border-gray-100 group-hover:border-[#EAF5EB] transition-colors">
          <Package size={14} className="text-[#2C6E35]" strokeWidth={2} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 text-[#171A17] font-semibold text-sm leading-tight">
            <span className="truncate">{from}</span>
            <ChevronRight size={11} className="text-gray-300 shrink-0" strokeWidth={3} />
            <span className="truncate">{to}</span>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            {shipment.courier_name && (
              <span className="text-xs text-[#9CA39C]">{shipment.courier_name}</span>
            )}
            {shipment.courier_name && <span className="text-gray-200 text-xs">·</span>}
            <span className="text-xs text-[#9CA39C]">{fmtDate(shipment.created_at)}</span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className={`hidden sm:inline text-xs font-medium px-2.5 py-1 rounded-full ${pill}`}>
            {human}
          </span>
        </div>
      </Link>

      {isCompleted ? (
        <Link
          href={`/book?${sendAgainParams.toString()}`}
          className="shrink-0 flex items-center gap-1 text-xs font-bold text-[#2C6E35] border border-[#EAF5EB] bg-[#EAF5EB] hover:bg-[#2C6E35] hover:text-white px-2.5 py-1.5 rounded-xl transition-all"
          title="Send again to same destination"
        >
          <RefreshCw size={11} strokeWidth={2.5} /> Again
        </Link>
      ) : (
        <ArrowRight
          size={14}
          className="shrink-0 text-gray-300 group-hover:text-[#2C6E35] transition-colors"
          strokeWidth={2}
        />
      )}
    </div>
  );
}

// ─── First-time onboarding modal ───────────────────────────────────────────────

function OnboardingModal({ onClose }: { onClose: () => void }) {
  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 sm:p-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-black/30 backdrop-blur-sm"
          onClick={onClose}
        />

        <motion.div
          className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ type: 'spring', damping: 24, stiffness: 300 }}
        >
          {/* Header */}
          <div className="bg-gradient-to-br from-[#2C6E35] to-[#1A4A22] px-6 pt-8 pb-6 text-white">
            <div className="w-12 h-12 bg-white/15 rounded-2xl flex items-center justify-center mb-4">
              <Sparkles size={22} strokeWidth={2} />
            </div>
            <h2 className="text-2xl font-bold leading-tight">Welcome to UniEx!</h2>
            <p className="text-white/80 text-sm mt-1 font-medium">
              International shipping, made simple.
            </p>
          </div>

          {/* Steps */}
          <div className="px-6 py-5 space-y-4">
            {[
              { icon: '📦', title: 'Book a shipment', desc: 'Get an instant quote and arrange pickup in minutes.' },
              { icon: '📍', title: 'Track in real time', desc: 'Follow your package from pickup to delivery.' },
              { icon: '💬', title: 'We\'re here to help', desc: 'WhatsApp or call us — always a real person.' },
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="text-xl shrink-0">{step.icon}</span>
                <div>
                  <p className="text-sm font-bold text-[#171A17]">{step.title}</p>
                  <p className="text-xs text-[#9CA39C] mt-0.5 font-medium">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* CTA */}
          <div className="px-6 pb-6 flex gap-3">
            <Link
              href="/book"
              className="flex-1 flex items-center justify-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white text-sm font-bold py-3 rounded-2xl transition-all"
              onClick={onClose}
            >
              Send your first package <ArrowRight size={14} strokeWidth={2.5} />
            </Link>
            <button
              onClick={onClose}
              className="shrink-0 px-4 py-3 bg-gray-50 hover:bg-gray-100 text-[#565C56] text-sm font-semibold rounded-2xl transition-all"
            >
              Later
            </button>
          </div>

          {/* Close */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center text-white transition-colors"
            aria-label="Close"
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Inline track form ─────────────────────────────────────────────────────────

function TrackForm() {
  const router = useRouter();
  const [val, setVal] = useState('');

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = val.trim();
    if (q) router.push(`/track?q=${encodeURIComponent(q)}`);
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2 mt-4">
      <div className="relative flex-1">
        <Search
          size={15}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
        />
        <input
          type="text"
          value={val}
          onChange={e => setVal(e.target.value)}
          placeholder="Tracking number or AWB"
          aria-label="Enter your tracking number or AWB"
          className="w-full pl-10 pr-3 py-3 border-2 border-gray-100 rounded-xl bg-[#F9FBF9] focus:bg-white text-sm font-medium text-[#171A17] placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] transition-all"
        />
      </div>
      <button
        type="submit"
        disabled={!val.trim()}
        className="shrink-0 px-5 py-3 bg-[#171A17] hover:bg-[#2C6E35] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all"
      >
        Track
      </button>
    </form>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();

  const [shipments,  setShipments]  = useState<ShipmentOut[]>([]);
  const [fetching,   setFetching]   = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  const loadShipments = useCallback(() => {
    setFetching(true);
    setFetchError('');
    shipmentsApi.list()
      .then(data => {
        // Sort: newest first
        const sorted = [...data].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setShipments(sorted);
        // Show onboarding modal if first-time user (no shipments, not dismissed before)
        if (sorted.length === 0 && typeof window !== 'undefined') {
          const dismissed = localStorage.getItem('uniex_onboarding_dismissed');
          if (!dismissed) setShowOnboarding(true);
        }
      })
      .catch((e: Error) => setFetchError(e.message))
      .finally(() => setFetching(false));
  }, []);

  useEffect(() => {
    if (isLoggedIn) loadShipments();
  }, [isLoggedIn, loadShipments]);

  // ── Auth guard ──────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-[3px] border-[#2C6E35] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-[#9CA39C] font-medium">Just a moment…</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) return null;

  // ── Derived data ────────────────────────────────────────────────────────────
  const firstName      = user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0] ?? 'there';
  const activeShipments = shipments.filter(s => ACTIVE_STATUSES.includes(s.status));
  const recentShipments = shipments.slice(0, 5);
  const hasShipments    = shipments.length > 0;

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('uniex_onboarding_dismissed', '1');
    }
  };

  return (
    <div className="min-h-screen">
      {showOnboarding && <OnboardingModal onClose={dismissOnboarding} />}
      <WhatsAppButton />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">

        {/* ══════════════════════════════════════════════════════════════════
            1. WELCOME
        ══════════════════════════════════════════════════════════════════ */}
        <motion.section
          className="mb-10"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <p className="text-sm font-semibold text-[#2C6E35] mb-1">
            {getGreeting()} 👋
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#171A17] tracking-tight leading-tight">
            {firstName !== 'there' ? (
              <>Welcome back, <span className="text-[#2C6E35]">{firstName}</span>.</>
            ) : (
              'Welcome back.'
            )}
          </h1>
          <p className="text-[#565C56] mt-2 text-base font-medium">
            What would you like to do today?
          </p>
        </motion.section>

        {/* ══════════════════════════════════════════════════════════════════
            2. PRIMARY ACTIONS
        ══════════════════════════════════════════════════════════════════ */}
        <motion.section
          className="mb-10"
          variants={fastStagger}
          initial="hidden"
          animate="show"
        >
          <div className="grid sm:grid-cols-2 gap-4 lg:gap-6">

            {/* Send a package */}
            <motion.div variants={staggerItem}>
              <Link
                href="/book"
                className="group flex flex-col h-full bg-[#171A17] hover:bg-[#2C6E35] text-white rounded-3xl p-6 shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5"
              >
                <div className="w-11 h-11 bg-white/10 rounded-2xl flex items-center justify-center mb-4 group-hover:bg-white/15 transition-colors">
                  <Send size={20} strokeWidth={2} />
                </div>
                <p className="font-bold text-xl mb-1 leading-tight">Send a package</p>
                <p className="text-white/70 text-sm font-medium leading-snug">
                  Get a quote and arrange pickup — takes just a few minutes.
                </p>
                <div className="mt-4 flex items-center gap-1.5 text-sm font-bold text-white/80 group-hover:text-white transition-colors">
                  Get started <ArrowRight size={14} strokeWidth={2.5} />
                </div>
              </Link>
            </motion.div>

            {/* Track a shipment */}
            <motion.div variants={staggerItem}>
              <div className="flex flex-col h-full bg-white rounded-3xl border border-gray-100 p-6 shadow-[var(--shadow-card)]">
                <div className="w-11 h-11 bg-[#EAF5EB] rounded-2xl flex items-center justify-center mb-4">
                  <PackageSearch size={20} className="text-[#2C6E35]" strokeWidth={2} />
                </div>
                <p className="font-bold text-xl text-[#171A17] mb-1 leading-tight">Track a shipment</p>
                <p className="text-[#565C56] text-sm font-medium leading-snug">
                  Enter your tracking number to see live updates.
                </p>
                <TrackForm />
              </div>
            </motion.div>
          </div>
        </motion.section>

        {/* ══════════════════════════════════════════════════════════════════
            3 + 4. ACTIVE SHIPMENTS + RECENT — side by side on large screens
        ══════════════════════════════════════════════════════════════════ */}
        <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-8 lg:items-start">
        <div>{/* left column */}
        {fetching ? (
          <motion.section
            className="mb-10"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            <div className="h-5 w-44 bg-gray-100 rounded-lg animate-pulse mb-4" />
            <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] p-5 space-y-4 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-gray-100 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-40 bg-gray-100 rounded-lg" />
                  <div className="h-3 w-28 bg-gray-100 rounded-lg" />
                </div>
                <div className="h-6 w-24 bg-gray-100 rounded-full" />
              </div>
              <div className="flex items-center gap-1">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="flex items-center flex-1 last:flex-none">
                    <div className="w-5 h-5 bg-gray-100 rounded-full shrink-0" />
                    {i < 5 && <div className="flex-1 h-0.5 bg-gray-100" />}
                  </div>
                ))}
              </div>
            </div>
          </motion.section>
        ) : fetchError ? (
          <motion.section
            className="mb-10"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            <div className="bg-white rounded-3xl border border-red-100 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="w-10 h-10 bg-red-50 rounded-2xl flex items-center justify-center shrink-0">
                <AlertCircle size={18} className="text-red-500" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-[#171A17] text-sm">
                  We couldn&apos;t load your shipments right now.
                </p>
                <p className="text-xs text-[#9CA39C] mt-0.5">
                  Check your connection and try again.
                </p>
              </div>
              <button
                onClick={loadShipments}
                className="shrink-0 flex items-center gap-1.5 text-sm font-bold text-[#2C6E35] hover:text-[#1A4A22] transition-colors"
              >
                <RefreshCw size={14} strokeWidth={2.5} /> Try again
              </button>
            </div>
          </motion.section>
        ) : activeShipments.length > 0 ? (
          <motion.section
            className="mb-10"
            variants={fadeUp}
            initial="hidden"
            animate="show"
          >
            <h2 className="text-xs font-bold text-[#9CA39C] uppercase tracking-widest mb-4">
              {activeShipments.length === 1 ? 'Active shipment' : `Active shipments (${activeShipments.length})`}
            </h2>
            <div className="space-y-4">
              {activeShipments.map(s => (
                <ActiveShipmentCard key={s.id} shipment={s} />
              ))}
            </div>
          </motion.section>
        ) : null}

        </div>{/* end left column */}
        <div>{/* right column */}
        {/* ══════════════════════════════════════════════════════════════════
            4. RECENT SHIPMENTS
        ══════════════════════════════════════════════════════════════════ */}
        {!fetching && !fetchError && (
          <motion.section
            className="mb-10"
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={VIEW_ONCE}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-bold text-[#9CA39C] uppercase tracking-widest">
                Recent shipments
              </h2>
              {hasShipments && (
                <Link
                  href="/dashboard/shipments"
                  className="text-xs font-bold text-[#2C6E35] hover:text-[#1A4A22] transition-colors flex items-center gap-1"
                >
                  View all <ArrowRight size={11} strokeWidth={2.5} />
                </Link>
              )}
            </div>

            {hasShipments ? (
              <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] px-3 py-2">
                <div className="divide-y divide-gray-50">
                  {recentShipments.map(s => (
                    <RecentShipmentRow key={s.id} shipment={s} />
                  ))}
                </div>
              </div>
            ) : (
              /* ── Empty state ──────────────────────────────────────────── */
              <div className="bg-white rounded-3xl border border-gray-100 shadow-[var(--shadow-card)] p-10 flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-[#EAF5EB] rounded-3xl flex items-center justify-center mb-5">
                  <Package size={28} className="text-[#2C6E35]" strokeWidth={1.5} />
                </div>
                <p className="font-bold text-[#171A17] text-lg mb-1">
                  No shipments yet
                </p>
                <p className="text-[#9CA39C] text-sm font-medium max-w-xs leading-relaxed mb-6">
                  Ready to send your first package? It takes just a few minutes to get a quote and book a pickup.
                </p>
                <Link
                  href="/book"
                  className="inline-flex items-center gap-2 bg-[#2C6E35] hover:bg-[#1A4A22] text-white text-sm font-bold px-6 py-3 rounded-2xl transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5"
                >
                  Send your first package <ArrowRight size={14} strokeWidth={2.5} />
                </Link>
              </div>
            )}
          </motion.section>
        )}

        </div>{/* end right column */}
        </div>{/* end lg:grid */}

        {/* ══════════════════════════════════════════════════════════════════
            5. HELP & SUPPORT
        ══════════════════════════════════════════════════════════════════ */}
        <motion.section
          variants={fadeUp}
          initial="hidden"
          whileInView="show"
          viewport={VIEW_ONCE}
        >
          <h2 className="text-xs font-bold text-[#9CA39C] uppercase tracking-widest mb-4">
            Need help?
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <a
              href="https://wa.me/919600879666?text=Hi%20UniEx!%20I%20need%20help%20with%20a%20shipment."
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Chat on WhatsApp"
            >
              <div className="w-10 h-10 bg-[#E9FEF0] rounded-xl flex items-center justify-center group-hover:bg-[#25D366] transition-colors">
                <MessageSquare size={18} className="text-[#25D366] group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-bold text-[#171A17]">WhatsApp</span>
            </a>

            <a
              href="tel:+919600879666"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Call us"
            >
              <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center group-hover:bg-blue-500 transition-colors">
                <Phone size={18} className="text-blue-500 group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-bold text-[#171A17]">Call us</span>
            </a>

            <Link
              href="/faq"
              className="group flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-100 p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:-translate-y-0.5 transition-all text-center"
              aria-label="Help centre"
            >
              <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center group-hover:bg-amber-400 transition-colors">
                <HelpCircle size={18} className="text-amber-500 group-hover:text-white transition-colors" strokeWidth={2} />
              </div>
              <span className="text-xs font-bold text-[#171A17]">Help centre</span>
            </Link>
          </div>

          {/* Footer line */}
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#9CA39C] font-medium">
            <Link href="/contact" className="hover:text-[#2C6E35] transition-colors">
              Contact support
            </Link>
            <span className="text-gray-200">·</span>
            <Link href="/track" className="hover:text-[#2C6E35] transition-colors">
              Track a shipment
            </Link>
            <span className="text-gray-200">·</span>
            <Link href="/profile" className="hover:text-[#2C6E35] transition-colors">
              My profile
            </Link>
            <span className="hidden sm:inline text-gray-200">·</span>
            <span className="hidden sm:inline text-[#9CA39C]">
              Signed in as <span className="font-semibold text-[#565C56]">{user?.email}</span>
            </span>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
