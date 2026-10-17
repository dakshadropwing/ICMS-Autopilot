'use client';

/**
 * Field Operations run sheet — lives in the same admin panel shell as every
 * other role (sidebar, header, RBAC-filtered nav), scoped down to just this
 * page for pickup_executive/driver via @/lib/navAccess and
 * (portal)/layout.tsx's ADMIN_PANEL_ROLES. Previously this was its own
 * top-level route with a separate full-screen mobile header and bottom tab
 * bar; moved into (portal) so field staff and office staff share one
 * consistent layout instead of two different ones.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Package,
  RefreshCw,
  ScanLine,
  Truck,
  Warehouse,
  X,
  AlertTriangle,
} from 'lucide-react';
import { fieldApi, FieldSummary, RunSheet, RunSheetJob, RunSheetLeg } from '@/lib/api';
import PageIntro from '../components/PageIntro';
import FullScreenPortal from '@/components/FullScreenPortal';
import { useAppTheme } from '@/contexts/AppThemeContext';
import RunSheetSection from './components/RunSheetSection';
import PodSheet from './components/PodSheet';
import ExceptionSheet from './components/ExceptionSheet';
import PickupModal from './components/PickupModal';
import HubInwardModal from './components/HubInwardModal';
import ScanJumpModal from './components/ScanJumpModal';
import ShiftToggle from './components/ShiftToggle';
import NdrQueueSection from './components/NdrQueueSection';

export type DeliveryTabId = RunSheetLeg | 'ndr';

const TABS: { id: DeliveryTabId; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'pickup', label: 'Pickups', icon: Package },
  { id: 'handover', label: 'Handover', icon: Warehouse },
  { id: 'delivery', label: 'Deliveries', icon: Truck },
  { id: 'ndr', label: 'NDR Exceptions', icon: AlertTriangle },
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
  const appTheme = useAppTheme();
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <FullScreenPortal>
      <div data-app-theme={appTheme} className="fixed top-3 left-3 right-3 z-[60] flex justify-center pointer-events-none">
        <div
          className={`pointer-events-auto flex items-start gap-2.5 max-w-md w-full px-4 py-3 rounded-2xl shadow-lg border text-xs font-bold ${
            tone === 'ok'
              ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-hover)]'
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
    </FullScreenPortal>
  );
}

function Metric({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="crm-smooth premium-bezel p-4 min-w-0">
      <div className={`text-xl font-extrabold tracking-tight truncate ${accent ?? 'text-[var(--text-primary)]'}`}>
        {value}
      </div>
      <div className="text-[10px] uppercase tracking-widest font-bold text-[var(--text-muted)] mt-1 truncate">
        {label}
      </div>
    </div>
  );
}

export default function DeliveryPage() {
  const [tab, setTab] = useState<DeliveryTabId>('pickup');
  const [sheet, setSheet] = useState<Sheet>({ kind: 'none' });
  const [runSheet, setRunSheet] = useState<RunSheet | null>(null);
  const [summary, setSummary] = useState<FieldSummary | null>(null);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);
  const [scanOpen, setScanOpen] = useState(false);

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
    refresh();
  }, [refresh]);

  const done = (message: string) => {
    setSheet({ kind: 'none' });
    setToast({ message, tone: 'ok' });
    refresh();
  };

  const changeStatus = async (job: RunSheetJob, status: string, label: string) => {
    setBusyId(job.id);
    try {
      await fieldApi.setStatus(job.id, { status, source: 'Admin Panel' });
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

  const jobsFor = (leg: DeliveryTabId): RunSheetJob[] => {
    if (!runSheet || leg === 'ndr') return [];
    if (leg === 'pickup') return runSheet.pickups;
    if (leg === 'handover') return runSheet.handovers;
    return runSheet.deliveries;
  };

  const counts: Record<DeliveryTabId, number> = {
    pickup: runSheet?.pickups.length ?? 0,
    handover: runSheet?.handovers.length ?? 0,
    delivery: runSheet?.deliveries.length ?? 0,
    ndr: 0,
  };

  const jumpToJob = (leg: RunSheetLeg, job: RunSheetJob) => {
    setScanOpen(false);
    setTab(leg);
    if (leg === 'pickup') setSheet({ kind: 'pickup', job });
    else if (leg === 'handover') setSheet({ kind: 'hub_inward', job });
    else setSheet({ kind: 'pod', job });
  };

  return (
    <div className="flex flex-col gap-6">
      {toast && (
        <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />
      )}

      <PageIntro
        icon={Truck}
        title="Field Operations"
        description="Your run sheet — pickups, hub handover, and deliveries assigned to you."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <ShiftToggle />
            <button
              onClick={() => setScanOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--brand-muted)] bg-[var(--brand-light)] text-[var(--brand-hover)] hover:bg-[var(--brand-muted)] transition-colors"
            >
              <ScanLine size={14} /> Scan / Enter AWB
            </button>
            <button onClick={refresh} disabled={fetching} className="btn-outline">
              <RefreshCw size={14} className={fetching ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-3 gap-3 mb-4">
        <Metric label="Delivered Today" value={summary?.delivered_today ?? 0} />
        <Metric
          label="Cash to Collect"
          value={`₹${(summary?.cash_to_collect ?? 0).toLocaleString('en-IN')}`}
          accent="text-amber-600"
        />
        <Metric
          label="Cash Collected"
          value={`₹${(summary?.cash_collected_today ?? 0).toLocaleString('en-IN')}`}
          accent="text-emerald-600"
        />
      </div>

      <div className="premium-bezel overflow-hidden">
        <div className="flex items-center border-b border-slate-100 dark:border-white/10 bg-[var(--bg-surface)]/60 px-4 overflow-x-auto">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-2 px-4 py-3.5 text-sm font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                  active ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] bg-[var(--bg-card)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon size={16} />
                <span>{t.label}</span>
                {counts[t.id] > 0 && (
                  <span className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold ${
                    active ? 'bg-[var(--brand-primary)] text-white' : 'bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)]'
                  }`}>
                    {counts[t.id]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="p-4">
          {tab === 'ndr' ? (
            <NdrQueueSection onNotify={(message, tone) => setToast({ message, tone })} />
          ) : loadError ? (
            <div className="p-6 text-center">
              <p className="text-sm font-bold text-red-700">{loadError}</p>
              <button onClick={refresh} className="btn-primary mt-4">
                Try again
              </button>
            </div>
          ) : fetching && !runSheet ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="bg-[var(--bg-surface)] rounded-2xl border border-slate-100 dark:border-white/10 h-36 animate-pulse" />
              ))}
            </div>
          ) : (
            <RunSheetSection
              leg={tab as RunSheetLeg}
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
        </div>
      </div>

      {scanOpen && (
        <ScanJumpModal runSheet={runSheet} onClose={() => setScanOpen(false)} onJump={jumpToJob} />
      )}

      {/* Sheets */}
      {sheet.kind === 'pickup' && (
        <PickupModal job={sheet.job} onClose={() => setSheet({ kind: 'none' })} onDone={done} />
      )}
      {sheet.kind === 'hub_inward' && (
        <HubInwardModal job={sheet.job} onClose={() => setSheet({ kind: 'none' })} onDone={done} />
      )}
      {sheet.kind === 'pod' && (
        <PodSheet job={sheet.job} onClose={() => setSheet({ kind: 'none' })} onDone={done} />
      )}
      {(sheet.kind === 'ndr' || sheet.kind === 'cash') && (
        <ExceptionSheet job={sheet.job} mode={sheet.kind} onClose={() => setSheet({ kind: 'none' })} onDone={done} />
      )}
    </div>
  );
}
