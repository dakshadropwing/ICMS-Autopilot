'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bot,
  Download,
  Plus,
  RefreshCw,
  Search,
  Tag,
} from 'lucide-react';
import {
  getApiBaseUrl,
  promoAdminApi,
  type PromoCampaignItem,
  type PromoOverviewMetrics,
} from '@uniex/api-client';
import PageIntro from './PageIntro';
import {
  PromoAnalyticsAndValidatorPanel,
  PromoCampaignDetailDrawer,
  PromoCodeGenerationAgentPanel,
  PromoCreateCampaignModal,
  PromoOverviewRibbon,
  PromoStatusBadge,
} from './PromoCouponsPanels';

export default function CouponsAdminSection() {
  const [activeTab, setActiveTab] = useState<'directory' | 'analytics' | 'agent'>('directory');
  const [overview, setOverview] = useState<PromoOverviewMetrics | null>(null);
  const [items, setItems] = useState<PromoCampaignItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [discountFilter, setDiscountFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [showCreate, setShowCreate] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      promoAdminApi.getOverview(),
      promoAdminApi.listDirectory({
        q: q.trim() || undefined,
        status: statusFilter,
        discount_type: discountFilter,
        applicable_service: serviceFilter,
        sort_by: sortBy,
        sort_order: sortOrder,
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      }),
    ])
      .then(([ov, dir]) => {
        setOverview(ov);
        setItems(dir.items || []);
        setTotal(dir.total || 0);
      })
      .catch((e) => setError(e?.message || 'Failed to load promo coupons'))
      .finally(() => setLoading(false));
  }, [q, statusFilter, discountFilter, serviceFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(0);
  };

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={Tag}
        title="Promo Coupons & Campaigns"
        description="Configure promotional codes, budget caps, customer eligibility, server-side validation, analytics, and AI campaign generation inside /coupons."
        stat={`${total} promo campaigns`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`${getApiBaseUrl()}${promoAdminApi.exportCsvUrl(statusFilter)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-outline"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </a>
            <button type="button" onClick={load} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={() => setShowCreate(true)} className="btn-primary">
              <Plus size={14} />
              <span>Create Promo Code</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      <PromoOverviewRibbon metrics={overview} loading={loading} />

      {/* In-Page Workspace Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-soft)] pb-1">
        <button
          type="button"
          onClick={() => setActiveTab('directory')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeTab === 'directory'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Tag size={14} />
          <span>Promo Campaigns ({total})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeTab === 'analytics'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <BarChart3 size={14} />
          <span>Analytics & Validator</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('agent')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeTab === 'agent'
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Bot size={14} />
          <span>Promo Code Generation Agent</span>
        </button>
      </div>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
        {activeTab === 'analytics' ? (
          <PromoAnalyticsAndValidatorPanel />
        ) : activeTab === 'agent' ? (
          <PromoCodeGenerationAgentPanel onCreated={load} />
        ) : (
          <>
            {/* Filters */}
            <div className="p-4 border-b border-[var(--border-soft)] flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => { setQ(e.target.value); setPage(0); }}
                  placeholder="Search code, campaign, eligibility..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] w-60"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="scheduled">Scheduled</option>
                <option value="expired">Expired</option>
                <option value="exhausted">Exhausted</option>
                <option value="inactive">Inactive / Archived</option>
              </select>
              <select
                value={discountFilter}
                onChange={(e) => { setDiscountFilter(e.target.value); setPage(0); }}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="all">All Types</option>
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed</option>
              </select>
              <select
                value={serviceFilter}
                onChange={(e) => { setServiceFilter(e.target.value); setPage(0); }}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="all">All Services</option>
                <option value="domestic">Domestic</option>
                <option value="international">International</option>
                <option value="express">Express</option>
                <option value="standard">Standard</option>
                <option value="freight">Freight</option>
              </select>
            </div>

            {loading ? (
              <div className="p-14 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
                <span className="text-xs">Loading promo campaigns...</span>
              </div>
            ) : items.length === 0 ? (
              <div className="p-14 text-center text-xs text-[var(--text-muted)]">
                No promo codes match the selected criteria.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[72rem] text-left text-[13px]">
                  <thead className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-subtle)]">
                    <tr>
                      <th onClick={() => toggleSort('code')} className="px-3 py-3 font-medium cursor-pointer">Promo Code</th>
                      <th onClick={() => toggleSort('campaign_name')} className="px-3 py-3 font-medium cursor-pointer">Campaign Name</th>
                      <th onClick={() => toggleSort('discount_value')} className="px-3 py-3 font-medium cursor-pointer">Discount & Cap</th>
                      <th className="px-3 py-3 font-medium">Min Order & Eligibility</th>
                      <th className="px-3 py-3 font-medium">Service</th>
                      <th onClick={() => toggleSort('valid_until')} className="px-3 py-3 font-medium cursor-pointer">Start → Expiry</th>
                      <th onClick={() => toggleSort('usage_count')} className="px-3 py-3 font-medium cursor-pointer">Usage / Limits</th>
                      <th onClick={() => toggleSort('status')} className="px-3 py-3 font-medium cursor-pointer">Status</th>
                      <th className="px-3 py-3 font-medium">Created By</th>
                      <th className="px-4 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {items.map((it) => (
                      <tr key={it.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                        <td className="px-3 py-3 font-mono text-xs font-bold text-[var(--brand-primary)] whitespace-nowrap">
                          {it.code}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <div className="font-semibold text-[var(--text-primary)]">{it.campaign_name}</div>
                          {it.description && (
                            <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[200px]">{it.description}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {it.discount_type === 'percentage' ? `${it.discount_value}%` : `${it.currency} ${it.discount_value}`}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Max: {it.max_discount_amount ? `₹${it.max_discount_amount}` : 'Uncapped'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <div>Min ₹{it.min_order_amount}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {it.customer_eligibility_type.replace(/_/g, ' ')}
                            {it.eligible_for ? ` · ${it.eligible_for}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs capitalize">{it.applicable_service}</td>
                        <td className="px-3 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap">
                          <div>{it.valid_from ? new Date(it.valid_from).toLocaleDateString() : 'Now'}</div>
                          <div>→ {it.valid_until ? new Date(it.valid_until).toLocaleDateString() : 'No expiry'}</div>
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {it.usage_count} / {it.max_uses ?? '∞'}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Per user: {it.max_uses_per_user ?? '∞'}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <PromoStatusBadge status={it.status} />
                        </td>
                        <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">
                          {it.created_by_name}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDetailId(it.id)}
                            className="px-3 py-1 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-xs font-semibold"
                          >
                            Manage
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
                  Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total} promo campaigns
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
          </>
        )}
      </div>

      {showCreate && <PromoCreateCampaignModal onClose={() => setShowCreate(false)} onCreated={load} />}
      {detailId !== null && (
        <PromoCampaignDetailDrawer couponId={detailId} onClose={() => setDetailId(null)} onUpdated={load} />
      )}
    </div>
  );
}
