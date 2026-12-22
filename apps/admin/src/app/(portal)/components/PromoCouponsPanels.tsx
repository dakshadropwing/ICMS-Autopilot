'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BarChart3,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  History,
  Percent,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import {
  promoAdminApi,
  type PromoAgentResponse,
  type PromoAnalyticsData,
  type PromoCampaignDetail,
  type PromoCampaignItem,
  type PromoOverviewMetrics,
} from '@uniex/api-client';
import PortalModal from './PortalModal';
import { IconChip, Tone } from './crm/CrmDashboardPanels';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20' },
  draft: { label: 'Draft', cls: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700' },
  pending_approval: { label: 'Pending Approval', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20' },
  scheduled: { label: 'Scheduled', cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20' },
  expired: { label: 'Expired', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20' },
  exhausted: { label: 'Exhausted', cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/20' },
  disabled: { label: 'Inactive', cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
  archived: { label: 'Archived', cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-500 dark:border-slate-700' },
};

export function PromoStatusBadge({ status }: { status: string }) {
  const cfg = STATUS_BADGE[status] || { label: status, cls: 'bg-zinc-100 text-zinc-700 border-zinc-200' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function PromoOverviewRibbon({
  metrics,
  loading,
}: {
  metrics: PromoOverviewMetrics | null;
  loading: boolean;
}) {
  const cards: Array<{ label: string; value: string | number; icon: any; tone: Tone }> = [
    { label: 'Total Promo Codes', value: metrics?.total_promo_codes ?? 0, icon: Tag, tone: 'indigo' },
    { label: 'Active Codes', value: metrics?.active_promo_codes ?? 0, icon: CheckCircle2, tone: 'brand' },
    { label: 'Inactive Codes', value: metrics?.inactive_promo_codes ?? 0, icon: XCircle, tone: 'rose' },
    { label: 'Scheduled', value: metrics?.scheduled_promo_codes ?? 0, icon: Clock, tone: 'sky' },
    { label: 'Expired', value: metrics?.expired_promo_codes ?? 0, icon: Calendar, tone: 'rose' },
    { label: 'Exhausted', value: metrics?.exhausted_promo_codes ?? 0, icon: AlertCircle, tone: 'violet' },
    { label: 'Pending Campaigns', value: metrics?.pending_coupon_campaigns ?? 0, icon: ShieldCheck, tone: 'amber' },
    { label: 'Total Redemptions', value: metrics?.total_redemptions ?? 0, icon: TrendingUp, tone: 'sky' },
    {
      label: 'Discount Redeemed',
      value: metrics ? `₹${metrics.total_discount_redeemed.toLocaleString('en-IN')}` : '₹0',
      icon: DollarSign,
      tone: 'brand',
    },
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
                <span className="mt-2 text-[20px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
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

export function PromoCreateCampaignModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    code: '',
    campaign_name: '',
    description: '',
    discount_type: 'percentage' as 'percentage' | 'fixed',
    discount_value: '10',
    max_discount_amount: '500',
    min_order_amount: '0',
    eligible_for: '',
    customer_eligibility_type: 'all' as 'all' | 'new_customer' | 'existing_customer',
    applicable_service: 'all',
    applicable_shipment_type: 'all',
    origin_restriction: '',
    destination_restriction: '',
    valid_from: '',
    valid_until: '',
    max_uses: '',
    max_uses_per_user: '',
    campaign_budget: '',
    currency: 'INR',
    save_as_draft: false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await promoAdminApi.createCampaign({
        code: form.code.trim() || null,
        campaign_name: form.campaign_name.trim() || null,
        description: form.description.trim() || null,
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        max_discount_amount: form.max_discount_amount ? Number(form.max_discount_amount) : null,
        min_order_amount: Number(form.min_order_amount || 0),
        eligible_for: form.eligible_for.trim() || null,
        customer_eligibility_type: form.customer_eligibility_type,
        applicable_service: form.applicable_service,
        applicable_shipment_type: form.applicable_shipment_type,
        origin_restriction: form.origin_restriction.trim() || null,
        destination_restriction: form.destination_restriction.trim() || null,
        valid_from: form.valid_from ? `${form.valid_from}T00:00:00` : null,
        valid_until: form.valid_until ? `${form.valid_until}T23:59:59` : null,
        max_uses: form.max_uses ? Number(form.max_uses) : null,
        max_uses_per_user: form.max_uses_per_user ? Number(form.max_uses_per_user) : null,
        campaign_budget: form.campaign_budget ? Number(form.campaign_budget) : null,
        currency: form.currency || 'INR',
        is_active: !form.save_as_draft,
        save_as_draft: form.save_as_draft,
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create promo campaign');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal isOpen={true} onClose={onClose} title="Create Promo Code Campaign" maxWidth="max-w-2xl">
      <form onSubmit={submit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {error && (
          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Promo Code (auto-generated if blank)
            </label>
            <input
              type="text"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              placeholder="WELCOME10"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Campaign Name
            </label>
            <input
              type="text"
              value={form.campaign_name}
              onChange={(e) => setForm((f) => ({ ...f, campaign_name: e.target.value }))}
              placeholder="Domestic Launch Campaign"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Discount Type
            </label>
            <select
              value={form.discount_type}
              onChange={(e) => setForm((f) => ({ ...f, discount_type: e.target.value as any }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed Amount</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Discount Value *
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={form.discount_value}
              onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Max Discount Cap
            </label>
            <input
              type="number"
              step="0.01"
              value={form.max_discount_amount}
              onChange={(e) => setForm((f) => ({ ...f, max_discount_amount: e.target.value }))}
              placeholder="Optional"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Min Transaction Value
            </label>
            <input
              type="number"
              step="0.01"
              value={form.min_order_amount}
              onChange={(e) => setForm((f) => ({ ...f, min_order_amount: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Customer Eligibility
            </label>
            <select
              value={form.customer_eligibility_type}
              onChange={(e) => setForm((f) => ({ ...f, customer_eligibility_type: e.target.value as any }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Customers</option>
              <option value="new_customer">New Customers Only</option>
              <option value="existing_customer">Existing Customers Only</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Customer Category Tag
            </label>
            <input
              type="text"
              value={form.eligible_for}
              onChange={(e) => setForm((f) => ({ ...f, eligible_for: e.target.value }))}
              placeholder="e.g. student, b2b (blank = all)"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Applicable Service
            </label>
            <select
              value={form.applicable_service}
              onChange={(e) => setForm((f) => ({ ...f, applicable_service: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Services</option>
              <option value="domestic">Domestic</option>
              <option value="international">International</option>
              <option value="express">Express</option>
              <option value="standard">Standard</option>
              <option value="freight">Freight</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Shipment Type
            </label>
            <select
              value={form.applicable_shipment_type}
              onChange={(e) => setForm((f) => ({ ...f, applicable_shipment_type: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Shipment Types</option>
              <option value="parcel">Parcel</option>
              <option value="document">Document</option>
              <option value="pallet">Pallet</option>
              <option value="multi_box">Multi-Box</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Origin Restriction
            </label>
            <input
              type="text"
              value={form.origin_restriction}
              onChange={(e) => setForm((f) => ({ ...f, origin_restriction: e.target.value }))}
              placeholder="Optional origin city/country"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Destination Restriction
            </label>
            <input
              type="text"
              value={form.destination_restriction}
              onChange={(e) => setForm((f) => ({ ...f, destination_restriction: e.target.value }))}
              placeholder="Optional destination"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Total Usage Limit
            </label>
            <input
              type="number"
              min="1"
              value={form.max_uses}
              onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))}
              placeholder="Unlimited"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Per-Customer Limit
            </label>
            <input
              type="number"
              min="1"
              value={form.max_uses_per_user}
              onChange={(e) => setForm((f) => ({ ...f, max_uses_per_user: e.target.value }))}
              placeholder="Unlimited"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Campaign Budget ({form.currency})
            </label>
            <input
              type="number"
              step="0.01"
              value={form.campaign_budget}
              onChange={(e) => setForm((f) => ({ ...f, campaign_budget: e.target.value }))}
              placeholder="Optional cap"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Start / Expiry Dates
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={form.valid_from}
                onChange={(e) => setForm((f) => ({ ...f, valid_from: e.target.value }))}
                className="w-full px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-primary)]"
              />
              <input
                type="date"
                value={form.valid_until}
                onChange={(e) => setForm((f) => ({ ...f, valid_until: e.target.value }))}
                className="w-full px-2 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)] mb-1">
              Description
            </label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Short summary for internal team..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={form.save_as_draft}
            onChange={(e) => setForm((f) => ({ ...f, save_as_draft: e.target.checked }))}
          />
          <span>Save as Draft (inactive until activated)</span>
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
          <button type="button" onClick={onClose} className="btn-outline text-xs py-2 px-4">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs py-2 px-4">
            {saving ? <RefreshCw size={13} className="animate-spin" /> : <Tag size={13} />}
            <span>{saving ? 'Creating...' : 'Save Campaign'}</span>
          </button>
        </div>
      </form>
    </PortalModal>
  );
}

export function PromoCampaignDetailDrawer({
  couponId,
  onClose,
  onUpdated,
}: {
  couponId: number;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [detail, setDetail] = useState<PromoCampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [extendDate, setExtendDate] = useState('');
  const [newMaxUses, setNewMaxUses] = useState('');
  const [acting, setActing] = useState(false);

  const loadDetail = () => {
    setLoading(true);
    setError('');
    promoAdminApi
      .getDetail(couponId)
      .then((d) => {
        setDetail(d);
        if (d.coupon.max_uses) setNewMaxUses(String(d.coupon.max_uses));
        if (d.coupon.valid_until) setExtendDate(d.coupon.valid_until.slice(0, 10));
      })
      .catch((e) => setError(e?.message || 'Failed to load campaign details'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDetail();
  }, [couponId]);

  const runAction = async (
    action: 'approve' | 'activate' | 'deactivate' | 'extend_expiry' | 'update_limits' | 'archive'
  ) => {
    setActing(true);
    setError('');
    try {
      const updated = await promoAdminApi.transitionLifecycle(couponId, {
        action,
        valid_until: action === 'extend_expiry' && extendDate ? `${extendDate}T23:59:59` : undefined,
        max_uses: action === 'update_limits' && newMaxUses ? Number(newMaxUses) : undefined,
        reason: reason.trim() || undefined,
      });
      setDetail(updated);
      setReason('');
      onUpdated();
    } catch (e: any) {
      setError(e?.message || `Action ${action} failed`);
    } finally {
      setActing(false);
    }
  };

  const c = detail?.coupon;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-label="Promo Campaign Drawer"
    >
      <div className="w-full max-w-2xl bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-[var(--border-soft)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold font-mono text-[var(--text-primary)] truncate">
                {c ? c.code : 'Promo Campaign'}
              </h3>
              {c && <PromoStatusBadge status={c.status} />}
            </div>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {c ? `${c.campaign_name} · ${c.applicable_service} · ${c.customer_eligibility_type}` : 'Loading...'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close campaign drawer"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          )}

          {loading || !detail || !c ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <RefreshCw size={22} className="animate-spin text-[var(--brand-primary)]" />
              <span className="text-xs">Loading campaign dossier...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[10px] uppercase text-[var(--text-subtle)] font-semibold">Discount</div>
                  <div className="mt-1 font-semibold text-[var(--text-primary)]">
                    {c.discount_type === 'percentage' ? `${c.discount_value}%` : `${c.currency} ${c.discount_value}`}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[10px] uppercase text-[var(--text-subtle)] font-semibold">Redemptions</div>
                  <div className="mt-1 font-semibold text-[var(--text-primary)] tabular-nums">
                    {c.usage_count} / {c.max_uses ?? '∞'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[10px] uppercase text-[var(--text-subtle)] font-semibold">Budget Spent</div>
                  <div className="mt-1 font-semibold text-[var(--text-primary)] tabular-nums">
                    {c.budget_spent} / {c.campaign_budget ?? '∞'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
                  <div className="text-[10px] uppercase text-[var(--text-subtle)] font-semibold">Discount Total</div>
                  <div className="mt-1 font-semibold text-[var(--text-primary)] tabular-nums">
                    ₹{c.total_discount_redeemed.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Lifecycle Controls */}
              <div className="p-4 rounded-xl border border-[var(--border-soft)] space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Campaign Lifecycle & Governance
                </h4>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional audit reason..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                />
                <div className="flex flex-wrap gap-2">
                  {c.status === 'pending_approval' && (
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('approve')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Approve & Launch
                    </button>
                  )}
                  {!c.is_active && c.status !== 'pending_approval' && c.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('activate')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Activate
                    </button>
                  )}
                  {c.is_active && (
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('deactivate')}
                      className="btn-outline text-xs py-1.5 px-3"
                    >
                      Deactivate
                    </button>
                  )}
                  {c.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('archive')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      <Archive size={12} />
                      <span>Archive</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-soft)]">
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={extendDate}
                      onChange={(e) => setExtendDate(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
                    />
                    <button
                      type="button"
                      disabled={acting || !extendDate}
                      onClick={() => runAction('extend_expiry')}
                      className="btn-outline text-xs py-1.5 px-2.5 shrink-0"
                    >
                      Extend Expiry
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      value={newMaxUses}
                      onChange={(e) => setNewMaxUses(e.target.value)}
                      placeholder="New usage cap"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
                    />
                    <button
                      type="button"
                      disabled={acting || !newMaxUses}
                      onClick={() => runAction('update_limits')}
                      className="btn-outline text-xs py-1.5 px-2.5 shrink-0"
                    >
                      Update Cap
                    </button>
                  </div>
                </div>
              </div>

              {/* Redemption History */}
              <div className="p-4 rounded-xl border border-[var(--border-soft)] space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Redemption Ledger ({detail.redemptions.length})
                </h4>
                {detail.redemptions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No redemptions recorded yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {detail.redemptions.map((r) => (
                      <div key={r.id} className="p-2 rounded-lg bg-[var(--bg-surface)] text-xs flex justify-between">
                        <span>User #{r.user_id ?? '—'} · Shipment #{r.shipment_id ?? '—'}</span>
                        <span className="font-mono font-semibold text-emerald-600">-₹{r.discount_amount.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Audit History */}
              <div className="p-4 rounded-xl border border-[var(--border-soft)] space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)] flex items-center gap-1.5">
                  <History size={13} />
                  <span>Audit History ({detail.audit_history.length})</span>
                </h4>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {detail.audit_history.map((a) => (
                    <div key={a.id} className="p-2 rounded-lg bg-[var(--bg-surface)] text-[11px] flex justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[var(--text-primary)]">{a.action}</span>
                        <span className="text-[var(--text-muted)]"> by {a.actor_email || 'System'}</span>
                        {a.reason && <span> — {a.reason}</span>}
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

export function PromoAnalyticsAndValidatorPanel() {
  const [analytics, setAnalytics] = useState<PromoAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('1500');
  const [service, setService] = useState('domestic');
  const [valResult, setValResult] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    promoAdminApi
      .getAnalytics()
      .then(setAnalytics)
      .catch((e) => setError(e?.message || 'Failed to load coupon analytics'))
      .finally(() => setLoading(false));
  }, []);

  const runValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await promoAdminApi.validateRedemption({
        code: code.trim(),
        order_amount: Number(amount),
        service_type: service,
        commit_redemption: false,
      });
      setValResult(res);
    } catch (err: any) {
      setError(err?.message || 'Validation failed');
    }
  };

  if (loading) {
    return (
      <div className="p-12 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
        <RefreshCw size={16} className="animate-spin text-[var(--brand-primary)]" />
        <span>Loading campaign analytics...</span>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Performing Promo Codes */}
        <div className="rounded-xl border border-[var(--border-soft)] p-4 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)] flex items-center gap-1.5">
            <BarChart3 size={14} className="text-[var(--brand-primary)]" />
            <span>Most-Used Promo Codes & Remaining Caps</span>
          </h4>
          {!analytics || analytics.most_used.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No campaigns created yet.</p>
          ) : (
            <div className="space-y-2">
              {analytics.most_used.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-[var(--text-primary)]">{c.code}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {c.campaign_name} · Remaining: {c.remaining_uses ?? 'Unlimited'}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-[var(--text-primary)]">{c.usage_count} uses</div>
                    <div className="text-[11px] text-emerald-600">₹{c.total_discount_redeemed.toLocaleString('en-IN')}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Server-Side Redemption Validator */}
        <div className="rounded-xl border border-[var(--border-soft)] p-4 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-subtle)] flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-[var(--brand-primary)]" />
            <span>Server-Side Redemption Simulator</span>
          </h4>
          <form onSubmit={runValidate} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="PROMO CODE"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs font-mono"
              />
              <input
                type="number"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Order Amount"
                className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
              />
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="domestic">Domestic</option>
                <option value="international">International</option>
                <option value="express">Express</option>
                <option value="standard">Standard</option>
              </select>
            </div>
            <button type="submit" className="btn-primary text-xs py-2 px-4">
              Test Validation Rules
            </button>
          </form>

          {valResult && (
            <div
              className={`p-3 rounded-xl border text-xs ${
                valResult.valid
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              <div className="font-semibold">{valResult.reason}</div>
              {valResult.valid && (
                <div className="mt-1 tabular-nums">
                  Discount: ₹{valResult.discount_amount.toFixed(2)} · Payable: ₹{valResult.final_amount.toFixed(2)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PromoCodeGenerationAgentPanel({ onCreated }: { onCreated: () => void }) {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [turns, setTurns] = useState<
    Array<{
      id: string;
      sender: 'user' | 'assistant';
      text: string;
      response?: PromoAgentResponse;
      confirmed?: boolean;
      cancelled?: boolean;
    }>
  >([
    {
      id: 'init',
      sender: 'assistant',
      text: 'Promo Code Generation Agent ready. Describe the discount campaign you want to launch or ask about existing promo performance & eligibility.',
    },
  ]);

  const SAMPLE_PROMPTS = [
    'Create a 10% discount promo code for new customers booking domestic shipments. The code should be valid for the next 30 days and have a maximum of 500 redemptions.',
    'Summarize promo campaign analytics and top performing codes',
  ];

  const sendMessage = async (msgText?: string) => {
    const q = (msgText ?? input).trim();
    if (!q || sending) return;
    setError('');
    if (!msgText) setInput('');
    setTurns((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: q }]);
    setSending(true);
    try {
      const res = await promoAdminApi.sendAgentMessage(q, sessionId);
      setSessionId(res.session_id);
      setTurns((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'assistant', text: res.reply, response: res }]);
    } catch (e: any) {
      setError(e?.message || 'Promo agent request failed');
    } finally {
      setSending(false);
    }
  };

  const confirm = async (turnId: string, token: string) => {
    setConfirmingId(turnId);
    setError('');
    try {
      const res = await promoAdminApi.confirmAgentAction(token);
      setTurns((prev) => [
        ...prev.map((t) => (t.id === turnId ? { ...t, confirmed: true } : t)),
        { id: `done-${Date.now()}`, sender: 'assistant', text: res.message },
      ]);
      onCreated();
    } catch (e: any) {
      setError(e?.message || 'Confirmation failed');
    } finally {
      setConfirmingId(null);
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
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Promo Code Generation Agent</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Extracts discount rules, computes business timezone dates, checks conflicts, and confirms before saving.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => sendMessage(p)}
            className="text-left text-[11px] px-3 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] flex items-center gap-1.5"
          >
            <Sparkles size={11} className="text-[var(--brand-primary)] shrink-0" />
            <span className="truncate max-w-[380px]">{p}</span>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3 max-h-[420px] overflow-y-auto">
        {turns.map((t) => (
          <div key={t.id} className={`flex flex-col ${t.sender === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs ${
                t.sender === 'user'
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-primary)]'
              }`}
            >
              {t.text}
            </div>

            {t.response?.requires_confirmation && t.response.preview && !t.confirmed && !t.cancelled && (
              <div className="mt-2 max-w-[85%] w-full rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--bg-card)] p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{t.response.preview.title}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
                    {t.response.preview.projected_status} · {t.response.preview.timezone}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-[var(--text-secondary)]">
                  <div><span className="text-[var(--text-muted)]">Code: </span><strong className="font-mono text-[var(--text-primary)]">{t.response.preview.payload.code}</strong></div>
                  <div><span className="text-[var(--text-muted)]">Discount: </span><strong>{t.response.preview.payload.discount_value}{t.response.preview.payload.discount_type === 'percentage' ? '%' : ' INR'}</strong></div>
                  <div><span className="text-[var(--text-muted)]">Eligibility: </span><strong>{t.response.preview.payload.customer_eligibility_type}</strong></div>
                  <div><span className="text-[var(--text-muted)]">Service: </span><strong>{t.response.preview.payload.applicable_service}</strong></div>
                  <div><span className="text-[var(--text-muted)]">Max Uses: </span><strong>{t.response.preview.payload.max_uses ?? 'Unlimited'}</strong></div>
                  <div><span className="text-[var(--text-muted)]">Valid Days: </span><strong>{t.response.preview.payload.valid_days}d</strong></div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={confirmingId === t.id}
                    onClick={() => confirm(t.id, t.response!.confirmation_token!)}
                    className="btn-primary text-xs py-1.5 px-3"
                  >
                    <CheckCircle2 size={12} />
                    <span>Confirm & Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTurns((prev) => prev.map((x) => (x.id === t.id ? { ...x, cancelled: true } : x)))}
                    className="btn-outline text-xs py-1.5 px-3"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {t.confirmed && <span className="mt-1 text-[11px] text-emerald-600 font-medium">✓ Campaign Saved</span>}
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 text-xs">{error}</div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Describe promo campaign (e.g. 10% off domestic for new customers valid 30 days, max 500 uses)..."
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs text-[var(--text-primary)]"
        />
        <button type="submit" disabled={sending || !input.trim()} className="btn-primary py-2.5 px-4 text-xs">
          {sending ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
          <span>Generate</span>
        </button>
      </form>
    </div>
  );
}
