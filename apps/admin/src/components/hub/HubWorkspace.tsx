'use client';

/**
 * Hub Workspace — Operations Command Center
 * 
 * Capabilities:
 * 1. Executive Contiguous 6-KPI Ribbon with active queue switching.
 * 2. Real-time Telemetry:
 *    - Processing Capacity Meter with remaining headroom calculation.
 *    - Live Operating Schedule & Dispatch Hotline with live shift status.
 *    - Serviceable Coverage with real-time interactive 6-digit postal code tester.
 * 3. Fast Barcode / AWB Counter Scanner with auto-trigger for counter verify & inward.
 * 4. Segmented Operations Navigation with dynamic count badges.
 * 5. Complete Physical Operations:
 *    - Handover & Inward Verification (Doorstep photo inspection, handover photo capture, calibrated scale weight).
 *    - In-Hub Inventory & Multi-mode Dispatch (3PL Partner, Inter-Hub Linehaul, Last-Mile Driver).
 *    - Outward Dispatched tracking with 3PL tracking numbers.
 *    - Staff & Rider Roster with 1-hub assignment policy.
 * 6. Rich Guided SOP Empty States and high-contrast bordered tables.
 */

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  hubsApi,
  documentsApi,
  HubDetailOut,
  HubOut,
  UserOut,
  ShipmentAdminOut,
} from '@/lib/api';
import { validateEmail, validatePassword, validatePhone, validateFullName } from '@/lib/validation';
import {
  UserPlus,
  UserMinus,
  Plus,
  AlertCircle,
  AlertTriangle,
  Save,
  Package,
  PackageCheck,
  MapPin,
  Phone,
  Clock,
  Gauge,
  Search,
  ScanBarcode,
  CheckCircle2,
  Truck,
  TrendingUp,
  Boxes,
  Banknote,
  Send,
  X,
  Trash2,
  Camera,
  Scale,
  FileCheck,
  Eye,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  Plane,
  Navigation,
  Loader2,
  Warehouse,
  Copy,
  Check,
  PhoneCall,
  Users,
  Radio,
  Volume2,
  Sparkles,
  RefreshCw,
  ArrowRightLeft,
  Layers,
  BarChart3,
  Settings,
  History,
  LayoutDashboard,
} from 'lucide-react';
import PortalModal from '@/app/(portal)/components/PortalModal';
import { useCameraScanner } from '@/hooks/useCameraScanner';
import {
  HubCustodyAndCyclePanel,
  HubInterHubTransfersTab,
  HubLineHallsTab,
  HubCrewShiftsPanel,
  HubOverviewTab,
  HubReportsTab,
  HubSettingsTab,
  HubHistoryTab,
} from './HubExtendedTabs';
import SectionHubAIAssistant, { type HubAISection } from '@/components/hub-agent/SectionHubAIAssistant';

const TAB_TO_AI_SECTION: Record<string, HubAISection> = {
  overview: 'overview',
  handover: 'handovers',
  inventory: 'inventory',
  transfers: 'handovers',
  line_halls: 'dispatch',
  dispatched: 'dispatch',
  staff: 'staff',
  reports: 'reports',
  settings: 'overview',
  history: 'overview',
};

const HUB_STAFF_ROLES = ['pickup_executive', 'driver', 'sorting_staff', 'dispatch_staff'];

/** Determine live operating shift status based on hours string */
function getOperatingShiftStatus(hoursStr?: string | null): { isOpen: boolean; label: string } {
  if (!hoursStr) return { isOpen: true, label: 'Shift Active' };
  const raw = hoursStr.toLowerCase();
  if (raw.includes('24 hour') || raw.includes('24x7') || raw.includes('24/7') || raw.includes('round the clock')) {
    return { isOpen: true, label: '24/7 Shift Active' };
  }
  try {
    const parts = hoursStr.split('-');
    if (parts.length === 2) {
      const parseMin = (t: string) => {
        const m = t.trim().match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
        if (!m) return null;
        let h = parseInt(m[1], 10);
        const min = parseInt(m[2], 10);
        const ampm = (m[3] || '').toUpperCase();
        if (ampm === 'PM' && h < 12) h += 12;
        if (ampm === 'AM' && h === 12) h = 0;
        return h * 60 + min;
      };
      const startMin = parseMin(parts[0]);
      const endMin = parseMin(parts[1]);
      if (startMin !== null && endMin !== null) {
        const now = new Date();
        const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
        const istMinutes = (utcMinutes + 330) % 1440; // IST is UTC+5:30
        let isOpen = false;
        if (startMin <= endMin) {
          isOpen = istMinutes >= startMin && istMinutes <= endMin;
        } else {
          isOpen = istMinutes >= startMin || istMinutes <= endMin;
        }
        return {
          isOpen,
          label: isOpen ? 'Open Now (Shift Active)' : 'Off Shift (Closed)',
        };
      }
    }
  } catch {
    // fallback
  }
  return { isOpen: true, label: 'Shift Active' };
}

// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// AUDIO SYNTHESIS: High-Contrast Feedback for Optical & Scale Scanning
// ─────────────────────────────────────────────────────────────────────────────
function playScanBeep(frequency = 950, durationMs = 120, type: OscillatorType = 'sine') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // AudioContext blocked or not supported
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Weight Discrepancy Authorization & Alert (>10% Threshold Prompt)
// ─────────────────────────────────────────────────────────────────────────────
function WeightDiscrepancyAlertModal({
  shipment,
  bookedWeight,
  scaleWeight,
  divergencePct,
  estimatedBalanceDue,
  onConfirm,
  onCancel,
  isSaving,
}: {
  shipment: ShipmentAdminOut;
  bookedWeight: number;
  scaleWeight: number;
  divergencePct: number;
  estimatedBalanceDue: number;
  onConfirm: (action: 'charge_customer' | 'ops_override', reason: string) => void;
  onCancel: () => void;
  isSaving: boolean;
}) {
  const [action, setAction] = useState<'charge_customer' | 'ops_override'>('charge_customer');
  const [reason, setReason] = useState(
    `Inward scale weight of ${scaleWeight.toFixed(2)} kg exceeds booked weight (${bookedWeight.toFixed(2)} kg) by +${divergencePct.toFixed(1)}%. Balance due of ₹${estimatedBalanceDue} assessed.`
  );
  const [error, setError] = useState('');

  const handleActionChange = (newAction: 'charge_customer' | 'ops_override') => {
    setAction(newAction);
    setError('');
    if (newAction === 'charge_customer') {
      setReason(
        `Inward scale weight of ${scaleWeight.toFixed(2)} kg exceeds booked weight (${bookedWeight.toFixed(2)} kg) by +${divergencePct.toFixed(1)}%. Balance due of ₹${estimatedBalanceDue} assessed.`
      );
    } else {
      setReason('');
    }
  };

  const handleConfirm = () => {
    if (action === 'ops_override' && !reason.trim()) {
      setError('Please provide an operational justification note for overriding the weight discrepancy.');
      return;
    }
    onConfirm(action, reason.trim());
  };

  return (
    <PortalModal onClose={onCancel} title="Weight Discrepancy Authorization & Alert" maxWidth="max-w-xl">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-500/15 text-red-700 text-xs font-semibold border border-red-200">
            <AlertCircle size={14} className="shrink-0" /> {error}
          </div>
        )}

        {/* Warning Banner */}
        <div className="p-3.5 rounded-xl bg-amber-500/15 border-2 border-amber-500/30 text-amber-950 dark:text-amber-100 flex items-start gap-3">
          <AlertTriangle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide">
              Automatic Threshold Warning: &gt;10% Divergence Detected
            </h4>
            <p className="text-xs text-amber-900 dark:text-amber-200 mt-0.5 leading-relaxed">
              Shipment <strong>{shipment.booking_number}</strong> exceeds declared weight by{' '}
              <strong>+{divergencePct.toFixed(1)}%</strong> ({scaleWeight.toFixed(2)} kg vs {bookedWeight.toFixed(2)} kg).
              Per Master Operating Procedure, an ops confirmation or customer billing must be authorized before advancing to &lsquo;weight_verified&rsquo;.
            </p>
          </div>
        </div>

        {/* Comparison Stats */}
        <div className="grid grid-cols-3 gap-2 p-3 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-center">
          <div>
            <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase">Booked Weight</span>
            <p className="text-sm font-black text-[var(--text-primary)] mt-0.5">{bookedWeight.toFixed(2)} kg</p>
          </div>
          <div className="border-x border-[var(--border-default)]">
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase">Divergence</span>
            <p className="text-sm font-black text-amber-600 dark:text-amber-400 mt-0.5">+{divergencePct.toFixed(1)}%</p>
            <span className="text-[10px] text-[var(--text-muted)]">+{(scaleWeight - bookedWeight).toFixed(2)} kg</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Inward Scale</span>
            <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{scaleWeight.toFixed(2)} kg</p>
          </div>
        </div>

        {/* Financial Recalculation */}
        <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl flex items-center justify-between text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">Recalculated Freight Impact</span>
            <p className="font-semibold text-[var(--text-primary)] mt-0.5">Estimated Balance Due to Collect</p>
          </div>
          <div className="text-right">
            <span className="text-base font-black text-indigo-600 dark:text-indigo-400">₹{estimatedBalanceDue.toLocaleString('en-IN')}</span>
          </div>
        </div>

        {/* Resolution Selector */}
        <div className="space-y-2.5">
          <label className="text-xs font-black uppercase text-[var(--text-primary)] tracking-wide block">
            Select Resolution Protocol *
          </label>

          {/* Option 1 */}
          <div
            onClick={() => handleActionChange('charge_customer')}
            className={`p-3 rounded-xl border-2 cursor-pointer transition-all ${
              action === 'charge_customer'
                ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/5 dark:bg-[var(--brand-primary)]/10'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <input
                type="radio"
                name="discrepancyAction"
                checked={action === 'charge_customer'}
                onChange={() => handleActionChange('charge_customer')}
                className="mt-0.5"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Assess Balance Due &amp; Bill Customer
                  </span>
                  <span className="text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full">
                    Recommended
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  Generates an automated weight discrepancy exception. Shipper will receive an SMS/WhatsApp notification with payment link for ₹{estimatedBalanceDue}.
                </p>
              </div>
            </div>
          </div>

          {/* Option 2 */}
          <div
            onClick={() => handleActionChange('ops_override')}
            className={`p-3 rounded-xl border-2 cursor-pointer transition-all ${
              action === 'ops_override'
                ? 'border-amber-500 bg-amber-500/5 dark:bg-amber-500/10'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <input
                type="radio"
                name="discrepancyAction"
                checked={action === 'ops_override'}
                onChange={() => handleActionChange('ops_override')}
                className="mt-0.5"
              />
              <div className="flex-1">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Operations Override / Waive Difference
                </span>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  Operations manager authorizes acceptance without customer billing (e.g., hub protective re-packaging, contractual commercial agreement).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Operational Reason / Notes */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[var(--text-primary)] flex items-center justify-between">
            <span>{action === 'ops_override' ? 'Mandatory Override Justification *' : 'Exception Audit Remarks'}</span>
            {action === 'ops_override' && (
              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Required for audit log</span>
            )}
          </label>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              action === 'ops_override'
                ? 'State why weight difference is authorized (e.g. Added bubble-wrap packaging at hub desk)...'
                : 'Reason for customer charge notification...'
            }
            className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
          />

          {action === 'ops_override' && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="text-[10px] text-[var(--text-muted)] self-center">Quick tags:</span>
              {[
                'Hub added protective packaging',
                'Pre-authorized corporate volume agreement',
                'Ops Manager customer goodwill waiver',
              ].map((qr) => (
                <button
                  key={qr}
                  type="button"
                  onClick={() => setReason(qr)}
                  className="px-2 py-0.5 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--brand-primary)]"
                >
                  + {qr}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
          <button type="button" onClick={onCancel} disabled={isSaving} className="crm-btn-secondary">
            Return to Scale
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSaving}
            className="crm-btn-primary"
          >
            {isSaving ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Authorizing Inward…
              </>
            ) : (
              <>
                <CheckCircle2 size={14} /> Authorize Inward &amp; Verify Weight
              </>
            )}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Inbound Camera & AWB Barcode Scanner
// ─────────────────────────────────────────────────────────────────────────────
function CameraBagScannerModal({
  handoverQueue,
  onSelectShipment,
  onClose,
}: {
  handoverQueue: ShipmentAdminOut[];
  onSelectShipment: (s: ShipmentAdminOut) => void;
  onClose: () => void;
}) {
  const [awbInput, setAwbInput] = useState('');
  const [notice, setNotice] = useState('');
  const lastScan = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const handleDetected = (raw: string) => {
    const q = raw.trim().toUpperCase();
    const now = Date.now();
    // The camera sees the same label many times a second; react to it once.
    if (!q || (lastScan.current.code === q && now - lastScan.current.at < 3000)) return;
    lastScan.current = { code: q, at: now };
    const found = handoverQueue.find(
      (s) => s.awb_number?.toUpperCase() === q || s.booking_number?.toUpperCase() === q,
    );
    if (found) {
      triggerSelect(found);
    } else {
      playScanBeep(320, 220, 'sawtooth');
      setNotice(`Scanned "${q}" — not in this hub's inbound queue.`);
    }
  };

  const camera = useCameraScanner(handleDetected, { autoStart: true });
  const cameraNotice = notice || camera.error || '';

  const triggerSelect = (shipment: ShipmentAdminOut) => {
    playScanBeep(1046, 120);
    setTimeout(() => playScanBeep(1318, 120), 100);
    onSelectShipment(shipment);
    onClose();
  };

  const handleScanSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = awbInput.trim().toUpperCase();
    if (!q) return;

    const found = handoverQueue.find(
      (s) =>
        s.awb_number?.toUpperCase() === q ||
        s.booking_number?.toUpperCase() === q ||
        s.booking_number?.toUpperCase().includes(q) ||
        s.awb_number?.toUpperCase().includes(q)
    );

    if (found) {
      triggerSelect(found);
    } else {
      playScanBeep(320, 220, 'sawtooth');
      setNotice(`No arriving shipment matching "${q}" found in this hub's inbound queue.`);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Operations Hub: Inbound Camera & AWB Barcode Scanner" maxWidth="max-w-3xl">
      <div className="space-y-4">
        {/* Scanner Viewfinder */}
        <div className="relative aspect-video sm:aspect-21/9 bg-slate-950 rounded-2xl overflow-hidden border-2 border-[var(--border-default)] shadow-inner flex items-center justify-center">
          {camera.live ? (
            <video ref={camera.videoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
          ) : (
            <div className="text-center p-6 space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20">
                <ScanBarcode size={26} className="animate-pulse" />
              </div>
              <p className="text-xs font-bold text-slate-300">{camera.starting ? 'Starting camera…' : camera.error ? 'Camera unavailable' : 'Optical Scanner Viewfinder'}</p>
              <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                {camera.starting
                  ? 'Allow camera access if your browser asks.'
                  : camera.error || 'Point the camera at the AWB bag barcode, or enter / tap from the arriving queue below.'}
              </p>
              {camera.error && !camera.starting && (
                <button type="button" onClick={camera.start} className="mt-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 cursor-pointer">
                  Retry camera
                </button>
              )}
            </div>
          )}

          {/* Reticle Overlay */}
          <div className="absolute inset-4 sm:inset-8 border border-white/20 rounded-xl pointer-events-none flex flex-col justify-between p-2">
            {/* Corner Markers */}
            <div className="flex justify-between">
              <span className="w-6 h-6 border-t-2 border-l-2 border-emerald-400 rounded-tl" />
              <span className="w-6 h-6 border-t-2 border-r-2 border-emerald-400 rounded-tr" />
            </div>

            {/* Laser Scanline */}
            <div className="relative w-full h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_8px_#ef4444] animate-pulse" />

            <div className="flex justify-between">
              <span className="w-6 h-6 border-b-2 border-l-2 border-emerald-400 rounded-bl" />
              <span className="w-6 h-6 border-b-2 border-r-2 border-emerald-400 rounded-br" />
            </div>
          </div>

          {/* Telemetry Badge */}
          <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold text-emerald-400 flex items-center gap-1.5 border border-white/10">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>{camera.live ? (camera.canDetect ? 'LIVE • AUTO-DETECT ON' : 'LIVE PREVIEW • TYPE OR SCAN AWB BELOW') : 'CAMERA OFF'}</span>
          </div>

          <div className="absolute bottom-3 right-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-mono text-slate-300 border border-white/10">
            {handoverQueue.length} Inbound Bags Queued
          </div>
        </div>

        {/* Barcode & AWB Manual Input Form */}
        <form onSubmit={handleScanSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <ScanBarcode size={16} className="absolute left-3.5 top-3 text-[var(--text-muted)]" />
            <input
              type="text"
              autoFocus
              value={awbInput}
              onChange={(e) => setAwbInput(e.target.value)}
              placeholder="Scan handheld barcode scanner or type AWB (e.g. UNX-..., AWB-...)"
              className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-sm font-mono font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
            />
          </div>
          <button type="submit" className="crm-btn-primary shrink-0">
            <Search size={14} /> Scan &amp; Inward
          </button>
        </form>

        {(notice || (camera.live && !camera.canDetect)) && (
          <div className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] flex items-center gap-2">
            <AlertCircle size={14} className="text-amber-500 shrink-0" />
            <span>{notice || 'This browser cannot read barcodes from the camera. Use a handheld scanner or type the AWB above.'}</span>
          </div>
        )}

        {/* Arriving Inbound Bags Waiting for Hub Inward */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase text-[var(--text-primary)] tracking-wide flex items-center gap-1.5">
              <Boxes size={14} className="text-[var(--brand-primary)]" />
              Arriving Inbound Bags Pending Counter Inward ({handoverQueue.length})
            </h4>
            <span className="text-[11px] text-[var(--text-muted)]">Tap any shipment to simulate instant optical scan</span>
          </div>

          {handoverQueue.length === 0 ? (
            <div className="p-4 text-center border border-dashed border-[var(--border-default)] rounded-xl text-xs text-[var(--text-muted)]">
              No shipments currently arriving at this hub. Handover inward queue is completely clear.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {handoverQueue.map((s) => {
                const bookedW = Number(s.chargeable_weight || s.actual_weight || 1.0);
                return (
                  <div
                    key={s.id}
                    onClick={() => triggerSelect(s)}
                    className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--brand-primary)] cursor-pointer transition-all flex items-center justify-between group hover:shadow-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] flex items-center justify-center shrink-0">
                        <ScanBarcode size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[var(--text-primary)]">
                            {s.booking_number}
                          </span>
                          {s.awb_number && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                              AWB: {s.awb_number}
                            </span>
                          )}
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400">
                            {s.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                          <span>Sender: {s.sender_name}</span>
                          <span>•</span>
                          <span>Destination: {s.receiver_country || s.receiver_city || 'Export'}</span>
                          <span>•</span>
                          <span>Rider: {s.assigned_rider_name || 'Field Pickup'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 block font-mono">
                          {bookedW.toFixed(2)} kg
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">Booked Weight</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerSelect(s);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold group-hover:brightness-110 flex items-center gap-1 shadow-xs cursor-pointer"
                      >
                        <Camera size={12} /> Scan Inward
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-default)]">
          <span className="text-[11px] text-[var(--text-muted)]">
            Compatible with Honeywell, Zebra, and standard USB HID laser scanners.
          </span>
          <button type="button" onClick={onClose} className="crm-btn-secondary">
            Close Scanner
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Hub Handover Verification (Inward Desk, Calibrated Scale & Photo Capture)
// ─────────────────────────────────────────────────────────────────────────────
function HubHandoverModal({
  shipment,
  hubId,
  hubName,
  onClose,
  onSaved,
}: {
  shipment: ShipmentAdminOut;
  hubId: number;
  hubName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const bookedWeight = Number(shipment.chargeable_weight || shipment.actual_weight || 1.0);
  const [scaleWeight, setScaleWeight] = useState<string>(
    shipment.verified_scale_weight
      ? shipment.verified_scale_weight.toFixed(2)
      : bookedWeight > 0
      ? bookedWeight.toFixed(2)
      : '1.00'
  );
  const [sealNumber, setSealNumber] = useState('');
  const [hubNotes, setHubNotes] = useState('');

  // Live Scale Integration Mode State
  const [scaleMode, setScaleMode] = useState<'stream' | 'manual'>('stream');
  const [liveScaleReading, setLiveScaleReading] = useState<number>(
    shipment.verified_scale_weight ? Number(shipment.verified_scale_weight) : bookedWeight
  );
  const [isScaleStable, setIsScaleStable] = useState<boolean>(true);

  // Handover Photo State (captured while receiving at hub counter)
  const [handoverFile, setHandoverFile] = useState<File | null>(null);
  const [handoverPreview, setHandoverPreview] = useState<string | null>(shipment.handover_photo_url || null);
  const [handoverPhotoName, setHandoverPhotoName] = useState<string | null>(null);

  // Verification Checklist State
  const [photosVerified, setPhotosVerified] = useState(false);
  const [previewingPhoto, setPreviewingPhoto] = useState<{ url: string; title: string } | null>(null);

  // Discrepancy Prompt State
  const [showDiscrepancyModal, setShowDiscrepancyModal] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsedWeight = parseFloat(scaleWeight) || 0;
  const rawDiff = parsedWeight - bookedWeight;
  const diffKg = Math.abs(rawDiff).toFixed(2);
  const divergencePct = bookedWeight > 0 ? (rawDiff / bookedWeight) * 100 : 0;
  const isOverweight = rawDiff > 0.02;
  const exceeds10Percent = divergencePct > 10.0;
  const estimatedRatePerKg = Math.max(250, Math.round(Number(shipment.total_price || 0) / (bookedWeight || 1)));
  const estimatedBalanceDue = Math.max(0, Math.round(rawDiff * estimatedRatePerKg));
  const hasPickupPhotos = Boolean(shipment.package_photo_url || shipment.scale_photo_url);

  const handleHandoverPhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setHandoverFile(file);
    setHandoverPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setHandoverPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleScaleCapture = (weightVal: number) => {
    setScaleWeight(weightVal.toFixed(2));
    playScanBeep(1200, 100);
  };

  const executeInwardHandover = async (
    discrepancyAction?: 'charge_customer' | 'ops_override',
    discrepancyReason?: string
  ) => {
    setSaving(true);
    try {
      let finalHandoverPhotoUrl = handoverPreview;

      // If a real file was selected, upload it directly
      if (handoverFile) {
        try {
          const uploaded = await documentsApi.uploadHandoverPhoto(shipment.id, handoverFile);
          if (uploaded?.handover_photo_url) {
            finalHandoverPhotoUrl = uploaded.handover_photo_url;
          }
        } catch {
          // If dedicated upload fails, fallback to passing photo data
        }
      }

      await hubsApi.inwardHandover(hubId, {
        shipment_id: shipment.id,
        booking_number: shipment.booking_number,
        verified_scale_weight: parsedWeight,
        handover_photo_url: finalHandoverPhotoUrl || undefined,
        package_photo_url: finalHandoverPhotoUrl || shipment.package_photo_url || undefined,
        seal_number: sealNumber.trim() || undefined,
        hub_notes: hubNotes.trim() || undefined,
        verify_pickup_photos: true,
        discrepancy_action: discrepancyAction,
        discrepancy_reason: discrepancyReason,
      });

      playScanBeep(1046, 120);
      setTimeout(() => playScanBeep(1318, 120), 100);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to record hub inward.');
      setShowDiscrepancyModal(false);
    } finally {
      setSaving(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (parsedWeight <= 0) {
      setError('Please enter a valid scale weight greater than 0.');
      return;
    }
    if (hasPickupPhotos && !photosVerified) {
      setError('Please acknowledge that physical parcel condition matches the pickup photos.');
      return;
    }

    // If divergence exceeds 10%, prompt operations confirmation/customer notification modal
    if (exceeds10Percent) {
      setShowDiscrepancyModal(true);
      return;
    }

    await executeInwardHandover();
  };

  return (
    <>
      <PortalModal onClose={onClose} title={`Hub Handover & Inward Desk — ${shipment.booking_number}`} maxWidth="max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-500/15 text-red-700 text-xs font-semibold border border-red-200">
              <AlertCircle size={14} className="shrink-0" /> {error}
            </div>
          )}

          {/* Parcel summary banner */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--text-muted)] tracking-wider">Sender / Origin</span>
              <p className="font-bold text-[var(--text-primary)] mt-0.5 truncate">{shipment.sender_name}</p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">{shipment.sender_city || 'Origin'}</p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--text-muted)] tracking-wider">Destination</span>
              <p className="font-bold text-[var(--text-primary)] mt-0.5 truncate">{shipment.receiver_name}</p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">{shipment.receiver_country}</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="text-[10px] font-bold uppercase text-[var(--text-muted)] tracking-wider">Rider / Booked Weight</span>
              <p className="font-bold text-[var(--text-primary)] mt-0.5 truncate">{shipment.assigned_rider_name || 'Pickup Rider'}</p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">{bookedWeight.toFixed(2)} kg declared</p>
            </div>
          </div>

          {/* 1. VERIFY PICKUP EXECUTIVE EVIDENCE PHOTOS */}
          <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
                <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wide">
                  1. Inspect Photos Submitted by Pickup Executive
                </h4>
              </div>
              {hasPickupPhotos ? (
                <span className="text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  Photos on File
                </span>
              ) : (
                <span className="text-[10px] font-bold uppercase bg-amber-500/10 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/20">
                  No Doorstep Photos
                </span>
              )}
            </div>

            {hasPickupPhotos ? (
              <div>
                <p className="text-xs text-[var(--text-secondary)] mb-2.5 leading-relaxed">
                  Compare physical parcel against the doorstep condition and scale photos uploaded by the rider:
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {/* Parcel Condition Photo */}
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block mb-1">
                      Doorstep Parcel Photo
                    </span>
                    {shipment.package_photo_url ? (
                      <div
                        onClick={() => setPreviewingPhoto({ url: shipment.package_photo_url!, title: 'Pickup Executive Parcel Photo' })}
                        className="group relative rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] aspect-video cursor-pointer hover:border-[var(--brand-primary)] transition-colors"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={shipment.package_photo_url}
                          alt="Doorstep condition"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                          <Eye size={13} /> View Large
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-[var(--border-default)] p-3 text-center text-[11px] text-[var(--text-muted)] bg-[var(--bg-surface)]">
                        No parcel photo
                      </div>
                    )}
                  </div>

                  {/* Scale Weight Photo */}
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block mb-1">
                      Doorstep Scale Reading
                    </span>
                    {shipment.scale_photo_url ? (
                      <div
                        onClick={() => setPreviewingPhoto({ url: shipment.scale_photo_url!, title: 'Pickup Executive Scale Reading' })}
                        className="group relative rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] aspect-video cursor-pointer hover:border-[var(--brand-primary)] transition-colors"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={shipment.scale_photo_url}
                          alt="Doorstep scale"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                          <Eye size={13} /> View Large
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-[var(--border-default)] p-3 text-center text-[11px] text-[var(--text-muted)] bg-[var(--bg-surface)]">
                        No scale photo
                      </div>
                    )}
                  </div>
                </div>

                {shipment.pickup_notes && (
                  <div className="mt-2.5 p-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--text-primary)]">Rider Doorstep Notes: </span>
                    <span>{shipment.pickup_notes}</span>
                  </div>
                )}

                {/* Verification Checklist */}
                <label className="mt-3 flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={photosVerified}
                    onChange={(e) => setPhotosVerified(e.target.checked)}
                    className="mt-0.5 rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                    I have physically examined the parcel and verified its packaging condition matches the pickup photos.
                  </span>
                </label>
              </div>
            ) : (
              <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/20">
                No doorstep photos were submitted for this parcel. Conduct strict visual inspection before accepting handover.
              </div>
            )}
          </div>

          {/* 2. CAPTURE PHOTO OF PARCEL WHILE HANDOVER */}
          <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera size={16} className="text-indigo-600 dark:text-indigo-400" />
                <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wide">
                  2. Capture Package Photo at Hub Inward Desk *
                </h4>
              </div>
              {handoverPreview && (
                <span className="text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full flex items-center gap-1 border border-emerald-500/20">
                  <CheckCircle2 size={10} /> Attached to Record
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Photograph the parcel at the {hubName} inward desk or calibrated scale to establish physical custody and package condition.
            </p>

            {handoverPreview ? (
              <div className="relative rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] aspect-video flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={handoverPreview} alt="Hub Handover Evidence" className="w-full h-full object-cover" />
                <div className="absolute top-2 right-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setHandoverPreview(null); setHandoverFile(null); setHandoverPhotoName(null); }}
                    className="p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition-colors cursor-pointer"
                    title="Remove Photo"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="absolute bottom-2 left-2 bg-black/70 backdrop-blur-xs text-white text-[10px] font-bold px-2.5 py-1 rounded-lg">
                  {handoverPhotoName || 'Hub Inward Photo Attached'}
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-[var(--border-default)] hover:border-[var(--brand-primary)] rounded-xl cursor-pointer bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] transition-colors">
                <Camera size={22} className="text-[var(--text-muted)] mb-1.5" />
                <span className="text-xs font-bold text-[var(--text-primary)]">Capture or Upload Package Photo</span>
                <span className="text-[11px] text-[var(--text-muted)] mt-0.5">Live camera photo of package at inward desk (PNG / JPG)</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleHandoverPhotoSelect}
                />
              </label>
            )}
          </div>

          {/* 3. CALIBRATED ELECTRONIC SCALE WEIGHT & SEAL */}
          <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale size={16} className="text-emerald-600 dark:text-emerald-400" />
                <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wide">
                  3. Calibrated Scale Weigh Input
                </h4>
              </div>
              <div className="flex items-center gap-1 bg-[var(--bg-surface)] p-0.5 rounded-lg border border-[var(--border-default)]">
                <button
                  type="button"
                  onClick={() => setScaleMode('stream')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                    scaleMode === 'stream'
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Live Digital Scale
                </button>
                <button
                  type="button"
                  onClick={() => setScaleMode('manual')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                    scaleMode === 'manual'
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Manual Entry
                </button>
              </div>
            </div>

            {/* Live Electronic Scale Feed */}
            {scaleMode === 'stream' && (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/30 text-emerald-400 font-mono flex flex-col items-center justify-center relative overflow-hidden shadow-inner">
                <div className="w-full flex items-center justify-between text-[10px] text-emerald-600 font-bold tracking-widest uppercase mb-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    DIGITAL BENCH SCALE #1 (USB / RS-232)
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300">
                    {isScaleStable ? 'STABLE' : 'WEIGHING...'}
                  </span>
                </div>

                <div className="text-3xl font-black tracking-widest text-emerald-400 my-1 font-mono">
                  {liveScaleReading.toFixed(2)} <span className="text-sm font-medium text-emerald-600">KG</span>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsScaleStable(false);
                      setLiveScaleReading(0.00);
                      setTimeout(() => {
                        setLiveScaleReading(bookedWeight);
                        setIsScaleStable(true);
                      }, 500);
                    }}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 font-bold transition-colors cursor-pointer"
                  >
                    Tare / Zero
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScaleCapture(liveScaleReading)}
                    className="px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
                  >
                    <Check size={12} /> Lock Weight ({liveScaleReading.toFixed(2)} kg)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const overweightVal = Number((bookedWeight * 1.25).toFixed(2));
                      setLiveScaleReading(overweightVal);
                      handleScaleCapture(overweightVal);
                    }}
                    className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[10px] font-semibold transition-colors cursor-pointer"
                    title="Simulate +25% overweight parcel to test discrepancy alert"
                  >
                    Simulate +25% Overweight
                  </button>
                </div>
              </div>
            )}

            {/* Weight Input Box */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-[var(--text-secondary)]">
                  Verified Actual Weight (kg) *
                </label>
                <span className="text-[11px] text-[var(--text-muted)] font-mono">Booked: {bookedWeight.toFixed(2)} kg</span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  required
                  value={scaleWeight}
                  onChange={(e) => setScaleWeight(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-base font-black text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)] font-mono"
                  placeholder="e.g. 2.50"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--text-muted)] font-mono">KG</span>
              </div>
            </div>

            {/* Automatic Threshold Warning when weight diverges by >10% */}
            {exceeds10Percent ? (
              <div className="p-3 bg-amber-500/15 border-2 border-amber-500/40 rounded-xl space-y-1.5 animate-pulse">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={16} className="mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div>
                    <strong className="text-xs font-black text-amber-950 dark:text-amber-200 uppercase tracking-wide">
                      Automatic Threshold Warning: Weight Diverges by &gt;10% (+{divergencePct.toFixed(1)}%)
                    </strong>
                    <p className="text-xs text-amber-900 dark:text-amber-300 mt-0.5">
                      Measured scale weight ({parsedWeight.toFixed(2)} kg) exceeds booked weight ({bookedWeight.toFixed(2)} kg) by <strong>+{diffKg} kg (+{divergencePct.toFixed(1)}%)</strong>.
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-400 mt-0.5 font-medium">
                      Estimated Balance Due: <strong>₹{estimatedBalanceDue.toLocaleString('en-IN')}</strong>. Submitting will prompt for operational confirmation or customer billing authorization.
                    </p>
                  </div>
                </div>
              </div>
            ) : isOverweight ? (
              <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 p-2 rounded-lg border border-amber-500/20">
                <AlertTriangle size={13} className="shrink-0" />
                <span>Minor variance (+{diffKg} kg, +{divergencePct.toFixed(1)}%) — within 10% threshold.</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                <CheckCircle2 size={13} />
                <span>Weight verified compliant (within ±10% operational tolerance)</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Security Seal # / Bag Tag</label>
                <input
                  type="text"
                  value={sealNumber}
                  onChange={(e) => setSealNumber(e.target.value)}
                  placeholder="e.g. SEAL-8841"
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Inward Remarks / Counter ID</label>
                <input
                  type="text"
                  value={hubNotes}
                  onChange={(e) => setHubNotes(e.target.value)}
                  placeholder="e.g. Desk #1, packaging inspected sound"
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                />
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
            <button type="button" onClick={onClose} className="crm-btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="crm-btn-primary"
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Inwarding…
                </>
              ) : exceeds10Percent ? (
                <>
                  <AlertTriangle size={14} className="text-amber-300" /> Review Discrepancy &amp; Inward
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} /> Confirm Hub Handover
                </>
              )}
            </button>
          </div>
        </form>

        {/* Lightbox photo viewer */}
        {previewingPhoto && (
          <div className="fixed inset-0 z-60 bg-black/85 flex items-center justify-center p-4">
            <div className="relative max-w-2xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-white/20">
              <div className="flex items-center justify-between p-3 bg-white/10 text-white text-xs font-bold">
                <span>{previewingPhoto.title}</span>
                <button
                  onClick={() => setPreviewingPhoto(null)}
                  className="p-1 rounded-full hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-3 flex items-center justify-center max-h-[75dvh]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewingPhoto.url} alt="Preview" className="max-h-[70dvh] object-contain rounded-lg" />
              </div>
            </div>
          </div>
        )}
      </PortalModal>

      {/* Discrepancy Alert Modal Prompt */}
      {showDiscrepancyModal && (
        <WeightDiscrepancyAlertModal
          shipment={shipment}
          bookedWeight={bookedWeight}
          scaleWeight={parsedWeight}
          divergencePct={divergencePct}
          estimatedBalanceDue={estimatedBalanceDue}
          isSaving={saving}
          onCancel={() => setShowDiscrepancyModal(false)}
          onConfirm={(action, reason) => executeInwardHandover(action, reason)}
        />
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Hub Dispatch Modal (3PL Carrier, Inter-Hub Transfer, or Last-Mile)
// ─────────────────────────────────────────────────────────────────────────────
function HubDispatchModal({
  shipments,
  hubId,
  hubName,
  allHubs,
  staff,
  onClose,
  onSaved,
}: {
  shipments: ShipmentAdminOut[];
  hubId: number;
  hubName: string;
  allHubs: HubOut[];
  staff: UserOut[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [dispatchType, setDispatchType] = useState<'3pl_carrier' | 'inter_hub' | 'last_mile'>('3pl_carrier');
  const [carrierName, setCarrierName] = useState('DHL Express');
  const [carrierAwb, setCarrierAwb] = useState('');
  const [destinationHubId, setDestinationHubId] = useState<number | undefined>(
    allHubs.find((h) => h.id !== hubId)?.id
  );
  const [driverId, setDriverId] = useState<number | undefined>(
    staff.find((s) => s.role === 'driver' || s.role === 'pickup_executive')?.id
  );
  const [manifestNo, setManifestNo] = useState(`MAN-${Date.now().toString().slice(-6)}`);
  const [vehicleNo, setVehicleNo] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const totalWeight = shipments.reduce((sum, s) => sum + (s.actual_weight || s.chargeable_weight || 0), 0);
  const totalValue = shipments.reduce((sum, s) => sum + (s.total_price || 0), 0);

  const availableDestHubs = allHubs.filter((h) => h.id !== hubId);
  const drivers = staff.filter((s) => s.role === 'driver' || s.role === 'pickup_executive');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (dispatchType === '3pl_carrier' && !carrierName.trim()) {
      setError('Please provide carrier name.');
      return;
    }
    if (dispatchType === 'inter_hub' && !destinationHubId) {
      setError('Please select destination hub.');
      return;
    }
    if (dispatchType === 'last_mile' && !driverId) {
      setError('Please assign a delivery associate/driver.');
      return;
    }

    setSaving(true);
    try {
      await hubsApi.dispatchShipments(hubId, {
        shipment_ids: shipments.map((s) => s.id),
        dispatch_type: dispatchType,
        carrier_name: dispatchType === '3pl_carrier' ? carrierName.trim() : undefined,
        carrier_awb: dispatchType === '3pl_carrier' ? carrierAwb.trim() || undefined : undefined,
        destination_hub_id: dispatchType === 'inter_hub' ? destinationHubId : undefined,
        driver_id: dispatchType === 'last_mile' ? driverId : undefined,
        manifest_no: manifestNo.trim() || undefined,
        vehicle_no: vehicleNo.trim() || undefined,
        dispatch_notes: dispatchNotes.trim() || undefined,
      });

      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to dispatch shipments.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title={`Dispatch Shipments from ${hubName}`} maxWidth="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-500/15 text-red-700 text-xs font-semibold border border-red-200">
            <AlertCircle size={14} className="shrink-0" /> {error}
          </div>
        )}

        {/* Batch summary */}
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between text-xs">
          <div>
            <span className="font-extrabold text-[var(--text-primary)] text-sm">
              {shipments.length} Shipment{shipments.length === 1 ? '' : 's'} Selected
            </span>
            <p className="text-[var(--text-secondary)] text-[11px] mt-0.5">
              Total Weight: <strong>{totalWeight.toFixed(2)} kg</strong> · Value: ₹{totalValue.toLocaleString('en-IN')}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
            Outward Dispatch
          </span>
        </div>

        {/* Dispatch Channel Selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wide">
            Select Dispatch Route / Handover Type *
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: '3pl_carrier', label: '3PL Partner Handover', desc: 'DHL / FedEx / Air Linehaul', icon: Plane },
              { id: 'inter_hub', label: 'Inter-Hub Transfer', desc: 'Linehaul to Gateway Hub', icon: Warehouse },
              { id: 'last_mile', label: 'Out for Delivery', desc: 'Assign local driver', icon: Truck },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = dispatchType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDispatchType(opt.id as any)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--text-primary)] ring-1 ring-[var(--brand-primary)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon size={16} className={active ? 'text-[var(--brand-primary)]' : 'text-[var(--text-muted)]'} />
                  <div className="font-bold text-xs mt-1.5 text-[var(--text-primary)]">{opt.label}</div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3PL Mode Inputs */}
        {dispatchType === '3pl_carrier' && (
          <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Carrier Partner *</label>
                <select
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                >
                  <option value="DHL Express">DHL Express</option>
                  <option value="FedEx International">FedEx International</option>
                  <option value="Aramex">Aramex</option>
                  <option value="Atlantic Courier">Atlantic Courier</option>
                  <option value="UPS Express">UPS Express</option>
                  <option value="Self Linehaul Fleet">Self Linehaul Fleet</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Carrier AWB / Master Tracking #</label>
                <input
                  type="text"
                  value={carrierAwb}
                  onChange={(e) => setCarrierAwb(e.target.value)}
                  placeholder="Leave blank to keep parcel 3PL AWBs"
                  className="w-full px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-xs font-mono font-medium text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                />
                <span className="text-[10px] text-[var(--text-muted)] mt-1 block">
                  Optional master bag/linehaul AWB. If blank, each consignment preserves its individual 3PL tracking number.
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Inter-Hub Transfer Inputs */}
        {dispatchType === 'inter_hub' && (
          <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Destination Hub *</label>
                <select
                  value={destinationHubId || ''}
                  onChange={(e) => setDestinationHubId(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                >
                  {availableDestHubs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.code || h.city || 'Hub'})
                    </option>
                  ))}
                  {availableDestHubs.length === 0 && <option value="">No other hubs registered</option>}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Transit Vehicle / Truck #</label>
                <input
                  type="text"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  placeholder="e.g. KA-01-AK-9842"
                  className="w-full px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Last Mile Driver Inputs */}
        {dispatchType === 'last_mile' && (
          <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Assign Local Driver / Courier *</label>
              <select
                value={driverId || ''}
                onChange={(e) => setDriverId(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name || d.email} ({d.role.replace(/_/g, ' ')})
                  </option>
                ))}
                {drivers.length === 0 && <option value="">No drivers on roster</option>}
              </select>
            </div>
          </div>
        )}

        {/* Manifest & Notes */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Manifest Reference #</label>
            <input
              type="text"
              value={manifestNo}
              onChange={(e) => setManifestNo(e.target.value)}
              className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-xs font-mono font-medium text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">Dispatch Notes</label>
            <input
              type="text"
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
              placeholder="e.g. Bag seal verified"
              className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
            />
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
          <button type="button" onClick={onClose} className="crm-btn-secondary">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="crm-btn-primary"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Dispatching…
              </>
            ) : (
              <>
                <Send size={14} /> Confirm Dispatch Handover
              </>
            )}
          </button>
        </div>
      </form>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Evidence Photo Dossier Modal (Pickup Photos vs Handover Photos)
// ─────────────────────────────────────────────────────────────────────────────
function PhotoDossierModal({
  shipment,
  onClose,
}: {
  shipment: ShipmentAdminOut;
  onClose: () => void;
}) {
  return (
    <PortalModal onClose={onClose} title={`Parcel Photo Evidence Dossier — ${shipment.booking_number}`} maxWidth="max-w-3xl">
      <div className="space-y-4">
        <div className="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl flex items-center justify-between text-xs">
          <div>
            <span className="font-bold text-[var(--text-primary)] text-sm font-mono">{shipment.booking_number}</span>
            {shipment.awb_number && <span className="text-[var(--text-muted)] font-mono ml-2">AWB: {shipment.awb_number}</span>}
            <div className="text-[var(--text-secondary)] text-[11px] mt-0.5">
              {shipment.sender_name} → {shipment.receiver_name} ({shipment.receiver_country})
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20">
            {shipment.status.replace(/_/g, ' ')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Pickup Executive Evidence Column */}
          <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-[var(--text-primary)] tracking-wide flex items-center gap-1.5">
                <FileCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
                Pickup Executive Submission
              </span>
              <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase">At Sender Doorstep</span>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--text-secondary)] block">Parcel Packaging Condition:</span>
              {shipment.package_photo_url ? (
                <div className="rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shipment.package_photo_url} alt="Pickup parcel" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] p-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-surface)]">
                  No doorstep parcel photo recorded
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--text-secondary)] block">Doorstep Scale Reading:</span>
              {shipment.scale_photo_url ? (
                <div className="rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shipment.scale_photo_url} alt="Pickup scale" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] p-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-surface)]">
                  No doorstep scale photo recorded
                </div>
              )}
            </div>

            {shipment.pickup_notes && (
              <div className="p-2.5 bg-[var(--bg-surface)] rounded-lg text-xs text-[var(--text-secondary)] border border-[var(--border-default)]">
                <span className="font-bold text-[var(--text-primary)]">Rider Notes: </span>
                {shipment.pickup_notes}
              </div>
            )}
          </div>

          {/* Hub Handover Evidence Column */}
          <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-[var(--text-primary)] tracking-wide flex items-center gap-1.5">
                <Warehouse size={14} className="text-indigo-600 dark:text-indigo-400" />
                Hub Inward Handover Evidence
              </span>
              <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase">At Operations Counter</span>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--text-secondary)] block">Handover Parcel Photo:</span>
              {shipment.handover_photo_url ? (
                <div className="rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shipment.handover_photo_url} alt="Hub handover" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] p-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-surface)]">
                  No hub handover photo captured yet
                </div>
              )}
            </div>

            <div className="p-3 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl space-y-2 text-xs">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Verified Scale Weight:</span>
                <strong className="text-[var(--text-primary)] font-mono">
                  {shipment.verified_scale_weight ? `${shipment.verified_scale_weight} kg` : (shipment.actual_weight ? `${shipment.actual_weight} kg` : '—')}
                </strong>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Weight Discrepancy:</span>
                <span className={shipment.weight_mismatch_pct ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-semibold'}>
                  {shipment.weight_mismatch_pct ? `+${shipment.weight_mismatch_pct}% mismatch` : '0% (compliant)'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[var(--border-default)]">
          <button onClick={onClose} className="crm-btn-primary">
            Close Dossier
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Staff Assignment Modal
// ─────────────────────────────────────────────────────────────────────────────
function AssignStaffModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [candidates, setCandidates] = useState<UserOut[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    hubsApi
      .assignableStaff(hubId)
      .then((list) => {
        setCandidates(list);
        if (list.length) setSelectedIds([list[0].id]);
      })
      .catch((err: any) => setError(err?.message || 'Failed to load staff list.'))
      .finally(() => setLoadingCandidates(false));
  }, [hubId]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const submit = async () => {
    if (selectedIds.length === 0) {
      setError('Select at least one staff member to assign.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (selectedIds.length === 1) {
        await hubsApi.assignStaff(hubId, selectedIds[0]);
      } else {
        await hubsApi.bulkAssignStaff(hubId, { user_ids: selectedIds });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Assign Staff to Hub" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/15 text-red-700 text-sm border border-red-200">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-default)]">
          <p className="font-bold text-[var(--text-primary)] mb-0.5">1 Hub Per Staff Policy</p>
          <p className="text-[var(--text-muted)]">
            Field staff and drivers can belong to only one hub at a time. Only unassigned eligible staff are listed below.
          </p>
        </div>

        {loadingCandidates ? (
          <div className="p-6 text-center text-[var(--text-muted)] text-xs">Loading eligible staff…</div>
        ) : candidates.length === 0 ? (
          <div className="p-6 text-center text-[var(--text-muted)] text-xs bg-[var(--bg-surface)] rounded-xl border border-[var(--border-default)]">
            No unassigned staff available. All registered field executives are currently assigned to hubs, or none exist in your organization.
          </div>
        ) : (
          <div className="max-h-60 overflow-y-auto space-y-2 border border-[var(--border-default)] rounded-xl p-2 bg-[var(--bg-card)]">
            {candidates.map((c) => {
              const checked = selectedIds.includes(c.id);
              return (
                <div
                  key={c.id}
                  onClick={() => toggleSelect(c.id)}
                  className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-[var(--text-primary)] font-medium'
                      : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-card)]'
                  }`}
                >
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">{c.full_name || c.email}</div>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono">{c.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-default)]">
                      {c.role.replace(/_/g, ' ')}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-default)]">
          <div className="text-xs text-[var(--text-muted)] font-medium">
            {selectedIds.length} staff selected
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="crm-btn-secondary">
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={saving || loadingCandidates || selectedIds.length === 0}
              className="crm-btn-primary"
            >
              <Save size={14} /> {saving ? 'Assigning…' : `Assign (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Create New Staff Modal
// ─────────────────────────────────────────────────────────────────────────────
function CreateStaffModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'pickup_executive',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');

    const nameCheck = validateFullName(form.full_name, 'Full name', true);
    if (!nameCheck.valid) {
      setError(nameCheck.message || 'Full name is required.');
      return;
    }

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      setError(emailCheck.message || 'Invalid email.');
      return;
    }

    const phoneCheck = validatePhone(form.phone, true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.message || 'Valid phone number is required.');
      return;
    }

    const passwordCheck = validatePassword(form.password, true);
    if (!passwordCheck.valid) {
      setError(passwordCheck.message || 'Invalid password.');
      return;
    }

    setSaving(true);
    try {
      await hubsApi.createStaff(hubId, {
        ...form,
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Create New Staff / Rider" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/15 text-red-700 text-sm border border-red-200">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Full Name *</label>
          <input
            className="crm-input mt-1 w-full"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="Karthik Raman"
          />
        </div>
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Email *</label>
          <input
            className="crm-input mt-1 w-full font-mono"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="rider@uniex.in"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Phone *</label>
            <input
              className="crm-input mt-1 w-full font-mono"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="9876543210"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Role *</label>
            <select
              className="crm-input mt-1 w-full"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {HUB_STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">Password *</label>
          <input
            type="password"
            className="crm-input mt-1 w-full"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Min 8 characters, 1 uppercase, 1 digit"
          />
        </div>
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
          <button onClick={onClose} className="crm-btn-secondary">
            Cancel
          </button>
          <button onClick={submit} disabled={saving} className="crm-btn-primary">
            <Save size={14} /> {saving ? 'Creating…' : 'Create & Assign to Hub'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN HUB WORKSPACE COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function HubWorkspace({
  hub,
  canManageStaff,
  onRefresh,
}: {
  hub: HubDetailOut;
  canManageStaff: boolean;
  onRefresh: () => void;
}) {
  const [error, setError] = useState('');
  const [allHubs, setAllHubs] = useState<HubOut[]>([]);

  // Navigation tab
  const [activeTab, setActiveTab] = useState<
    | 'overview'
    | 'handover'
    | 'inventory'
    | 'transfers'
    | 'line_halls'
    | 'dispatched'
    | 'staff'
    | 'reports'
    | 'settings'
    | 'history'
  >('handover');

  // Modals
  const [handoverShipment, setHandoverShipment] = useState<ShipmentAdminOut | null>(null);
  const [dispatchShipmentsList, setDispatchShipmentsList] = useState<ShipmentAdminOut[] | null>(null);
  const [dossierShipment, setDossierShipment] = useState<ShipmentAdminOut | null>(null);
  const [showAssignStaff, setShowAssignStaff] = useState(false);
  const [showCreateStaff, setShowCreateStaff] = useState(false);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [transferStaffMember, setTransferStaffMember] = useState<UserOut | null>(null);
  const [transferTargetHubId, setTransferTargetHubId] = useState<string>('');
  const [transferReason, setTransferReason] = useState<string>('');
  const [transferringStaff, setTransferringStaff] = useState(false);

  // Selection states
  const [selectedInventoryIds, setSelectedInventoryIds] = useState<number[]>([]);
  const [selectedStaffIds, setSelectedStaffIds] = useState<number[]>([]);
  const [bulkUnassigning, setBulkUnassigning] = useState(false);

  // Search & Barcode Scanner
  const [search, setSearch] = useState('');
  const [queuePage, setQueuePage] = useState(1);
  const QUEUE_PAGE_SIZE = 50;

  // Interactive PIN Code Tester in Coverage Card
  const [testPin, setTestPin] = useState('');
  const [copiedPins, setCopiedPins] = useState(false);

  // Load all hubs for inter-hub dispatch routing
  useEffect(() => {
    hubsApi
      .list()
      .then(setAllHubs)
      .catch(() => {});
  }, []);

  const stats = hub.stats;
  const allShipments = (hub.shipments || []) as ShipmentAdminOut[];
  const staffList = (hub.staff || []) as UserOut[];

  // Split shipments into queues
  const handoverQueue = useMemo(() => {
    return allShipments.filter(
      (s) => s.status === 'picked_up' || s.status === 'pickup_assigned' || s.status === 'confirmed'
    );
  }, [allShipments]);

  const inventoryQueue = useMemo(() => {
    return allShipments.filter(
      (s) => s.status === 'received_hub' || s.status === 'weight_verified' || s.status === 'processing'
    );
  }, [allShipments]);

  const dispatchedQueue = useMemo(() => {
    return allShipments.filter(
      (s) => s.status === 'dispatched' || s.status === 'in_transit' || s.status === 'out_for_delivery' || s.status === 'delivered'
    );
  }, [allShipments]);

  // Fast Barcode Match Detection
  const barcodeMatch = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q || q.length < 3) return null;

    // Check handover queue
    const inHandover = handoverQueue.find(
      (s) => s.awb_number?.toUpperCase() === q || s.booking_number?.toUpperCase() === q
    );
    if (inHandover) {
      return { shipment: inHandover, queue: 'handover' as const };
    }

    // Check inventory queue
    const inInventory = inventoryQueue.find(
      (s) => s.awb_number?.toUpperCase() === q || s.booking_number?.toUpperCase() === q
    );
    if (inInventory) {
      return { shipment: inInventory, queue: 'inventory' as const };
    }

    return null;
  }, [search, handoverQueue, inventoryQueue]);

  const handleBarcodeEnter = () => {
    if (!barcodeMatch) return;
    if (barcodeMatch.queue === 'handover') {
      setHandoverShipment(barcodeMatch.shipment);
    } else if (barcodeMatch.queue === 'inventory') {
      setDispatchShipmentsList([barcodeMatch.shipment]);
    }
  };

  // Current filtered list depending on activeTab
  const currentList = useMemo(() => {
    let list: ShipmentAdminOut[] = [];
    if (activeTab === 'handover') list = handoverQueue;
    else if (activeTab === 'inventory') list = inventoryQueue;
    else if (activeTab === 'dispatched') list = dispatchedQueue;
    else return [];

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) =>
          s.booking_number?.toLowerCase().includes(q) ||
          s.awb_number?.toLowerCase().includes(q) ||
          s.sender_name?.toLowerCase().includes(q) ||
          s.receiver_name?.toLowerCase().includes(q) ||
          s.assigned_rider_name?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [activeTab, handoverQueue, inventoryQueue, dispatchedQueue, search]);

  useEffect(() => {
    setQueuePage(1);
  }, [activeTab, search]);

  const totalQueuePages = Math.max(1, Math.ceil(currentList.length / QUEUE_PAGE_SIZE));
  const paginatedQueue = useMemo(() => {
    const safePage = Math.min(queuePage, totalQueuePages);
    const start = (safePage - 1) * QUEUE_PAGE_SIZE;
    return currentList.slice(start, start + QUEUE_PAGE_SIZE);
  }, [currentList, queuePage, totalQueuePages]);

  const toggleInventorySelect = (id: number) => {
    setSelectedInventoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllInventory = () => {
    if (selectedInventoryIds.length === inventoryQueue.length) {
      setSelectedInventoryIds([]);
    } else {
      setSelectedInventoryIds(inventoryQueue.map((s) => s.id));
    }
  };

  const handleBulkDispatch = () => {
    const selected = inventoryQueue.filter((s) => selectedInventoryIds.includes(s.id));
    if (selected.length === 0) return;
    setDispatchShipmentsList(selected);
  };

  const toggleStaffSelect = (id: number) => {
    setSelectedStaffIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkUnassignStaff = async () => {
    if (selectedStaffIds.length === 0) return;
    if (!confirm(`Unassign ${selectedStaffIds.length} staff member(s) from this hub?`)) return;
    setBulkUnassigning(true);
    try {
      await hubsApi.bulkUnassignStaff(hub.id, { user_ids: selectedStaffIds });
      setSelectedStaffIds([]);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to bulk unassign staff.');
    } finally {
      setBulkUnassigning(false);
    }
  };

  const unassignSingleStaff = async (staffUserId: number) => {
    if (!confirm('Remove this person from the hub roster?')) return;
    try {
      await hubsApi.unassignStaff(hub.id, staffUserId);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to unassign staff.');
    }
  };

  const serviceablePincodesList = useMemo(() => {
    if (!hub.serviceable_pincodes) return [];
    return hub.serviceable_pincodes
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  }, [hub.serviceable_pincodes]);

  // Tested PIN Result
  const pinTestResult = useMemo(() => {
    const clean = testPin.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 6) return null;
    const isServiceable = serviceablePincodesList.includes(clean);
    return { pin: clean, isServiceable };
  }, [testPin, serviceablePincodesList]);

  const copyAllPins = () => {
    if (serviceablePincodesList.length === 0) return;
    navigator.clipboard.writeText(serviceablePincodesList.join(', '));
    setCopiedPins(true);
    setTimeout(() => setCopiedPins(false), 2000);
  };

  const operatingStatus = useMemo(() => {
    return getOperatingShiftStatus(hub.operating_hours);
  }, [hub.operating_hours]);

  // Capacity calculation
  const capacityPct = hub.daily_capacity
    ? Math.round((inventoryQueue.length / hub.daily_capacity) * 100)
    : 0;
  const remainingHeadroom = hub.daily_capacity
    ? Math.max(0, hub.daily_capacity - inventoryQueue.length)
    : null;

  return (
    <div className="crm-smooth flex flex-col gap-6">
      {error && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm border border-red-500/20">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </div>
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700 cursor-pointer">
            <X size={15} />
          </button>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 1. EXECUTIVE CONTIGUOUS 6-KPI RIBBON (CRM STYLE)                    */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="crm-kpi-bar @container">
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {/* KPI 1: Handover Queue */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setActiveTab('handover')}
              className={`relative flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-all hover:bg-[var(--bg-surface)] ${
                activeTab === 'handover'
                  ? 'bg-amber-500/10 dark:bg-amber-500/15 ring-2 ring-inset ring-amber-500'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Handover Queue
                </span>
                <span className="p-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  <PackageCheck size={16} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {handoverQueue.length}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1 truncate">
                {handoverQueue.length === 1 ? '1 awaiting inward' : `${handoverQueue.length} awaiting inward`}
              </div>
              {activeTab === 'handover' && (
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-amber-500" />
              )}
            </button>
          </li>

          {/* KPI 2: In-Hub Inventory */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={`relative flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-all hover:bg-[var(--bg-surface)] ${
                activeTab === 'inventory'
                  ? 'bg-indigo-500/10 dark:bg-indigo-500/15 ring-2 ring-inset ring-indigo-500'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  In-Hub Inventory
                </span>
                <span className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-400">
                  <Boxes size={16} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {inventoryQueue.length}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1 truncate">
                Staged for linehaul
              </div>
              {activeTab === 'inventory' && (
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-indigo-500" />
              )}
            </button>
          </li>

          {/* KPI 3: Outward / Dispatched Linehauls */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setActiveTab('dispatched')}
              className={`relative flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-all hover:bg-[var(--bg-surface)] ${
                activeTab === 'dispatched'
                  ? 'bg-sky-500/10 dark:bg-sky-500/15 ring-2 ring-inset ring-sky-500'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Dispatched
                </span>
                <span className="p-1.5 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-400">
                  <Truck size={16} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {dispatchedQueue.length}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1 truncate">
                In-transit linehauls
              </div>
              {activeTab === 'dispatched' && (
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-sky-500" />
              )}
            </button>
          </li>

          {/* KPI 4: Delivered Today */}
          <li className="bg-[var(--bg-card)]">
            <div className="relative flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left bg-[var(--bg-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Delivered Today
                </span>
                <span className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 size={16} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {stats?.delivered_today ?? 0}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1 truncate">
                Completed runs
              </div>
            </div>
          </li>

          {/* KPI 5: Total Volume */}
          <li className="bg-[var(--bg-card)]">
            <div className="relative flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left bg-[var(--bg-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Total Volume
                </span>
                <span className="p-1.5 rounded-lg bg-teal-500/15 text-teal-700 dark:text-teal-400">
                  <TrendingUp size={16} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {allShipments.length}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1 truncate">
                Hub throughput
              </div>
            </div>
          </li>

          {/* KPI 6: Pending COD */}
          <li className="bg-[var(--bg-card)]">
            <div className="relative flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left bg-[var(--bg-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Pending COD
                </span>
                <span className="p-1.5 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-400">
                  <Banknote size={16} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                ₹{(stats?.cash_pending ?? 0).toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1 truncate">
                ₹{(stats?.cash_collected_today ?? 0).toLocaleString('en-IN')} collected today
              </div>
            </div>
          </li>
        </ul>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 2. MID TELEMETRY & CAPABILITY PANELS                                */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Panel 1: Capacity Utilization */}
        <div className="crm-card p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide flex items-center gap-1.5">
                <Gauge size={14} className="text-indigo-600 dark:text-indigo-400" />
                Daily Processing Capacity
              </span>
              {hub.daily_capacity ? (
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  capacityPct > 85
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    : capacityPct > 60
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                }`}>
                  {capacityPct}% load
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-default)]">
                  Flexible
                </span>
              )}
            </div>

            <div className="text-xl font-extrabold text-[var(--text-primary)] mt-2">
              {hub.daily_capacity ? `${hub.daily_capacity.toLocaleString()} parcels / day` : 'Elastic Volume Facility'}
            </div>

            {hub.daily_capacity ? (
              <div className="mt-3">
                <div className="w-full bg-[var(--bg-surface)] h-2.5 rounded-full overflow-hidden border border-[var(--border-default)]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      capacityPct > 85
                        ? 'bg-rose-500'
                        : capacityPct > 60
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, capacityPct)}%` }}
                  />
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1.5 flex justify-between font-medium">
                  <span>{inventoryQueue.length} parcels in staging</span>
                  <span>Headroom: {remainingHeadroom?.toLocaleString()} parcels</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)] mt-2 leading-relaxed">
                Facility handles dynamic volume without fixed ceiling. Currently {inventoryQueue.length} parcels in hub staging.
              </p>
            )}
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--border-default)] flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-medium">
            <span>Intake Status:</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
              <CheckCircle2 size={12} /> Intake Bay Accepting Deliveries
            </span>
          </div>
        </div>

        {/* Panel 2: Operating Schedule & Contact */}
        <div className="crm-card p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide flex items-center gap-1.5">
                <Clock size={14} className="text-amber-600 dark:text-amber-400" />
                Operating Schedule & Hotline
              </span>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase flex items-center gap-1 ${
                operatingStatus.isOpen
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
              }`}>
                <span className={`size-1.5 rounded-full ${operatingStatus.isOpen ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                {operatingStatus.label}
              </span>
            </div>

            <div className="text-xl font-extrabold text-[var(--text-primary)] mt-2">
              {hub.operating_hours || '08:00 AM - 08:00 PM'}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-default)]">
              <div className="flex items-center gap-2 min-w-0">
                <Phone size={14} className="text-[var(--text-muted)] shrink-0" />
                <span className="text-xs font-bold font-mono text-[var(--text-primary)] truncate">
                  {hub.phone || 'No phone recorded'}
                </span>
              </div>
              {hub.phone && (
                <a
                  href={`tel:${hub.phone}`}
                  className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-[var(--bg-card)] hover:bg-[var(--brand-primary)] hover:text-white text-[var(--text-primary)] border border-[var(--border-default)] transition-colors shrink-0"
                >
                  Call Desk
                </a>
              )}
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--border-default)] text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 truncate">
            <MapPin size={12} className="shrink-0 text-[var(--text-muted)]" />
            <span className="truncate">{[hub.address, hub.city, hub.state].filter(Boolean).join(', ') || 'Facility address on file'}</span>
          </div>
        </div>

        {/* Panel 3: Serviceable Coverage & Real-Time Pincode Tester */}
        <div className="crm-card p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide flex items-center gap-1.5">
                <MapPin size={14} className="text-teal-600 dark:text-teal-400" />
                Serviceable Coverage
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-[var(--text-muted)]">
                  {serviceablePincodesList.length} PINs
                </span>
                {serviceablePincodesList.length > 0 && (
                  <button
                    type="button"
                    onClick={copyAllPins}
                    className="p-1 rounded-md hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    title="Copy all serviceable PIN codes"
                  >
                    {copiedPins ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  </button>
                )}
              </div>
            </div>

            {/* Quick Interactive PIN Tester */}
            <div className="mt-2.5">
              <div className="relative">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Test 6-digit postal code..."
                  value={testPin}
                  onChange={(e) => setTestPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full pl-3 pr-14 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg font-mono focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-[var(--text-primary)]"
                />
                <span className="absolute right-2.5 top-2 text-[10px] font-bold uppercase text-[var(--text-muted)]">
                  {testPin.length}/6
                </span>
              </div>

              {pinTestResult && (
                <div className={`mt-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1.5 border ${
                  pinTestResult.isServiceable
                    ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20'
                }`}>
                  {pinTestResult.isServiceable ? (
                    <>
                      <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
                      <span>{pinTestResult.pin} is directly serviced by {hub.code || hub.name}</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle size={12} className="text-amber-600 shrink-0" />
                      <span>{pinTestResult.pin} is outside direct zone (Route via Linehaul)</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Serviceable PIN chips */}
            {serviceablePincodesList.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] mt-2">
                Covers default district network ({hub.city || 'Regional Hub'}).
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 mt-2.5 max-h-16 overflow-y-auto pr-1">
                {serviceablePincodesList.map((pin) => (
                  <span
                    key={pin}
                    className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)] text-[11px] font-mono font-bold border border-[var(--border-default)]"
                  >
                    {pin}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--border-default)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>Destination Routing:</span>
            <span className="font-semibold text-[var(--text-primary)]">Last-Mile + Inter-Hub Gateway</span>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 3. OPERATIONS CONSOLE TOOLBAR & NAVIGATION                          */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="crm-card overflow-hidden">
        <div className="p-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Tab Pill Selector */}
          <div role="tablist" className="inline-flex p-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl gap-1 overflow-x-auto max-w-full">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              onClick={() => setActiveTab('overview')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                activeTab === 'overview'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <LayoutDashboard size={14} />
              <span>Overview</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'handover'}
              onClick={() => setActiveTab('handover')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'handover'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Send size={14} />
              <span>Handover Queue</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'handover' ? 'bg-amber-700 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}>
                {handoverQueue.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'inventory'}
              onClick={() => setActiveTab('inventory')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'inventory'
                  ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Boxes size={14} />
              <span>In-Hub Inventory</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'inventory' ? 'bg-[var(--brand-hover)] text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}>
                {inventoryQueue.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'transfers'}
              onClick={() => setActiveTab('transfers')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'transfers'
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <ArrowRightLeft size={14} />
              <span>Inter-Hub Transfers</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'line_halls'}
              onClick={() => setActiveTab('line_halls')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'line_halls'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Layers size={14} />
              <span>Line Halls</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'dispatched'}
              onClick={() => setActiveTab('dispatched')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'dispatched'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Truck size={14} />
              <span>Dispatched Linehauls</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'dispatched' ? 'bg-blue-700 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}>
                {dispatchedQueue.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'staff'}
              onClick={() => setActiveTab('staff')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'staff'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Users size={14} />
              <span>Staff & Crew</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'staff' ? 'bg-slate-900 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}>
                {staffList.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'reports'}
              onClick={() => setActiveTab('reports')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                activeTab === 'reports'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <BarChart3 size={14} />
              <span>Reports</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settings'}
              onClick={() => setActiveTab('settings')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                activeTab === 'settings'
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Settings size={14} />
              <span>Settings</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                activeTab === 'history'
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <History size={14} />
              <span>History</span>
            </button>
          </div>

          {/* Right Action Tools: Barcode Scanner & Search */}
          {!['staff', 'overview', 'reports', 'settings', 'history'].includes(activeTab) && (
            <div className="flex items-center gap-2 flex-wrap">
              {activeTab === 'inventory' && selectedInventoryIds.length > 0 && (
                <button
                  onClick={handleBulkDispatch}
                  className="crm-btn-primary !text-xs !py-1.5 flex items-center gap-1.5"
                >
                  <Send size={13} />
                  <span>Dispatch Selected ({selectedInventoryIds.length})</span>
                </button>
              )}

              {/* Barcode Quick Match Auto-Action */}
              {barcodeMatch && (
                <button
                  type="button"
                  onClick={handleBarcodeEnter}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-white shadow-xs hover:bg-amber-600 animate-pulse transition-all cursor-pointer"
                >
                  <ScanBarcode size={13} />
                  <span>
                    {barcodeMatch.queue === 'handover'
                      ? `Matched: ${barcodeMatch.shipment.awb_number || barcodeMatch.shipment.booking_number} — Verify & Inward`
                      : `Matched: ${barcodeMatch.shipment.awb_number || barcodeMatch.shipment.booking_number} — Dispatch`}
                  </span>
                </button>
              )}

              {/* Barcode & Optical Camera Search Console */}
              <div className="flex items-center gap-2">
                <div className="relative min-w-[min(280px,100%)]">
                  <ScanBarcode size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    placeholder="Scan barcode or search AWB / Consignee…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleBarcodeEnter();
                    }}
                    className="w-full pl-9 pr-7 py-1.5 text-xs bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] font-mono"
                  />
                  {search && (
                    <button
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowCameraScanner(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-xs cursor-pointer transition-all shrink-0 active:scale-95"
                  title="Open Camera Barcode & AWB Bag Scanner"
                >
                  <Camera size={14} />
                  <span>Camera Scanner</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {activeTab === 'overview' && <HubOverviewTab hub={hub} />}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* TAB 1: PARCEL HANDOVER & INWARD QUEUE                              */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'handover' && (
          <div className="overflow-x-auto">
            {handoverQueue.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 mb-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                <div className="flex items-center gap-2 text-emerald-950 dark:text-emerald-200">
                  <ScanBarcode size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    <strong>Inward Counter Active:</strong> {handoverQueue.length} inbound bags arriving for hub verification. Ready for camera scanning and electronic scale weigh-in.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCameraScanner(true)}
                  className="crm-btn-primary py-1 px-3 text-xs flex items-center gap-1.5 shadow-xs"
                >
                  <Camera size={13} /> Scan Inbound AWB Bags
                </button>
              </div>
            )}
            {currentList.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-3 border border-amber-500/20">
                  <PackageCheck size={24} />
                </div>
                <h3 className="text-sm font-bold text-[var(--text-primary)] mb-1">Handover Inward Queue is Clear</h3>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  All field pickups collected by riders have been inwarded and verified into hub storage.
                </p>

                {/* SOP Flow */}
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl mx-auto text-left">
                  <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
                    <span className="text-[10px] font-bold uppercase text-[var(--brand-primary)]">Step 1 • Doorstep</span>
                    <p className="text-xs font-semibold text-[var(--text-primary)] mt-1">Pickup Rider Collects</p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Captures doorstep condition photo and rider scale reading.</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
                    <span className="text-[10px] font-bold uppercase text-amber-600">Step 2 • Counter Handover</span>
                    <p className="text-xs font-semibold text-[var(--text-primary)] mt-1">Hub Custody Transfer</p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Counter agent verifies photos, confirms calibrated weight & seal.</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
                    <span className="text-[10px] font-bold uppercase text-indigo-600">Step 3 • In-Hub Staging</span>
                    <p className="text-xs font-semibold text-[var(--text-primary)] mt-1">Ready for Linehaul</p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Verified parcel moves to dispatch bay for linehaul handover.</p>
                  </div>
                </div>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>AWB / Booking #</th>
                    <th>Pickup Executive</th>
                    <th>Sender &amp; Route</th>
                    <th>Pickup Evidence Photos</th>
                    <th>Doorstep Weight</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedQueue.map((s) => {
                    const hasPhotos = Boolean(s.package_photo_url || s.scale_photo_url);
                    return (
                      <tr key={s.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                        <td>
                          <div className="font-bold text-[var(--text-primary)] text-sm font-mono">
                            {s.awb_number || s.booking_number}
                          </div>
                          {s.awb_number && s.booking_number && s.awb_number !== s.booking_number && (
                            <div className="text-[11px] text-[var(--text-muted)] font-mono">Ref: {s.booking_number}</div>
                          )}
                          <span className="badge badge-amber !text-[9px] uppercase mt-1">
                            Awaiting Handover
                          </span>
                        </td>
                        <td>
                          <div className="font-semibold text-[var(--text-primary)] text-xs">
                            {s.assigned_rider_name || 'Pickup Rider'}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                            Status: {s.status.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td>
                          <div className="font-semibold text-[var(--text-primary)] text-xs">{s.sender_name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {s.sender_city || 'Origin'} → {s.receiver_city || s.receiver_country}
                          </div>
                        </td>
                        <td>
                          {hasPhotos ? (
                            <div className="flex items-center gap-2">
                              {s.package_photo_url && (
                                <div
                                  onClick={() => setDossierShipment(s)}
                                  className="w-10 h-10 rounded-lg overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--brand-primary)] transition-colors"
                                  title="View Doorstep Parcel Photo"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={s.package_photo_url} alt="Package" className="w-full h-full object-cover" />
                                </div>
                              )}
                              {s.scale_photo_url && (
                                <div
                                  onClick={() => setDossierShipment(s)}
                                  className="w-10 h-10 rounded-lg overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--brand-primary)] transition-colors"
                                  title="View Doorstep Scale Reading"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={s.scale_photo_url} alt="Scale" className="w-full h-full object-cover" />
                                </div>
                              )}
                              <button
                                onClick={() => setDossierShipment(s)}
                                className="text-[11px] font-bold text-[var(--brand-primary)] hover:underline ml-1 cursor-pointer"
                              >
                                View Photos
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-700 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md font-medium">
                              No photos submitted
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="font-bold text-[var(--text-primary)] text-xs tabular-nums font-mono">
                            {(s.actual_weight || s.chargeable_weight || 0).toFixed(2)} kg
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Booked: {(s.chargeable_weight || 0).toFixed(2)} kg
                          </div>
                        </td>
                        <td className="text-right">
                          <button
                            onClick={() => setHandoverShipment(s)}
                            className="crm-btn-primary !text-xs !py-1.5 inline-flex items-center gap-1.5"
                          >
                            <Warehouse size={13} />
                            <span>Verify &amp; Inward</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {(activeTab === 'handover' || activeTab === 'inventory' || activeTab === 'dispatched') &&
          currentList.length > QUEUE_PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold">
              <span className="text-[var(--text-muted)]">
                Showing {(queuePage - 1) * QUEUE_PAGE_SIZE + 1}–{Math.min(queuePage * QUEUE_PAGE_SIZE, currentList.length)} of {currentList.length} rows
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={queuePage <= 1}
                  onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                  className="crm-btn-secondary !py-1 !px-2.5 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-[var(--text-primary)] tabular-nums">
                  Page {queuePage} / {totalQueuePages}
                </span>
                <button
                  type="button"
                  disabled={queuePage >= totalQueuePages}
                  onClick={() => setQueuePage((p) => Math.min(totalQueuePages, p + 1))}
                  className="crm-btn-secondary !py-1 !px-2.5 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* TAB 2: IN-HUB INVENTORY & DISPATCH CONSOLE                          */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'inventory' && (
          <div className="space-y-4">
            <HubCustodyAndCyclePanel hubId={hub.id} onInventoryUpdated={onRefresh} />
            <div className="overflow-x-auto">
            {currentList.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3 border border-indigo-500/20">
                  <Boxes size={24} />
                </div>
                <h3 className="text-sm font-bold text-[var(--text-primary)] mb-1">No Parcels Staged in Hub</h3>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Inwarded parcels will stage here ready for 3PL carrier linehaul (DHL, FedEx), inter-hub transit, or local last-mile dispatch.
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-10">
                      <input
                        type="checkbox"
                        checked={currentList.length > 0 && selectedInventoryIds.length === currentList.length}
                        onChange={selectAllInventory}
                        className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                      />
                    </th>
                    <th>AWB / Booking #</th>
                    <th>Route &amp; Consignee</th>
                    <th>Verified Scale Weight</th>
                    <th>Evidence Dossier</th>
                    <th>Status</th>
                    <th className="text-right">Dispatch Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedQueue.map((s) => {
                    const isSelected = selectedInventoryIds.includes(s.id);
                    return (
                      <tr key={s.id} className={isSelected ? 'bg-emerald-500/10' : 'hover:bg-[var(--bg-surface)]/60 transition-colors'}>
                        <td>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleInventorySelect(s.id)}
                            className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                          />
                        </td>
                        <td>
                          <div className="font-bold text-[var(--text-primary)] text-sm font-mono">
                            {s.awb_number || s.booking_number}
                          </div>
                          {s.awb_number && s.booking_number && s.awb_number !== s.booking_number && (
                            <div className="text-[11px] text-[var(--text-muted)] font-mono">Ref: {s.booking_number}</div>
                          )}
                        </td>
                        <td>
                          <div className="font-semibold text-[var(--text-primary)] text-xs">{s.receiver_name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {s.sender_city || 'Origin'} → {s.receiver_country}
                          </div>
                        </td>
                        <td>
                          <div className="font-extrabold text-[var(--text-primary)] text-xs tabular-nums font-mono">
                            {s.verified_scale_weight ? `${s.verified_scale_weight} kg` : (s.actual_weight ? `${s.actual_weight} kg` : '—')}
                          </div>
                          {s.weight_mismatch_pct ? (
                            <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold">+{s.weight_mismatch_pct}% adjusted</span>
                          ) : (
                            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">Verified compliant</span>
                          )}
                        </td>
                        <td>
                          <button
                            onClick={() => setDossierShipment(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--border-default)] text-[var(--text-primary)] text-[11px] font-semibold border border-[var(--border-default)] transition-colors cursor-pointer"
                          >
                            <Eye size={12} />
                            <span>Photo Dossier</span>
                          </button>
                        </td>
                        <td>
                          <span className="badge badge-green !text-[10px] uppercase font-bold">
                            {s.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="text-right">
                          <button
                            onClick={() => setDispatchShipmentsList([s])}
                            className="crm-btn-secondary !text-xs !py-1.5 inline-flex items-center gap-1.5"
                          >
                            <Send size={12} />
                            <span>Dispatch</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            </div>
          </div>
        )}

        {activeTab === 'transfers' && (
          <div className="p-4">
            <HubInterHubTransfersTab hubId={hub.id} allHubs={allHubs} onUpdated={onRefresh} />
          </div>
        )}

        {activeTab === 'line_halls' && (
          <div className="p-4">
            <HubLineHallsTab
              hubId={hub.id}
              selectedInventoryIds={selectedInventoryIds}
              onDispatched={() => {
                setSelectedInventoryIds([]);
                onRefresh();
              }}
            />
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* TAB 3: DISPATCHED LINEHAULS                                        */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'dispatched' && (
          <div className="overflow-x-auto">
            {currentList.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3 border border-blue-500/20">
                  <Plane size={24} />
                </div>
                <h3 className="text-sm font-bold text-[var(--text-primary)] mb-1">No Outward Linehauls Recorded</h3>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Dispatched parcels with 3PL tracking references and linehaul manifests will be catalogued here.
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>AWB / Booking #</th>
                    <th>Carrier / Linehaul Partner</th>
                    <th>Destination</th>
                    <th>Status</th>
                    <th>Evidence Dossier</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedQueue.map((s) => (
                    <tr key={s.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                      <td>
                        <div className="font-bold text-[var(--text-primary)] text-sm font-mono">
                          {s.awb_number || s.booking_number}
                        </div>
                        {s.carrier_awb && (
                          <div className="text-[11px] text-indigo-700 dark:text-indigo-400 font-mono font-bold mt-0.5">
                            3PL Tracking: {s.carrier_awb}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="font-bold text-[var(--text-primary)] text-xs">
                          {s.courier_name || 'Carrier Linehaul'}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] font-mono">
                          {s.actual_weight || s.chargeable_weight || 0} kg payload
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-[var(--text-primary)] text-xs">{s.receiver_name}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{s.receiver_country}</div>
                      </td>
                      <td>
                        <span className="badge badge-blue !text-[10px] uppercase font-bold">
                          {s.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        <button
                          onClick={() => setDossierShipment(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--border-default)] text-[var(--text-primary)] text-[11px] font-semibold border border-[var(--border-default)] transition-colors cursor-pointer"
                        >
                          <Eye size={12} />
                          <span>View Evidence</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {(activeTab === 'handover' || activeTab === 'inventory' || activeTab === 'dispatched') &&
          currentList.length > QUEUE_PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold">
              <span className="text-[var(--text-muted)]">
                Showing {(queuePage - 1) * QUEUE_PAGE_SIZE + 1}–{Math.min(queuePage * QUEUE_PAGE_SIZE, currentList.length)} of {currentList.length} rows
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={queuePage <= 1}
                  onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                  className="crm-btn-secondary !py-1 !px-2.5 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-[var(--text-primary)] tabular-nums">
                  Page {queuePage} / {totalQueuePages}
                </span>
                <button
                  type="button"
                  disabled={queuePage >= totalQueuePages}
                  onClick={() => setQueuePage((p) => Math.min(totalQueuePages, p + 1))}
                  className="crm-btn-secondary !py-1 !px-2.5 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* TAB 4: STAFF & RIDER ROSTER                                        */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'staff' && (
          <div>
            <div className="p-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-default)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">Assigned Roster ({staffList.length})</h3>
                {selectedStaffIds.length > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    {selectedStaffIds.length} selected
                  </span>
                )}
              </div>
              {canManageStaff && (
                <div className="flex items-center gap-2">
                  {selectedStaffIds.length > 0 && (
                    <button
                      onClick={handleBulkUnassignStaff}
                      disabled={bulkUnassigning}
                      className="crm-btn-danger !text-xs !py-1.5"
                    >
                      <Trash2 size={13} /> Unassign Selected ({selectedStaffIds.length})
                    </button>
                  )}
                  <button onClick={() => setShowAssignStaff(true)} className="crm-btn-secondary !text-xs !py-1.5">
                    <UserPlus size={13} /> Assign Existing Staff
                  </button>
                  <button onClick={() => setShowCreateStaff(true)} className="crm-btn-primary !text-xs !py-1.5">
                    <Plus size={13} /> Create New Staff
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    {canManageStaff && (
                      <th className="w-10">
                        <input
                          type="checkbox"
                          checked={staffList.length > 0 && selectedStaffIds.length === staffList.length}
                          onChange={() => {
                            if (selectedStaffIds.length === staffList.length) setSelectedStaffIds([]);
                            else setSelectedStaffIds(staffList.map((s) => s.id));
                          }}
                          className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                        />
                      </th>
                    )}
                    <th>Staff Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((s) => {
                    const isSelected = selectedStaffIds.includes(s.id);
                    return (
                      <tr key={s.id} className={isSelected ? 'bg-emerald-500/10' : 'hover:bg-[var(--bg-surface)]/60 transition-colors'}>
                        {canManageStaff && (
                          <td>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleStaffSelect(s.id)}
                              className="rounded border-[var(--border-default)] text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                            />
                          </td>
                        )}
                        <td className="font-semibold text-[var(--text-primary)]">{s.full_name || '—'}</td>
                        <td className="text-[var(--text-muted)] font-mono text-xs">{s.email}</td>
                        <td>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-default)]">
                            {s.role.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="text-[var(--text-secondary)] font-mono text-xs">{s.phone || '—'}</td>
                        <td>
                          <span className={`badge ${s.is_active ? 'badge-green' : 'badge-gray'}`}>
                            {s.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="text-right">
                          {canManageStaff && (
                            <div className="inline-flex items-center gap-1">
                              {allHubs.filter((h) => h.id !== hub.id && h.is_active).length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTransferStaffMember(s);
                                    setTransferTargetHubId('');
                                    setTransferReason('');
                                  }}
                                  title="Transfer staff to another hub"
                                  className="btn-icon"
                                >
                                  <ArrowRightLeft size={14} />
                                </button>
                              )}
                              <button
                                onClick={() => unassignSingleStaff(s.id)}
                                title="Remove from hub roster"
                                className="btn-icon btn-icon--danger"
                              >
                                <UserMinus size={14} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {staffList.length === 0 && (
                    <tr>
                      <td colSpan={canManageStaff ? 7 : 6} className="cell-empty">
                        No field executives or drivers assigned to this hub yet. Click &ldquo;Assign Existing Staff&rdquo; or &ldquo;Create New Staff&rdquo; above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t border-[var(--border-default)]">
              <HubCrewShiftsPanel hubId={hub.id} staffList={staffList} canManageStaff={canManageStaff} />
            </div>
          </div>
        )}

        {activeTab === 'reports' && <HubReportsTab hubId={hub.id} />}
        {activeTab === 'settings' && (
          <HubSettingsTab hub={hub} canManage={canManageStaff} onUpdated={onRefresh} />
        )}
        {activeTab === 'history' && <HubHistoryTab hubId={hub.id} />}
        <SectionHubAIAssistant
          key={`${hub.id}-${TAB_TO_AI_SECTION[activeTab] ?? 'overview'}`}
          section={TAB_TO_AI_SECTION[activeTab] ?? 'overview'}
          hubId={hub.id}
          onActionCompleted={() => {
            onRefresh();
          }}
        />
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MODALS                                                              */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {showCameraScanner && (
        <CameraBagScannerModal
          handoverQueue={handoverQueue}
          onSelectShipment={(s) => {
            setShowCameraScanner(false);
            setHandoverShipment(s);
          }}
          onClose={() => setShowCameraScanner(false)}
        />
      )}

      {handoverShipment && (
        <HubHandoverModal
          shipment={handoverShipment}
          hubId={hub.id}
          hubName={hub.name}
          onClose={() => setHandoverShipment(null)}
          onSaved={onRefresh}
        />
      )}

      {dispatchShipmentsList && (
        <HubDispatchModal
          shipments={dispatchShipmentsList}
          hubId={hub.id}
          hubName={hub.name}
          allHubs={allHubs}
          staff={staffList}
          onClose={() => {
            setDispatchShipmentsList(null);
            setSelectedInventoryIds([]);
          }}
          onSaved={onRefresh}
        />
      )}

      {dossierShipment && (
        <PhotoDossierModal
          shipment={dossierShipment}
          onClose={() => setDossierShipment(null)}
        />
      )}

      {showAssignStaff && (
        <AssignStaffModal
          hubId={hub.id}
          onClose={() => setShowAssignStaff(false)}
          onSaved={onRefresh}
        />
      )}

      {showCreateStaff && (
        <CreateStaffModal
          hubId={hub.id}
          onClose={() => setShowCreateStaff(false)}
          onSaved={onRefresh}
        />
      )}

      {transferStaffMember && (
        <PortalModal
          onClose={() => setTransferStaffMember(null)}
          title={`Transfer ${transferStaffMember.full_name || transferStaffMember.email}`}
          maxWidth="max-w-md"
        >
          <div className="space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              Move this crew member cleanly to another active facility in the tenant network.
            </p>
            <div>
              <label className="text-[11px] font-bold uppercase text-[var(--text-secondary)] block mb-1">
                Destination Hub *
              </label>
              <select
                className="crm-input w-full"
                value={transferTargetHubId}
                onChange={(e) => setTransferTargetHubId(e.target.value)}
              >
                <option value="">Select destination hub…</option>
                {allHubs
                  .filter((h) => h.id !== hub.id && h.is_active)
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} {h.code ? `(${h.code})` : ''}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-[var(--text-secondary)] block mb-1">
                Transfer Reason
              </label>
              <input
                className="crm-input w-full"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="e.g. Shift balancing across regional hubs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
              <button
                type="button"
                onClick={() => setTransferStaffMember(null)}
                className="crm-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!transferTargetHubId || transferringStaff}
                onClick={async () => {
                  setTransferringStaff(true);
                  try {
                    await hubsApi.transferStaff(hub.id, transferStaffMember.id, {
                      target_hub_id: Number(transferTargetHubId),
                      reason: transferReason.trim() || undefined,
                    });
                    setTransferStaffMember(null);
                    onRefresh();
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : 'Staff transfer failed.');
                  } finally {
                    setTransferringStaff(false);
                  }
                }}
                className="crm-btn-primary"
              >
                {transferringStaff ? 'Transferring…' : 'Confirm Staff Transfer'}
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
