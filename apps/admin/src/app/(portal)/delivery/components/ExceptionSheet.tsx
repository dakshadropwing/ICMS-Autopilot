'use client';

/**
 * Two field workflows that both interrupt the happy path:
 *
 *  - NDR: a failed pickup or delivery attempt. The eight reasons and six
 *    actions come from NdrReason / NdrAction and are re-exported from lib/api
 *    so this list cannot drift from the backend enum.
 *
 *  - Cash on pickup: the rider confirms the code the CUSTOMER was sent. The
 *    code is never shown to the rider by the API — operations issues it to
 *    the customer, and the rider has to ask for it.
 */

import { useState } from 'react';
import FullScreenPortal from '@/components/FullScreenPortal';
import { useAppTheme } from '@/contexts/AppThemeContext';
import {
  AlertTriangle,
  BadgeIndianRupee,
  Check,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  fieldApi,
  NDR_ACTIONS,
  NDR_REASONS,
  NdrAction,
  NdrReason,
  RunSheetJob,
} from '@/lib/api';

const REASON_LABELS: Record<NdrReason, string> = {
  customer_unavailable: 'Customer unavailable',
  wrong_address: 'Wrong / incomplete address',
  phone_unreachable: 'Phone unreachable',
  customer_refused: 'Customer refused',
  payment_issue: 'Payment issue',
  customs_issue: 'Customs issue',
  restricted_item: 'Restricted item',
  other: 'Other',
};

const ACTION_LABELS: Record<NdrAction, string> = {
  retry_delivery: 'Retry attempt',
  contact_customer: 'Contact customer',
  reschedule: 'Reschedule',
  hold: 'Hold at hub',
  return_to_origin: 'Return to origin (RTO)',
  escalate: 'Escalate to ops',
};

// Only these two actions imply another visit, so only they need a date.
const ACTIONS_NEEDING_DATE: NdrAction[] = ['reschedule', 'retry_delivery'];

function NdrForm({
  job,
  onClose,
  onDone,
}: {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState<NdrReason>('customer_unavailable');
  const [action, setAction] = useState<NdrAction>('retry_delivery');
  const [location, setLocation] = useState(job.city ?? '');
  const [remarks, setRemarks] = useState('');
  const [rescheduledDate, setRescheduledDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsDate = ACTIONS_NEEDING_DATE.includes(action);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const ndr = await fieldApi.logNdr(job.id, {
        reason,
        action_taken: action,
        location: location.trim() || null,
        rider_remarks: remarks.trim() || null,
        rescheduled_date: needsDate && rescheduledDate ? rescheduledDate : null,
      });
      onDone(
        `Attempt ${ndr.attempt_number} logged on ${job.booking_number} — ${ACTION_LABELS[action]}.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log the exception.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="px-5 py-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
        {job.ndr_attempts > 0 && (
          <div className="px-3.5 py-3 bg-[var(--brand-light)] border border-[var(--brand-muted)] rounded-2xl text-xs font-semibold text-[var(--brand-hover)] flex items-start gap-2">
            <AlertTriangle size={15} className="mt-0.5 flex-shrink-0" />
            <span>
              {job.ndr_attempts} previous attempt{job.ndr_attempts > 1 ? 's' : ''} on this
              shipment
              {job.last_ndr_reason
                ? ` — last reason: ${REASON_LABELS[job.last_ndr_reason as NdrReason] ?? job.last_ndr_reason}`
                : ''}
              . This will be logged as attempt {job.ndr_attempts + 1}.
            </span>
          </div>
        )}

        <div>
          <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
            What went wrong?
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {NDR_REASONS.map((r) => (
              <button
                key={r}
                onClick={() => setReason(r)}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold text-left border transition-colors ${
                  reason === r
                    ? 'bg-[#171A17] text-white border-[#171A17]'
                    : 'bg-[var(--bg-card)] text-gray-600 dark:text-slate-400 border-gray-200 dark:border-white/10 hover:border-gray-400'
                }`}
              >
                {REASON_LABELS[r]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
            Action taken
          </label>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as NdrAction)}
            className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
          >
            {NDR_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {ACTION_LABELS[a]}
              </option>
            ))}
          </select>
          {action === 'return_to_origin' && (
            <p className="text-[11px] text-red-600 font-semibold mt-1.5">
              This moves the shipment to Return to Origin, not a re-attempt.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              Location
            </label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Where you attempted"
              className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
            />
          </div>
          {needsDate && (
            <div className="min-w-0">
              <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
                Next attempt
              </label>
              <input
                type="date"
                value={rescheduledDate}
                onChange={(e) => setRescheduledDate(e.target.value)}
                className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
              />
            </div>
          )}
        </div>

        <div>
          <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
            Rider remarks
          </label>
          <textarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={2}
            placeholder="What you saw on the ground"
            className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] resize-none transition-colors"
          />
        </div>

        {error && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-2xl text-xs font-semibold text-red-700">
            {error}
          </div>
        )}
      </div>

      <div className="px-5 py-4 bg-[var(--bg-card)] border-t border-gray-200 dark:border-white/10 flex gap-3 flex-shrink-0">
        <button
          onClick={onClose}
          disabled={saving}
          className="px-5 py-3.5 rounded-2xl text-sm font-bold text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 disabled:opacity-50 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={submit}
          disabled={saving}
          className="flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] disabled:opacity-60 shadow-[0_4px_14px_rgba(67,56,202,0.3)] transition-colors"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <AlertTriangle size={16} />}
          {saving ? 'Logging…' : 'Log exception'}
        </button>
      </div>
    </>
  );
}

function CashForm({
  job,
  onClose,
  onDone,
}: {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [otp, setOtp] = useState('');
  const [amount, setAmount] = useState(
    job.amount_due != null ? String(job.amount_due) : ''
  );
  const [receipt, setReceipt] = useState('');
  const [branch, setBranch] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!otp.trim()) {
      setError('Ask the customer for their confirmation code.');
      return;
    }
    const parsed = amount.trim() === '' ? null : Number(amount);
    if (parsed !== null && (Number.isNaN(parsed) || parsed < 0)) {
      setError('Enter a valid amount.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const txn = await fieldApi.verifyCashOtp(job.id, {
        otp: otp.trim(),
        amount: parsed,
        receipt_number: receipt.trim() || null,
        branch: branch.trim() || null,
        remarks: remarks.trim() || null,
      });
      onDone(
        `Cash confirmed — ₹${txn.amount.toLocaleString('en-IN')} against ${txn.transaction_ref}.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not verify the code.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="px-5 py-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
        <div className="px-4 py-4 bg-[#171A17] rounded-2xl text-white">
          <div className="text-[10px] uppercase tracking-widest font-bold text-gray-400 dark:text-slate-500">
            Amount to collect
          </div>
          <div className="text-3xl font-bold tracking-tight mt-1">
            ₹{(job.amount_due ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-gray-400 dark:text-slate-500 font-medium mt-1">
            {job.booking_number} · {job.payment_mode?.replace(/_/g, ' ')}
          </div>
        </div>

        <div className="px-3.5 py-3 bg-[var(--brand-light)] border border-[var(--brand-muted)] rounded-2xl text-xs font-semibold text-[var(--brand-hover)] flex items-start gap-2">
          <ShieldCheck size={15} className="mt-0.5 flex-shrink-0" />
          <span>
            The customer received this code by SMS/WhatsApp. Ask them to read it out —
            it is not shown to you anywhere in this app.
          </span>
        </div>

        <div>
          <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
            Customer confirmation code <span className="text-red-500">*</span>
          </label>
          <input
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\s/g, ''))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="••••"
            className="premium-bezel mt-1.5 w-full px-4 py-4 text-center text-2xl font-bold tracking-[0.4em] outline-none focus:border-[var(--brand-muted)] transition-colors"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          <div>
            <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              Amount collected
            </label>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              Receipt no.
            </label>
            <input
              value={receipt}
              onChange={(e) => setReceipt(e.target.value)}
              placeholder="Optional"
              className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
            Branch
          </label>
          <input
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="Depositing branch"
            className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
          />
        </div>

        <div>
          <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
            Remarks
          </label>
          <textarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={2}
            className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] resize-none transition-colors"
          />
        </div>

        {error && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-2xl text-xs font-semibold text-red-700">
            {error}
          </div>
        )}
      </div>

      <div className="px-5 py-4 bg-[var(--bg-card)] border-t border-gray-200 dark:border-white/10 flex gap-3 flex-shrink-0">
        <button
          onClick={onClose}
          disabled={saving}
          className="px-5 py-3.5 rounded-2xl text-sm font-bold text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 disabled:opacity-50 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={submit}
          disabled={saving}
          className="flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold text-white bg-[var(--brand-primary)] hover:bg-[#245C2C] disabled:opacity-60 shadow-[0_4px_14px_rgba(44,110,53,0.3)] transition-colors"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          {saving ? 'Verifying…' : 'Confirm cash'}
        </button>
      </div>
    </>
  );
}

export default function ExceptionSheet({
  job,
  mode,
  onClose,
  onDone,
}: {
  job: RunSheetJob;
  mode: 'ndr' | 'cash';
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const appTheme = useAppTheme();
  return (
    <FullScreenPortal>
    <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-[#F4F6F8] dark:bg-[var(--bg-card)] w-full sm:max-w-lg sm:rounded-3xl rounded-t-3xl max-h-[92dvh] flex flex-col shadow-2xl">
        <div className="px-5 py-4 bg-[var(--bg-card)] border-b border-gray-200 dark:border-white/10 flex items-center justify-between rounded-t-3xl flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === 'cash' ? (
              <BadgeIndianRupee size={18} className="text-[var(--brand-primary)] flex-shrink-0" />
            ) : (
              <AlertTriangle size={18} className="text-[var(--brand-hover)] flex-shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-bold text-[var(--text-primary)] leading-tight">
                {mode === 'cash' ? 'Collect Cash' : 'Log Exception (NDR)'}
              </div>
              <div className="text-xs text-gray-500 dark:text-slate-400 font-medium truncate">
                {job.contact_name} · {job.booking_number}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 -mr-2 text-gray-400 hover:text-gray-900 dark:text-white transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {mode === 'cash' ? (
          <CashForm job={job} onClose={onClose} onDone={onDone} />
        ) : (
          <NdrForm job={job} onClose={onClose} onDone={onDone} />
        )}
      </div>
    </div>
    </FullScreenPortal>
  );
}
