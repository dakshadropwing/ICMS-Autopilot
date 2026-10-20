'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, CheckCircle2, XCircle, Clock, Search, RefreshCw, Eye, X as XIcon } from 'lucide-react';
import { superadminApi, TenantInfo, KYCDocOut } from '@/lib/api';
import { PageHeader, ErrorState, EmptyState, SkeletonTable, ConfirmModal, useToast } from '@/components/ui';

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';

interface KYCRow extends KYCDocOut {
  tenant_id: number;
  tenant_name: string;
}

export default function KYCPage() {
  const toast = useToast();
  const [rows, setRows] = useState<KYCRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [reviewing, setReviewing] = useState<KYCRow | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ url: string; mimeType: string; docId: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const tenants: TenantInfo[] = await superadminApi.listTenants();
      const flat: KYCRow[] = [];
      // Tenant KYC documents live in the monolith and are fetched one
      // tenant at a time (no cross-tenant listing endpoint exists) -- fan
      // out and tolerate individual failures the same way the Domains page
      // does, rather than letting one unreachable tenant blank the page.
      await Promise.allSettled(
        tenants.slice(0, 50).map(async (t) => {
          try {
            const docs = await superadminApi.listTenantKYC(t.id);
            for (const d of docs) {
              flat.push({ ...d, tenant_id: t.id, tenant_name: t.company_name });
            }
          } catch {
            /* this tenant's KYC list is unavailable right now -- skip it */
          }
        })
      );
      flat.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      setRows(flat);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load KYC documents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!r.tenant_name.toLowerCase().includes(q) && !(r.user_email || '').toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [rows, statusFilter, search]);

  const counts = useMemo(() => ({
    pending: rows.filter((r) => r.status === 'pending').length,
    approved: rows.filter((r) => r.status === 'approved').length,
    rejected: rows.filter((r) => r.status === 'rejected').length,
    all: rows.length,
  }), [rows]);

  const openApprove = (row: KYCRow) => { setReviewing(row); setRejectMode(false); setRejectionReason(''); };
  const openReject = (row: KYCRow) => { setReviewing(row); setRejectMode(true); setRejectionReason(''); };

  const openPreview = async (row: KYCRow) => {
    if (previewLoading === row.id) return;
    setPreviewLoading(row.id);
    try {
      const blob = await superadminApi.fetchKYCDocument(row.id);
      const url = URL.createObjectURL(blob);
      setPreview({ url, mimeType: blob.type || row.mime_type || 'application/octet-stream', docId: row.id });
    } catch (e: unknown) {
      toast.error('Could not load document', e instanceof Error ? e.message : undefined);
    } finally {
      setPreviewLoading(null);
    }
  };

  const closePreview = () => {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const submitReview = async () => {
    if (!reviewing) return;
    if (rejectMode && !rejectionReason.trim()) {
      toast.error('Rejection reason required');
      return;
    }
    setSaving(true);
    try {
      await superadminApi.reviewKYCDocument(reviewing.id, {
        status: rejectMode ? 'rejected' : 'approved',
        rejection_reason: rejectMode ? rejectionReason.trim() : undefined,
      });
      toast.success(rejectMode ? 'Document rejected' : 'Document approved');
      setReviewing(null);
      load();
    } catch (e: unknown) {
      toast.error('Review failed', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const statusBadge = (s: string) => {
    if (s === 'approved') return <span className="badge badge-success"><CheckCircle2 size={11} /> Approved</span>;
    if (s === 'rejected') return <span className="badge badge-error"><XCircle size={11} /> Rejected</span>;
    return <span className="badge badge-warning"><Clock size={11} /> Pending</span>;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="KYC Review"
        subtitle="Compliance documents submitted by tenant staff/customers, across every tenant"
        actions={
          <>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
              <input
                type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tenant or email…" className="input rg-search"
                style={{ paddingLeft: 32, width: 240 }}
              />
            </div>
            <button onClick={load} className="btn btn-secondary">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
            </button>
          </>
        }
      />

      <div style={{ display: 'flex', gap: 8 }}>
        {(['pending', 'approved', 'rejected', 'all'] as StatusFilter[]).map((f) => (
          <button
            key={f}
            onClick={() => setStatusFilter(f)}
            className={`btn btn-sm ${statusFilter === f ? 'btn-primary' : 'btn-secondary'}`}
          >
            {f[0].toUpperCase() + f.slice(1)} ({counts[f]})
          </button>
        ))}
      </div>

      {error && <ErrorState compact message={error} onRetry={load} />}

      {loading ? <SkeletonTable rows={8} /> : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>User</th>
                  <th>Document</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={6}>
                    <EmptyState icon={ShieldCheck} title="No KYC documents found" description="Nothing matches the current filter." />
                  </td></tr>
                ) : filtered.map((r) => (
                  <tr key={`${r.tenant_id}-${r.id}`}>
                    <td style={{ fontWeight: 600, color: 'var(--text-1)' }}>{r.tenant_name}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-2)' }}>{r.user_email || `User #${r.user_id}`}</td>
                    <td style={{ fontSize: 12, textTransform: 'capitalize' }}>{r.doc_type}</td>
                    <td>
                      {statusBadge(r.status)}
                      {r.status === 'rejected' && r.rejection_reason && (
                        <div style={{ fontSize: 12, color: 'var(--text-4)', marginTop: 2 }}>{r.rejection_reason}</div>
                      )}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-4)' }}>{new Date(r.created_at).toLocaleDateString()}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        <button
                          onClick={() => openPreview(r)}
                          className="btn btn-sm btn-secondary"
                          disabled={previewLoading === r.id}
                          title="View submitted document"
                        >
                          <Eye size={12} />
                          {previewLoading === r.id ? 'Loading…' : 'View'}
                        </button>
                        {r.status === 'pending' ? (
                          <>
                            <button onClick={() => openApprove(r)} className="btn btn-sm btn-primary">Approve</button>
                            <button onClick={() => openReject(r)} className="btn btn-sm btn-danger">Reject</button>
                          </>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--text-4)' }}>
                            {r.reviewed_by_email ? `by ${r.reviewed_by_email}` : '—'}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!reviewing}
        title={rejectMode ? 'Reject KYC document' : 'Approve KYC document'}
        description={reviewing ? `${reviewing.tenant_name} — ${reviewing.user_email || `User #${reviewing.user_id}`} (${reviewing.doc_type})` : undefined}
        confirmLabel={rejectMode ? 'Reject' : 'Approve'}
        confirmVariant={rejectMode ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={submitReview}
        onCancel={() => setReviewing(null)}
      >
        {reviewing && (
          <div style={{ marginTop: 12 }}>
            <button
              className="btn btn-sm btn-secondary"
              style={{ marginBottom: 8 }}
              onClick={() => openPreview(reviewing)}
              disabled={previewLoading === reviewing.id}
            >
              <Eye size={12} />
              {previewLoading === reviewing.id ? 'Loading…' : 'View submitted document'}
            </button>
          </div>
        )}
        {rejectMode && (
          <textarea
            className="input"
            style={{ width: '100%', minHeight: 80, marginTop: 8 }}
            placeholder="Reason for rejection (required, shown to the tenant)"
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
          />
        )}
      </ConfirmModal>

      {/* Document preview overlay */}
      {preview && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            padding: 24,
          }}
          onClick={closePreview}
        >
          <div
            style={{
              background: 'var(--surface-1)', borderRadius: 10,
              width: '100%', maxWidth: 900, maxHeight: '90vh',
              display: 'flex', flexDirection: 'column', overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 16px', borderBottom: '1px solid var(--border-1)',
            }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>KYC Document Preview</span>
              <button onClick={closePreview} className="btn btn-sm btn-secondary" aria-label="Close preview">
                <XIcon size={14} />
              </button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              {preview.mimeType.startsWith('image/') ? (
                <img
                  src={preview.url}
                  alt="KYC document"
                  style={{ maxWidth: '100%', display: 'block', margin: '0 auto' }}
                />
              ) : (
                <iframe
                  src={preview.url}
                  title="KYC document"
                  style={{ width: '100%', height: '70vh', border: 'none' }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
