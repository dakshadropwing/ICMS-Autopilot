'use client';

/**
 * Delivery / Pickup Executive portal.
 *
 * The portal the README describes under "Pickup Executive & Field Operations
 * Portal" but that had no page: /admin gates on ADMIN_PANEL_ROLES, which
 * excludes pickup_executive and driver, so field staff previously had nowhere
 * to land.
 *
 * Mobile-first on purpose — this is used one-handed on a bike stand, not at a
 * desk. Every write goes through endpoints that already accept field roles.
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  LogOut,
  Package,
  RefreshCw,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { fieldApi, FieldSummary, RunSheet, RunSheetJob, RunSheetLeg } from '@/lib/api';
import { fadeUp } from '@/lib/motion';
import RunSheetSection from './components/RunSheetSection';
import PodSheet from './components/PodSheet';
import ExceptionSheet from './components/ExceptionSheet';
import PickupModal from './components/PickupModal';
import HubInwardModal from './components/HubInwardModal';

// Ops and superadmin are included so a supervisor can see exactly what the
// riders see without needing a second account.
const FIELD_ROLES = ['pickup_executive', 'driver', 'operations', 'superadmin', 'admin'];

const TABS: { id: RunSheetLeg; label: string; icon: React.ReactNode }[] = [
  { id: 'pickup', label: 'Pickups', icon: <Package size={18} /> },
  { id: 'handover', label: 'Handover', icon: <Warehouse size={18} /> },
  { id: 'delivery', label: 'Deliveries', icon: <Truck size={18} /> },
];

type Sheet =
  | { kind: 'none' }
  | { kind: 'pickup'; job: RunSheetJob }
  | { kind: 'pod'; job: RunSheetJob }
  | { kind: 'ndr'; job: RunSheetJob }
  | { kind: 'cash'; job: RunSheetJob }
  | { kind: 'hub_inward'; job: RunSheetJob };

function Toast({
  message,
  tone,
  onClose,
}: {
  message: string;
  tone: 'ok' | 'error';
  onClose: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div className="fixed top-3 left-3 right-3 z-[60] flex justify-center pointer-events-none">
      <div
        className={`pointer-events-auto flex items-start gap-2.5 max-w-md w-full px-4 py-3 rounded-2xl shadow-lg border text-xs font-medium ${
          tone === 'ok'
            ? 'bg-brand text-white border-[#245C2C]'
            : 'bg-red-600 text-white border-red-700'
        }`}
      >
        <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" />
        <span className="min-w-0 flex-1 break-words leading-snug">{message}</span>
        <button onClick={onClose} aria-label="Dismiss" className="-my-1 flex h-10 w-10 flex-shrink-0 items-center justify-center opacity-70 hover:opacity-100">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent?: string;
}) {
  return (
    <div className="bg-white/10 rounded-2xl px-3 py-2.5 min-w-0">
      <div className={`text-xl font-medium tracking-tight truncate ${accent ?? 'text-white'}`}>
        {value}
      </div>
      <div className="text-[9px] uppercase tracking-widest font-medium text-gray-400 mt-0.5 truncate">
        {label}
      </div>
    </div>
  );
}

export default function DeliveryPortalPage() {
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();

  const [tab, setTab] = useState<RunSheetLeg>('pickup');
  const [sheet, setSheet] = useState<Sheet>({ kind: 'none' });
  const [runSheet, setRunSheet] = useState<RunSheet | null>(null);
  const [summary, setSummary] = useState<FieldSummary | null>(null);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);

  const refresh = useCallback(async () => {
    setFetching(true);
    try {
      const [sheetData, summaryData] = await Promise.all([
        fieldApi.runSheet(),
        fieldApi.summary(),
      ]);
      setRunSheet(sheetData);
      setSummary(summaryData);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load your run sheet.');
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) {
      router.replace('/login');
      return;
    }
    if (user && !FIELD_ROLES.includes(user.role)) {
      router.replace('/');
      return;
    }
    refresh();
  }, [loading, isLoggedIn, user, router, refresh]);

  if (loading || !isLoggedIn) return null;

  const done = (message: string) => {
    setSheet({ kind: 'none' });
    setToast({ message, tone: 'ok' });
    refresh();
  };

  const changeStatus = async (job: RunSheetJob, status: string, label: string) => {
    setBusyId(job.id);
    try {
      await fieldApi.setStatus(job.id, { status, source: 'Rider App' });
      setToast({ message: `${job.booking_number} — ${label}.`, tone: 'ok' });
      refresh();
    } catch (e) {
      setToast({
        message: e instanceof Error ? e.message : 'Could not update the shipment.',
        tone: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const jobsFor = (leg: RunSheetLeg): RunSheetJob[] => {
    if (!runSheet) return [];
    if (leg === 'pickup') return runSheet.pickups;
    if (leg === 'handover') return runSheet.handovers;
    return runSheet.deliveries;
  };

  const counts: Record<RunSheetLeg, number> = {
    pickup: runSheet?.pickups.length ?? 0,
    handover: runSheet?.handovers.length ?? 0,
    delivery: runSheet?.deliveries.length ?? 0,
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] font-sans pb-24">
      {toast && (
        <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />
      )}

      {/* Header */}
      <header className="bg-[#131720] text-white px-4 pt-5 pb-4 sticky top-0 z-30 shadow-lg">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 bg-[var(--brand-primary)] rounded-lg flex items-center justify-center flex-shrink-0 shadow-[0_4px_12px_rgba(37,99,235,0.4)]">
                <Truck size={18} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <div className="font-medium leading-none truncate">Field Operations</div>
                <div className="text-[10px] text-gray-400 font-normal mt-1 leading-none truncate">
                  {user?.full_name ?? user?.email} · {user?.role?.replace(/_/g, ' ')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                onClick={refresh}
                disabled={fetching}
                className="p-2 text-gray-400 hover:text-white disabled:opacity-50 transition-colors"
                aria-label="Refresh run sheet"
              >
                <RefreshCw size={17} className={fetching ? 'animate-spin' : ''} />
              </button>
              <button
                onClick={logout}
                className="p-2 text-gray-400 hover:text-white transition-colors"
                aria-label="Log out"
              >
                <LogOut size={17} />
              </button>
            </div>
          </div>

          {/* Day counters */}
          <div className="grid grid-cols-3 gap-2 mt-4">
            {/* Labels stay short: three columns at 375px truncate anything longer. */}
            <Metric label="Delivered" value={summary?.delivered_today ?? 0} />
            <Metric
              label="To collect"
              value={`₹${(summary?.cash_to_collect ?? 0).toLocaleString('en-IN')}`}
              accent="text-emerald-300"
            />
            <Metric
              label="Collected"
              value={`₹${(summary?.cash_collected_today ?? 0).toLocaleString('en-IN')}`}
              accent="text-green-400"
            />
          </div>
        </div>
      </header>

      {/* Body */}
      <motion.main
        variants={fadeUp}
        initial="hidden"
        animate="show"
        className="max-w-md mx-auto px-3 pt-4"
      >
        {loadError ? (
          <div className="bg-white rounded-3xl border border-red-200 p-6 text-center">
            <p className="text-sm font-medium text-red-700">{loadError}</p>
            <button
              onClick={refresh}
              className="mt-4 px-5 py-2.5 rounded-xl bg-[var(--ink-deep)] text-white text-xs font-medium hover:bg-black transition-colors"
            >
              Try again
            </button>
          </div>
        ) : fetching && !runSheet ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="bg-white rounded-3xl border border-gray-100 h-44 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <RunSheetSection
            leg={tab}
            jobs={jobsFor(tab)}
            busyId={busyId}
            onStatus={changeStatus}
            onPickup={(job) => setSheet({ kind: 'pickup', job })}
            onPod={(job) => setSheet({ kind: 'pod', job })}
            onNdr={(job) => setSheet({ kind: 'ndr', job })}
            onCash={(job) => setSheet({ kind: 'cash', job })}
            onHubInward={(job) => setSheet({ kind: 'hub_inward', job })}
          />
        )}
      </motion.main>

      {/* Bottom tab bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
        <div className="max-w-md mx-auto grid grid-cols-3">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative flex flex-col items-center gap-1 py-3 transition-colors ${
                  active ? 'text-[var(--brand-dark)]' : 'text-gray-400 hover:text-gray-700'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-10 h-0.5 bg-[var(--brand-primary)] rounded-full" />
                )}
                <div className="relative">
                  {t.icon}
                  {counts[t.id] > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-[var(--brand-primary)] text-white text-[9px] font-medium rounded-full flex items-center justify-center">
                      {counts[t.id]}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-medium">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Sheets */}
      {sheet.kind === 'pickup' && (
        <PickupModal
          job={sheet.job}
          onClose={() => setSheet({ kind: 'none' })}
          onDone={done}
        />
      )}
      {sheet.kind === 'hub_inward' && (
        <HubInwardModal
          job={sheet.job}
          onClose={() => setSheet({ kind: 'none' })}
          onDone={done}
        />
      )}
      {sheet.kind === 'pod' && (
        <PodSheet
          job={sheet.job}
          onClose={() => setSheet({ kind: 'none' })}
          onDone={done}
        />
      )}
      {(sheet.kind === 'ndr' || sheet.kind === 'cash') && (
        <ExceptionSheet
          job={sheet.job}
          mode={sheet.kind}
          onClose={() => setSheet({ kind: 'none' })}
          onDone={done}
        />
      )}
    </div>
  );
}
