'use client';

import { useState, useEffect, useCallback } from 'react';
import { kycApi, KYCDoc, KYCUpdateRequest, KYCValidationResult, getApiBaseUrl } from '@/lib/api';
import {
  RefreshCw, ShieldCheck, AlertCircle, CheckCircle, XCircle,
  ExternalLink, FileText, X, Check, ArrowRightLeft, FileUp, Clock,
  Users, UserCheck, Truck, Building2, Search, UserCog,
  Zap, Sparkles, Bot, Layers
} from 'lucide-react';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';
import { IconChip, Tone } from './crm/CrmDashboardPanels';
import BusinessKycSection from './BusinessKycSection';
import { KycDossiersWorkspace, KycVerificationAgentPanel } from './KycDossierPanels';

const STATUS_STYLES: Record<string, { pill: string; label: string }> = {
  pending:  { pill: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',  label: 'Pending' },
  approved: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',  label: 'Approved' },
  rejected: { pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',      label: 'Rejected' },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { pill: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700', label: status };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${s.pill}`}>
      {s.label}
    </span>
  );
}

function normalizeRole(role?: string | null): 'customer' | 'pickup_executive' | 'driver' | 'staff' {
  if (!role || role === 'customer') return 'customer';
  if (role === 'pickup_executive') return 'pickup_executive';
  if (role === 'driver') return 'driver';
  return 'staff';
}

const ROLE_DISPLAY: Record<string, { label: string; badge: string }> = {
  customer: {
    label: 'Customer',
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
  },
  pickup_executive: {
    label: 'Pickup Executive',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
  },
  driver: {
    label: 'Driver',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20',
  },
  staff: {
    label: 'Internal Staff',
    badge: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20',
  },
};

function RoleBadge({ role }: { role?: string | null }) {
  const norm = normalizeRole(role);
  const cfg = ROLE_DISPLAY[norm] || ROLE_DISPLAY.customer;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${cfg.badge}`}>
      {cfg.label}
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
      <div className="crm-smooth text-xs text-[var(--text-muted)] italic py-4 text-center bg-[var(--bg-hover)] rounded-2xl border border-dashed border-[var(--border-default)]">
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
        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Preview</div>
        <span className="text-[11px] font-semibold text-[var(--text-secondary)] truncate max-w-[200px]">
          {fileName || (isPdf ? 'PDF Document' : 'Document')}
        </span>
      </div>

      <div className="bg-[var(--bg-hover)] rounded-2xl border border-[var(--border-default)] p-2 flex flex-col items-center justify-center min-h-[220px] max-h-[320px] overflow-hidden">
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
            <p className="text-sm font-bold text-[var(--text-primary)]">{fileName || 'Attached Document'}</p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">Click below to open and review the file</p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => openDocInNewTab(fileUrl, fileName || 'KYC_Document')}
          className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[var(--brand-light)] border border-[var(--brand-hover)] text-[var(--brand-hover)] text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-emerald-100/70 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/20 transition-colors cursor-pointer"
        >
          <ExternalLink size={13} /> Open in New Tab
        </button>
        <a
          href={docUrl}
          download={fileName || 'kyc_document'}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center bg-gray-100 dark:bg-gray-500/15 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/15 text-gray-700 dark:text-slate-300 text-xs font-bold px-3 py-2.5 rounded-xl transition-colors"
          title="Download Document"
        >
          Download
        </a>
      </div>
    </div>
  );
}

export default function KycQueueView({ initialMainTab = 'dossiers' }: { initialMainTab?: 'dossiers' | 'individual' | 'business' | 'agent' } = {}) {
  const [mainTab, setMainTab] = useState<'dossiers' | 'individual' | 'business' | 'agent'>(initialMainTab);
  const [activeTab, setActiveTab] = useState<'verification' | 'updation'>('verification');
  const [selectedRole, setSelectedRole] = useState<string>('all');
  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [updateRequests, setUpdateRequests] = useState<KYCUpdateRequest[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [searchQ, setSearchQ] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Selected for review
  const [selectedDoc, setSelectedDoc] = useState<KYCDoc | null>(null);
  const [selectedUpdateRequest, setSelectedUpdateRequest] = useState<KYCUpdateRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [actionError, setActionError] = useState('');

  // AI & Automated Validation State
  const [validationResult, setValidationResult] = useState<KYCValidationResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [autoApproving, setAutoApproving] = useState(false);
  const [batchValidating, setBatchValidating] = useState(false);
  const [batchSummary, setBatchSummary] = useState<{ total: number; auto: number } | null>(null);

  const handleAutoValidate = async (docId: number) => {
    setValidating(true);
    setActionError('');
    try {
      const res = await kycApi.autoValidate(docId);
      setValidationResult(res);
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Auto-validation check failed');
    } finally {
      setValidating(false);
    }
  };

  const handleAutoApprove = async (docId: number) => {
    setAutoApproving(true);
    setActionError('');
    try {
      await kycApi.autoApprove(docId);
      setSelectedDoc(null);
      setValidationResult(null);
      fetchData();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Auto-approval failed');
    } finally {
      setAutoApproving(false);
    }
  };

  const handleBatchAutoValidate = async () => {
    setBatchValidating(true);
    setBatchSummary(null);
    try {
      const res = await kycApi.batchAutoValidate();
      setBatchSummary({ total: res.total_scanned, auto: res.auto_approvable_count });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Batch validation failed');
    } finally {
      setBatchValidating(false);
    }
  };

  // Fetch all KYC data
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [verificationData, updateData] = await Promise.all([
        kycApi.adminAll(),
        kycApi.adminUpdateRequests().catch(() => [] as KYCUpdateRequest[]),
      ]);
      setDocs(verificationData);
      setUpdateRequests(updateData);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load KYC records');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const currentList = activeTab === 'verification' ? docs : updateRequests;

  // Role Breakdown counts across the active queue
  const roleCounts = {
    all: currentList.length,
    customer: currentList.filter(d => normalizeRole(d.user_role) === 'customer').length,
    pickup_executive: currentList.filter(d => normalizeRole(d.user_role) === 'pickup_executive').length,
    driver: currentList.filter(d => normalizeRole(d.user_role) === 'driver').length,
    staff: currentList.filter(d => normalizeRole(d.user_role) === 'staff').length,
  };

  const rolePendingCounts = {
    all: currentList.filter(d => d.status === 'pending').length,
    customer: currentList.filter(d => normalizeRole(d.user_role) === 'customer' && d.status === 'pending').length,
    pickup_executive: currentList.filter(d => normalizeRole(d.user_role) === 'pickup_executive' && d.status === 'pending').length,
    driver: currentList.filter(d => normalizeRole(d.user_role) === 'driver' && d.status === 'pending').length,
    staff: currentList.filter(d => normalizeRole(d.user_role) === 'staff' && d.status === 'pending').length,
  };

  const ROLE_TABS = [
    { id: 'all', label: 'All Roles', count: roleCounts.all, pendingCount: rolePendingCounts.all, icon: Users },
    { id: 'customer', label: 'Customers', count: roleCounts.customer, pendingCount: rolePendingCounts.customer, icon: UserCheck },
    { id: 'pickup_executive', label: 'Pickup Executives', count: roleCounts.pickup_executive, pendingCount: rolePendingCounts.pickup_executive, icon: UserCog },
    { id: 'driver', label: 'Drivers', count: roleCounts.driver, pendingCount: rolePendingCounts.driver, icon: Truck },
    { id: 'staff', label: 'Staff', count: roleCounts.staff, pendingCount: rolePendingCounts.staff, icon: Building2 },
  ];

  // List filtered by active role
  const roleFilteredList = currentList.filter(d => {
    if (selectedRole === 'all') return true;
    return normalizeRole(d.user_role) === selectedRole;
  });

  // KPI counts reflect the active role
  const kpiCounts = {
    total: roleFilteredList.length,
    pending: roleFilteredList.filter(d => d.status === 'pending').length,
    approved: roleFilteredList.filter(d => d.status === 'approved').length,
    rejected: roleFilteredList.filter(d => d.status === 'rejected').length,
  };

  const rolePrefix = selectedRole === 'all' ? '' : `${ROLE_DISPLAY[selectedRole]?.label || ''} `;

  const kpiData: { label: string; value: number; icon: any; tone: Tone }[] = [
    {
      label: activeTab === 'verification' ? `Total ${rolePrefix}Submissions` : `Total ${rolePrefix}Updates`,
      value: kpiCounts.total,
      icon: activeTab === 'verification' ? ShieldCheck : ArrowRightLeft,
      tone: 'indigo',
    },
    {
      label: 'Pending Review',
      value: kpiCounts.pending,
      icon: Clock,
      tone: 'amber',
    },
    {
      label: 'Approved',
      value: kpiCounts.approved,
      icon: CheckCircle,
      tone: 'brand',
    },
    {
      label: 'Rejected',
      value: kpiCounts.rejected,
      icon: XCircle,
      tone: 'red',
    },
  ];

  const FILTERS = ['pending', 'approved', 'rejected', 'all'];

  // Filter helper for documents and update requests
  const filterDoc = (d: KYCDoc) => {
    if (selectedRole !== 'all' && normalizeRole(d.user_role) !== selectedRole) return false;
    if (filter !== 'all' && d.status !== filter) return false;
    if (searchQ.trim()) {
      const q = searchQ.trim().toLowerCase();
      const name = (d.user_name || '').toLowerCase();
      const email = (d.user_email || '').toLowerCase();
      const docType = (d.doc_type || '').toLowerCase();
      if (!name.includes(q) && !email.includes(q) && !docType.includes(q)) return false;
    }
    return true;
  };

  const filterUpdate = (d: KYCUpdateRequest) => {
    if (selectedRole !== 'all' && normalizeRole(d.user_role) !== selectedRole) return false;
    if (filter !== 'all' && d.status !== filter) return false;
    if (searchQ.trim()) {
      const q = searchQ.trim().toLowerCase();
      const name = (d.user_name || '').toLowerCase();
      const email = (d.user_email || '').toLowerCase();
      const docType = (d.doc_type || '').toLowerCase();
      if (!name.includes(q) && !email.includes(q) && !docType.includes(q)) return false;
    }
    return true;
  };

  const filteredDocs: KYCDoc[] = docs.filter(filterDoc);
  const filteredUpdates: KYCUpdateRequest[] = updateRequests.filter(filterUpdate);
  const activeDisplayCount = activeTab === 'verification' ? filteredDocs.length : filteredUpdates.length;

  const verificationPendingCount = docs.filter(d => {
    if (selectedRole === 'all') return d.status === 'pending';
    return normalizeRole(d.user_role) === selectedRole && d.status === 'pending';
  }).length;

  const updationPendingCount = updateRequests.filter(d => {
    if (selectedRole === 'all') return d.status === 'pending';
    return normalizeRole(d.user_role) === selectedRole && d.status === 'pending';
  }).length;

  const totalPendingInQueue = currentList.filter(d => d.status === 'pending').length;

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={ShieldCheck}
        title="KYC Compliance & Verification"
        description="Verify government identity, trade compliance documents, and update requests categorized across customer accounts, riders, and drivers."
        stat={`${totalPendingInQueue} total pending`}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={handleBatchAutoValidate}
              disabled={batchValidating}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold border border-[var(--brand-hover)]/30 text-[var(--brand-hover)] bg-[var(--brand-light)] hover:bg-[var(--brand-hover)]/10 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Run automated heuristic & pattern validation on all pending documents"
            >
              <Zap size={13} className={batchValidating ? 'animate-spin' : 'text-amber-500'} />
              <span>{batchValidating ? 'Validating Queue...' : 'Batch Auto-Validate'}</span>
            </button>
            <button onClick={fetchData} className="btn-outline cursor-pointer">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {/* Top-Level Category Toggle: Dossiers, Individual, Business, KYC Agent */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-default)] pb-1">
        <button
          type="button"
          onClick={() => setMainTab('dossiers')}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
            mainTab === 'dossiers'
              ? 'bg-[var(--brand-primary)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Layers size={14} />
          <span>Compliance Dossiers</span>
        </button>
        <button
          type="button"
          onClick={() => setMainTab('individual')}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
            mainTab === 'individual'
              ? 'bg-[var(--brand-primary)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Users size={14} />
          <span>Individual Accounts KYC</span>
          {totalPendingInQueue > 0 && (
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
              mainTab === 'individual' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
            }`}>
              {totalPendingInQueue}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMainTab('business')}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
            mainTab === 'business'
              ? 'bg-[var(--brand-primary)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Building2 size={14} />
          <span>Business & Enterprise KYC</span>
        </button>
        <button
          type="button"
          onClick={() => setMainTab('agent')}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
            mainTab === 'agent'
              ? 'bg-[var(--brand-primary)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Bot size={14} />
          <span>KYC Verification Agent</span>
        </button>
      </div>

      {mainTab === 'dossiers' ? (
        <KycDossiersWorkspace />
      ) : mainTab === 'agent' ? (
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
          <KycVerificationAgentPanel />
        </div>
      ) : mainTab === 'business' ? (
        <BusinessKycSection />
      ) : (
        <>
      {/* Batch Auto-Validation Summary Banner */}
      {batchSummary && (
        <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} className="text-emerald-600" />
            <span>Automated scan finished: {batchSummary.total} documents examined, {batchSummary.auto} passed verified auto-approval criteria.</span>
          </div>
          <button onClick={() => setBatchSummary(null)} className="text-emerald-600 hover:text-emerald-800 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* ── CRM Contiguous KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpiData.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : c.value}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card (CRM Design) ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        {/* Role Categorization Underline Navigation Tabs */}
        <div className="px-4 pt-2 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/20">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Role Categorization Tabs">
            {ROLE_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedRole(tab.id)}
                  className={`whitespace-nowrap border-b-2 py-3.5 px-1 text-[13px] font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                    selectedRole === tab.id
                      ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                      : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                    selectedRole === tab.id
                      ? 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                      : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                  }`}>
                    {tab.count}
                  </span>
                  {tab.pendingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      {tab.pendingCount} pending
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Secondary Queue Switcher & Filter Controls Row */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* Queue Switcher */}
            <div className="inline-flex rounded-lg border border-[var(--border-soft)] p-0.5 bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setActiveTab('verification')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'verification'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ShieldCheck size={14} />
                <span>Document Verification</span>
                {verificationPendingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {verificationPendingCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('updation')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'updation'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ArrowRightLeft size={14} />
                <span>Updation Queue</span>
                {updationPendingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {updationPendingCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search Input */}
            <div className="relative max-sm:w-full">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search applicants, files..."
                className="w-52 max-sm:w-full pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            {/* Status Segmented Control */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--text-subtle)] font-medium">Status:</span>
              <div className="seg-control">
                {FILTERS.map(f => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`seg-control__item capitalize ${filter === f ? 'seg-control__item--active' : ''}`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {searchQ && (
              <button
                onClick={() => setSearchQ('')}
                className="text-xs text-[var(--brand-primary)] hover:underline font-semibold cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <RefreshCw size={26} className="text-[var(--brand-primary)] animate-spin" />
            <span className="text-xs font-medium">Loading KYC records...</span>
          </div>
        ) : activeTab === 'verification' ? (
          /* ── Verification Table ── */
          filteredDocs.length === 0 ? (
            <div className="p-16 text-center space-y-3">
              <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
                {selectedRole === 'pickup_executive' ? <UserCog size={24} /> :
                 selectedRole === 'driver' ? <Truck size={24} /> :
                 selectedRole === 'staff' ? <Building2 size={24} /> :
                 <ShieldCheck size={24} />}
              </div>
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                {selectedRole === 'pickup_executive' ? 'No Pickup Executive Records' :
                 selectedRole === 'driver' ? 'No Driver Records' :
                 selectedRole === 'staff' ? 'No Internal Staff Records' :
                 selectedRole === 'customer' ? 'No Customer Records' :
                 'No KYC Records Found'}
              </h4>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                {selectedRole === 'pickup_executive'
                  ? 'No KYC submissions from pickup riders in this queue. Required onboarding documents: Aadhaar, PAN Card, and Driving License.'
                  : selectedRole === 'driver'
                  ? 'No KYC submissions from delivery drivers in this queue. Required onboarding documents: Aadhaar, PAN Card, and Commercial Driving License.'
                  : selectedRole === 'staff'
                  ? 'No compliance documents submitted from internal staff members in this queue.'
                  : searchQ
                  ? 'No documents match the search criteria.'
                  : `No ${filter !== 'all' ? filter : ''} KYC records found for ${ROLE_DISPLAY[selectedRole]?.label || 'this role'}.`}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-[13px]">
                <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]/40">
                  <tr>
                    <th className="px-4 py-3 font-medium">Applicant</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Document Type</th>
                    <th className="px-4 py-3 font-medium">File</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {filteredDocs.map(doc => (
                    <tr key={doc.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{doc.user_name || `User #${doc.user_id}`}</div>
                        {doc.user_email && (
                          <div className="text-xs text-[var(--text-muted)]">{doc.user_email}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <RoleBadge role={doc.user_role} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-secondary)]">
                          {doc.doc_type.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {doc.file_url ? (
                          <button
                            type="button"
                            onClick={() => openDocInNewTab(doc.file_url, doc.file_name || 'KYC_Document')}
                            className="inline-flex items-center gap-1.5 text-[var(--brand-primary)] hover:underline font-semibold text-xs cursor-pointer"
                          >
                            <ExternalLink size={12} />
                            <span>{doc.file_name || 'View File'}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">No file</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                        {new Date(doc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => { setSelectedDoc(doc); setRejectionReason(doc.status === 'pending' ? '' : doc.rejection_reason || ''); setActionError(''); }}
                          className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            doc.status === 'pending'
                              ? 'bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white shadow-xs'
                              : 'border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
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
          /* ── Updation Queue Table ── */
          filteredUpdates.length === 0 ? (
            <div className="p-16 text-center space-y-3">
              <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
                <ArrowRightLeft size={24} />
              </div>
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                {selectedRole === 'pickup_executive' ? 'No Rider Update Requests' :
                 selectedRole === 'driver' ? 'No Driver Update Requests' :
                 selectedRole === 'staff' ? 'No Staff Update Requests' :
                 selectedRole === 'customer' ? 'No Customer Update Requests' :
                 'No Update Requests Found'}
              </h4>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                No KYC document update requests found for {ROLE_DISPLAY[selectedRole]?.label || 'this role'} in the current queue.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-[13px]">
                <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]/40">
                  <tr>
                    <th className="px-4 py-3 font-medium">Applicant</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Document</th>
                    <th className="px-4 py-3 font-medium">Reason for Change</th>
                    <th className="px-4 py-3 font-medium">Current Doc</th>
                    <th className="px-4 py-3 font-medium">New Replacement</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Requested</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {filteredUpdates.map(req => (
                    <tr key={req.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{req.user_name || `User #${req.user_id}`}</div>
                        {req.user_email && (
                          <div className="text-xs text-[var(--text-muted)]">{req.user_email}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <RoleBadge role={req.user_role} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-secondary)]">
                          {req.doc_type.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <p className="text-xs text-[var(--text-primary)] font-medium truncate" title={req.reason}>
                          {req.reason}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {req.existing_doc_file_url ? (
                          <button
                            type="button"
                            onClick={() => openDocInNewTab(req.existing_doc_file_url!, req.existing_doc_file_name || 'Old_Document')}
                            className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline font-semibold text-xs cursor-pointer"
                          >
                            <ExternalLink size={11} />
                            <span>{req.existing_doc_file_name || 'View Old'}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">N/A</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {req.file_url ? (
                          <button
                            type="button"
                            onClick={() => openDocInNewTab(req.file_url, req.file_name || 'New_Document')}
                            className="inline-flex items-center gap-1 text-[var(--brand-primary)] hover:underline font-semibold text-xs cursor-pointer"
                          >
                            <ExternalLink size={11} />
                            <span>{req.file_name || 'View New'}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">No file</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                        {new Date(req.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedUpdateRequest(req);
                            setRejectionReason(req.status === 'pending' ? '' : req.rejection_reason || '');
                            setActionError('');
                          }}
                          className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            req.status === 'pending'
                              ? 'bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white shadow-xs'
                              : 'border border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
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

        {/* Footer */}
        {!loading && activeDisplayCount > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {activeDisplayCount} of {roleFilteredList.length} records for {ROLE_DISPLAY[selectedRole]?.label || 'selected role'}</span>
          </div>
        )}
      </div>

      {/* ── Document Verification Review Modal (Approve / Reject) ────────────────────── */}
      {selectedDoc && (
        <PortalModal onClose={() => setSelectedDoc(null)}>
          <div className="premium-bezel relative w-full max-w-lg max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-[var(--border-soft)]">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  KYC Review — <span className="text-[var(--brand-hover)] uppercase">{selectedDoc.doc_type.replace(/_/g, ' ')}</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Uploaded by {selectedDoc.user_name || selectedDoc.user_email || `User #${selectedDoc.user_id}`}
                </p>
              </div>
              <button
                onClick={() => setSelectedDoc(null)}
                className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-gray-100 dark:bg-gray-500/15 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Applicant</span>
                  <span className="font-semibold text-[var(--text-primary)]">{selectedDoc.user_name || 'N/A'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Role</span>
                  <div className="mt-0.5">
                    <RoleBadge role={selectedDoc.user_role} />
                  </div>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Email</span>
                  <span className="text-[var(--text-secondary)] truncate block">{selectedDoc.user_email || '—'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Document Type</span>
                  <span className="font-semibold text-[var(--text-primary)] uppercase">{selectedDoc.doc_type.replace(/_/g, ' ')}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Submitted</span>
                  <span className="text-[var(--text-secondary)]">
                    {new Date(selectedDoc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">Status</div>
                <StatusBadge status={selectedDoc.status} />
              </div>

              <DocPreviewBlock
                fileUrl={selectedDoc.file_url}
                fileName={selectedDoc.file_name}
                mimeType={(selectedDoc as any).mime_type}
              />

              {selectedDoc.status === 'rejected' && selectedDoc.rejection_reason && (
                <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-600 mb-1">Rejection Reason</div>
                  <p className="text-sm text-red-800">{selectedDoc.rejection_reason}</p>
                </div>
              )}

              {selectedDoc.status === 'pending' && (
                <>
                  {/* AI Compliance & Pattern Validation Card */}
                  <div className="p-4 rounded-xl bg-[var(--bg-hover)] border border-[var(--border-default)] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Sparkles size={15} className="text-[var(--brand-hover)]" />
                        <span className="text-xs font-bold text-[var(--text-primary)]">Automated Compliance Validation</span>
                      </div>
                      {validationResult ? (
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-black ${
                          validationResult.risk_level === 'LOW' ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500/30' :
                          validationResult.risk_level === 'MEDIUM' ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-400 border border-amber-300 dark:border-amber-500/30' :
                          'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-400 border border-rose-300 dark:border-rose-500/30'
                        }`}>
                          Score: {validationResult.confidence_score}% · {validationResult.risk_level} RISK
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAutoValidate(selectedDoc.id)}
                          disabled={validating}
                          className="text-xs font-bold text-[var(--brand-hover)] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw size={11} className={validating ? 'animate-spin' : ''} />
                          <span>{validating ? 'Evaluating…' : 'Run Auto-Validation'}</span>
                        </button>
                      )}
                    </div>

                    {validationResult && (
                      <div className="space-y-2 pt-2 border-t border-[var(--border-default)]">
                        <div className="space-y-1">
                          {validationResult.reasons.map((r, i) => (
                            <div key={i} className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                              <Check size={12} className="text-emerald-600 flex-shrink-0" />
                              <span>{r}</span>
                            </div>
                          ))}
                        </div>
                        {validationResult.is_auto_approvable && (
                          <button
                            type="button"
                            disabled={autoApproving}
                            onClick={() => handleAutoApprove(selectedDoc.id)}
                            className="w-full mt-2 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                          >
                            <Zap size={13} className={autoApproving ? 'animate-spin' : ''} />
                            <span>{autoApproving ? 'Approving…' : 'One-Click Auto-Approve (Confidence: ' + validationResult.confidence_score + '%)'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-[var(--text-muted)] tracking-wider mb-1.5">
                      Rejection Reason <span className="font-normal normal-case text-[var(--text-muted)]">(required only if rejecting)</span>
                    </label>
                    <textarea
                      value={rejectionReason}
                      onChange={e => {
                        setRejectionReason(e.target.value);
                        if (actionError) setActionError('');
                      }}
                      rows={3}
                      placeholder="e.g. Image blurry, name mismatch with booking..."
                      className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)] resize-none"
                    />
                    {rejectionReason.trim().length > 0 && (
                      <p className="text-[11px] text-amber-600 font-medium mt-1">
                        Rejection reason box must be empty to approve.
                      </p>
                    )}
                  </div>

                  {actionError && (
                    <div className="flex items-center gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-700 dark:text-red-400">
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
                  className="w-full border border-[var(--border-default)] text-[var(--text-secondary)] py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:bg-gray-500/15 dark:hover:bg-white/5 transition-colors cursor-pointer"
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
          <div className="premium-bezel relative w-full max-w-4xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-[var(--border-soft)]">
              <div className="flex items-center gap-2">
                <ArrowRightLeft size={18} className="text-[var(--brand-hover)]" />
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    Review KYC Update Request — <span className="text-[var(--brand-hover)] uppercase">{selectedUpdateRequest.doc_type.replace(/_/g, ' ')}</span>
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Requested by {selectedUpdateRequest.user_name || selectedUpdateRequest.user_email || `User #${selectedUpdateRequest.user_id}`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedUpdateRequest(null)}
                className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-gray-100 dark:bg-gray-500/15 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Applicant</span>
                  <span className="font-semibold text-[var(--text-primary)]">{selectedUpdateRequest.user_name || 'N/A'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Role</span>
                  <div className="mt-0.5">
                    <RoleBadge role={selectedUpdateRequest.user_role} />
                  </div>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Email</span>
                  <span className="text-[var(--text-secondary)] truncate block">{selectedUpdateRequest.user_email || '—'}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Document Type</span>
                  <span className="font-semibold text-[var(--text-primary)] uppercase">{selectedUpdateRequest.doc_type.replace(/_/g, ' ')}</span>
                </div>
                <div>
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] block">Requested Date</span>
                  <span className="text-[var(--text-secondary)]">
                    {new Date(selectedUpdateRequest.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                </div>
              </div>

              {/* Customer's statement / reason */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Customer's Reason for Update
                </div>
                <p className="text-sm text-[var(--text-primary)] font-medium whitespace-pre-wrap">
                  &ldquo;{selectedUpdateRequest.reason}&rdquo;
                </p>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">Request Status</div>
                <StatusBadge status={selectedUpdateRequest.status} />
              </div>

              {/* Side by side comparison: Old Doc vs New Replacement Doc */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Old Doc */}
                <div className="border border-[var(--border-default)] rounded-2xl p-3.5 bg-[var(--bg-hover)]">
                  <div className="text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center justify-between">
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
                    <div className="premium-bezel h-40 flex items-center justify-center text-xs text-[var(--text-muted)] border-[var(--border-default)]">
                      No previous document on file
                    </div>
                  )}
                </div>

                {/* New Replacement Doc */}
                <div className="border border-emerald-200 dark:border-emerald-500/20 rounded-2xl p-3.5 bg-emerald-50/30 dark:bg-emerald-500/10">
                  <div className="text-xs font-bold text-emerald-800 mb-2 flex items-center justify-between">
                    <span>2. New Document (Replacement)</span>
                    <span className="text-[10px] uppercase font-bold bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 px-2 py-0.5 rounded-full">New</span>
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
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-600 mb-1">Rejection Reason</div>
                  <p className="text-sm text-red-800">{selectedUpdateRequest.rejection_reason}</p>
                </div>
              )}

              {selectedUpdateRequest.status === 'pending' && (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase text-[var(--text-muted)] tracking-wider mb-1.5">
                      Rejection Reason <span className="font-normal normal-case text-[var(--text-muted)]">(required only if rejecting)</span>
                    </label>
                    <textarea
                      value={rejectionReason}
                      onChange={e => {
                        setRejectionReason(e.target.value);
                        if (actionError) setActionError('');
                      }}
                      rows={2}
                      placeholder="e.g. New document copy is incomplete or invalid..."
                      className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)] resize-none"
                    />
                    {rejectionReason.trim().length > 0 && (
                      <p className="text-[11px] text-amber-600 font-medium mt-1">
                        Rejection reason box must be empty to accept.
                      </p>
                    )}
                  </div>

                  {actionError && (
                    <div className="flex items-center gap-2 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-700 dark:text-red-400">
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
                  className="w-full border border-[var(--border-default)] text-[var(--text-secondary)] py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:bg-gray-500/15 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </PortalModal>
      )}
        </>
      )}
    </div>
  );
}
