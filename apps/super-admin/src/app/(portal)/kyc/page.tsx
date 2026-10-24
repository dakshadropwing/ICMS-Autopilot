'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  ShieldCheck, CheckCircle2, XCircle, Clock, Search, RefreshCw, Eye, EyeOff, X as XIcon,
  ArrowLeft, ExternalLink, FileText, ChevronDown, ChevronRight, Loader2, Mail,
} from 'lucide-react';
import { superadminApi, BusinessKycOverviewRow, TenantBusinessKyc, BusinessKycDocRow } from '@/lib/api';
import { PageHeader, ErrorState, EmptyState, Skeleton, useToast } from '@/components/ui';
import KycStatusBadge from '@/components/KycStatusBadge';

type Status = BusinessKycOverviewRow['status'];
type Filter = 'all' | 'in_review' | 'action_needed' | 'verified' | 'not_started';
type Item = TenantBusinessKyc['items'][number];

const STATUS_ORDER: Record<string, number> = { in_review: 0, action_needed: 1, incomplete: 2, verified: 3, not_started: 4 };
const QUICK_REASONS = ['Image is blurry', 'Document expired', 'Name does not match', 'Wrong document type'];

function errMsg(e: unknown, fallback: string) {
  return e instanceof Error && e.message ? e.message : fallback;
}

function relTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

function fmtSize(n: number | null | undefined) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function DocBadge({ status }: { status: BusinessKycDocRow['status'] }) {
  if (status === 'approved') return <span className="badge badge-success"><CheckCircle2 size={11} /> Approved</span>;
  if (status === 'rejected') return <span className="badge badge-error"><XCircle size={11} /> Rejected</span>;
  return <span className="badge badge-warning"><Clock size={11} /> Pending</span>;
}

/* ── Modal (portal, role=dialog, Esc to close) ─────────────────────────── */
function Modal({
  title, onClose, children, footer, busy,
}: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; busy?: boolean }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) closeRef.current(); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [busy]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={() => { if (!busy) onClose(); }} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
      <div
        role="dialog" aria-modal="true" aria-label={title}
        className="panel"
        style={{ position: 'relative', width: '100%', maxWidth: 480, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', padding: 20 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>{title}</h2>
          <button className="btn btn-sm btn-secondary" aria-label="Close dialog" onClick={onClose} disabled={busy}><XIcon size={14} /></button>
        </div>
        {children}
        <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

/* ── Inline preview ────────────────────────────────────────────────────── */
function InlinePreview({ doc, onClose }: { doc: BusinessKycDocRow; onClose: () => void }) {
  const [state, setState] = useState<{ url: string; mime: string } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';
    setLoading(true);
    setError('');
    setState(null);
    superadminApi.fetchKYCDocument(doc.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, mime: blob.type || doc.mime_type || '' });
      })
      .catch((e) => { if (!cancelled) setError(errMsg(e, 'Unknown error')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, doc.mime_type, attempt]);

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-subtle)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid var(--border)' }}>
        <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Preview</span>
        <button className="btn btn-xs btn-secondary" onClick={onClose} aria-label="Close preview"><EyeOff size={12} /> Close</button>
      </div>
      <div style={{ minHeight: 120 }}>
        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32, color: 'var(--text-3)', fontSize: 13 }}>
            <Loader2 size={16} className="animate-spin" /> Loading document…
          </div>
        )}
        {error && (
          <div role="alert" style={{ padding: 16, color: 'var(--error-text)', fontSize: 13 }}>
            This file could not be opened ({error}). It may have been removed or the download failed.
            <div style={{ marginTop: 8 }}>
              <button className="btn btn-xs btn-secondary" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
            </div>
          </div>
        )}
        {state && state.mime.startsWith('image/') && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={state.url} alt={doc.file_name || doc.label} style={{ maxWidth: '100%', maxHeight: 520, display: 'block', margin: '0 auto' }} />
        )}
        {state && !state.mime.startsWith('image/') && (
          state.mime === 'application/pdf' ? (
            <iframe src={state.url} title={doc.file_name || doc.label} style={{ width: '100%', height: 520, border: 'none' }} />
          ) : (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-2)' }}>
              This file type ({state.mime || 'unknown'}) cannot be previewed.{' '}
              <a href={state.url} download={doc.file_name || 'document'} style={{ color: 'var(--info-text)', textDecoration: 'underline' }}>Download it</a>
            </div>
          )
        )}
      </div>
    </div>
  );
}

/* ── Checklist item card ───────────────────────────────────────────────── */
function ItemCard({
  item, busy, onApprove, onReject,
}: { item: Item; busy: boolean; onApprove: (d: BusinessKycDocRow) => void; onReject: (d: BusinessKycDocRow, label: string) => void }) {
  const [showPreview, setShowPreview] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const doc = item.document;
  const accent =
    doc?.status === 'approved' ? 'var(--success-border)' :
    doc?.status === 'rejected' ? 'var(--error-border)' :
    doc?.status === 'pending' ? 'var(--warning-border)' : 'var(--border)';

  return (
    <div className="panel" style={{ padding: 14, borderLeft: `3px solid ${accent}`, minWidth: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 600, color: 'var(--text-1)', fontSize: 14 }}>{item.label}</span>
        <span className={`badge ${item.required ? 'badge-neutral' : 'badge-info'}`}>{item.required ? 'Required' : 'Optional'}</span>
        {doc && <span style={{ marginLeft: 'auto' }}><DocBadge status={doc.status} /></span>}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{item.description}</p>

      {!doc ? (
        <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, background: 'var(--surface-subtle)', border: '1px dashed var(--border)', fontSize: 13, color: 'var(--text-3)' }}>
          Not submitted yet — {item.required ? 'required for verification' : 'optional, not needed for verification'}.
        </div>
      ) : (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minWidth: 0 }}>
            <FileText size={18} style={{ color: 'var(--text-4)', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, color: 'var(--text-1)', fontWeight: 500, wordBreak: 'break-all' }}>{doc.file_name || 'Unnamed file'}</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                {[fmtSize(doc.size_bytes), doc.uploaded_by ? `by ${doc.uploaded_by}` : '', doc.uploaded_at ? fmtDate(doc.uploaded_at) : ''].filter(Boolean).join(' · ')}
              </div>
              {doc.status !== 'pending' && doc.reviewed_by && (
                <div style={{ fontSize: 12, color: 'var(--text-4)' }}>Reviewed by {doc.reviewed_by}{doc.reviewed_at ? ` · ${fmtDate(doc.reviewed_at)}` : ''}</div>
              )}
            </div>
          </div>
          {doc.status === 'rejected' && doc.rejection_reason && (
            <div style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--error-bg)', color: 'var(--error-text)', border: '1px solid var(--error-border)' }}>
              Rejected: {doc.rejection_reason}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="btn btn-sm btn-secondary" onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
              {showPreview ? <EyeOff size={12} /> : <Eye size={12} />}{showPreview ? 'Hide preview' : 'Preview'}
            </button>
            {doc.status !== 'approved' && (
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => onApprove(doc)} aria-label={`Approve ${item.label}`}>
                <CheckCircle2 size={12} />Approve
              </button>
            )}
            {doc.status !== 'rejected' && (
              <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => onReject(doc, item.label)} aria-label={`Reject ${item.label}`}>
                <XCircle size={12} />Reject
              </button>
            )}
          </div>
          {showPreview && <InlinePreview key={doc.id} doc={doc} onClose={() => setShowPreview(false)} />}
        </div>
      )}

      {item.history.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button
            className="btn btn-xs btn-ghost" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}
            style={{ paddingLeft: 0 }}
          >
            {showHistory ? <ChevronDown size={12} /> : <ChevronRight size={12} />}Earlier attempts ({item.history.length})
          </button>
          {showHistory && (
            <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {item.history.map((h) => (
                <li key={h.id} style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
                  <div style={{ color: 'var(--text-2)', wordBreak: 'break-all' }}>
                    {h.file_name || 'Unnamed file'} <span style={{ color: 'var(--text-4)' }}>· {fmtDate(h.uploaded_at)}</span>
                  </div>
                  <div style={{ color: 'var(--error-text)', marginTop: 2 }}>
                    Rejected{h.reviewed_by ? ` by ${h.reviewed_by}` : ''}: {h.rejection_reason || 'No reason recorded'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */
export default function BusinessVerificationPage() {
  const toast = useToast();
  const [rows, setRows] = useState<BusinessKycOverviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [detail, setDetail] = useState<TenantBusinessKyc | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const detailReq = useRef(0);

  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<{ doc: BusinessKycDocRow; label: string } | null>(null);
  const [reason, setReason] = useState('');
  const [approveAll, setApproveAll] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkError, setBulkError] = useState('');

  const loadQueue = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      setRows(await superadminApi.listBusinessKyc());
    } catch (e) {
      setError(errMsg(e, 'Failed to load business verification queue'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: number, quiet = false) => {
    const req = ++detailReq.current;
    if (!quiet) setDetailLoading(true);
    setDetailError('');
    try {
      const d = await superadminApi.getTenantBusinessKyc(id);
      if (req === detailReq.current) setDetail(d);
    } catch (e) {
      if (req === detailReq.current) setDetailError(errMsg(e, 'Failed to load this agency'));
    } finally {
      if (req === detailReq.current) setDetailLoading(false);
    }
  }, []);

  useEffect(() => { loadQueue(); }, [loadQueue]);

  const select = (id: number) => {
    setSelectedId(id);
    setDetail(null);
    loadDetail(id);
  };
  const back = () => { detailReq.current++; setSelectedId(null); setDetail(null); setDetailError(''); };

  const refreshAll = () => {
    loadQueue(true);
    if (selectedId != null) loadDetail(selectedId, true);
  };

  const counts = useMemo(() => {
    const c = { in_review: 0, action_needed: 0, verified: 0, not_started: 0 };
    for (const r of rows) if (r.status in c) c[r.status as keyof typeof c]++;
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => (filter === 'all' ? true : r.status === filter))
      .filter((r) => !q || r.tenant_name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q))
      .sort((a, b) => {
        const so = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
        if (so) return so;
        const ta = a.last_submitted_at ? new Date(a.last_submitted_at).getTime() : Infinity;
        const tb = b.last_submitted_at ? new Date(b.last_submitted_at).getTime() : Infinity;
        if (ta !== tb) return ta - tb;
        return a.tenant_name.localeCompare(b.tenant_name);
      });
  }, [rows, filter, search]);

  const anySubmitted = rows.some((r) => r.status !== 'not_started');

  const review = async (docId: number, status: 'approved' | 'rejected', rejection_reason?: string) => {
    await superadminApi.reviewKYCDocument(docId, { status, rejection_reason });
  };

  const doApprove = async (doc: BusinessKycDocRow) => {
    if (busy || selectedId == null) return;
    setBusy(true);
    try {
      await review(doc.id, 'approved');
      toast.success('Document approved', doc.label);
      refreshAll();
    } catch (e) {
      toast.error('Could not approve document', errMsg(e, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const reasonTrim = reason.trim();
  const doReject = async () => {
    if (busy || !rejecting || reasonTrim.length < 5) return;
    setBusy(true);
    try {
      await review(rejecting.doc.id, 'rejected', reasonTrim);
      toast.success('Document rejected', `${rejecting.label} — the agency will be asked to re-upload.`);
      setRejecting(null);
      setReason('');
      refreshAll();
    } catch (e) {
      toast.error('Could not reject document', errMsg(e, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const pendingItems = useMemo(
    () => (detail ? detail.items.filter((i) => i.document?.status === 'pending') : []),
    [detail],
  );

  const doApproveAll = async () => {
    if (busy || pendingItems.length === 0) return;
    setBusy(true);
    setBulkError('');
    const total = pendingItems.length;
    let done = 0;
    setProgress({ done, total });
    let failed = false;
    for (const it of pendingItems) {
      try {
        await review(it.document!.id, 'approved');
        done++;
        setProgress({ done, total });
      } catch (e) {
        failed = true;
        setBulkError(`Stopped at “${it.label}” after ${done} of ${total}: ${errMsg(e, 'request failed')}`);
        break;
      }
    }
    setBusy(false);
    refreshAll();
    if (!failed) {
      toast.success('All pending documents approved', `${done} approved`);
      setApproveAll(false);
      setProgress(null);
    } else {
      toast.error('Bulk approval stopped', `${done} of ${total} approved before the error.`);
    }
  };

  const requiredPct = detail && detail.required_total > 0 ? Math.round((detail.required_approved / detail.required_total) * 100) : 0;

  const chip = (key: Filter, label: string, n: number | null) => (
    <button
      key={key}
      onClick={() => setFilter((f) => (f === key && key !== 'all' ? 'all' : key))}
      aria-pressed={filter === key}
      className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-secondary'}`}
    >
      {label}{n != null ? ` (${n})` : ''}
    </button>
  );

  return (
    <div className="space-y-5" style={{ minWidth: 0 }}>
      <PageHeader
        title="Business verification"
        subtitle="Agencies submit their business documents from their admin panel. Nothing goes live-verified until it is reviewed here."
        actions={
          <button onClick={refreshAll} className="btn btn-secondary" disabled={loading}>
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} role="group" aria-label="Filter by status">
        {chip('in_review', 'In review', counts.in_review)}
        {chip('action_needed', 'Action needed', counts.action_needed)}
        {chip('verified', 'Verified', counts.verified)}
        {chip('not_started', 'Not started', counts.not_started)}
        {filter !== 'all' && chip('all', 'Show all', rows.length)}
      </div>

      {error && <ErrorState compact message={error} onRetry={() => loadQueue()} />}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4">
          <div className="panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-24" /><Skeleton className="h-3 w-48" />
              </div>
            ))}
          </div>
          <div className="panel hidden lg:block" style={{ padding: 20 }}><Skeleton className="h-6 w-1/3" /><Skeleton className="h-3 w-1/2 mt-3" /></div>
        </div>
      ) : !error && !anySubmitted && rows.length === 0 ? (
        <div className="panel">
          <EmptyState icon={ShieldCheck} title="No agencies have submitted verification documents yet" description="Agencies appear here once they upload business documents from their admin panel." />
        </div>
      ) : !error && (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
          {/* Queue */}
          <div className={`panel ${selectedId != null ? 'hidden lg:block' : ''}`} style={{ overflow: 'hidden', minWidth: 0 }}>
            <div style={{ padding: 10, borderBottom: '1px solid var(--border)', position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 20, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} aria-hidden="true" />
              <input
                type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search agency name…" aria-label="Search agencies" className="input"
                style={{ paddingLeft: 32, width: '100%' }}
              />
            </div>
            {visible.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No agencies match" description="Try a different status filter or search term." />
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 'calc(100vh - 320px)', minHeight: 120, overflowY: 'auto' }}>
                {visible.map((r) => {
                  const active = r.tenant_id === selectedId;
                  return (
                    <li key={r.tenant_id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <button
                        onClick={() => select(r.tenant_id)}
                        aria-current={active ? 'true' : undefined}
                        style={{
                          display: 'block', width: '100%', textAlign: 'left', padding: '12px 14px', cursor: 'pointer',
                          background: active ? 'var(--surface-subtle)' : 'transparent', border: 'none',
                          boxShadow: active ? 'inset 3px 0 0 var(--info-text)' : 'none', color: 'inherit',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.tenant_name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-4)' }}>{r.slug}</div>
                          </div>
                          <KycStatusBadge status={r.status} />
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>
                          {r.required_approved} of {r.required_total} required verified
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-4)', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                          {r.pending > 0 && <span style={{ color: 'var(--warning-text)' }}>{r.pending} pending</span>}
                          {r.rejected > 0 && <span style={{ color: 'var(--error-text)' }}>{r.rejected} rejected</span>}
                          <span>{r.last_submitted_at ? `Submitted ${relTime(r.last_submitted_at)}` : 'Nothing submitted'}</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Workspace */}
          <div className={selectedId == null ? 'hidden lg:block' : ''} style={{ minWidth: 0 }}>
            {selectedId == null ? (
              <div className="panel">
                <EmptyState icon={ShieldCheck} title="Select an agency" description="Choose an agency from the queue to review its business documents." />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="lg:hidden">
                <button className="btn btn-sm btn-secondary" onClick={back} style={{ alignSelf: 'flex-start' }}>
                  <ArrowLeft size={13} />Back to queue
                </button>
                </div>

                {detailError && <ErrorState compact message={detailError} onRetry={() => loadDetail(selectedId)} />}

                {detailLoading && !detail && (
                  <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <Skeleton className="h-6 w-1/2" /><Skeleton className="h-3 w-1/3" /><Skeleton className="h-2 w-full" />
                    {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
                  </div>
                )}

                {detail && (
                  <>
                    <div className="panel" style={{ padding: 16 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                        <div style={{ minWidth: 0 }}>
                          <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-1)', wordBreak: 'break-word' }}>{detail.tenant_name}</h2>
                          {detail.tenant_email && (
                            <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 4, wordBreak: 'break-all' }}>
                              <Mail size={12} aria-hidden="true" />{detail.tenant_email}
                            </div>
                          )}
                        </div>
                        <KycStatusBadge status={detail.status} />
                      </div>
                      <div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-2)' }}>
                        {detail.required_approved} of {detail.required_total} required documents approved
                      </div>
                      <div
                        role="progressbar" aria-valuemin={0} aria-valuemax={detail.required_total} aria-valuenow={detail.required_approved}
                        aria-label="Required documents approved"
                        style={{ height: 6, borderRadius: 999, background: 'var(--surface-subtle)', border: '1px solid var(--border)', overflow: 'hidden', marginTop: 6 }}
                      >
                        <div style={{ width: `${requiredPct}%`, height: '100%', background: 'var(--success-text)', transition: 'width 200ms' }} />
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                        <Link href={`/tenants/${detail.tenant_id}`} className="btn btn-sm btn-secondary">
                          <ExternalLink size={12} />Open agency
                        </Link>
                        <button
                          className="btn btn-sm btn-primary" disabled={busy || pendingItems.length === 0}
                          onClick={() => { setBulkError(''); setProgress(null); setApproveAll(true); }}
                        >
                          <CheckCircle2 size={12} />Approve all pending ({pendingItems.length})
                        </button>
                      </div>
                    </div>

                    {detail.items.map((it) => (
                      <ItemCard
                        key={it.doc_type} item={it} busy={busy}
                        onApprove={doApprove}
                        onReject={(d, label) => { setReason(''); setRejecting({ doc: d, label }); }}
                      />
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {rejecting && (
        <Modal
          title={`Reject ${rejecting.label}`} busy={busy}
          onClose={() => setRejecting(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setRejecting(null)} disabled={busy}>Cancel</button>
              <button className="btn btn-danger" onClick={doReject} disabled={busy || reasonTrim.length < 5}>
                {busy && <Loader2 size={13} className="animate-spin" />}Reject document
              </button>
            </>
          }
        >
          <label htmlFor="kyc-reject-reason" style={{ fontSize: 13, color: 'var(--text-2)', display: 'block', marginBottom: 6 }}>
            Reason (shown to the agency, at least 5 characters)
          </label>
          <textarea
            id="kyc-reject-reason" className="input" autoFocus
            style={{ width: '100%', minHeight: 90 }} maxLength={500}
            value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="Explain what is wrong so the agency can fix it"
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4, color: reasonTrim.length < 5 ? 'var(--error-text)' : 'var(--text-4)' }}>
            <span>{reasonTrim.length < 5 ? `${5 - reasonTrim.length} more character${5 - reasonTrim.length === 1 ? '' : 's'} needed` : 'Looks good'}</span>
            <span>{reason.length}/500</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {QUICK_REASONS.map((q) => (
              <button key={q} type="button" className="btn btn-xs btn-secondary" onClick={() => setReason(q)}>{q}</button>
            ))}
          </div>
        </Modal>
      )}

      {approveAll && detail && (
        <Modal
          title="Approve all pending documents" busy={busy}
          onClose={() => { setApproveAll(false); setProgress(null); setBulkError(''); }}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => { setApproveAll(false); setProgress(null); setBulkError(''); }} disabled={busy}>
                {bulkError ? 'Close' : 'Cancel'}
              </button>
              <button className="btn btn-primary" onClick={doApproveAll} disabled={busy || pendingItems.length === 0}>
                {busy && <Loader2 size={13} className="animate-spin" />}
                {bulkError ? 'Retry remaining' : `Approve ${pendingItems.length}`}
              </button>
            </>
          }
        >
          <p style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 8 }}>
            These documents from <strong>{detail.tenant_name}</strong> will be approved one by one. Make sure you have viewed each of them.
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-1)' }}>
            {pendingItems.map((i) => (
              <li key={i.doc_type} style={{ wordBreak: 'break-word' }}>
                {i.label} <span style={{ color: 'var(--text-4)' }}>— {i.document?.file_name || 'file'}</span>
              </li>
            ))}
          </ul>
          {progress && (
            <div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-2)' }} aria-live="polite">
              Approved {progress.done} of {progress.total}…
            </div>
          )}
          {bulkError && (
            <div role="alert" style={{ marginTop: 10, fontSize: 13, padding: '8px 10px', borderRadius: 8, background: 'var(--error-bg)', color: 'var(--error-text)', border: '1px solid var(--error-border)' }}>
              {bulkError}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
