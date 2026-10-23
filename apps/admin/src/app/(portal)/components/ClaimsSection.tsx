'use client';

import React, { useState, useEffect, useCallback } from 'react';
import PortalModal from './PortalModal';
import {
  claimsApi,
  type ClaimItem,
  type ClaimListSummary,
  type ClaimAdjudicatePayload,
} from '@uniex/api-client';
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  RefreshCw,
  Wallet,
  ExternalLink,
  ChevronRight,
  FileText,
  DollarSign,
  AlertOctagon,
  Image as ImageIcon,
  Check,
  Building,
  User,
  Package,
} from 'lucide-react';

const CLAIM_TYPES = [
  { value: '', label: 'All Claim Types' },
  { value: 'DAMAGED', label: 'Damaged Goods' },
  { value: 'LOST', label: 'Lost Parcel' },
  { value: 'DELAYED', label: 'Severe Delay' },
  { value: 'PILFERED', label: 'Pilfered / Missing Items' },
  { value: 'WRONG_DELIVERY', label: 'Wrong Consignee' },
];

export default function ClaimsSection() {
  const [data, setData] = useState<ClaimListSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedStatusTab, setSelectedStatusTab] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected claim for detail/adjudication modal
  const [activeClaim, setActiveClaim] = useState<ClaimItem | null>(null);
  const [adjudicating, setAdjudicating] = useState(false);
  const [adjStatus, setAdjStatus] = useState<'APPROVED' | 'REJECTED' | 'UNDER_REVIEW' | 'SETTLED'>('APPROVED');
  const [adjAmount, setAdjAmount] = useState<string>('');
  const [adjNotes, setAdjNotes] = useState<string>('');
  const [adjInsurerRef, setAdjInsurerRef] = useState<string>('');
  const [adjSettlementType, setAdjSettlementType] = useState<'WALLET_REFUND' | 'DIRECT_BANK' | 'CREDIT_NOTE'>('WALLET_REFUND');
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await claimsApi.getAdminClaims({
        status: selectedStatusTab !== 'ALL' ? selectedStatusTab : undefined,
        claim_type: selectedType || undefined,
        search: debouncedSearch || undefined,
        limit: 100,
      });
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load claims. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [selectedStatusTab, selectedType, debouncedSearch]);

  useEffect(() => {
    fetchClaims();
  }, [fetchClaims]);

  const handleOpenAdjudication = (claim: ClaimItem) => {
    setActiveClaim(claim);
    setAdjStatus(claim.status === 'SUBMITTED' ? 'APPROVED' : (claim.status as any));
    setAdjAmount(claim.amount_approved ? String(claim.amount_approved) : String(claim.amount_claimed));
    setAdjNotes(claim.resolution_notes || '');
    setAdjInsurerRef(claim.insurer_reference || '');
    setAdjSettlementType(claim.settlement_type || 'WALLET_REFUND');
    setActionSuccessMsg(null);
    setModalError(null);
  };

  const handleAdjudicateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClaim) return;

    setAdjudicating(true);
    setModalError(null);
    try {
      const payload: ClaimAdjudicatePayload = {
        status: adjStatus,
        amount_approved: adjStatus === 'APPROVED' || adjStatus === 'SETTLED' ? parseFloat(adjAmount) || activeClaim.amount_claimed : undefined,
        resolution_notes: adjNotes.trim() || undefined,
        insurer_reference: adjInsurerRef.trim() || undefined,
        settlement_type: adjStatus === 'APPROVED' || adjStatus === 'SETTLED' ? adjSettlementType : undefined,
      };

      const updated = await claimsApi.adjudicate(activeClaim.id, payload);
      setActiveClaim(updated);
      if (updated.status !== 'SUBMITTED') setAdjStatus(updated.status);
      setActionSuccessMsg(
        updated.refund_wallet_tx_id
          ? `Claim ${updated.claim_number} approved! ₹${updated.amount_approved?.toFixed(2)} refunded directly to customer's UniEx Wallet.`
          : `Claim ${updated.claim_number} updated to ${updated.status}.`
      );
      fetchClaims();
    } catch (err: any) {
      setModalError(err?.message || 'Failed to submit adjudication.');
    } finally {
      setAdjudicating(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'SUBMITTED':
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20"><Clock className="w-3 h-3 mr-1" /> Pending</span>;
      case 'UNDER_REVIEW':
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-500/10 text-blue-500 border border-blue-500/20"><AlertCircle className="w-3 h-3 mr-1" /> In Review</span>;
      case 'APPROVED':
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"><CheckCircle2 className="w-3 h-3 mr-1" /> Approved</span>;
      case 'SETTLED':
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20"><Wallet className="w-3 h-3 mr-1" /> Settled</span>;
      case 'REJECTED':
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-red-500/10 text-red-500 border border-red-500/20"><XCircle className="w-3 h-3 mr-1" /> Rejected</span>;
      default:
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-gray-500/10 text-gray-400 border border-gray-500/20">{status}</span>;
    }
  };

  const getTypeChip = (type: string) => {
    const colors: Record<string, string> = {
      DAMAGED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
      LOST: 'bg-red-500/10 text-red-400 border-red-500/20',
      DELAYED: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      PILFERED: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
      WRONG_DELIVERY: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
    };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${colors[type] || 'bg-gray-500/10 text-gray-400 border-gray-500/20'}`}>
        {type.replace('_', ' ')}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-rose-500" />
            Claims & Transit Disputes
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Investigate customer transit damage & loss claims, manage 3PL insurer references, and issue instant wallet settlements.
          </p>
        </div>
        <button
          onClick={fetchClaims}
          disabled={loading}
          className="inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shadow-sm self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm">
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Claims</span>
            <FileText className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {data?.total_claims ?? 0}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">Recorded incidents across all shipments</p>
        </div>

        <div className="p-4 rounded-xl border border-amber-500/20 bg-amber-500/5 shadow-sm">
          <div className="flex items-center justify-between text-amber-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Open / In Review</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-500">
            {data?.open_pending ?? 0}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">Awaiting staff adjudication</p>
        </div>

        <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 shadow-sm">
          <div className="flex items-center justify-between text-emerald-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Approved & Settled</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-500">
            {data?.approved_count ?? 0}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">Claims resolved in customer favor</p>
        </div>

        <div className="p-4 rounded-xl border border-purple-500/20 bg-purple-500/5 shadow-sm">
          <div className="flex items-center justify-between text-purple-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Disbursed Payouts</span>
            <Wallet className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-purple-400">
            ₹{(data?.settled_amount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">Total approved refund amounts</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm">
        {/* Status Tabs */}
        <div className="flex flex-wrap gap-1 p-1 bg-[var(--bg-surface)] rounded-lg border border-[var(--border-default)]">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'SUBMITTED', label: 'Pending' },
            { id: 'UNDER_REVIEW', label: 'In Review' },
            { id: 'APPROVED', label: 'Approved' },
            { id: 'SETTLED', label: 'Settled' },
            { id: 'REJECTED', label: 'Rejected' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedStatusTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                selectedStatusTab === tab.id
                  ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Type filter */}
        <div className="flex flex-1 sm:flex-initial flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search Claim #, Booking #, Consignee..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-64 pl-9 pr-3 py-1.5 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
            />
          </div>

          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
          >
            {CLAIM_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-[var(--text-muted)]">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[var(--brand-primary)]" />
            <p className="text-sm">Loading claims data...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-500">
            <AlertOctagon className="w-8 h-8 mx-auto mb-2" />
            <p className="text-sm font-semibold">{error}</p>
            <button
              onClick={fetchClaims}
              className="mt-3 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--brand-primary)] text-white"
            >
              Retry
            </button>
          </div>
        ) : !data?.claims || data.claims.length === 0 ? (
          <div className="p-12 text-center text-[var(--text-muted)]">
            <CheckCircle2 className="w-10 h-10 text-emerald-500/40 mx-auto mb-3" />
            <p className="text-base font-medium text-[var(--text-primary)]">No claims matching current filters</p>
            <p className="text-xs mt-1 text-[var(--text-muted)]">All shipments are currently in good standing.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-default)] text-[var(--text-muted)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Claim # & Date</th>
                  <th className="py-3 px-4">Shipment Booking</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Incident Type</th>
                  <th className="py-3 px-4">Claimed vs Approved</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] text-xs">
                {data.claims.map((claim) => (
                  <tr key={claim.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--text-primary)] font-mono">{claim.claim_number}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {new Date(claim.created_at).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--brand-primary)] font-mono">
                        {claim.booking_number || `Shipment #${claim.shipment_id}`}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="text-[var(--text-primary)] font-medium">{claim.customer_name || 'Customer'}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono">
                        {claim.customer_phone || claim.customer_email || '—'}
                      </div>
                    </td>

                    <td className="py-3 px-4">{getTypeChip(claim.claim_type)}</td>

                    <td className="py-3 px-4">
                      <div className="text-[var(--text-primary)] font-semibold font-mono">
                        ₹{claim.amount_claimed.toFixed(2)}
                      </div>
                      {claim.amount_approved !== null && claim.amount_approved !== undefined ? (
                        <div className="text-[11px] text-emerald-500 font-medium font-mono">
                          Approved: ₹{claim.amount_approved.toFixed(2)}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[var(--text-muted)]">Pending review</div>
                      )}
                    </td>

                    <td className="py-3 px-4">{getStatusBadge(claim.status)}</td>

                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleOpenAdjudication(claim)}
                        className="inline-flex items-center px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--brand-primary)] hover:text-white border border-[var(--border-default)] transition-all shadow-sm"
                      >
                        Review
                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Adjudication & Detail Modal */}
      {activeClaim && (
        <PortalModal onClose={() => setActiveClaim(null)} ariaLabel="Claim investigation and adjudication">
          <div role="dialog" aria-modal="true" className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border-2 border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl p-4 sm:p-6 text-[var(--text-primary)]">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[var(--border-default)] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">Claim Investigation & Adjudication</h2>
                  {getStatusBadge(activeClaim.status)}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-1 font-mono">
                  Claim: {activeClaim.claim_number} • Booking: {activeClaim.booking_number}
                </p>
              </div>
              <button
                onClick={() => setActiveClaim(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Success message banner */}
            {actionSuccessMsg && (
              <div className="mt-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{actionSuccessMsg}</span>
              </div>
            )}

            {modalError && (
              <div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {/* Modal Body */}
            <div className="mt-4 space-y-4">
              {/* Claim Summary Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-xs">
                <div>
                  <span className="text-[var(--text-secondary)] block">Customer</span>
                  <span className="font-semibold mt-0.5 block">{activeClaim.customer_name || 'Customer'}</span>
                  <span className="text-[11px] text-[var(--text-secondary)] font-mono">{activeClaim.customer_phone || activeClaim.customer_email}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block">Claim Type</span>
                  <span className="mt-1 block">{getTypeChip(activeClaim.claim_type)}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block">Amount Claimed</span>
                  <span className="font-semibold text-rose-500 font-mono text-sm block mt-0.5">
                    ₹{activeClaim.amount_claimed.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Incident Description (Customer Statement)
                </label>
                <div className="p-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                  {activeClaim.description}
                </div>
              </div>

              {/* Photo Evidence */}
              {activeClaim.evidence_urls && activeClaim.evidence_urls.length > 0 && (
                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                    Photo & Document Evidence ({activeClaim.evidence_urls.length})
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {activeClaim.evidence_urls.filter((url) => /^https?:\/\//i.test(url)).map((url, i) => (
                      <a
                        key={i}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs text-[var(--brand-primary)] font-medium transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Evidence #{i + 1}
                        <ExternalLink className="w-3 h-3 ml-0.5 opacity-70" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Wallet payout indicator if already settled */}
              {activeClaim.refund_wallet_tx_id && (
                <div className="p-3 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-400 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span>Refund credited to UniEx Wallet (Tx #{activeClaim.refund_wallet_tx_id})</span>
                  </div>
                  <span className="font-mono font-bold">₹{activeClaim.amount_approved?.toFixed(2)}</span>
                </div>
              )}

              {/* Adjudication Form */}
              <form onSubmit={handleAdjudicateSubmit} className="mt-4 pt-4 border-t border-[var(--border-default)] space-y-4">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-[var(--brand-primary)]" />
                  Staff Adjudication Decision
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Status Selection */}
                  <div>
                    <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                      Decision Status *
                    </label>
                    <select
                      value={adjStatus}
                      onChange={(e) => setAdjStatus(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                    >
                      <option value="APPROVED">Approve Claim</option>
                      <option value="UNDER_REVIEW">Hold Under Review (Request 3PL investigation)</option>
                      <option value="REJECTED">Reject Claim (Outside terms / proof insufficient)</option>
                      <option value="SETTLED">Mark Settled</option>
                    </select>
                  </div>

                  {/* Approved Amount */}
                  <div>
                    <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                      Approved Payout Amount (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      disabled={adjStatus === 'REJECTED' || adjStatus === 'UNDER_REVIEW'}
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(e.target.value)}
                      placeholder={String(activeClaim.amount_claimed)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] disabled:opacity-50"
                    />
                  </div>

                  {/* Settlement Channel */}
                  <div>
                    <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                      Settlement Channel
                    </label>
                    <select
                      disabled={adjStatus === 'REJECTED' || adjStatus === 'UNDER_REVIEW'}
                      value={adjSettlementType}
                      onChange={(e) => setAdjSettlementType(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] disabled:opacity-50"
                    >
                      <option value="WALLET_REFUND">UniEx Customer Wallet (Instant Credit)</option>
                      <option value="DIRECT_BANK">Direct Bank Transfer / NEFT</option>
                      <option value="CREDIT_NOTE">Commercial Credit Note</option>
                    </select>
                  </div>

                  {/* Insurer / 3PL Reference */}
                  <div>
                    <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                      Insurer / Carrier Ticket ID
                    </label>
                    <input
                      type="text"
                      value={adjInsurerRef}
                      onChange={(e) => setAdjInsurerRef(e.target.value)}
                      placeholder="e.g. DHL-CLM-9921 / ICICI-LOMB-821"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                    />
                  </div>
                </div>

                {/* Resolution Notes */}
                <div>
                  <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                    Resolution Remarks & Notice to Customer
                  </label>
                  <textarea
                    rows={2}
                    value={adjNotes}
                    onChange={(e) => setAdjNotes(e.target.value)}
                    placeholder="Provide details of findings, deductions, or explanation of rejection..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] resize-none"
                  />
                </div>

                {/* Payout Notice banner */}
                {(adjStatus === 'APPROVED' || adjStatus === 'SETTLED') && adjSettlementType === 'WALLET_REFUND' && !activeClaim.refund_wallet_tx_id && (
                  <p className="text-[11px] text-purple-400 bg-purple-500/10 p-2.5 rounded-lg border border-purple-500/20">
                    💡 <strong>Automated Wallet Credit:</strong> Submitting will automatically disburse ₹{parseFloat(adjAmount || '0').toFixed(2)} to the customer's UniEx Wallet account and notify them via in-app notification.
                  </p>
                )}

                {/* Modal Footer Actions */}
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveClaim(null)}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={adjudicating || activeClaim.status === 'SETTLED' || activeClaim.status === 'REJECTED'}
                    className="inline-flex items-center px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--brand-primary)] text-white hover:opacity-90 disabled:opacity-50 shadow-md"
                  >
                    {adjudicating ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        Saving Decision...
                      </>
                    ) : (
                      'Confirm Adjudication'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

function AlertCircle(props: any) {
  return <AlertTriangle {...props} />;
}
