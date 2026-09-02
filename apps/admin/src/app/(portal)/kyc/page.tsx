'use client';

import { useState, useEffect, useCallback } from 'react';
import { kycApi, KYCDoc } from '@/lib/api';

const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  pending:  { bg: '#fef3c7', color: '#92400e', label: 'Pending' },
  approved: { bg: '#dcfce7', color: '#15803d', label: 'Approved' },
  rejected: { bg: '#fee2e2', color: '#991b1b', label: 'Rejected' },
};

function Badge({ status }: { status: string }) {
  const s = STATUS_BADGE[status] ?? { bg: '#f3f4f6', color: '#374151', label: status };
  return (
    <span style={{
      fontSize: '0.6875rem',
      fontWeight: 700,
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
      background: s.bg,
      color: s.color,
      padding: '2px 8px',
      borderRadius: '2px',
    }}>{s.label}</span>
  );
}

export default function KYCPage() {
  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [filter, setFilter] = useState<string>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<KYCDoc | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [actionError, setActionError] = useState('');

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await kycApi.adminAll(filter === 'all' ? undefined : filter);
      setDocs(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load KYC records');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { fetchDocs(); }, [fetchDocs]);

  const handleReview = async (status: 'approved' | 'rejected') => {
    if (!selectedDoc) return;
    if (status === 'rejected' && !rejectionReason.trim()) {
      setActionError('A rejection reason is required.');
      return;
    }
    setActionError('');
    setProcessing(true);
    try {
      await kycApi.adminReview(selectedDoc.id, {
        status,
        rejection_reason: status === 'rejected' ? rejectionReason.trim() : undefined,
      });
      setSelectedDoc(null);
      setRejectionReason('');
      fetchDocs();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Failed to update KYC status');
    } finally {
      setProcessing(false);
    }
  };

  const filters = ['pending', 'approved', 'rejected', 'all'];

  return (
    <div style={{ padding: '1.5rem', maxWidth: 1100 }}>
      {/* Page header */}
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', marginBottom: '0.25rem' }}>
            KYC Document Verification
          </h1>
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            Review government IDs and business documents submitted by customers for export clearance.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {filters.map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              style={{
                padding: '0.3125rem 0.75rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                border: '1px solid',
                borderRadius: '2px',
                cursor: 'pointer',
                background: filter === f ? '#1d4ed8' : '#fff',
                color: filter === f ? '#fff' : 'var(--text-secondary)',
                borderColor: filter === f ? '#1d4ed8' : 'var(--border-default)',
                textTransform: 'capitalize',
              }}
            >{f}</button>
          ))}
          <button
            onClick={fetchDocs}
            style={{ padding: '0.3125rem 0.625rem', border: '1px solid var(--border-default)', borderRadius: '2px', background: '#fff', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              style={{ animation: loading ? 'spin 0.7s linear infinite' : 'none' }}>
              <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            Refresh
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '1rem' }}>{error}</div>
      )}

      {/* Summary counts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginBottom: '1.25rem' }}>
        {[
          { label: 'Total', count: docs.length, color: '#1d4ed8' },
          { label: 'Pending', count: docs.filter(d => d.status === 'pending').length, color: '#92400e' },
          { label: 'Approved', count: docs.filter(d => d.status === 'approved').length, color: '#15803d' },
          { label: 'Rejected', count: docs.filter(d => d.status === 'rejected').length, color: '#991b1b' },
        ].map(s => (
          <div key={s.label} className="card" style={{ padding: '0.875rem 1rem' }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: s.color }}>{loading ? '—' : s.count}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="card" style={{ overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              style={{ animation: 'spin 0.7s linear infinite', display: 'block', margin: '0 auto 0.5rem' }}>
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
            Loading KYC records...
          </div>
        ) : docs.length === 0 ? (
          <div className="empty-state">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ margin: '0 auto 0.75rem', color: 'var(--text-muted)', display: 'block' }}>
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
            <p>No {filter === 'all' ? '' : filter} KYC submissions found.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Document Type</th>
                  <th>File</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {docs.map(doc => (
                  <tr key={doc.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.8125rem' }}>
                        {doc.user_name || `User #${doc.user_id}`}
                      </div>
                      {doc.user_email && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{doc.user_email}</div>
                      )}
                    </td>
                    <td style={{ fontSize: '0.8125rem', textTransform: 'capitalize' }}>
                      {doc.doc_type.replace(/_/g, ' ')}
                    </td>
                    <td>
                      {doc.file_url ? (
                        <a
                          href={doc.file_url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: '0.8125rem', color: '#1d4ed8', textDecoration: 'none', fontWeight: 500 }}
                        >
                          View document
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: 'inline', marginLeft: 4 }}>
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>
                          </svg>
                        </a>
                      ) : (
                        <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>No file</span>
                      )}
                    </td>
                    <td><Badge status={doc.status} /></td>
                    <td style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {new Date(doc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td>
                      {doc.status === 'pending' ? (
                        <button
                          onClick={() => { setSelectedDoc(doc); setRejectionReason(''); setActionError(''); }}
                          className="btn-primary"
                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.75rem' }}
                        >
                          Review
                        </button>
                      ) : (
                        <button
                          onClick={() => { setSelectedDoc(doc); setRejectionReason(doc.rejection_reason || ''); setActionError(''); }}
                          className="btn-outline"
                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.75rem' }}
                        >
                          Details
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review modal */}
      {selectedDoc && (
        <div className="modal" onClick={() => setSelectedDoc(null)}>
          <div className="modal-inner" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <span>KYC Review — {selectedDoc.doc_type.replace(/_/g, ' ')}</span>
              <button onClick={() => setSelectedDoc(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <div className="modal-body">
              {/* Customer info */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                {[
                  ['Customer', selectedDoc.user_name || `User #${selectedDoc.user_id}`],
                  ['Email', selectedDoc.user_email || '—'],
                  ['Document type', selectedDoc.doc_type.replace(/_/g, ' ')],
                  ['Submitted', new Date(selectedDoc.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px' }}>{k}</div>
                    <div style={{ fontSize: '0.8125rem', color: 'var(--text-primary)', fontWeight: 500 }}>{v}</div>
                  </div>
                ))}
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Status</div>
                <Badge status={selectedDoc.status} />
              </div>

              {selectedDoc.file_url && (
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Document</div>
                  <a href={selectedDoc.file_url} target="_blank" rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.875rem', color: '#1d4ed8', fontWeight: 600, textDecoration: 'none' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
                    </svg>
                    Open document in new tab
                  </a>
                </div>
              )}

              {selectedDoc.status === 'rejected' && selectedDoc.rejection_reason && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '3px', padding: '0.625rem 0.875rem', marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#991b1b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Rejection reason</div>
                  <div style={{ fontSize: '0.8125rem', color: '#b91c1c' }}>{selectedDoc.rejection_reason}</div>
                </div>
              )}

              {selectedDoc.status === 'pending' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: '0.375rem' }}>
                    Rejection reason <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(required only if rejecting)</span>
                  </label>
                  <textarea
                    value={rejectionReason}
                    onChange={e => setRejectionReason(e.target.value)}
                    rows={3}
                    placeholder="Explain why this document was rejected so the customer can resubmit correctly..."
                    style={{ width: '100%', border: '1px solid var(--border-default)', borderRadius: '3px', padding: '0.5rem 0.75rem', fontSize: '0.875rem', color: 'var(--text-primary)', resize: 'vertical', outline: 'none', boxSizing: 'border-box' }}
                    onFocus={e => (e.target.style.borderColor = '#1d4ed8')}
                    onBlur={e => (e.target.style.borderColor = 'var(--border-default)')}
                  />
                </div>
              )}

              {actionError && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '3px', padding: '0.5rem 0.75rem', fontSize: '0.8125rem', color: '#b91c1c', fontWeight: 500, marginTop: '0.75rem' }}>
                  {actionError}
                </div>
              )}
            </div>

            {selectedDoc.status === 'pending' && (
              <div className="modal-footer">
                <button onClick={() => setSelectedDoc(null)} className="btn-outline" disabled={processing}>Cancel</button>
                <button
                  onClick={() => handleReview('rejected')}
                  disabled={processing}
                  style={{ padding: '0.4375rem 1rem', fontSize: '0.875rem', fontWeight: 600, border: 'none', borderRadius: '2px', background: processing ? '#fca5a5' : '#dc2626', color: '#fff', cursor: processing ? 'not-allowed' : 'pointer' }}
                >
                  {processing ? 'Processing...' : 'Reject'}
                </button>
                <button
                  onClick={() => handleReview('approved')}
                  disabled={processing}
                  className="btn-primary"
                >
                  {processing ? 'Processing...' : 'Approve'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        .modal { position: fixed; inset: 0; background: rgba(0,0,0,0.4); z-index: 200; display: flex; align-items: center; justify-content: center; padding: 1rem; }
        .modal-inner { background: white; border-radius: 3px; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,0.15); }
        .modal-header { display: flex; align-items: center; justify-content: space-between; padding: 1rem 1.25rem; border-bottom: 1px solid var(--border-default); font-weight: 700; font-size: 0.9375rem; color: var(--text-primary); }
        .modal-body { padding: 1.25rem; }
        .modal-footer { padding: 1rem 1.25rem; border-top: 1px solid var(--border-default); display: flex; align-items: center; justify-content: flex-end; gap: 0.5rem; }
      `}</style>
    </div>
  );
}
