'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck, CheckCircle2, Clock, XCircle, AlertTriangle, FileText, Upload,
  Loader2, Eye, RefreshCw, Info, ShieldCheck, Download, Check, X, ExternalLink
} from 'lucide-react';
import { businessKycApi, type BusinessKycChecklist, type BusinessKycItem, type BusinessKycDocument } from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import PortalModal from './PortalModal';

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
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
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
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap ${cls}`}>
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
  let text = 'Submit the remaining documents to complete compliance verification';
  if (data.status === 'verified') {
    tone = 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200';
    bar = 'bg-emerald-500'; Icon = BadgeCheck; text = 'Your business regulatory verification is complete';
  } else if (data.status === 'in_review') {
    tone = 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-500/10 dark:border-sky-500/30 dark:text-sky-200';
    bar = 'bg-sky-500'; Icon = Clock; text = 'Compliance documents are awaiting review';
  } else if (data.status === 'action_needed') {
    tone = 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200';
    bar = 'bg-rose-500'; Icon = XCircle;
    text = `Action needed — ${data.rejected} document${data.rejected === 1 ? ' was' : 's were'} rejected`;
  }
  return (
    <div className={`rounded-2xl border p-4 sm:p-5 mb-6 ${tone}`}>
      <div role="status" aria-live="polite" className="flex items-start gap-3">
        <Icon size={20} className="mt-0.5 shrink-0" aria-hidden />
        <div>
          <p className="font-bold text-base min-w-0 break-words">{text}</p>
          <p className="text-xs opacity-90 mt-0.5">
            {data.required_approved} of {total} mandatory regulatory certificates verified
          </p>
        </div>
      </div>
      <div className="mt-3.5">
        <div className="flex items-center justify-between text-xs font-semibold mb-1.5 gap-2">
          <span>Verification Progress</span>
          <span>{pct}%</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden"
          role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={data.required_approved}
          aria-label="Required documents verified">
          <div className={`h-full rounded-full transition-all duration-300 ${bar}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function getFormatHint(docType: string): string | null {
  if (docType === 'biz_gst') return 'Standard 15-character GSTIN (e.g., 22AAAAA0000A1Z5)';
  if (docType === 'biz_pan') return 'Standard 10-character Entity PAN (e.g., ABCDE1234F)';
  if (docType === 'biz_registration') return 'Certificate of Incorporation, ROC, or Shop & Est. Act';
  if (docType === 'biz_address_proof') return 'Electricity / Utility bill or Registered Lease Agreement (< 3 months)';
  return null;
}

interface DocPreviewState {
  item: BusinessKycItem;
  doc: BusinessKycDocument;
  url: string;
}

function DocCard({
  item,
  canUpload,
  canReview,
  onUploaded,
  onReview,
  onOpenPreview,
}: {
  item: BusinessKycItem;
  canUpload: boolean;
  canReview: boolean;
  onUploaded: (msg: string) => void;
  onReview: (docId: number, status: 'approved' | 'rejected', reason?: string) => Promise<void>;
  onOpenPreview: (item: BusinessKycItem, doc: BusinessKycDocument) => void;
}) {
  const doc = item.document;
  const status: DocStatus = doc ? doc.status : 'none';
  const showUpload = canUpload && (!doc || doc.status === 'rejected');
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const inputId = `bkyc-file-${item.doc_type}`;
  const hint = getFormatHint(item.doc_type);

  const submit = async (file: File | undefined | null) => {
    if (!file || uploading) return;
    const problem = validateFile(file);
    if (problem) { setError(problem); return; }
    setError(null);
    setUploading(true);
    try {
      await businessKycApi.upload(item.doc_type, file);
      onUploaded(`${item.label} uploaded successfully. Awaiting compliance review.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleApprove = async () => {
    if (!doc || reviewLoading) return;
    setReviewLoading(true);
    try {
      await onReview(doc.id, 'approved');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleReject = async () => {
    if (!doc || reviewLoading) return;
    if (!rejectReason.trim()) {
      setError('Please provide a reason for rejecting the document.');
      return;
    }
    setReviewLoading(true);
    try {
      await onReview(doc.id, 'rejected', rejectReason.trim());
      setRejecting(false);
      setRejectReason('');
    } finally {
      setReviewLoading(false);
    }
  };

  return (
    <li className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 sm:p-5 shadow-[var(--shadow-xs)] min-w-0 transition-shadow hover:shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-base text-[var(--text-primary)] break-words">{item.label}</h3>
            <span className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border ${item.required
              ? 'text-rose-700 border-rose-200 bg-rose-50 dark:text-rose-300 dark:bg-rose-500/10 dark:border-rose-500/20'
              : 'text-[var(--text-muted)] border-[var(--border-default)]'}`}>
              {item.required ? 'Mandatory' : 'Optional'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)] break-words">{item.description}</p>
          {hint && (
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand-primary)] bg-[var(--brand-light)] px-2 py-0.5 rounded">
              <ShieldCheck size={12} /> {hint}
            </p>
          )}
        </div>
        <StatusBadge status={status} />
      </div>

      {doc && (
        <div className="mt-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--border-subtle)] text-[var(--text-secondary)]">
                <FileText size={18} />
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <div className="truncate font-semibold text-[var(--text-primary)]" title={doc.file_name ?? undefined}>
                  {doc.file_name ?? 'Uploaded Document'}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-[var(--text-muted)] mt-0.5">
                  {doc.uploaded_at && <span>Uploaded: {fmtDate(doc.uploaded_at)}</span>}
                  {doc.uploaded_by && <span>By: {doc.uploaded_by}</span>}
                  {doc.reviewed_by && <span>Reviewer: {doc.reviewed_by}</span>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenPreview(item, doc)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shadow-xs cursor-pointer"
              >
                <Eye size={14} /> Preview
              </button>
            </div>
          </div>

          {/* Admin Review Controls directly on card */}
          {canReview && doc.status === 'pending' && (
            <div className="mt-3 pt-3 border-t border-[var(--border-soft)]">
              {!rejecting ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-muted)]">Compliance Review:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRejecting(true)}
                      disabled={reviewLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/30 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                    >
                      <X size={13} /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={handleApprove}
                      disabled={reviewLoading}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-xs cursor-pointer"
                    >
                      {reviewLoading ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Approve
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 mt-1">
                  <label className="block text-xs font-medium text-rose-700 dark:text-rose-300">
                    Specify reason for rejecting this document:
                  </label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={e => setRejectReason(e.target.value)}
                    placeholder="e.g., Unclear scan, expired registration, mismatching business name..."
                    className="w-full rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-rose-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => { setRejecting(false); setRejectReason(''); }}
                      className="px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleReject}
                      disabled={reviewLoading || !rejectReason.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                    >
                      {reviewLoading ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={13} />} Confirm Rejection
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {doc?.status === 'rejected' && (
        <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="font-bold flex items-center gap-1.5">
            <XCircle size={14} className="shrink-0" />
            Rejected: {doc.rejection_reason || 'Compliance criteria not met'}
          </p>
          <p className="mt-1 opacity-90">Please upload a valid, clear replacement document below.</p>
        </div>
      )}

      {showUpload && (
        <div className="mt-3.5">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={e => submit(e.target.files?.[0])}
          />
          <div
            role="button"
            tabIndex={0}
            aria-disabled={uploading}
            aria-label={`Upload ${item.label}. Drop a file here or press Enter to browse.`}
            onClick={() => !uploading && inputRef.current?.click()}
            onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !uploading) { e.preventDefault(); inputRef.current?.click(); } }}
            onDragOver={e => { e.preventDefault(); if (!uploading) setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); submit(e.dataTransfer.files?.[0]); }}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-4 text-center cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] ${
              drag ? 'border-[var(--brand-primary)] bg-[var(--brand-light)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'} ${uploading ? 'opacity-70 cursor-wait' : ''}`}
          >
            {uploading ? (
              <>
                <Loader2 size={20} className="animate-spin text-[var(--brand-primary)]" aria-hidden />
                <span className="text-xs font-semibold text-[var(--text-primary)]">Uploading document…</span>
              </>
            ) : (
              <>
                <Upload size={20} className="text-[var(--text-muted)]" aria-hidden />
                <span className="text-xs text-[var(--text-primary)]">
                  Drag and drop file here, or <span className="font-bold underline text-[var(--brand-primary)]">browse</span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">PDF, JPG, PNG or WebP (max 10 MB)</span>
              </>
            )}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400 break-words">{error}</p>}
        </div>
      )}
    </li>
  );
}

export default function BusinessKycSection() {
  const { user } = useAuth();
  const canUpload = user?.role === 'admin' || user?.role === 'superadmin';
  const canReview = user?.role === 'admin' || user?.role === 'superadmin';
  const [data, setData] = useState<BusinessKycChecklist | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modal preview state
  const [preview, setPreview] = useState<DocPreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [modalRejecting, setModalRejecting] = useState(false);
  const [modalRejectReason, setModalRejectReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const d = await businessKycApi.get();
      setData(d);
      try { sessionStorage.setItem('icms_bkyc_status', JSON.stringify({ status: d.status, at: Date.now() })); } catch { /* ignore */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load business regulatory verification.');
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

  const handleReview = async (docId: number, status: 'approved' | 'rejected', reason?: string) => {
    try {
      await businessKycApi.review(docId, status, reason);
      setNotice(`Document ${status === 'approved' ? 'approved and verified' : 'rejected successfully'}.`);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 6000);
      if (preview && preview.doc.id === docId) {
        closePreview();
      }
      load(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to update review status.';
      setError(msg);
      throw e;
    }
  };

  const openPreview = async (item: BusinessKycItem, doc: BusinessKycDocument) => {
    setPreviewLoading(true);
    setPreviewError(null);
    setModalRejecting(false);
    setModalRejectReason('');
    try {
      const blob = await businessKycApi.fetchFile(doc.id);
      const url = URL.createObjectURL(blob);
      setPreview({ item, doc, url });
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : 'Could not load document preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    if (preview?.url) {
      URL.revokeObjectURL(preview.url);
    }
    setPreview(null);
    setPreviewError(null);
    setModalRejecting(false);
    setModalRejectReason('');
  };

  const isPdf = preview?.doc.mime_type?.includes('pdf') || preview?.doc.file_name?.toLowerCase().endsWith('.pdf');

  return (
    <div className="crm-smooth min-w-0 max-w-4xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Business Regulatory Compliance</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Verify legal company credentials: GSTIN, Business PAN, Registered Office Address, and Signatory ID.
          </p>
        </div>
        <button
          type="button"
          onClick={() => load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60 shadow-xs cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden /> Refresh
        </button>
      </div>

      {!canUpload && !loading && !error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)]">
          <Info size={16} className="mt-0.5 shrink-0 text-[var(--brand-primary)]" aria-hidden />
          <span>This is a read-only compliance view. Only agency administrators or compliance officers can submit regulatory documents.</span>
        </div>
      )}

      <div aria-live="polite" className="min-h-0">
        {notice && (
          <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 shadow-xs">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden /> <span>{notice}</span>
          </div>
        )}
      </div>

      {loading && !data ? (
        <div aria-busy="true" aria-label="Loading business verification" className="space-y-4">
          <div className="h-28 rounded-2xl bg-[var(--bg-surface-hover)] animate-pulse" />
          {[0, 1, 2, 3].map(i => <div key={i} className="h-28 rounded-2xl bg-[var(--bg-surface-hover)] animate-pulse" />)}
        </div>
      ) : error && !data ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="font-semibold text-sm">Couldn&apos;t load regulatory documents</p>
          <p className="mt-1 text-xs break-words">{error}</p>
          <button
            type="button"
            onClick={() => load()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
          >
            <RefreshCw size={13} aria-hidden /> Try again
          </button>
        </div>
      ) : data ? (
        <>
          <Banner data={data} />
          {error && <p role="alert" className="mb-3 text-xs text-rose-600 dark:text-rose-400">Could not refresh: {error}</p>}
          <ul className="space-y-4">
            {data.items.map(item => (
              <DocCard
                key={item.doc_type}
                item={item}
                canUpload={canUpload}
                canReview={canReview}
                onUploaded={handleUploaded}
                onReview={handleReview}
                onOpenPreview={openPreview}
              />
            ))}
          </ul>
        </>
      ) : null}

      {/* Document Preview & Review Modal */}
      {preview && (
        <PortalModal
          isOpen={true}
          onClose={closePreview}
          title={
            <div className="flex items-center gap-2">
              <ShieldCheck className="text-[var(--brand-primary)]" size={18} />
              <span>{preview.item.label}</span>
            </div>
          }
          subtitle={`Uploaded: ${fmtDate(preview.doc.uploaded_at)} | ${preview.doc.file_name ?? 'Document'}`}
          maxWidth="max-w-4xl"
        >
          <div className="space-y-4">
            <div className="relative rounded-xl border border-[var(--border-default)] bg-zinc-950/5 dark:bg-zinc-900/50 p-2 flex flex-col items-center justify-center min-h-[420px] max-h-[600px] overflow-auto">
              {isPdf ? (
                <iframe
                  src={preview.url}
                  title={preview.doc.file_name ?? 'PDF Preview'}
                  className="w-full h-[520px] rounded-lg border-0 bg-white"
                />
              ) : (
                <img
                  src={preview.url}
                  alt={preview.doc.file_name ?? 'Document'}
                  className="max-h-[520px] max-w-full object-contain rounded-lg shadow-sm"
                />
              )}
            </div>

            {/* Document Details & Quick Info */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-soft)]">
              <div>
                <span className="font-semibold text-[var(--text-primary)]">Status: </span>
                <span className="capitalize font-medium text-[var(--text-secondary)]">{preview.doc.status}</span>
                {preview.doc.uploaded_by && (
                  <span className="ml-3 text-[var(--text-muted)]">By: {preview.doc.uploaded_by}</span>
                )}
              </div>
              <a
                href={preview.url}
                download={preview.doc.file_name ?? 'document'}
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
              >
                <Download size={14} /> Download File
              </a>
            </div>

            {/* Admin Review Action in Modal */}
            {canReview && preview.doc.status === 'pending' && (
              <div className="p-3.5 rounded-xl border border-[var(--brand-primary)]/20 bg-[var(--brand-light)]/40">
                {!modalRejecting ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-xs font-bold text-[var(--text-primary)]">Compliance Verification Decision</h4>
                      <p className="text-[11px] text-[var(--text-muted)]">Verify document authenticity against corporate databases.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setModalRejecting(true)}
                        disabled={actionLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                      >
                        <X size={14} /> Reject Document
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setActionLoading(true);
                          try {
                            await handleReview(preview.doc.id, 'approved');
                          } finally {
                            setActionLoading(false);
                          }
                        }}
                        disabled={actionLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-xs cursor-pointer"
                      >
                        {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve & Verify
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <label className="block text-xs font-bold text-rose-700 dark:text-rose-300">
                      Reason for Rejecting Document:
                    </label>
                    <textarea
                      rows={2}
                      value={modalRejectReason}
                      onChange={e => setModalRejectReason(e.target.value)}
                      placeholder="e.g. Document image is illegible or name does not match business registration..."
                      className="w-full rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-zinc-900 p-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-rose-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => { setModalRejecting(false); setModalRejectReason(''); }}
                        className="px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!modalRejectReason.trim()) return;
                          setActionLoading(true);
                          try {
                            await handleReview(preview.doc.id, 'rejected', modalRejectReason.trim());
                          } finally {
                            setActionLoading(false);
                          }
                        }}
                        disabled={actionLoading || !modalRejectReason.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                      >
                        {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />} Confirm Rejection
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </PortalModal>
      )}
    </div>
  );
}
