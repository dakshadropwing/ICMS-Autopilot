'use client';

import { useState, useEffect, useCallback } from 'react';
import { kycApi, KYCDoc, KYCUpdateRequest, getApiBaseUrl } from '@/lib/api';
import {
  RefreshCw, ShieldCheck, AlertCircle, CheckCircle, XCircle,
  ExternalLink, FileText, X, Check, ArrowRightLeft, FileUp
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';

const STATUS_STYLES: Record<string, { pill: string; label: string }> = {
  pending:  { pill: 'bg-[var(--brand-light)] dark:bg-emerald-500/10 text-[var(--brand-hover)] dark:text-emerald-300 border-[var(--brand-hover)] dark:border-emerald-500/30',  label: 'Pending' },
  approved: { pill: 'bg-green-100 dark:bg-green-500/10 text-green-800 dark:text-green-300 border-green-200 dark:border-green-500/30',  label: 'Approved' },
  rejected: { pill: 'bg-red-100 dark:bg-red-500/10 text-red-800 dark:text-red-300 border-red-200 dark:border-red-500/30', label: 'Rejected' },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { pill: 'bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-slate-300 border-gray-200 dark:border-white/10', label: status };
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

function DocPreviewBlock({ fileUrl, fileName, mimeType }: { fileUrl: string; fileName?: string | null; mimeType?: string | null }) {
  if (!fileUrl) {
    return (
      <div className="text-xs text-gray-400 dark:text-slate-500 italic py-4 text-center bg-gray-50 dark:bg-white/5 rounded-2xl border border-dashed border-gray-200 dark:border-white/10">
        No document file available
      </div>
    );
  }

  const docUrl = resolveDocUrl(fileUrl);
  const isPdf = Boolean(
    fileUrl.toLowerCase().includes('.pdf') ||
    fileName?.toLowerCase().endsWith('.pdf') ||
    mimeType === 'application/pdf' ||
    fileUrl.startsWith('data:application/pdf')
  );
  const isImage = Boolean(
    fileUrl.match(/\.(jpeg|jpg|png|gif|webp|svg)/i) ||
    fileName?.match(/\.(jpeg|jpg|png|gif|webp|svg)$/i) ||
    fileUrl.startsWith('data:image') ||
    mimeType?.startsWith('image/')
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500">Preview</div>
        <span className="text-[11px] font-semibold text-gray-500 dark:text-slate-400 truncate max-w-[200px]">
          {fileName || (isPdf ? 'PDF Document' : 'Document')}
        </span>
      </div>

      <div className="bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-white/10 p-2 flex flex-col items-center justify-center min-h-[220px] max-h-[320px] overflow-hidden">
        {isPdf ? (
          <div className="premium-bezel w-full h-72 flex flex-col overflow-hidden">
            <iframe
              src={`${docUrl}#view=FitH&toolbar=0`}
              title={fileName || 'PDF Preview'}
              className="w-full flex-1 border-0"
            />
          </div>
        ) : isImage ? (
          <div className="w-full max-h-72 flex items-center justify-center p-2">
            <img
              src={docUrl}
              alt={fileName || 'Document Preview'}
              className="max-h-68 max-w-full object-contain rounded-xl shadow-xs"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          </div>
        ) : (
          <div className="text-center p-6">
            <FileText size={40} className="mx-auto text-[var(--brand-hover)] mb-2" />
            <p className="text-sm font-bold text-gray-800">{fileName || 'Attached Document'}</p>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">Click below to open and review the file</p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => openDocInNewTab(fileUrl, fileName || 'KYC_Document')}
          className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[var(--brand-light)] border border-[var(--brand-hover)] text-[var(--brand-hover)] text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-emerald-100/70 transition-colors cursor-pointer"
        >
          <ExternalLink size={13} /> Open in New Tab
        </button>
        <a
          href={docUrl}
          download={fileName || 'kyc_document'}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-slate-300 text-xs font-bold px-3 py-2.5 rounded-xl transition-colors"
          title="Download Document"
        >
          Download
        </a>
      </div>
    </div>
  );
}

export default function KYCPage() {
  const [activeTab, setActiveTab] = useState<'verification' | 'updation'>('verification');
  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [updateRequests, setUpdateRequests] = useState<KYCUpdateRequest[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Selected for review
  const [selectedDoc, setSelectedDoc] = useState<KYCDoc | null>(null);
  const [selectedUpdateRequest, setSelectedUpdateRequest] = useState<KYCUpdateRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [actionError, setActionError] = useState('');

  // Fetch all KYC data
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (activeTab === 'verification') {
        const [verificationData, updateData] = await Promise.all([
          kycApi.adminAll(filter === 'all' ? undefined : filter),
          kycApi.adminUpdateRequests().catch(() => [] as KYCUpdateRequest[]),
        ]);
        setDocs(verificationData);
        setUpdateRequests(updateData);
      } else {
        const [updateData, verificationData] = await Promise.all([
          kycApi.adminUpdateRequests(filter === 'all' ? undefined : filter),
          kycApi.adminAll().catch(() => [] as KYCDoc[]),
        ]);
        setUpdateRequests(updateData);
        setDocs(verificationData);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load KYC records');
    } finally {
      setLoading(false);
    }
  }, [activeTab, filter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Review normal KYC document
  const handleReviewDoc = async (status: 'approved' | 'rejected') => {
    if (!selectedDoc) return;
    if (status === 'rejected' && !rejectionReason.trim()) {
      setActionError('A rejection reason is required when rejecting a document.');
      return;
    }
    if (status === 'approved' && rejectionReason.trim()) {
      setActionError('The rejection reason box must be empty to approve this document.');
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
      fetchData();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Failed to update KYC status');
    } finally {
      setProcessing(false);
    }
  };

  // Review Update Request (Accept / Reject)
  const handleReviewUpdateRequest = async (status: 'approved' | 'rejected') => {
    if (!selectedUpdateRequest) return;
    if (status === 'rejected' && !rejectionReason.trim()) {
      setActionError('A rejection reason is required when rejecting an update request.');
      return;
    }
    if (status === 'approved' && rejectionReason.trim()) {
      setActionError('The rejection reason box must be empty to accept this document.');
      return;
    }
    setActionError('');
    setProcessing(true);
    try {
      await kycApi.adminReviewUpdateRequest(selectedUpdateRequest.id, {
        status,
        rejection_reason: status === 'rejected' ? rejectionReason.trim() : undefined,
      });
      setSelectedUpdateRequest(null);
      setRejectionReason('');
      fetchData();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Failed to process update request');
    } finally {
      setProcessing(false);
    }
  };

  const verificationPendingCount = docs.filter(d => d.status === 'pending').length;
  const updationPendingCount = updateRequests.filter(u => u.status === 'pending').length;

  const currentList = activeTab === 'verification' ? docs : updateRequests;
  const counts = {
    total: currentList.length,
    pending: currentList.filter(d => d.status === 'pending').length,
    approved: currentList.filter(d => d.status === 'approved').length,
    rejected: currentList.filter(d => d.status === 'rejected').length,
  };

  const FILTERS = ['pending', 'approved', 'rejected', 'all'];

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={ShieldCheck}
        title="KYC Document Verification"
        description="Review government IDs, business documents, and document update requests submitted by customers."
        stat={`${verificationPendingCount + updationPendingCount} total pending`}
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
            <button onClick={fetchData} className="btn-outline cursor-pointer">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      {/* ── Main Tab Navigation: Verification Queue vs Updation Queue ─────────── */}
      <div className="flex items-center gap-2 border-b border-gray-200 dark:border-white/10 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('verification')}
          className={`premium-bezel flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${ activeTab === 'verification' ? 'bg-[var(--brand-primary)] text-white ' : ' hover:bg-gray-100 dark:hover:bg-white/5 text-gray-700 dark:text-slate-300 ' }`}
        >
          <ShieldCheck size={16} />
          <span>Document Verification</span>
          {verificationPendingCount > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'verification' ? 'bg-white dark:bg-[var(--bg-card)] text-[var(--brand-hover)]' : 'bg-emerald-100 text-emerald-800 dark:text-emerald-300'
            }`}>
              {verificationPendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('updation')}
          className={`premium-bezel flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${ activeTab === 'updation' ? 'bg-[var(--brand-primary)] text-white ' : ' hover:bg-gray-100 dark:hover:bg-white/5 text-gray-700 dark:text-slate-300 ' }`}
        >
          <ArrowRightLeft size={16} />
          <span>Updation Queue</span>
          {updationPendingCount > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'updation' ? 'bg-white dark:bg-[var(--bg-card)] text-[var(--brand-hover)]' : 'bg-amber-100 text-amber-900 dark:text-amber-300'
            }`}>
              {updationPendingCount}
            </span>
          )}
        </button>
      </div>

      {/* Summary stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: activeTab === 'verification' ? 'Total Submissions' : 'Total Updates', count: counts.total, color: 'text-[var(--brand-hover)] dark:text-emerald-300', bg: 'bg-[var(--brand-light)] dark:bg-emerald-500/10' },
          { label: 'Pending Review',  count: counts.pending,  color: 'text-[var(--brand-hover)] dark:text-emerald-300', bg: 'bg-[var(--brand-light)] dark:bg-emerald-500/10' },
          { label: 'Approved', count: counts.approved, color: 'text-green-700 dark:text-green-300', bg: 'bg-green-50 dark:bg-green-500/10' },
          { label: 'Rejected', count: counts.rejected, color: 'text-red-700 dark:text-red-300',   bg: 'bg-red-50 dark:bg-red-500/10' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-2xl p-4 border border-gray-100 dark:border-white/10`}>
            <div className={`text-2xl font-extrabold ${s.color}`}>{loading ? '—' : s.count}</div>
            <div className="text-xs text-gray-500 dark:text-slate-400 font-semibold mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Error Banner */}
      {error && (
        <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl p-4 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
          <AlertCircle size={16} className="flex-shrink-0" /> {error}
        </div>
      )}

      {/* ── Table View ────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[var(--bg-card)] rounded-[2rem] border border-[#E1E6E1] shadow-[0_8px_30px_rgb(0,0,0,0.06)] overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-48">
            <RefreshCw size={24} className="animate-spin text-[var(--brand-hover)] mb-2" />
            <p className="text-xs text-gray-400 dark:text-slate-500 font-bold uppercase">Loading Records…</p>
          </div>
        ) : activeTab === 'verification' ? (
          /* ── Verification Table ────────────────────────────────────────────── */
          docs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-gray-400 dark:text-slate-500">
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
                    <tr key={doc.id} className="hover:bg-gray-50 dark:hover:bg-white/5/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-gray-900 dark:text-white">{doc.user_name || `User #${doc.user_id}`}</div>
                        {doc.user_email && (
                          <div className="text-xs text-gray-500 dark:text-slate-400">{doc.user_email}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs font-bold uppercase text-[var(--brand-hover)]">
                        {doc.doc_type.replace(/_/g, ' ')}
                      </td>
                      <td className="px-6 py-4">
                        {doc.file_url ? (
                          <button
                            type="button"
                            onClick={() => openDocInNewTab(doc.file_url, doc.file_name || 'KYC_Document')}
                            className="inline-flex items-center gap-1 text-[var(--brand-hover)] hover:underline font-semibold text-xs cursor-pointer"
                          >
                            {doc.file_name || 'View File'} <ExternalLink size={11} />
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-slate-500">No file</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(doc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => { setSelectedDoc(doc); setRejectionReason(doc.status === 'pending' ? '' : doc.rejection_reason || ''); setActionError(''); }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                            doc.status === 'pending'
                              ? 'bg-[var(--brand-primary)] hover:bg-[#23582a] text-white'
                              : 'bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-slate-300'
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
          )
        ) : (
          /* ── Updation Queue Table ──────────────────────────────────────────── */
          updateRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-gray-400 dark:text-slate-500">
              <ArrowRightLeft size={36} className="mb-3 text-gray-300" />
              <p className="font-medium">No {filter !== 'all' ? filter : ''} KYC update requests found in queue</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="bg-[#131720] text-[10px] text-white uppercase tracking-[0.2em]">
                    <th className="px-6 py-3 font-semibold">Customer</th>
                    <th className="px-6 py-3 font-semibold">Document</th>
                    <th className="px-6 py-3 font-semibold">Reason for Change</th>
                    <th className="px-6 py-3 font-semibold">Current Doc</th>
                    <th className="px-6 py-3 font-semibold">New Replacement</th>
                    <th className="px-6 py-3 font-semibold">Status</th>
                    <th className="px-6 py-3 font-semibold">Requested</th>
                    <th className="px-6 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {updateRequests.map(req => (
                    <tr key={req.id} className="hover:bg-gray-50 dark:hover:bg-white/5/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-gray-900 dark:text-white">{req.user_name || `User #${req.user_id}`}</div>
                        {req.user_email && (
                          <div className="text-xs text-gray-500 dark:text-slate-400">{req.user_email}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs font-bold uppercase text-[var(--brand-hover)]">
                        {req.doc_type.replace(/_/g, ' ')}
                      </td>
                      <td className="px-6 py-4 max-w-xs">
                        <p className="text-xs text-gray-800 font-medium truncate" title={req.reason}>
                          {req.reason}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        {req.existing_doc_file_url ? (
                          <button
                            type="button"
                            onClick={() => openDocInNewTab(req.existing_doc_file_url!, req.existing_doc_file_name || 'Old_Document')}
                            className="inline-flex items-center gap-1 text-gray-600 dark:text-slate-400 hover:text-black hover:underline font-semibold text-xs cursor-pointer"
                          >
                            {req.existing_doc_file_name || 'View Old Doc'} <ExternalLink size={11} />
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-slate-500">N/A</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {req.file_url ? (
                          <button
                            type="button"
                            onClick={() => openDocInNewTab(req.file_url, req.file_name || 'New_Document')}
                            className="inline-flex items-center gap-1 text-[var(--brand-hover)] hover:underline font-semibold text-xs cursor-pointer"
                          >
                            {req.file_name || 'View New Doc'} <ExternalLink size={11} />
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400 dark:text-slate-500">No file</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(req.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => {
                            setSelectedUpdateRequest(req);
                            setRejectionReason(req.status === 'pending' ? '' : req.rejection_reason || '');
                            setActionError('');
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                            req.status === 'pending'
                              ? 'bg-[var(--brand-primary)] hover:bg-[#23582a] text-white'
                              : 'bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-slate-300'
                          }`}
                        >
                          {req.status === 'pending' ? 'Review' : 'Details'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* ── Document Verification Review Modal (Approve / Reject) ────────────────────── */}
      {selectedDoc && (
        <PortalModal onClose={() => setSelectedDoc(null)}>
          <div className="premium-bezel relative w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 dark:border-white/10">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  KYC Review — <span className="text-[var(--brand-hover)] uppercase">{selectedDoc.doc_type.replace(/_/g, ' ')}</span>
                </h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                  Uploaded by {selectedDoc.user_name || selectedDoc.user_email || `User #${selectedDoc.user_id}`}
                </p>
              </div>
              <button
                onClick={() => setSelectedDoc(null)}
                className="p-1.5 rounded-xl text-gray-400 dark:text-slate-500 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Customer</span>
                  <span className="font-semibold text-gray-900 dark:text-white">{selectedDoc.user_name || 'N/A'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Email</span>
                  <span className="text-gray-700 dark:text-slate-300 truncate block">{selectedDoc.user_email || '—'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Document Type</span>
                  <span className="font-semibold text-gray-900 dark:text-white uppercase">{selectedDoc.doc_type.replace(/_/g, ' ')}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Submitted</span>
                  <span className="text-gray-700 dark:text-slate-300">
                    {new Date(selectedDoc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 mb-1.5">Status</div>
                <StatusBadge status={selectedDoc.status} />
              </div>

              <DocPreviewBlock
                fileUrl={selectedDoc.file_url}
                fileName={selectedDoc.file_name}
                mimeType={(selectedDoc as any).mime_type}
              />

              {selectedDoc.status === 'rejected' && selectedDoc.rejection_reason && (
                <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1">Rejection Reason</div>
                  <p className="text-sm text-red-800 dark:text-red-300">{selectedDoc.rejection_reason}</p>
                </div>
              )}

              {selectedDoc.status === 'pending' && (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-500 dark:text-slate-400 tracking-wider mb-1.5">
                      Rejection Reason <span className="font-normal normal-case text-gray-400 dark:text-slate-500">(required only if rejecting)</span>
                    </label>
                    <textarea
                      value={rejectionReason}
                      onChange={e => {
                        setRejectionReason(e.target.value);
                        if (actionError) setActionError('');
                      }}
                      rows={3}
                      placeholder="e.g. Image blurry, name mismatch with booking..."
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)] resize-none"
                    />
                    {rejectionReason.trim().length > 0 && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1">
                        Rejection reason box must be empty to approve.
                      </p>
                    )}
                  </div>

                  {actionError && (
                    <div className="flex items-center gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
                      <AlertCircle size={14} className="flex-shrink-0" /> {actionError}
                    </div>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      disabled={processing || !rejectionReason.trim()}
                      onClick={() => handleReviewDoc('rejected')}
                      title={!rejectionReason.trim() ? "Enter a rejection reason to reject" : undefined}
                      className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle size={15} /> {processing ? 'Processing…' : 'Reject'}
                    </button>
                    <button
                      type="button"
                      disabled={processing || rejectionReason.trim().length > 0}
                      onClick={() => handleReviewDoc('approved')}
                      title={rejectionReason.trim().length > 0 ? "Clear the rejection reason box to approve" : undefined}
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle size={15} /> {processing ? 'Processing…' : 'Approve'}
                    </button>
                  </div>
                </>
              )}

              {selectedDoc.status !== 'pending' && (
                <button
                  onClick={() => setSelectedDoc(null)}
                  className="w-full border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </PortalModal>
      )}

      {/* ── KYC Update Request Review Modal (Accept / Reject) ────────────────── */}
      {selectedUpdateRequest && (
        <PortalModal onClose={() => setSelectedUpdateRequest(null)}>
          <div className="premium-bezel relative w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 dark:border-white/10">
              <div className="flex items-center gap-2">
                <ArrowRightLeft size={18} className="text-[var(--brand-hover)]" />
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    Review KYC Update Request — <span className="text-[var(--brand-hover)] uppercase">{selectedUpdateRequest.doc_type.replace(/_/g, ' ')}</span>
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                    Requested by {selectedUpdateRequest.user_name || selectedUpdateRequest.user_email || `User #${selectedUpdateRequest.user_id}`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedUpdateRequest(null)}
                className="p-1.5 rounded-xl text-gray-400 dark:text-slate-500 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Customer</span>
                  <span className="font-semibold text-gray-900 dark:text-white">{selectedUpdateRequest.user_name || 'N/A'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Email</span>
                  <span className="text-gray-700 dark:text-slate-300 truncate block">{selectedUpdateRequest.user_email || '—'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Document Type</span>
                  <span className="font-semibold text-gray-900 dark:text-white uppercase">{selectedUpdateRequest.doc_type.replace(/_/g, ' ')}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 text-[10px] block">Requested Date</span>
                  <span className="text-gray-700 dark:text-slate-300">
                    {new Date(selectedUpdateRequest.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                </div>
              </div>

              {/* Customer's statement / reason */}
              <div className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-2xl p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Customer's Reason for Update
                </div>
                <p className="text-sm text-slate-800 dark:text-white font-medium whitespace-pre-wrap">
                  &ldquo;{selectedUpdateRequest.reason}&rdquo;
                </p>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500 mb-1.5">Request Status</div>
                <StatusBadge status={selectedUpdateRequest.status} />
              </div>

              {/* Side by side comparison: Old Doc vs New Replacement Doc */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Old Doc */}
                <div className="border border-gray-200 dark:border-white/10 rounded-2xl p-3.5 bg-gray-50 dark:bg-white/5">
                  <div className="text-xs font-bold text-gray-600 dark:text-slate-400 mb-2 flex items-center justify-between">
                    <span>1. Current Approved Document</span>
                    <span className="text-[10px] uppercase font-bold bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-slate-300 px-2 py-0.5 rounded-full">Current</span>
                  </div>
                  {selectedUpdateRequest.existing_doc_file_url ? (
                    <DocPreviewBlock
                      fileUrl={selectedUpdateRequest.existing_doc_file_url}
                      fileName={selectedUpdateRequest.existing_doc_file_name || 'Current_Document'}
                      mimeType={selectedUpdateRequest.existing_doc_mime_type}
                    />
                  ) : (
                    <div className="premium-bezel h-40 flex items-center justify-center text-xs text-gray-400 dark:text-slate-500 border-gray-200 dark:border-white/10">
                      No previous document on file
                    </div>
                  )}
                </div>

                {/* New Replacement Doc */}
                <div className="border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-3.5 bg-emerald-50 dark:bg-emerald-500/10">
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-2 flex items-center justify-between">
                    <span>2. New Document (Replacement)</span>
                    <span className="text-[10px] uppercase font-bold bg-emerald-100 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full">New</span>
                  </div>
                  <DocPreviewBlock
                    fileUrl={selectedUpdateRequest.file_url}
                    fileName={selectedUpdateRequest.file_name || 'New_Replacement_Doc'}
                    mimeType={selectedUpdateRequest.mime_type}
                  />
                </div>
              </div>

              {selectedUpdateRequest.status === 'rejected' && selectedUpdateRequest.rejection_reason && (
                <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1">Rejection Reason</div>
                  <p className="text-sm text-red-800 dark:text-red-300">{selectedUpdateRequest.rejection_reason}</p>
                </div>
              )}

              {selectedUpdateRequest.status === 'pending' && (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-500 dark:text-slate-400 tracking-wider mb-1.5">
                      Rejection Reason <span className="font-normal normal-case text-gray-400 dark:text-slate-500">(required only if rejecting)</span>
                    </label>
                    <textarea
                      value={rejectionReason}
                      onChange={e => {
                        setRejectionReason(e.target.value);
                        if (actionError) setActionError('');
                      }}
                      rows={2}
                      placeholder="e.g. New document copy is incomplete or invalid..."
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)] resize-none"
                    />
                    {rejectionReason.trim().length > 0 && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1">
                        Rejection reason box must be empty to accept.
                      </p>
                    )}
                  </div>

                  {actionError && (
                    <div className="flex items-center gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
                      <AlertCircle size={14} className="flex-shrink-0" /> {actionError}
                    </div>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      disabled={processing || !rejectionReason.trim()}
                      onClick={() => handleReviewUpdateRequest('rejected')}
                      title={!rejectionReason.trim() ? "Enter a rejection reason to reject" : undefined}
                      className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle size={15} /> {processing ? 'Processing…' : 'Reject Update Request'}
                    </button>
                    <button
                      type="button"
                      disabled={processing || rejectionReason.trim().length > 0}
                      onClick={() => handleReviewUpdateRequest('approved')}
                      title={rejectionReason.trim().length > 0 ? "Clear the rejection reason box to accept" : undefined}
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2.5 rounded-xl font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle size={15} /> {processing ? 'Processing…' : 'Accept & Update Document'}
                    </button>
                  </div>
                </>
              )}

              {selectedUpdateRequest.status !== 'pending' && (
                <button
                  onClick={() => setSelectedUpdateRequest(null)}
                  className="w-full border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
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
