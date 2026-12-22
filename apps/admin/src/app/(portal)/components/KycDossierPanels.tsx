'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileUp,
  History,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  getApiBaseUrl,
  kycAdminApi,
  staffAdminApi,
  type KycAgentQueryResponse,
  type KycOverviewMetrics,
  type KycSubmissionDetail,
  type KycSubmissionSummary,
} from '@uniex/api-client';
import PortalModal from './PortalModal';
import { IconChip, Tone } from './crm/CrmDashboardPanels';

const ALLOWED_EXT = /\.(pdf|jpe?g|png|webp|heic)$/i;
const MAX_BYTES = 10 * 1024 * 1024;

const SUBMISSION_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  not_submitted: {
    label: 'Not Submitted',
    cls: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
  },
  submitted: {
    label: 'Pending Verification',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20',
  },
  under_review: {
    label: 'Under Review',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20',
  },
  additional_info_required: {
    label: 'Additional Info Required',
    cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/20',
  },
  approved: {
    label: 'Approved',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20',
  },
  rejected: {
    label: 'Rejected',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
  },
  expired: {
    label: 'Expired',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
  },
};

function SubmissionStatusPill({ status }: { status: string }) {
  const cfg = SUBMISSION_STATUS_BADGE[status] || {
    label: status.replace(/_/g, ' '),
    cls: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

function resolveSignedUrl(fileUrl: string): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('data:') || fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  const base = getApiBaseUrl().replace(/\/+$/, '');
  return `${base}${fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`}`;
}

export function KycOverviewRibbon({
  metrics,
  loading,
}: {
  metrics: KycOverviewMetrics | null;
  loading: boolean;
}) {
  const cards: Array<{ label: string; value: number; icon: any; tone: Tone }> = [
    { label: 'Total Submissions', value: metrics?.total_submissions ?? 0, icon: ShieldCheck, tone: 'indigo' },
    { label: 'Pending Verification', value: metrics?.pending_verification ?? 0, icon: Clock, tone: 'amber' },
    { label: 'Under Review', value: metrics?.under_review ?? 0, icon: FileCheck2, tone: 'sky' },
    { label: 'Approved', value: metrics?.approved ?? 0, icon: CheckCircle2, tone: 'brand' },
    { label: 'Rejected', value: metrics?.rejected ?? 0, icon: XCircle, tone: 'rose' },
    { label: 'Incomplete', value: metrics?.incomplete_submissions ?? 0, icon: AlertCircle, tone: 'violet' },
    { label: 'Expired Docs', value: metrics?.expired_documents ?? 0, icon: AlertTriangle, tone: 'rose' },
    { label: 'Expiring Soon', value: metrics?.expiring_soon_documents ?? 0, icon: Clock, tone: 'amber' },
    { label: 'Manual Review', value: metrics?.requiring_manual_review ?? 0, icon: ShieldAlert, tone: 'sky' },
  ];

  return (
    <div className="@container">
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <li key={c.label} className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-3 py-3 text-left">
                <span className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                    {c.label}
                  </span>
                  <IconChip icon={Icon} tone={c.tone} />
                </span>
                <span className="mt-2 text-[22px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  {loading && !metrics ? '—' : c.value}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function KycUploadModal({
  onClose,
  onUploaded,
}: {
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [entityType, setEntityType] = useState<'staff' | 'customer' | 'vendor' | 'carrier' | 'business'>('staff');
  const [entityId, setEntityId] = useState('');
  const [docCategory, setDocCategory] = useState('identity');
  const [docType, setDocType] = useState('pan');
  const [docNumber, setDocNumber] = useState('');
  const [issuingAuthority, setIssuingAuthority] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [staffOptions, setStaffOptions] = useState<Array<{ id: number; name: string; code: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    staffAdminApi
      .listStaff({ limit: 100 })
      .then((res) =>
        setStaffOptions(
          (res.items || []).map((u) => ({
            id: u.id,
            name: u.full_name || u.email,
            code: u.employee_code,
          }))
        )
      )
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!file) {
      setError('Select a PDF, JPG, PNG, WebP, or HEIC document to upload.');
      return;
    }
    if (!ALLOWED_EXT.test(file.name)) {
      setError('Unsupported file format. Upload PDF, JPG, PNG, WebP, or HEIC.');
      return;
    }
    if (file.size < 16 || file.size > MAX_BYTES) {
      setError('File size must be between 16 bytes and 10 MB.');
      return;
    }

    const fd = new FormData();
    fd.append('entity_type', entityType);
    if (entityId.trim()) fd.append('entity_id', entityId.trim());
    fd.append('doc_category', docCategory);
    fd.append('doc_type', docType);
    if (docNumber.trim()) fd.append('doc_number', docNumber.trim());
    if (issuingAuthority.trim()) fd.append('issuing_authority', issuingAuthority.trim());
    if (issueDate) fd.append('issue_date', issueDate);
    if (expiresAt) fd.append('expires_at', expiresAt);
    if (applicantName.trim()) fd.append('applicant_name', applicantName.trim());
    fd.append('file', file);

    setUploading(true);
    try {
      await kycAdminApi.uploadSubmissionDoc(fd);
      onUploaded();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to upload KYC document');
    } finally {
      setUploading(false);
    }
  };

  return (
    <PortalModal isOpen={true} onClose={onClose} title="Submit KYC Compliance Document" maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Entity Type *
            </label>
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="staff">Staff</option>
              <option value="customer">Customer</option>
              <option value="vendor">Vendor</option>
              <option value="carrier">Carrier</option>
              <option value="business">Business Entity</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Entity Record ID {entityType === 'staff' ? '(Select Staff or ID)' : '(optional for current)'}
            </label>
            {entityType === 'staff' && staffOptions.length > 0 ? (
              <select
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
              >
                <option value="">Select staff member...</option>
                {staffOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                placeholder="e.g. 12"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
              />
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Document Category
            </label>
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="identity">Identity Proof</option>
              <option value="tax_registration">Tax & Registration</option>
              <option value="transport_compliance">Transport Compliance</option>
              <option value="address_proof">Address Proof</option>
              <option value="banking_kyc">Banking KYC</option>
              <option value="employment_kyc">Employment KYC</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Document Type *
            </label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="pan">PAN Card</option>
              <option value="aadhaar">Aadhaar Card</option>
              <option value="driving_license">Driving License</option>
              <option value="passport">Passport</option>
              <option value="gst_certificate">GST Certificate</option>
              <option value="carrier_agreement">Carrier Compliance / Agreement</option>
              <option value="address_proof">Address Proof</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Document Number (Stored Masked Only)
            </label>
            <input
              type="text"
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              placeholder="Will be masked & SHA-256 hashed"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Issuing Authority
            </label>
            <input
              type="text"
              value={issuingAuthority}
              onChange={(e) => setIssuingAuthority(e.target.value)}
              placeholder="UIDAI / Income Tax Dept / RTO"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Issue Date
            </label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Expiry Date
            </label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>

          {(entityType === 'vendor' || entityType === 'business') && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
                Applicant / Business Name
              </label>
              <input
                type="text"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="Applicant or vendor company name"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
              />
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Document File (PDF, JPG, PNG, WebP · max 10 MB) *
            </label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-[var(--text-secondary)] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[var(--border-soft)] file:bg-[var(--bg-surface)] file:text-xs file:font-semibold"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
          <button type="button" onClick={onClose} className="btn-outline text-xs py-2 px-4">
            Cancel
          </button>
          <button type="submit" disabled={uploading} className="btn-primary text-xs py-2 px-4">
            {uploading ? <RefreshCw size={13} className="animate-spin" /> : <FileUp size={13} />}
            <span>{uploading ? 'Uploading...' : 'Submit Document'}</span>
          </button>
        </div>
      </form>
    </PortalModal>
  );
}

export function KycSubmissionDrawer({
  submissionId,
  onClose,
  onUpdated,
}: {
  submissionId: number;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [detail, setDetail] = useState<KycSubmissionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [reviewers, setReviewers] = useState<Array<{ id: number; name: string }>>([]);
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>('');
  const [acting, setActing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<KycAgentQueryResponse | null>(null);

  const loadDetail = useCallback(() => {
    setLoading(true);
    setError('');
    kycAdminApi
      .getSubmission(submissionId)
      .then((d) => {
        setDetail(d);
        setNotes(d.reviewer_notes || '');
        if (d.submission.assigned_reviewer_id) {
          setSelectedReviewerId(String(d.submission.assigned_reviewer_id));
        }
      })
      .catch((e) => setError(e?.message || 'Failed to load submission'))
      .finally(() => setLoading(false));
  }, [submissionId]);

  useEffect(() => {
    loadDetail();
    staffAdminApi
      .listStaff({ limit: 100 })
      .then((r) =>
        setReviewers(
          (r.items || [])
            .filter((u) => ['admin', 'operations', 'superadmin'].includes(u.role) && u.is_active)
            .map((u) => ({ id: u.id, name: `${u.full_name || u.email} (${u.role})` }))
        )
      )
      .catch(() => {});
  }, [loadDetail]);

  const handleAssignReviewer = async () => {
    if (!selectedReviewerId) return;
    setActing(true);
    setError('');
    try {
      const updated = await kycAdminApi.assignReviewer(submissionId, Number(selectedReviewerId), notes || undefined);
      setDetail(updated);
      onUpdated();
    } catch (e: any) {
      setError(e?.message || 'Failed to assign reviewer');
    } finally {
      setActing(false);
    }
  };

  const handleVerifyDoc = async (docId: number, isValid: boolean) => {
    setActing(true);
    setError('');
    try {
      await kycAdminApi.verifyDocument(docId, isValid, notes || undefined);
      loadDetail();
      onUpdated();
    } catch (e: any) {
      setError(e?.message || 'Document verification update failed');
    } finally {
      setActing(false);
    }
  };

  const handleTransition = async (
    target: 'under_review' | 'additional_info_required' | 'approved' | 'rejected'
  ) => {
    if ((target === 'rejected' || target === 'additional_info_required') && !reason.trim()) {
      setError(`A mandatory reason is required for ${target.replace(/_/g, ' ')}.`);
      return;
    }
    setActing(true);
    setError('');
    try {
      const updated = await kycAdminApi.transitionLifecycle(
        submissionId,
        target,
        reason.trim() || undefined,
        notes.trim() || undefined
      );
      setDetail(updated);
      setReason('');
      onUpdated();
    } catch (e: any) {
      setError(e?.message || `Failed to update status to ${target}`);
    } finally {
      setActing(false);
    }
  };

  const runAiInspection = async () => {
    setError('');
    try {
      const res = await kycAdminApi.queryAgent(
        `Inspect submission ${detail?.submission.kyc_code || submissionId}`,
        submissionId
      );
      setAiAnalysis(res);
    } catch (e: any) {
      setError(e?.message || 'AI inspection failed');
    }
  };

  const sub = detail?.submission;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-label="KYC Submission Review Drawer"
    >
      <div className="w-full max-w-3xl bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-[var(--border-soft)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)] truncate">
                {sub ? `${sub.applicant_name} (${sub.kyc_code})` : 'KYC Submission'}
              </h3>
              {sub && <SubmissionStatusPill status={sub.status} />}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {sub ? `${sub.entity_type.toUpperCase()} · ${sub.applicant_code || sub.entity_id || '—'} · Resubmissions: ${sub.resubmission_count}` : 'Loading...'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {sub && (
              <button type="button" onClick={runAiInspection} className="btn-outline text-xs py-1.5 px-3">
                <Bot size={13} className="text-[var(--brand-primary)]" />
                <span>AI Inspection Summary</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close submission drawer"
              onClick={onClose}
              className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading || !detail || !sub ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
              <span className="text-xs">Loading submission dossier...</span>
            </div>
          ) : (
            <>
              {sub.requires_manual_review && (
                <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2">
                  <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Flagged for Manual Review</div>
                    <div>{sub.manual_review_reason}</div>
                  </div>
                </div>
              )}

              {sub.missing_required_docs.length > 0 && (
                <div className="p-3 rounded-xl border border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300 text-xs">
                  Missing required documents: <strong>{sub.missing_required_docs.join(', ')}</strong>
                </div>
              )}

              {aiAnalysis && (
                <div className="p-4 rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[var(--brand-primary)]" />
                      <span>AI Verification Assistant Summary</span>
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-soft)]">
                      {aiAnalysis.data?.recommendation || 'ASSISTIVE_ONLY'}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-[var(--text-secondary)] leading-relaxed">
                    {aiAnalysis.reply}
                  </pre>
                </div>
              )}

              {/* Reviewer Assignment */}
              <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
                    Assigned Human Reviewer
                  </label>
                  <select
                    value={selectedReviewerId}
                    onChange={(e) => setSelectedReviewerId(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)]"
                  >
                    <option value="">Unassigned</option>
                    {reviewers.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={!selectedReviewerId || acting}
                  onClick={handleAssignReviewer}
                  className="btn-outline text-xs py-1.5 px-3 sm:self-end"
                >
                  <UserCheck size={13} />
                  <span>Assign Reviewer</span>
                </button>
              </div>

              {/* Active Submitted Documents */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Submitted Documents ({detail.documents.length})
                </h4>
                {detail.documents.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No active documents uploaded yet.</p>
                ) : (
                  detail.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-3.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold uppercase text-[var(--text-primary)]">
                            {doc.doc_type.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] font-mono text-[var(--text-muted)]">
                            {doc.doc_number_masked ? `No: ${doc.doc_number_masked}` : 'No number'}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            doc.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : doc.status === 'rejected' || doc.status === 'expired'
                              ? 'bg-rose-500/15 text-rose-600'
                              : 'bg-amber-500/15 text-amber-600'
                          }`}>
                            {doc.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Category: {doc.doc_category} · Authority: {doc.issuing_authority || '—'} · Expiry:{' '}
                          {doc.expires_at ? new Date(doc.expires_at).toLocaleDateString() : 'None'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={resolveSignedUrl(doc.file_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-outline text-[11px] py-1 px-2.5"
                        >
                          <ExternalLink size={12} />
                          <span>Inspect</span>
                        </a>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => handleVerifyDoc(doc.id, true)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                        >
                          Valid
                        </button>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => handleVerifyDoc(doc.id, false)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold"
                        >
                          Invalid
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Human Review Decision Panel */}
              <div className="p-4 rounded-xl border border-[var(--border-soft)] space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Human Compliance Decision
                </h4>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Internal reviewer notes..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Mandatory reason if rejecting or requesting additional info / resubmission..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => handleTransition('under_review')}
                    className="btn-outline text-xs py-1.5 px-3"
                  >
                    Mark Under Review
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => handleTransition('additional_info_required')}
                    className="px-3 py-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300 text-xs font-semibold"
                  >
                    Request Info / Resubmission
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => handleTransition('approved')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Approve Submission
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => handleTransition('rejected')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    Reject Submission
                  </button>
                </div>
              </div>

              {/* Superseded / Historical Documents & Audit History */}
              {detail.historical_documents.length > 0 && (
                <div className="p-4 rounded-xl border border-[var(--border-soft)] space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)] flex items-center gap-1.5">
                    <History size={13} />
                    <span>Preserved Previous Documents ({detail.historical_documents.length})</span>
                  </h4>
                  {detail.historical_documents.map((hd) => (
                    <div key={hd.id} className="text-[11px] text-[var(--text-muted)] flex justify-between">
                      <span>{hd.doc_type} · {hd.file_name} (superseded)</span>
                      <span>{hd.created_at ? new Date(hd.created_at).toLocaleDateString() : '—'}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="p-4 rounded-xl border border-[var(--border-soft)] space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Compliance Audit Trail ({detail.audit_history.length})
                </h4>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {detail.audit_history.map((a) => (
                    <div key={a.id} className="p-2 rounded-lg bg-[var(--bg-surface)] text-[11px] flex justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[var(--text-primary)]">{a.action}</span>
                        <span className="text-[var(--text-muted)]"> by {a.actor_email || 'System'}</span>
                        {a.reason && <span className="text-[var(--text-secondary)]"> — {a.reason}</span>}
                      </div>
                      <span className="text-[var(--text-muted)] shrink-0">
                        {a.created_at ? new Date(a.created_at).toLocaleString() : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function KycVerificationAgentPanel() {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<Array<{ id: string; sender: 'user' | 'assistant'; text: string; recommendation?: string }>>([
    {
      id: 'init',
      sender: 'assistant',
      text: 'KYC Verification Agent ready. Ask me to inspect a submission (e.g., "Review the KYC submission for staff member E-102"), find expired/expiring docs, or summarize manual-review flags. Final approval/rejection always requires a human reviewer.',
    },
  ]);

  const QUICK_QUERIES = [
    'Review the KYC submission for staff member E-102',
    'Show submissions flagged for manual review',
    'List expired or expiring KYC documents',
    'Summarize KYC queue overview',
  ];

  const ask = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    if (!q || loading) return;
    setError('');
    if (!textOverride) setInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: q }]);
    setLoading(true);
    try {
      const res = await kycAdminApi.queryAgent(q);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: res.reply,
          recommendation: res.data?.recommendation,
        },
      ]);
    } catch (e: any) {
      setError(e?.message || 'KYC agent query failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-soft)]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
            <Bot size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              KYC Verification Agent
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Inspects PDF text, completeness, expiry, and duplicates. Read-only assistance only.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full font-medium">
          <ShieldAlert size={12} />
          <span>Assistive Only · Human Decision Required</span>
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {QUICK_QUERIES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => ask(q)}
            className="text-[11px] px-3 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] flex items-center gap-1.5"
          >
            <Sparkles size={11} className="text-[var(--brand-primary)]" />
            <span>{q}</span>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3 max-h-[420px] overflow-y-auto">
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed ${
                m.sender === 'user'
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-primary)]'
              }`}
            >
              {m.text}
            </div>
            {m.recommendation && (
              <span className="mt-1 text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
                Recommendation: {m.recommendation}
              </span>
            )}
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask KYC Agent (e.g., Review KYC submission for E-102 or check expiry alerts)..."
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)]"
        />
        <button type="submit" disabled={loading || !input.trim()} className="btn-primary py-2.5 px-4 text-xs">
          {loading ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
          <span>Inspect</span>
        </button>
      </form>
    </div>
  );
}

export function KycDossiersWorkspace() {
  const [metrics, setMetrics] = useState<KycOverviewMetrics | null>(null);
  const [items, setItems] = useState<KycSubmissionSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scanMsg, setScanMsg] = useState('');

  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [manualOnly, setManualOnly] = useState(false);
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [sortBy, setSortBy] = useState('submitted_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [showUpload, setShowUpload] = useState(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      kycAdminApi.getOverview(),
      kycAdminApi.listSubmissions({
        q: q.trim() || undefined,
        entity_type: entityType,
        doc_category: categoryFilter,
        status: statusFilter,
        manual_review_only: manualOnly || undefined,
        expiring_only: expiringOnly || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      }),
    ])
      .then(([ov, list]) => {
        setMetrics(ov);
        setItems(list.items || []);
        setTotal(list.total || 0);
      })
      .catch((e) => setError(e?.message || 'Failed to load KYC dossiers'))
      .finally(() => setLoading(false));
  }, [q, entityType, categoryFilter, statusFilter, manualOnly, expiringOnly, sortBy, sortOrder, page]);

  useEffect(() => {
    load();
  }, [load]);

  const runScan = async () => {
    setScanMsg('');
    try {
      const res = await kycAdminApi.runAutomationScan();
      setScanMsg(`Compliance scan complete: ${res.marked_expired} marked expired, ${res.expiring_soon_count} expiring soon, ${res.notifications_sent} notifications sent.`);
      load();
    } catch (e: any) {
      setError(e?.message || 'Compliance scan failed');
    }
  };

  return (
    <div className="space-y-5">
      <KycOverviewRibbon metrics={metrics} loading={loading} />

      {scanMsg && (
        <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between">
          <span>{scanMsg}</span>
          <button onClick={() => setScanMsg('')} className="underline text-[11px]">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
        {/* Toolbar */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(0); }}
                placeholder="Search KYC ID, applicant, code..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] w-56"
              />
            </div>
            <select
              value={entityType}
              onChange={(e) => { setEntityType(e.target.value); setPage(0); }}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Entities</option>
              <option value="staff">Staff</option>
              <option value="customer">Customer</option>
              <option value="vendor">Vendor</option>
              <option value="carrier">Carrier</option>
              <option value="business">Business</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPage(0); }}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Categories</option>
              <option value="identity">Identity</option>
              <option value="tax_registration">Tax & Registration</option>
              <option value="transport_compliance">Transport Compliance</option>
              <option value="address_proof">Address Proof</option>
              <option value="banking_kyc">Banking</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Statuses</option>
              <option value="submitted">Pending Verification</option>
              <option value="under_review">Under Review</option>
              <option value="additional_info_required">Additional Info Required</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer ml-1">
              <input type="checkbox" checked={manualOnly} onChange={(e) => { setManualOnly(e.target.checked); setPage(0); }} />
              <span>Manual Review</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input type="checkbox" checked={expiringOnly} onChange={(e) => { setExpiringOnly(e.target.checked); setPage(0); }} />
              <span>Expiring / Expired</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={runScan} className="btn-outline text-xs py-1.5 px-3">
              <Sparkles size={13} />
              <span>Expiry & Reminder Scan</span>
            </button>
            <a
              href={`${getApiBaseUrl()}${kycAdminApi.exportCsvUrl({
                entity_type: entityType !== 'all' ? entityType : undefined,
                status: statusFilter !== 'all' ? statusFilter : undefined,
              })}`}
              target="_blank"
              rel="noreferrer"
              className="btn-outline text-xs py-1.5 px-3"
            >
              <Download size={13} />
              <span>Export CSV</span>
            </a>
            <button type="button" onClick={() => setShowUpload(true)} className="btn-primary text-xs py-1.5 px-3">
              <FileUp size={13} />
              <span>Upload KYC Doc</span>
            </button>
          </div>
        </div>

        {/* Submissions Table */}
        {loading ? (
          <div className="p-14 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
            <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
            <span className="text-xs">Loading multi-entity KYC dossiers...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="p-14 text-center text-xs text-[var(--text-muted)]">
            No KYC submissions match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[66rem] text-left text-[13px]">
              <thead className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-subtle)]">
                <tr>
                  <th onClick={() => { setSortBy('kyc_code'); setSortOrder(o => o === 'asc' ? 'desc' : 'asc'); }} className="px-3 py-3 font-medium cursor-pointer">
                    KYC ID
                  </th>
                  <th onClick={() => { setSortBy('applicant_name'); setSortOrder(o => o === 'asc' ? 'desc' : 'asc'); }} className="px-3 py-3 font-medium cursor-pointer">
                    Applicant / Entity
                  </th>
                  <th className="px-3 py-3 font-medium">Categories & Docs</th>
                  <th onClick={() => { setSortBy('submitted_at'); setSortOrder(o => o === 'asc' ? 'desc' : 'asc'); }} className="px-3 py-3 font-medium cursor-pointer">
                    Submitted
                  </th>
                  <th onClick={() => { setSortBy('status'); setSortOrder(o => o === 'asc' ? 'desc' : 'asc'); }} className="px-3 py-3 font-medium cursor-pointer">
                    Status
                  </th>
                  <th className="px-3 py-3 font-medium">Reviewer</th>
                  <th onClick={() => { setSortBy('earliest_expiry_at'); setSortOrder(o => o === 'asc' ? 'desc' : 'asc'); }} className="px-3 py-3 font-medium cursor-pointer">
                    Expiry / Reason
                  </th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {items.map((it) => (
                  <tr key={it.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                    <td className="px-3 py-3 font-mono text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap">
                      {it.kyc_code}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <div className="font-semibold text-[var(--text-primary)]">{it.applicant_name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {it.entity_type.toUpperCase()} · {it.applicant_code || `#${it.entity_id ?? '—'}`}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">
                      <div>{it.document_categories.join(', ') || 'None'} ({it.document_count} active)</div>
                      {it.requires_manual_review && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Manual Review Flagged</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap">
                      {it.submitted_at ? new Date(it.submitted_at).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <SubmissionStatusPill status={it.status} />
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">
                      <div>{it.assigned_reviewer_name || 'Unassigned'}</div>
                      {it.reviewed_at && (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {new Date(it.reviewed_at).toLocaleDateString()}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <div className={it.has_expired_doc ? 'text-rose-600 font-semibold' : 'text-[var(--text-muted)]'}>
                        {it.earliest_expiry_at ? new Date(it.earliest_expiry_at).toLocaleDateString() : '—'}
                      </div>
                      {it.rejection_reason && (
                        <div className="text-[10px] text-rose-500 truncate max-w-[160px]" title={it.rejection_reason}>
                          {it.rejection_reason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedSubmissionId(it.id)}
                        className="px-3 py-1 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-semibold"
                      >
                        Review Dossier
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && total > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)]">
            <span>
              Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total} submissions
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="btn-outline py-1 px-2.5 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={(page + 1) * PAGE_SIZE >= total}
                onClick={() => setPage((p) => p + 1)}
                className="btn-outline py-1 px-2.5 text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {showUpload && (
        <KycUploadModal onClose={() => setShowUpload(false)} onUploaded={load} />
      )}
      {selectedSubmissionId !== null && (
        <KycSubmissionDrawer
          submissionId={selectedSubmissionId}
          onClose={() => setSelectedSubmissionId(null)}
          onUpdated={load}
        />
      )}
    </div>
  );
}
