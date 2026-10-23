'use client';

/**
 * Scan / Enter AWB — quick-jump straight into a job's pickup or delivery
 * flow by AWB/booking number, instead of scrolling the run sheet to find
 * it. Uses the browser's native BarcodeDetector API where available
 * (Chrome/Edge on Android — the realistic field-worker browser) with a
 * manual text-entry fallback everywhere else, since barcode support isn't
 * universal across browsers.
 */

import { useState } from 'react';
import { Camera, Search, ShieldAlert, X, ZoomIn } from 'lucide-react';
import { RunSheet, RunSheetJob, RunSheetLeg } from '@/lib/api';
import FullScreenPortal from '@/components/FullScreenPortal';
import { useAppTheme } from '@/contexts/AppThemeContext';
import { useCameraScanner } from '@/hooks/useCameraScanner';

interface ScanJumpModalProps {
  runSheet: RunSheet | null;
  onClose: () => void;
  onJump: (leg: RunSheetLeg, job: RunSheetJob) => void;
}

function findJob(runSheet: RunSheet | null, rawCode: string): { leg: RunSheetLeg; job: RunSheetJob } | null {
  const code = rawCode.trim().toUpperCase();
  if (!code || !runSheet) return null;
  const buckets: [RunSheetLeg, RunSheetJob[]][] = [
    ['pickup', runSheet.pickups],
    ['handover', runSheet.handovers],
    ['delivery', runSheet.deliveries],
  ];
  for (const [leg, jobs] of buckets) {
    const exact = jobs.find(
      (j) => j.booking_number.toUpperCase() === code || (j.awb_number && j.awb_number.toUpperCase() === code)
    );
    if (exact) return { leg, job: exact };
  }
  for (const [leg, jobs] of buckets) {
    const partial = jobs.find(
      (j) => j.booking_number.toUpperCase().includes(code) || (j.awb_number && j.awb_number.toUpperCase().includes(code))
    );
    if (partial) return { leg, job: partial };
  }
  return null;
}

export default function ScanJumpModal({ runSheet, onClose, onJump }: ScanJumpModalProps) {
  const appTheme = useAppTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (raw: string) => {
    const hit = findJob(runSheet, raw);
    if (!hit) {
      setError(`No matching job found in your run sheet for "${raw.trim()}".`);
      return;
    }
    camera.stop();
    onJump(hit.leg, hit.job);
  };

  const camera = useCameraScanner(submit);
  const scanning = camera.live;
  // Offer the camera button unless the browser cannot read barcodes at all.
  const scanUnsupported = !camera.canDetect;
  const startScan = () => { setError(null); camera.start(); };
  const stopScan = camera.stop;

  return (
    <FullScreenPortal>
      <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
        <div className="bg-[var(--bg-card)] w-full sm:max-w-md sm:rounded-3xl rounded-t-3xl shadow-2xl border border-gray-100 dark:border-white/10 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--brand-light)] text-[var(--brand-hover)] flex items-center justify-center">
                <ZoomIn size={18} />
              </div>
              <h3 className="text-base font-black text-[var(--text-primary)]">Scan / Enter AWB</h3>
            </div>
            <button
              onClick={() => { stopScan(); onClose(); }}
              className="w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-500 dark:text-slate-400 hover:text-gray-800 flex items-center justify-center transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-5 space-y-4">
            {scanning ? (
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-square">
                <video ref={camera.videoRef} className="w-full h-full object-cover" muted playsInline />
                <div className="absolute inset-6 border-2 border-emerald-400/80 rounded-xl pointer-events-none" />
                <button
                  type="button"
                  onClick={stopScan}
                  className="absolute bottom-3 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-black/70 text-white text-xs font-bold"
                >
                  Stop Camera
                </button>
              </div>
            ) : (
              !scanUnsupported && (
                <button
                  type="button"
                  onClick={startScan}
                  className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl text-sm font-bold text-white bg-[#171A17] hover:bg-black transition-colors"
                >
                  <Camera size={16} />
                  Scan with Camera
                </button>
              )
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => { setCode(e.target.value); setError(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') submit(code); }}
                placeholder="Enter AWB or booking number"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-white/15 text-sm font-bold tracking-wide focus:ring-2 focus:ring-[var(--brand-muted)] focus:border-[var(--brand-muted)] outline-none"
                autoFocus
              />
              <button
                type="button"
                onClick={() => submit(code)}
                disabled={!code.trim()}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-hover)] disabled:opacity-50 transition-colors flex items-center gap-1.5"
              >
                <Search size={14} />
                Find
              </button>
            </div>

            {camera.error && (
              <div className="p-2.5 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start gap-1.5">
                <ShieldAlert size={14} className="mt-0.5 flex-shrink-0" />
                <span>{camera.error}</span>
              </div>
            )}

            {error && (
              <div className="p-2.5 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-start gap-1.5">
                <ShieldAlert size={14} className="mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </FullScreenPortal>
  );
}
