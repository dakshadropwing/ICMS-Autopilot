'use client';

import { useState, useEffect, useCallback } from 'react';
import { kycApi, KYCDoc, getApiBaseUrl } from '@/lib/api';
import { RefreshCw, ShieldCheck, AlertCircle, CheckCircle, XCircle, ExternalLink, FileText, X, Check } from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';

const STATUS_STYLES: Record<string, { pill: string; label: string }> = {
  pending:  { pill: 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] border-[var(--brand-tint-border,#C6E6C9)]',  label: 'Pending' },
  approved: { pill: 'bg-green-100 text-green-800 border-green-200',  label: 'Approved' },
  rejected: { pill: 'bg-red-100  text-red-800  border-red-200',      label: 'Rejected' },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { pill: 'bg-gray-100 text-gray-700 border-gray-200', label: status };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${s.pill}`}>
      {s.label}
    </span>
  );
}

function resolveDocUrl(fileUrl: string): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('data:') || fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const path = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
  return `${base}${path}`;
}

function openDocInNewTab(fileUrl: string, fileName: string) {
  if (!fileUrl) return;
  const resolved = resolveDocUrl(fileUrl);
  if (resolved.startsWith('data:')) {
    try {
      const parts = resolved.split(';base64,');
      const contentType = parts[0].split(':')[1];
      const raw = window.atob(parts[1]);
      const uInt8Array = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) uInt8Array[i] = raw.charCodeAt(i);
      const blob = new Blob([uInt8Array], { type: contentType });
      window.open(URL.createObjectURL(blob), '_blank');
    } catch {
      const win = window.open();
      if (win) win.document.write(`<img src="${resolved}" style="max-width:100%;" alt="${fileName}"/>`);
    }
  } else {
    window.open(resolved, '_blank');
  }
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

  const counts = {
    total: docs.length,
    pending: docs.filter(d => d.status === 'pending').length,
    approved: docs.filter(d => d.status === 'approved').length,
    rejected: docs.filter(d => d.status === 'rejected').length,
  };

  const FILTERS = ['pending', 'approved', 'rejected', 'all'];

  return (
    <div className="space-y-6">
      <PageIntro
        icon={ShieldCheck}
        title="KYC Document Verification"
        description="Review government IDs and business documents submitted by customers for export clearance."
        stat={`${counts.pending} pending review`}
        actions={
          <>
            <div className="seg-control">
              {FILTERS.map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`seg-control__item ${filter === f ? 'seg-control__item--active' : ''}`}
                >
                  {f}
                </button>
              ))}
            </div>
            <button onClick={fetchDocs} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      {/* Summary stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total', count: counts.total, color: 'text-[var(--brand-dark,#1A4A22)]',   bg: 'bg-[var(--brand-light,#EAF5EB)]' },
          { label: 'Pending',  count: counts.pending,  color: 'text-[var(--brand-dark,#1A4A22)]', bg: 'bg-[var(--brand-light,#EAF5EB)]' },
          { label: 'Approved', count: counts.approved, color: 'text-green-700', bg: 'bg-green-50' },
          { label: 'Rejected', count: counts.rejected, color: 'text-red-700',   bg: 'bg-red-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-2xl p-4 border border-gray-100`}>
            <div className={`text-2xl font-extrabold ${s.color}`}>{loading ? '—' : s.count}</div>
            <div className="text-xs text-gray-500 font-semibold mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600 text-sm flex items-center gap-2">
          <AlertCircle size={16} className="flex-shrink-0" /> {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-48">
            <RefreshCw size={24} className="animate-spin text-[var(--brand-dark,#1A4A22)] mb-2" />
            <p className="text-xs text-gray-400 font-bold uppercase">Loading KYC Records…</p>
          </div>
        ) : docs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400">
            <ShieldCheck size={36} className="mb-3 text-gray-300" />
            <p className="font-medium">No {filter !== 'all' ? filter : ''} KYC submissions found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="bg-[#131720] text-[10px] text-white uppercase tracking-[0.2em]">
                  <th className="px-6 py-3 font-semibold">Customer</th>
                  <th className="px-6 py-3 font-semibold">Document Type</th>
                  <th className="px-6 py-3 font-semibold">File</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                  <th className="px-6 py-3 font-semibold">Submitted</th>
                  <th className="px-6 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {docs.map(doc => (
                  <tr key={doc.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-gray-900">{doc.user_name || `User #${doc.user_id}`}</div>
                      {doc.user_email && (
                        <div className="text-xs text-gray-500">{doc.user_email}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-xs font-bold uppercase text-[var(--brand-dark,#1A4A22)]">
                      {doc.doc_type.replace(/_/g, ' ')}
                    </td>
                    <td className="px-6 py-4">
                      {doc.file_url ? (
                        <button
                          type="button"
                          onClick={() => openDocInNewTab(doc.file_url, doc.file_name || 'KYC_Document')}
                          className="inline-flex items-center gap-1 text-[var(--brand-dark,#1A4A22)] hover:underline font-semibold text-xs"
                        >
                          {doc.file_name || 'View File'} <ExternalLink size={11} />
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400">No file</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={doc.status} />
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-500 whitespace-nowrap">
                      {new Date(doc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => { setSelectedDoc(doc); setRejectionReason(doc.rejection_reason || ''); setActionError(''); }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                          doc.status === 'pending'
                            ? 'bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] text-white'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                        }`}
                      >
                        {doc.status === 'pending' ? 'Review' : 'Details'}
                      </button>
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
        <PortalModal onClose={() => setSelectedDoc(null)}>
          <div className="relative bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-lg max-h-[90vh] overflow-y-auto">

            {/* Modal header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">
                KYC Review — <span className="uppercase text-[var(--brand-dark,#1A4A22)]">{selectedDoc.doc_type.replace(/_/g, ' ')}</span>
              </h3>
              <button onClick={() => setSelectedDoc(null)} className="text-gray-400 hover:text-gray-700 transition-colors">
                <X size={18} />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">

              {/* Customer info grid */}
              <div className="grid grid-cols-2 gap-4">
                {[
                  ['Customer', selectedDoc.user_name || `User #${selectedDoc.user_id}`],
                  ['Email', selectedDoc.user_email || '—'],
                  ['Document type', selectedDoc.doc_type.replace(/_/g, ' ')],
                  ['Submitted', new Date(selectedDoc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-0.5">{k}</div>
                    <div className="text-sm font-semibold text-gray-800">{v}</div>
                  </div>
                ))}
              </div>

              {/* Status */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">Status</div>
                <StatusBadge status={selectedDoc.status} />
              </div>

              {/* Document preview */}
              {selectedDoc.file_url ? (() => {
                const docUrl = resolveDocUrl(selectedDoc.file_url);
                const isPdf = Boolean(
                  selectedDoc.file_url.toLowerCase().includes('.pdf') ||
                  selectedDoc.file_name?.toLowerCase().endsWith('.pdf') ||
                  selectedDoc.mime_type === 'application/pdf' ||
                  selectedDoc.file_url.startsWith('data:application/pdf')
                );
                const isImage = Boolean(
                  selectedDoc.file_url.match(/\.(jpeg|jpg|png|gif|webp|svg)/i) ||
                  selectedDoc.file_name?.match(/\.(jpeg|jpg|png|gif|webp|svg)$/i) ||
                  selectedDoc.file_url.startsWith('data:image') ||
                  selectedDoc.mime_type?.startsWith('image/')
                );

                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Document Preview</div>
                      <span className="text-[11px] font-semibold text-gray-500 truncate max-w-[200px]">
                        {selectedDoc.file_name || (isPdf ? 'PDF Document' : 'KYC Document')}
                      </span>
                    </div>

                    <div className="bg-gray-50 rounded-2xl border border-gray-200 p-2 flex flex-col items-center justify-center min-h-[260px] overflow-hidden">
                      {isPdf ? (
                        <div className="w-full h-96 flex flex-col rounded-xl overflow-hidden bg-white border border-gray-200">
                          <iframe
                            src={`${docUrl}#view=FitH&toolbar=0`}
                            title={selectedDoc.file_name || 'PDF Preview'}
                            className="w-full flex-1 border-0"
                          />
                        </div>
                      ) : isImage ? (
                        <div className="w-full max-h-96 flex items-center justify-center p-2">
                          <img
                            src={docUrl}
                            alt={selectedDoc.file_name || 'KYC Document'}
                            className="max-h-88 max-w-full object-contain rounded-xl shadow-xs"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        </div>
                      ) : (
                        <div className="text-center p-6">
                          <FileText size={40} className="mx-auto text-[var(--brand-dark,#1A4A22)] mb-2" />
                          <p className="text-sm font-bold text-gray-800">{selectedDoc.file_name || 'Attached Document'}</p>
                          <p className="text-xs text-gray-500 mt-0.5">Click below to open and review the file</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDocInNewTab(selectedDoc.file_url, selectedDoc.file_name || 'KYC_Document')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[var(--brand-light,#EAF5EB)] border border-[var(--brand-tint-border,#C6E6C9)] text-[var(--brand-dark,#1A4A22)] text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-emerald-100/70 transition-colors cursor-pointer"
                      >
                        <ExternalLink size={13} /> Open in New Tab
                      </button>
                      <a
                        href={docUrl}
                        download={selectedDoc.file_name || `kyc_${selectedDoc.doc_type}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold px-3 py-2.5 rounded-xl transition-colors"
                        title="Download Document"
                      >
                        Download
                      </a>
                    </div>
                  </div>
                );
              })() : (
                <div className="text-xs text-gray-400 italic py-4 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                  No document file uploaded
                </div>
              )}

              {/* Rejection reason for already-rejected docs */}
              {selectedDoc.status === 'rejected' && selectedDoc.rejection_reason && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-600 mb-1">Rejection Reason</div>
                  <p className="text-sm text-red-800">{selectedDoc.rejection_reason}</p>
                </div>
              )}

              {/* Review controls — only for pending */}
              {selectedDoc.status === 'pending' && (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-500 tracking-wider mb-1.5">
                      Rejection Reason <span className="font-normal normal-case text-gray-400">(required only if rejecting)</span>
                    </label>
                    <textarea
                      value={rejectionReason}
                      onChange={e => setRejectionReason(e.target.value)}
                      rows={3}
                      placeholder="e.g. Image blurry, name mismatch with booking..."
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] resize-none"
                    />
                  </div>

                  {actionError && (
                    <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-700">
                      <AlertCircle size={14} className="flex-shrink-0" /> {actionError}
                    </div>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleReview('rejected')}
                      className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                      <XCircle size={15} /> {processing ? 'Processing…' : 'Reject'}
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleReview('approved')}
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle size={15} /> {processing ? 'Processing…' : 'Approve'}
                    </button>
                  </div>
                </>
              )}

              {selectedDoc.status !== 'pending' && (
                <button
                  onClick={() => setSelectedDoc(null)}
                  className="w-full border border-gray-200 text-gray-700 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 transition-colors"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
