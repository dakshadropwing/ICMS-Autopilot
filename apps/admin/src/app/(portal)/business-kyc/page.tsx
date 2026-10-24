'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck, CheckCircle2, Clock, XCircle, AlertTriangle, FileText, Upload,
  Loader2, Eye, RefreshCw, Info, ShieldCheck,
} from 'lucide-react';
import { businessKycApi, type BusinessKycChecklist, type BusinessKycItem } from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import PageIntro from '../components/PageIntro';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT = /\.(pdf|jpe?g|png|webp)$/i;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';

function validateFile(file: File): string | null {
  const okType = ALLOWED_TYPES.includes(file.type) || (!file.type && ALLOWED_EXT.test(file.name));
  if (!okType || !ALLOWED_EXT.test(file.name)) {
    return `"${file.name}" is not a supported file type. Please upload a PDF, JPG, PNG or WebP file.`;
  }
  if (file.size === 0) return `"${file.name}" is empty. Please choose a different file.`;
  if (file.size > MAX_BYTES) {
    return `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB, which is over the 10 MB limit. Please upload a smaller file.`;
  }
  return null;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

type DocStatus = 'none' | 'pending' | 'approved' | 'rejected';

const BADGES: Record<DocStatus, { label: string; cls: string; Icon: typeof Clock }> = {
  none:     { label: 'Not submitted', cls: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700', Icon: FileText },
  pending:  { label: 'Under review',  cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20', Icon: Clock },
  approved: { label: 'Verified',      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20', Icon: CheckCircle2 },
  rejected: { label: 'Rejected',      cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20', Icon: XCircle },
};

function StatusBadge({ status }: { status: DocStatus }) {
  const { label, cls, Icon } = BADGES[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${cls}`}>
      <Icon size={12} aria-hidden /> {label}
    </span>
  );
}

function Banner({ data }: { data: BusinessKycChecklist }) {
  const total = data.required_total || 5;
  const pct = Math.min(100, Math.round((data.required_approved / Math.max(total, 1)) * 100));
  let tone = 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200';
  let bar = 'bg-amber-500';
  let Icon = AlertTriangle;
  let text = 'Submit the remaining documents to get verified';
  if (data.status === 'verified') {
    tone = 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200';
    bar = 'bg-emerald-500'; Icon = BadgeCheck; text = 'Your business is verified';
  } else if (data.status === 'in_review') {
    tone = 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-500/10 dark:border-sky-500/30 dark:text-sky-200';
    bar = 'bg-sky-500'; Icon = Clock; text = "We're reviewing your documents";
  } else if (data.status === 'action_needed') {
    tone = 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200';
    bar = 'bg-rose-500'; Icon = XCircle;
    text = `Action needed — ${data.rejected} document${data.rejected === 1 ? ' was' : 's were'} rejected`;
  }
  return (
    <div className={`rounded-2xl border p-4 sm:p-5 mb-6 ${tone}`}>
      <div role="status" aria-live="polite" className="flex items-start gap-3">
        <Icon size={20} className="mt-0.5 shrink-0" aria-hidden />
        <p className="font-bold text-base min-w-0 break-words">{text}</p>
      </div>
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs font-semibold mb-1.5 gap-2">
          <span>{data.required_approved} of {total} required documents verified</span>
          <span>{pct}%</span>
        </div>
        <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden"
          role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={data.required_approved}
          aria-label="Required documents verified">
          <div className={`h-full rounded-full transition-all ${bar}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function DocCard({ item, canUpload, onUploaded }: { item: BusinessKycItem; canUpload: boolean; onUploaded: (msg: string) => void }) {
  const doc = item.document;
  const status: DocStatus = doc ? doc.status : 'none';
  const showUpload = canUpload && (!doc || doc.status === 'rejected');
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const [viewError, setViewError] = useState<string | null>(null);
  const inputId = `bkyc-file-${item.doc_type}`;

  const submit = async (file: File | undefined | null) => {
    if (!file || uploading) return;
    const problem = validateFile(file);
    if (problem) { setError(problem); return; }
    setError(null);
    setUploading(true);
    try {
      await businessKycApi.upload(item.doc_type, file);
      onUploaded(`${item.label} uploaded. It is now waiting for review.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const view = async () => {
    if (!doc || viewing) return;
    setViewing(true);
    setViewError(null);
    try {
      const blob = await businessKycApi.fetchFile(doc.id);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank', 'noopener');
      if (!win) {
        setViewError('Your browser blocked the new tab. Allow pop-ups for this site and try again.');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setViewError(e instanceof Error ? e.message : 'Could not open the file.');
    } finally {
      setViewing(false);
    }
  };

  return (
    <li className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 sm:p-5 shadow-[var(--shadow-xs)] min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-[var(--text-primary)] break-words">{item.label}</h3>
            <span className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border ${item.required
              ? 'text-rose-700 border-rose-200 bg-rose-50 dark:text-rose-300 dark:bg-rose-500/10 dark:border-rose-500/20'
              : 'text-[var(--text-muted)] border-[var(--border-default)]'}`}>
              {item.required ? 'Required' : 'Optional'}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)] break-words">{item.description}</p>
        </div>
        <StatusBadge status={status} />
      </div>

      {doc && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] px-3 py-2">
          <FileText size={16} className="shrink-0 text-[var(--text-muted)]" aria-hidden />
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate font-medium text-[var(--text-primary)]" title={doc.file_name ?? undefined}>{doc.file_name ?? 'Uploaded file'}</div>
            {doc.uploaded_at && <div className="text-xs text-[var(--text-muted)]">Uploaded {fmtDate(doc.uploaded_at)}</div>}
          </div>
          <button type="button" onClick={view} disabled={viewing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60">
            {viewing ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Eye size={14} aria-hidden />}
            View<span className="sr-only"> {item.label}</span>
          </button>
        </div>
      )}
      {viewError && <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400">{viewError}</p>}

      {doc?.status === 'rejected' && (
        <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="font-semibold">Rejected{doc.rejection_reason ? `: ${doc.rejection_reason}` : ''}</p>
          <p className="mt-0.5 text-xs opacity-90">Upload a corrected file below</p>
        </div>
      )}

      {showUpload && (
        <div className="mt-3">
          <input ref={inputRef} id={inputId} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1}
            onChange={e => submit(e.target.files?.[0])} />
          <div
            role="button" tabIndex={0} aria-disabled={uploading}
            aria-label={`Upload ${item.label}. Drop a file here or press Enter to browse.`}
            onClick={() => !uploading && inputRef.current?.click()}
            onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !uploading) { e.preventDefault(); inputRef.current?.click(); } }}
            onDragOver={e => { e.preventDefault(); if (!uploading) setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); submit(e.dataTransfer.files?.[0]); }}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] ${
              drag ? 'border-[var(--brand-primary)] bg-[var(--brand-light)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'} ${uploading ? 'opacity-70 cursor-wait' : ''}`}>
            {uploading ? (
              <>
                <Loader2 size={22} className="animate-spin text-[var(--brand-primary)]" aria-hidden />
                <span className="text-sm font-medium text-[var(--text-primary)]">Uploading…</span>
              </>
            ) : (
              <>
                <Upload size={22} className="text-[var(--text-muted)]" aria-hidden />
                <span className="text-sm text-[var(--text-primary)]">
                  Drag and drop a file here, or <span className="font-semibold underline">browse</span>
                </span>
                <span className="text-xs text-[var(--text-muted)]">PDF, JPG, PNG or WebP, up to 10 MB</span>
              </>
            )}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400 break-words">{error}</p>}
        </div>
      )}
    </li>
  );
}

export default function BusinessKycPage() {
  const { user } = useAuth();
  const canUpload = user?.role === 'admin';
  const [data, setData] = useState<BusinessKycChecklist | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const d = await businessKycApi.get();
      setData(d);
      try { sessionStorage.setItem('icms_bkyc_status', JSON.stringify({ status: d.status, at: Date.now() })); } catch { /* ignore */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load business verification.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  const handleUploaded = (msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
    load(true);
  };

  return (
    <div className="crm-smooth min-w-0 max-w-4xl w-full mx-auto">
      <PageIntro
        icon={ShieldCheck}
        title="Business verification"
        description="Verify your business with the documents below."
        actions={
          <button type="button" onClick={() => load()} disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden /> Refresh
          </button>
        }
      />

      <p className="text-sm text-[var(--text-secondary)] mb-6">
        We ask every agency to verify its business so that customers, partners and payouts can be trusted on the platform.
        ShippySoft reviews documents, usually within a few working days, and you will see the result on this page.
      </p>

      {!canUpload && !loading && !error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-secondary)]">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span>This is a read-only view. Only your organisation&apos;s administrators can upload documents.</span>
        </div>
      )}

      <div aria-live="polite" className="min-h-0">
        {notice && (
          <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden /> <span>{notice}</span>
          </div>
        )}
      </div>

      {loading && !data ? (
        <div aria-busy="true" aria-label="Loading business verification" className="space-y-4">
          <div className="h-24 rounded-2xl bg-[var(--bg-surface-hover)] animate-pulse" />
          {[0, 1, 2].map(i => <div key={i} className="h-32 rounded-2xl bg-[var(--bg-surface-hover)] animate-pulse" />)}
        </div>
      ) : error && !data ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="font-semibold">Couldn&apos;t load business verification</p>
          <p className="mt-1 text-sm break-words">{error}</p>
          <button type="button" onClick={() => load()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
            <RefreshCw size={14} aria-hidden /> Try again
          </button>
        </div>
      ) : data ? (
        <>
          <Banner data={data} />
          {error && <p role="alert" className="mb-3 text-xs text-rose-600 dark:text-rose-400">Could not refresh: {error}</p>}
          <ul className="space-y-4">
            {data.items.map(item => (
              <DocCard key={item.doc_type} item={item} canUpload={canUpload} onUploaded={handleUploaded} />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
