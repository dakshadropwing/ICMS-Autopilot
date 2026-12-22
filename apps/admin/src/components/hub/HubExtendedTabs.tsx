'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  hubsApi,
  HubOut,
  HubDetailOut,
  HubInventoryListOut,
  HubInventoryReconcileOut,
  HubInterHubHandoverOut,
  HubDispatchFloorOut,
  HubStaffShiftOut,
  HubOperationalSummaryOut,
  HubReportMetricsOut,
  HubMergeLogOut,
  UserOut,
} from '@/lib/api';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Gauge,
  GitBranch,
  History,
  Layers,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  ScanBarcode,
  Send,
  Settings,
  ShieldAlert,
  Truck,
  X,
  XCircle,
} from 'lucide-react';

export function HubCustodyAndCyclePanel({
  hubId,
  onInventoryUpdated,
}: {
  hubId: number;
  onInventoryUpdated?: () => void;
}) {
  const [data, setData] = useState<HubInventoryListOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [custodyFilter, setCustodyFilter] = useState<'all' | 'damaged' | 'missing' | 'aged48'>('all');
  const [scanCode, setScanCode] = useState('');
  const [scanBin, setScanBin] = useState('');
  const [scanCondition, setScanCondition] = useState<'good' | 'damaged' | 'missing'>('good');
  const [cycleCodes, setCycleCodes] = useState('');
  const [markUnseenMissing, setMarkUnseenMissing] = useState(false);
  const [cycleReport, setCycleReport] = useState<HubInventoryReconcileOut | null>(null);
  const [cycleResult, setCycleResult] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadCustody = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await hubsApi.listInventory(hubId);
      setData(res && typeof res === 'object' && 'aging_summary' in res ? res : null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load physical custody records.');
    } finally {
      setLoading(false);
    }
  }, [hubId]);

  useEffect(() => {
    loadCustody();
  }, [loadCustody]);

  const handleScan = async () => {
    if (!scanCode.trim()) return;
    setError('');
    try {
      await hubsApi.scanInventory(hubId, {
        code: scanCode.trim(),
        scan_type: scanCondition === 'damaged' ? 'damage' : scanCondition === 'missing' ? 'missing' : 'putaway',
        bin_location: scanBin.trim() || undefined,
        condition_status: scanCondition,
      });
      setScanCode('');
      await loadCustody();
      onInventoryUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Custody scan failed.');
    }
  };

  const handleCycleCount = async () => {
    const codes = cycleCodes
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (codes.length === 0) return;
    setError('');
    setCycleResult(null);
    setCycleReport(null);
    try {
      const res = await hubsApi.reconcileInventory(hubId, {
        scanned_codes: codes,
        bin_location: scanBin.trim() || undefined,
        mark_unseen_missing: markUnseenMissing,
      });
      setCycleReport(res);
      setCycleResult(
        `Matched ${res.matched_count}/${res.expected_count}. Missing: ${res.missing_count}. Unexpected: ${res.unexpected_codes.length}.`
      );
      await loadCustody();
      onInventoryUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Cycle count failed.');
    }
  };

  const filteredItems = useMemo(() => {
    const list = Array.isArray(data?.items) ? data.items : [];
    if (custodyFilter === 'damaged') return list.filter((it) => it.condition_status === 'damaged' || it.condition_status === 'tampered');
    if (custodyFilter === 'missing') return list.filter((it) => it.condition_status === 'missing');
    if (custodyFilter === 'aged48') return list.filter((it) => (it.age_hours ?? 0) >= 48);
    return list;
  }, [data, custodyFilter]);

  return (
    <div className="p-4 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/50 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Boxes size={15} className="text-[var(--brand-primary)]" />
          <h4 className="text-xs font-black uppercase tracking-wide text-[var(--text-primary)]">
            Verified Physical Custody &amp; Aging
          </h4>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {data && (
            <>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                Verified: {data.total_items}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
                &gt;48h Aged: {data.aging_summary.over_48h}
              </span>
              <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300">
                Damaged: {data.damaged_count} · Missing: {data.missing_count}
              </span>
              {data.unscanned_attributed_count > 0 && (
                <span
                  title="Shipments assigned logically to this hub without a physical inward/putaway scan yet"
                  className="px-2 py-0.5 rounded bg-slate-500/15 text-[var(--text-secondary)]"
                >
                  Unscanned Attributed (Logical Only): {data.unscanned_attributed_count}
                </span>
              )}
            </>
          )}
          <button type="button" onClick={loadCustody} className="crm-btn-secondary !py-1 !px-2 text-xs">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-1.5 text-xs text-rose-600 font-semibold">
          <AlertCircle size={13} /> {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="crm-input !text-xs flex-1 min-w-[140px]"
            placeholder="Scan AWB / Booking for Putaway or Flag…"
            value={scanCode}
            onChange={(e) => setScanCode(e.target.value)}
          />
          <input
            className="crm-input !text-xs w-28 font-mono uppercase"
            placeholder="BIN-A1"
            value={scanBin}
            onChange={(e) => setScanBin(e.target.value.toUpperCase())}
          />
          <select
            className="crm-input !text-xs w-28"
            value={scanCondition}
            onChange={(e) => setScanCondition(e.target.value as 'good' | 'damaged' | 'missing')}
          >
            <option value="good">Good / Putaway</option>
            <option value="damaged">Damaged</option>
            <option value="missing">Missing</option>
          </select>
          <button type="button" onClick={handleScan} className="crm-btn-primary !text-xs !py-1.5">
            <ScanBarcode size={13} /> Log Scan
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            className="crm-input !text-xs flex-1 min-w-[160px]"
            placeholder="Cycle count batch: AWB1, AWB2…"
            value={cycleCodes}
            onChange={(e) => setCycleCodes(e.target.value)}
          />
          <label className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={markUnseenMissing}
              onChange={(e) => setMarkUnseenMissing(e.target.checked)}
            />
            Flag unseen missing
          </label>
          <button type="button" onClick={handleCycleCount} className="crm-btn-secondary !text-xs !py-1.5">
            <ClipboardCheck size={13} /> Reconcile
          </button>
        </div>
      </div>

      {cycleResult && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-2.5 text-xs space-y-1">
          <div className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 size={13} /> {cycleResult}
          </div>
          {cycleReport && cycleReport.missing_bookings.length > 0 && (
            <div className="text-[11px] text-rose-700 dark:text-rose-300 font-mono">
              Missing: {cycleReport.missing_bookings.join(', ')}
            </div>
          )}
          {cycleReport && cycleReport.unexpected_codes.length > 0 && (
            <div className="text-[11px] text-amber-700 dark:text-amber-300 font-mono">
              Unexpected: {cycleReport.unexpected_codes.join(', ')}
            </div>
          )}
        </div>
      )}

      {data && data.items.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All Verified (${data.items.length})`],
                ['damaged', `Damaged (${data.damaged_count})`],
                ['missing', `Missing (${data.missing_count})`],
                ['aged48', `Aged >48h (${data.aging_summary.over_48h})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCustodyFilter(k)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                  custodyFilter === k
                    ? 'bg-[var(--brand-primary)] text-white'
                    : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-default)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {filteredItems.slice(0, 12).map((it) => (
              <span
                key={it.id}
                className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] font-mono"
              >
                {it.awb_number || it.booking_number} · {it.bin_location || 'NO-BIN'} · {it.custody_state}
                {it.condition_status !== 'good' ? ` [${it.condition_status.toUpperCase()}]` : ''} ({it.age_hours}h)
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function HubInterHubTransfersTab({
  hubId,
  allHubs,
  onUpdated,
}: {
  hubId: number;
  allHubs: HubOut[];
  onUpdated?: () => void;
}) {
  const [direction, setDirection] = useState<'all' | 'incoming' | 'outgoing' | 'history'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [handovers, setHandovers] = useState<HubInterHubHandoverOut[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [activeAction, setActiveAction] = useState<{
    ho: HubInterHubHandoverOut;
    kind: 'acknowledge' | 'reject' | 'discrepancy';
  } | null>(null);
  const [actionCodes, setActionCodes] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list =
        direction === 'history'
          ? await hubsApi.getHandoverHistory(hubId)
          : await hubsApi.listHandovers(hubId, direction, statusFilter === 'all' ? undefined : statusFilter);
      setHandovers(Array.isArray(list) ? list : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load inter-hub handovers.');
    } finally {
      setLoading(false);
    }
  }, [hubId, direction, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredHandovers = useMemo(() => {
    const now = Date.now();
    return handovers.filter((ho) => {
      if (statusFilter !== 'all' && ho.status !== statusFilter) return false;
      if (delayedOnly) {
        const refTs = ho.dispatched_at || ho.created_at;
        const isClosed = ['accepted', 'rejected', 'cancelled'].includes(ho.status);
        if (isClosed || !refTs) return false;
        const ageHours = (now - new Date(refTs).getTime()) / 3600000;
        if (ageHours < 24) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          ho.handover_no,
          ho.from_hub_name,
          ho.to_hub_name,
          ho.vehicle_no,
          ...ho.items.map((i) => i.awb_number),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [handovers, statusFilter, delayedOnly, search]);

  const handleDispatchDraft = async (hoId: number) => {
    try {
      await hubsApi.dispatchHandover(hubId, hoId);
      await load();
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to dispatch draft handover.');
    }
  };

  const handleArrive = async (hoId: number) => {
    try {
      await hubsApi.markHandoverArrived(hubId, hoId);
      await load();
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to mark handover arrived.');
    }
  };

  const openActionModal = (
    ho: HubInterHubHandoverOut,
    kind: 'acknowledge' | 'reject' | 'discrepancy'
  ) => {
    setError('');
    setActiveAction({ ho, kind });
    setActionCodes(kind === 'acknowledge' ? ho.items.map((i) => i.awb_number).join(', ') : '');
    setActionNotes('');
  };

  const submitHandoverAction = async () => {
    if (!activeAction) return;
    const { ho, kind } = activeAction;
    const codes = actionCodes
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSubmittingAction(true);
    setError('');
    try {
      if (kind === 'acknowledge') {
        await hubsApi.acknowledgeHandover(hubId, ho.id, {
          scanned_codes: codes,
          discrepancy_notes: actionNotes.trim() || undefined,
        });
      } else if (kind === 'reject') {
        if (actionNotes.trim().length < 3) {
          setError('Rejection reason requires at least 3 characters.');
          setSubmittingAction(false);
          return;
        }
        await hubsApi.rejectHandover(hubId, ho.id, actionNotes.trim());
      } else {
        if (actionNotes.trim().length < 3) {
          setError('Discrepancy notes require at least 3 characters.');
          setSubmittingAction(false);
          return;
        }
        await hubsApi.recordHandoverDiscrepancy(hubId, ho.id, {
          discrepancy_notes: actionNotes.trim(),
          missing_codes: codes.length > 0 ? codes : undefined,
        });
      }
      setActiveAction(null);
      await load();
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Handover action failed.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const activeOthers = allHubs.filter((h) => h.id !== hubId && h.is_active);

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch size={16} className="text-[var(--brand-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Inter-Hub Linehaul Handovers ({filteredHandovers.length})
          </h3>
          {activeOthers.length > 0 && (
            <span className="text-xs text-[var(--text-muted)]">({activeOthers.length} partner hubs online)</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'incoming', 'outgoing', 'history'] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => setDirection(dir)}
              className={`px-3 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                direction === dir
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {dir}
            </button>
          ))}
          <button type="button" onClick={load} className="crm-btn-secondary !py-1 !px-2 text-xs">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search handover ID, AWB, origin/destination, or vehicle…"
          className="crm-input !text-xs flex-1 min-w-[200px]"
        />
        <select
          className="crm-input !text-xs w-40"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="pending">Pending</option>
          <option value="in_transit">In Transit</option>
          <option value="arrived">Arrived</option>
          <option value="partially_accepted">Partially Accepted</option>
          <option value="accepted">Accepted</option>
          <option value="discrepancy">Discrepancy</option>
          <option value="rejected">Rejected</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={delayedOnly}
            onChange={(e) => setDelayedOnly(e.target.checked)}
          />
          Delayed (&gt;24h open)
        </label>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      {/* Controlled Inline Custody Confirmation Box */}
      {activeAction && (
        <div
          data-testid="handover-action-confirm-box"
          className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-[var(--text-primary)]">
              {activeAction.kind === 'acknowledge'
                ? `Confirm Custody Acknowledgement — ${activeAction.ho.handover_no}`
                : activeAction.kind === 'reject'
                  ? `Confirm Reject Handover — ${activeAction.ho.handover_no}`
                  : `Record Handover Discrepancy — ${activeAction.ho.handover_no}`}
            </span>
            <button type="button" onClick={() => setActiveAction(null)} className="text-[var(--text-muted)]">
              <X size={14} />
            </button>
          </div>
          {activeAction.kind !== 'reject' && (
            <div>
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                {activeAction.kind === 'acknowledge'
                  ? `Scanned / Received AWBs (Expected ${activeAction.ho.total_shipments}; omit missing AWBs to partially accept)`
                  : 'Missing / Damaged AWB Codes (comma-separated, optional)'}
              </label>
              <input
                className="crm-input !text-xs w-full font-mono"
                value={actionCodes}
                onChange={(e) => setActionCodes(e.target.value)}
                placeholder="AWB1, AWB2…"
              />
            </div>
          )}
          <div>
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              {activeAction.kind === 'acknowledge' ? 'Discrepancy / Partial Acceptance Notes (optional)' : 'Reason / Discrepancy Notes *'}
            </label>
            <input
              className="crm-input !text-xs w-full"
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder={activeAction.kind === 'reject' ? 'Reason for rejecting custody…' : 'Details of count/condition variance…'}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setActiveAction(null)} className="crm-btn-secondary !text-xs !py-1">
              Cancel
            </button>
            <button
              type="button"
              disabled={submittingAction}
              onClick={submitHandoverAction}
              data-testid="confirm-handover-action-btn"
              className={activeAction.kind === 'reject' ? 'crm-btn-danger !text-xs !py-1' : 'crm-btn-primary !text-xs !py-1'}
            >
              {submittingAction ? 'Submitting…' : 'Confirm Custody Action'}
            </button>
          </div>
        </div>
      )}

      {filteredHandovers.length === 0 ? (
        <div className="p-8 text-center text-xs text-[var(--text-muted)]">
          No {direction === 'all' ? '' : direction} inter-hub handovers recorded yet. Dispatch shipments via &ldquo;Inter-Hub Linehaul&rdquo; to create a traceable transfer.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredHandovers.map((ho) => {
            const isIncoming = ho.to_hub_id === hubId;
            const isOpen = ['pending', 'in_transit', 'arrived', 'partially_accepted'].includes(ho.status);
            const discCount = Math.max(0, (ho.total_shipments ?? 0) - (ho.received_shipments ?? 0));
            const isExpanded = expandedId === ho.id;
            return (
              <div
                key={ho.id}
                className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]/40 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black text-[var(--text-primary)]">{ho.handover_no}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                        {ho.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        {ho.from_hub_name || `Hub #${ho.from_hub_id}`} → {ho.to_hub_name || `Hub #${ho.to_hub_id}`}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap gap-3">
                      <span>Parcels: {ho.received_shipments}/{ho.total_shipments}</span>
                      {discCount > 0 && ho.received_shipments > 0 && (
                        <span className="text-amber-600 font-semibold">Discrepancy: {discCount}</span>
                      )}
                      {ho.vehicle_no && <span>Vehicle: {ho.vehicle_no}</span>}
                      {ho.seal_number && <span>Seal: {ho.seal_number}</span>}
                      {ho.dispatched_at && <span>Dispatched: {new Date(ho.dispatched_at).toLocaleDateString()}</span>}
                      {ho.arrived_at && <span>Arrived: {new Date(ho.arrived_at).toLocaleDateString()}</span>}
                      {ho.discrepancy_notes && (
                        <span className="text-rose-600 font-semibold">Note: {ho.discrepancy_notes}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : ho.id)}
                      className="crm-btn-secondary !text-xs !py-1"
                    >
                      {isExpanded ? 'Hide AWBs' : `Details (${ho.items.length})`}
                    </button>
                    {!isIncoming && ho.status === 'draft' && (
                      <button type="button" onClick={() => handleDispatchDraft(ho.id)} className="crm-btn-primary !text-xs !py-1">
                        <Send size={13} /> Dispatch Handover
                      </button>
                    )}
                    {isIncoming && isOpen && (
                      <>
                        {ho.status === 'in_transit' && (
                          <button type="button" onClick={() => handleArrive(ho.id)} className="crm-btn-secondary !text-xs !py-1">
                            Mark Arrived
                          </button>
                        )}
                        <button type="button" onClick={() => openActionModal(ho, 'acknowledge')} className="crm-btn-primary !text-xs !py-1">
                          <CheckCircle2 size={13} /> Acknowledge Scan
                        </button>
                        <button type="button" onClick={() => openActionModal(ho, 'discrepancy')} className="crm-btn-secondary !text-xs !py-1">
                          <AlertTriangle size={13} /> Discrepancy
                        </button>
                        <button type="button" onClick={() => openActionModal(ho, 'reject')} className="crm-btn-danger !text-xs !py-1">
                          <XCircle size={13} /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {isExpanded && ho.items.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-default)] flex flex-wrap gap-1.5">
                    {ho.items.map((it) => (
                      <span
                        key={it.id}
                        className="rounded-md border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[10px]"
                      >
                        {it.awb_number} ({it.status})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function HubLineHallsTab({
  hubId,
  selectedInventoryIds,
  onDispatched,
}: {
  hubId: number;
  selectedInventoryIds: number[];
  onDispatched?: () => void;
}) {
  const [floor, setFloor] = useState<HubDispatchFloorOut>({ hub_id: hubId, halls: [], lanes: [] });
  const [hallName, setHallName] = useState('');
  const [hallCode, setHallCode] = useState('');
  const [laneCode, setLaneCode] = useState('');
  const [laneName, setLaneName] = useState('');
  const [carrierCode, setCarrierCode] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [dockDoor, setDockDoor] = useState('');
  const [confirmDispatchLaneId, setConfirmDispatchLaneId] = useState<number | null>(null);
  const [manifestPreview, setManifestPreview] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadFloor = useCallback(async () => {
    setError('');
    try {
      const res = await hubsApi.getDispatchFloor(hubId);
      setFloor(res && Array.isArray(res.lanes) ? res : { hub_id: hubId, halls: [], lanes: [] });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dispatch floor.');
    }
  }, [hubId]);

  useEffect(() => {
    loadFloor();
  }, [loadFloor]);

  const addHall = async () => {
    if (!hallName.trim() || !hallCode.trim()) return;
    setError('');
    try {
      await hubsApi.createDispatchHall(hubId, { name: hallName.trim(), code: hallCode.trim() });
      setHallName('');
      setHallCode('');
      await loadFloor();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create dispatch hall.');
    }
  };

  const addLane = async () => {
    if (!laneCode.trim() || !laneName.trim()) return;
    setError('');
    try {
      await hubsApi.createDispatchLane(hubId, {
        lane_code: laneCode.trim(),
        name: laneName.trim(),
        carrier_code: carrierCode.trim() || undefined,
        vehicle_no: vehicleNo.trim() || undefined,
        dock_door: dockDoor.trim() || undefined,
        hall_id: floor.halls[0]?.id,
      });
      setLaneCode('');
      setLaneName('');
      setCarrierCode('');
      setVehicleNo('');
      setDockDoor('');
      await loadFloor();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create sorting lane.');
    }
  };

  const stageSelected = async (laneId: number) => {
    if (selectedInventoryIds.length === 0) {
      setError('Select one or more parcels in In-Hub Inventory tab first to stage onto a lane.');
      return;
    }
    setError('');
    try {
      await hubsApi.stageLane(hubId, laneId, selectedInventoryIds);
      await loadFloor();
      onDispatched?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Staging failed (check inward scan / release gate prerequisites).');
    }
  };

  const prepareManifest = async (laneId: number) => {
    setError('');
    setManifestPreview(null);
    try {
      const prep = await hubsApi.prepareDispatchManifest(hubId, laneId);
      setManifestPreview(
        `Lane ${prep.lane_code} manifest ready: ${prep.total_shipments} parcel(s), ${prep.total_weight} kg via ${prep.carrier_code}.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to prepare dispatch manifest.');
    }
  };

  const dispatchLane = async (laneId: number) => {
    setError('');
    try {
      await hubsApi.confirmLaneDispatch(hubId, laneId, 'Confirmed from Dispatch Line Hall');
      setConfirmDispatchLaneId(null);
      await loadFloor();
      onDispatched?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to confirm lane dispatch.');
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers size={16} className="text-[var(--brand-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Dispatch Line Halls &amp; Sorting Lanes ({floor.lanes.length})
          </h3>
        </div>
        <button type="button" onClick={loadFloor} className="crm-btn-secondary !py-1 !px-2 text-xs">
          <RefreshCw size={12} />
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5">
          <ShieldAlert size={14} /> {error}
        </div>
      )}

      {manifestPreview && (
        <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5">
          <CheckCircle2 size={14} /> {manifestPreview}
        </div>
      )}

      {/* Hall Overview Strip */}
      {floor.halls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {floor.halls.map((hall) => (
            <div
              key={hall.id}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-1.5 text-xs flex items-center gap-2"
            >
              <span className="font-mono font-bold text-[var(--brand-primary)]">{hall.code}</span>
              <span className="font-semibold text-[var(--text-primary)]">{hall.name}</span>
              {hall.carrier_focus && (
                <span className="text-[10px] text-[var(--text-muted)]">({hall.carrier_focus})</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="crm-input !text-xs w-28 font-mono uppercase"
            placeholder="HALL-A"
            value={hallCode}
            onChange={(e) => setHallCode(e.target.value.toUpperCase())}
          />
          <input
            className="crm-input !text-xs flex-1"
            placeholder="Air Express Hall Name…"
            value={hallName}
            onChange={(e) => setHallName(e.target.value)}
          />
          <button type="button" onClick={addHall} className="crm-btn-secondary !text-xs !py-1.5">
            <Plus size={12} /> Add Hall
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            className="crm-input !text-xs w-24 font-mono uppercase"
            placeholder="LN-01"
            value={laneCode}
            onChange={(e) => setLaneCode(e.target.value.toUpperCase())}
          />
          <input
            className="crm-input !text-xs flex-1 min-w-[110px]"
            placeholder="Lane Name"
            value={laneName}
            onChange={(e) => setLaneName(e.target.value)}
          />
          <input
            className="crm-input !text-xs w-20"
            placeholder="DHL"
            value={carrierCode}
            onChange={(e) => setCarrierCode(e.target.value.toUpperCase())}
          />
          <input
            className="crm-input !text-xs w-24"
            placeholder="Dock / Reg"
            value={vehicleNo || dockDoor}
            onChange={(e) => {
              setVehicleNo(e.target.value);
              setDockDoor(e.target.value);
            }}
          />
          <button type="button" onClick={addLane} className="crm-btn-primary !text-xs !py-1.5">
            <Plus size={12} /> Add Lane
          </button>
        </div>
      </div>

      {floor.lanes.length === 0 ? (
        <div className="p-8 text-center text-xs text-[var(--text-muted)]">
          No sorting lanes configured yet. Create a hall or sorting lane above to stage and manifest parcels.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {floor.lanes.map((lane) => (
            <div
              key={lane.id}
              className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-black text-[var(--text-primary)]">{lane.lane_code}</span>{' '}
                  <span className="text-xs font-bold text-[var(--text-primary)]">— {lane.name}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-500/15 text-blue-700 dark:text-blue-300">
                  {lane.status}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap gap-3">
                {lane.carrier_code && <span>Carrier: {lane.carrier_code}</span>}
                {lane.dock_door && <span>Dock: {lane.dock_door}</span>}
                {lane.vehicle_no && <span>Vehicle: {lane.vehicle_no}</span>}
                <span className="font-semibold text-[var(--text-primary)]">Staged: {lane.staged_count}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => stageSelected(lane.id)}
                  className="crm-btn-secondary !text-xs !py-1"
                >
                  <Truck size={12} /> Stage Inventory ({selectedInventoryIds.length})
                </button>
                {lane.staged_count > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => prepareManifest(lane.id)}
                      className="crm-btn-secondary !text-xs !py-1"
                    >
                      <ClipboardCheck size={12} /> Prepare Manifest
                    </button>
                    {confirmDispatchLaneId === lane.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => dispatchLane(lane.id)}
                          className="crm-btn-primary !text-xs !py-1"
                        >
                          <CheckCircle2 size={12} /> Commit Dispatch
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDispatchLaneId(null)}
                          className="crm-btn-secondary !text-xs !py-1"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDispatchLaneId(lane.id)}
                        className="crm-btn-primary !text-xs !py-1"
                      >
                        <Send size={12} /> Confirm Dispatch
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function HubCrewShiftsPanel({
  hubId,
  staffList,
  canManageStaff,
}: {
  hubId: number;
  staffList: UserOut[];
  canManageStaff: boolean;
}) {
  const [shifts, setShifts] = useState<HubStaffShiftOut[]>([]);
  const [userId, setUserId] = useState('');
  const [shiftName, setShiftName] = useState('Morning');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');
  const [error, setError] = useState('');

  const loadShifts = useCallback(async () => {
    setError('');
    try {
      const list = await hubsApi.listShifts(hubId);
      setShifts(Array.isArray(list) ? list : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load staff shifts.');
    }
  }, [hubId]);

  useEffect(() => {
    loadShifts();
  }, [loadShifts]);

  const scheduleShift = async () => {
    if (!userId) return;
    setError('');
    try {
      const today = new Date().toISOString().slice(0, 10);
      await hubsApi.createShift(hubId, {
        user_id: Number(userId),
        shift_date: today,
        shift_name: shiftName,
        start_time: startTime,
        end_time: endTime,
      });
      await loadShifts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create shift.');
    }
  };

  const markAttendance = async (shiftId: number, action: 'check_in' | 'check_out') => {
    setError('');
    try {
      await hubsApi.updateShiftAttendance(hubId, shiftId, action);
      await loadShifts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Attendance update failed.');
    }
  };

  return (
    <div className="p-4 border-t border-[var(--border-default)] bg-[var(--bg-surface)]/40 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock size={15} className="text-[var(--brand-primary)]" />
          <h4 className="text-xs font-black uppercase tracking-wide text-[var(--text-primary)]">
            Crew Shifts &amp; Attendance ({shifts.length})
          </h4>
        </div>
        {canManageStaff && staffList.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="crm-input !text-xs w-44"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            >
              <option value="">Select crew member…</option>
              {staffList.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email} ({u.role.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
            <select
              className="crm-input !text-xs w-28"
              value={shiftName}
              onChange={(e) => setShiftName(e.target.value)}
            >
              <option value="Morning">Morning</option>
              <option value="Evening">Evening</option>
              <option value="Night">Night</option>
            </select>
            <input
              className="crm-input !text-xs w-20 font-mono"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <input
              className="crm-input !text-xs w-20 font-mono"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
            <button type="button" onClick={scheduleShift} className="crm-btn-primary !text-xs !py-1.5">
              Schedule Shift
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="text-xs text-rose-600 font-semibold flex items-center gap-1.5">
          <AlertCircle size={13} /> {error}
        </div>
      )}

      {shifts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {shifts.slice(0, 6).map((sh) => (
            <div
              key={sh.id}
              className="p-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-bold text-[var(--text-primary)]">{sh.staff_name || `Staff #${sh.user_id}`}</div>
                <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Clock size={11} /> {sh.shift_date} · {sh.shift_name} ({sh.start_time}-{sh.end_time}) ·{' '}
                  <span className="font-semibold uppercase">{sh.status}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {sh.status === 'scheduled' && (
                  <button
                    type="button"
                    onClick={() => markAttendance(sh.id, 'check_in')}
                    className="crm-btn-primary !text-[11px] !py-1 !px-2"
                  >
                    Check In
                  </button>
                )}
                {sh.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => markAttendance(sh.id, 'check_out')}
                    className="crm-btn-secondary !text-[11px] !py-1 !px-2"
                  >
                    Check Out
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function HubOverviewTab({ hub }: { hub: HubDetailOut }) {
  const [summary, setSummary] = useState<HubOperationalSummaryOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await hubsApi.getOperationalSummary(hub.id);
      setSummary(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load hub operational summary.');
    } finally {
      setLoading(false);
    }
  }, [hub.id]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  return (
    <div className="p-4 space-y-4" data-testid="hub-overview-tab">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gauge size={16} className="text-[var(--brand-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Facility Operational Overview — {hub.name}
          </h3>
        </div>
        <button type="button" onClick={loadSummary} className="crm-btn-secondary !py-1 !px-2 text-xs">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {error && (
        <div className="text-xs text-rose-600 font-semibold flex items-center gap-1.5">
          <AlertCircle size={13} /> {error}
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Utilization</div>
            <div className="mt-1 text-xl font-black text-[var(--text-primary)] tabular-nums">
              {summary.utilization_pct}%
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {summary.current_load} / {summary.daily_capacity || '∞'} daily cap
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Open Handovers</div>
            <div className="mt-1 text-xl font-black text-[var(--text-primary)] tabular-nums">
              {summary.open_handovers}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">Manifests: {summary.open_manifests}</div>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Verified Custody</div>
            <div className="mt-1 text-xl font-black text-[var(--text-primary)] tabular-nums">
              {summary.active_inventory}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Loading lanes: {summary.loading_lanes}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Assigned Crew</div>
            <div className="mt-1 text-xl font-black text-[var(--text-primary)] tabular-nums">
              {summary.staff_count}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Headroom: {summary.remaining_headroom ?? 'Elastic'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function HubReportsTab({ hubId }: { hubId: number }) {
  const [days, setDays] = useState<number>(7);
  const [report, setReport] = useState<HubReportMetricsOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await hubsApi.hubReport(hubId, days);
      setReport(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load hub report.');
    } finally {
      setLoading(false);
    }
  }, [hubId, days]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <div className="p-4 space-y-4" data-testid="hub-reports-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={16} className="text-[var(--brand-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Hub Performance &amp; Operations Report
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="crm-input !text-xs w-28"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={7}>Last 7 Days</option>
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>
          <button type="button" onClick={loadReport} className="crm-btn-secondary !py-1 !px-2 text-xs">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-rose-600 font-semibold flex items-center gap-1.5">
          <AlertCircle size={13} /> {error}
        </div>
      )}

      {report && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Inbound / Scans</div>
              <div className="mt-1 text-lg font-black tabular-nums">
                {report.inbound_shipments} / {report.inward_scans}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Outbound / Manifests</div>
              <div className="mt-1 text-lg font-black tabular-nums">
                {report.outbound_shipments} / {report.manifests_dispatched}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Aging (&gt;48h)</div>
              <div className="mt-1 text-lg font-black text-amber-600 tabular-nums">
                {report.aging_over_48h}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Open Exceptions</div>
              <div className="mt-1 text-lg font-black text-rose-600 tabular-nums">
                {report.open_exceptions_count}
              </div>
            </div>
          </div>

          {report.staff_productivity.length > 0 && (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
              <div className="text-xs font-bold text-[var(--text-primary)] mb-2">
                Staff Scan Productivity ({days}d)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {report.staff_productivity.map((sp) => (
                  <div
                    key={sp.user_id}
                    className="flex items-center justify-between rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5"
                  >
                    <span className="font-medium truncate">{sp.name}</span>
                    <span className="font-mono font-bold">{sp.scans_count} scans</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function HubSettingsTab({
  hub,
  canManage,
  onUpdated,
}: {
  hub: HubDetailOut;
  canManage: boolean;
  onUpdated?: () => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const handleToggle = async () => {
    setError('');
    setStatusMsg('');
    setSaving(true);
    try {
      await hubsApi.changeStatus(hub.id, {
        is_active: !hub.is_active,
        reason: reason.trim() || undefined,
      });
      setStatusMsg(`Hub ${!hub.is_active ? 'activated' : 'deactivated'} cleanly.`);
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status transition blocked or failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 space-y-4 text-xs" data-testid="hub-settings-tab">
      <div className="flex items-center gap-2">
        <Settings size={16} className="text-[var(--brand-primary)]" />
        <h3 className="text-sm font-bold text-[var(--text-primary)]">
          Hub Lifecycle &amp; Configuration Summary
        </h3>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
          <AlertCircle size={14} /> {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1.5">
          <CheckCircle2 size={14} /> {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Hub Type &amp; Code</div>
          <div className="mt-1 font-bold text-[var(--text-primary)]">
            {hub.hub_type || 'spoke'} · {hub.code || '—'}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Operating Hours</div>
          <div className="mt-1 font-bold text-[var(--text-primary)]">{hub.operating_hours || '08:00 AM - 08:00 PM'}</div>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Lifecycle State</div>
          <div className="mt-1 font-bold text-[var(--text-primary)]">
            {hub.is_active ? 'Active' : hub.merged_into_hub_id ? `Merged into #${hub.merged_into_hub_id}` : 'Inactive'}
          </div>
        </div>
      </div>

      {canManage && !hub.merged_into_hub_id && (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3.5 space-y-2.5">
          <div className="font-bold text-[var(--text-primary)]">
            {hub.is_active ? 'Deactivate Facility' : 'Activate Facility'}
          </div>
          <p className="text-[var(--text-secondary)]">
            Deactivation checks open handovers, active manifests, and staged lanes before disabling hub intake.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="crm-input !text-xs flex-1 min-w-[200px]"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Audit reason for lifecycle change…"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleToggle}
              className={hub.is_active ? 'crm-btn-danger !text-xs !py-1.5' : 'crm-btn-primary !text-xs !py-1.5'}
            >
              {hub.is_active ? <PowerOff size={13} /> : <Power size={13} />}
              <span>{saving ? 'Updating…' : hub.is_active ? 'Deactivate Hub' : 'Activate Hub'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function HubHistoryTab({ hubId }: { hubId: number }) {
  const [merges, setMerges] = useState<HubMergeLogOut[]>([]);
  const [handovers, setHandovers] = useState<HubInterHubHandoverOut[]>([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [m, h] = await Promise.allSettled([
        hubsApi.mergeHistory(hubId),
        hubsApi.getHandoverHistory(hubId, 0, 25),
      ]);
      setMerges(m.status === 'fulfilled' && Array.isArray(m.value) ? m.value : []);
      setHandovers(h.status === 'fulfilled' && Array.isArray(h.value) ? h.value : []);
    } finally {
      setLoading(false);
    }
  }, [hubId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="p-4 space-y-4 text-xs" data-testid="hub-history-tab">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History size={16} className="text-[var(--brand-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Consolidation &amp; Handover Audit History
          </h3>
        </div>
        <button type="button" onClick={loadHistory} className="crm-btn-secondary !py-1 !px-2 text-xs">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="space-y-2">
        <div className="font-bold text-[var(--text-secondary)] uppercase text-[10px]">
          Hub Merge Events ({merges.length})
        </div>
        {merges.length === 0 ? (
          <p className="text-[var(--text-muted)]">No hub consolidation records linked to this facility.</p>
        ) : (
          merges.map((m) => (
            <div
              key={m.id}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-2.5 space-y-1"
            >
              <div className="font-bold text-[var(--text-primary)]">
                Merge #{m.id}: Hub #{m.source_hub_id} → Hub #{m.target_hub_id}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {new Date(m.created_at).toLocaleString()} {m.reason ? `· ${m.reason}` : ''}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2 pt-2 border-t border-[var(--border-default)]">
        <div className="font-bold text-[var(--text-secondary)] uppercase text-[10px]">
          Historical Handovers ({handovers.length})
        </div>
        {handovers.length === 0 ? (
          <p className="text-[var(--text-muted)]">No completed or historical handovers yet.</p>
        ) : (
          <div className="space-y-1.5">
            {handovers.slice(0, 10).map((ho) => (
              <div
                key={ho.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2"
              >
                <span className="font-mono font-bold">{ho.handover_no}</span>
                <span className="text-[var(--text-secondary)]">
                  {ho.from_hub_name || `#${ho.from_hub_id}`} → {ho.to_hub_name || `#${ho.to_hub_id}`}
                </span>
                <span className="uppercase font-bold text-[10px]">{ho.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
