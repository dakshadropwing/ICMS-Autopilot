'use client';

/**
 * Marketing workspace — real, persisted campaign drafts/approval/sending and
 * consent/opt-out management (backend/app/api/marketing.py). Approval and
 * sending are real, authorized, audited actions over
 * backend/app/services/marketing_campaign_service.py — the SAME service the
 * Marketing Agent's chat tools call for drafting; the agent itself has no
 * tool that can approve or send (see the "Marketing" mode in the AI
 * Conversation Console for its drafting/scoring/preview conversations).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  marketingApi, retentionApi,
  type MarketingCampaign, type MarketingCampaignPreview, type MarketingCampaignRecipient, type MarketingConsentRecord,
  type RetentionAssessment, type RetentionSettings,
} from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Megaphone, Loader2, RefreshCw, Send, CheckCircle2, XCircle, Eye, Plus, ShieldCheck, Mail, MessageCircle,
  TrendingDown, Settings2, ArrowRightCircle,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';
import { IconChip, TONES, type Tone } from '../components/crm/CrmDashboardPanels';

const MARKETING_STAFF_ROLES = ['superadmin', 'admin', 'marketing', 'crm'];
const MARKETING_APPROVE_ROLES = ['superadmin', 'admin', 'marketing'];
const RETENTION_SETTINGS_ROLES = ['superadmin', 'admin'];

const STATUS_TONE: Record<string, Tone> = {
  draft: 'slate', approved: 'sky', sending: 'amber', completed: 'brand', cancelled: 'rose',
};

const RISK_TONE: Record<string, Tone> = {
  low: 'slate', medium: 'amber', high: 'orange', critical: 'rose',
};

type Tab = 'campaigns' | 'consent' | 'retention';

export default function MarketingPage() {
  const { user } = useAuth();
  const isStaff = !!user?.role && MARKETING_STAFF_ROLES.includes(user.role);
  const canApprove = !!user?.role && MARKETING_APPROVE_ROLES.includes(user.role);

  const canChangeRetentionSettings = !!user?.role && RETENTION_SETTINGS_ROLES.includes(user.role);
  const [tab, setTab] = useState<Tab>('campaigns');

  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [consents, setConsents] = useState<MarketingConsentRecord[]>([]);
  const [loadingConsents, setLoadingConsents] = useState(true);

  const [assessments, setAssessments] = useState<RetentionAssessment[]>([]);
  const [loadingAssessments, setLoadingAssessments] = useState(true);
  const [retentionSettings, setRetentionSettings] = useState<RetentionSettings | null>(null);
  const [thresholdInput, setThresholdInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [handoffBusyId, setHandoffBusyId] = useState<number | null>(null);
  const [retentionError, setRetentionError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '', channel: 'whatsapp' as 'email' | 'whatsapp', subject: '', body_template: '',
    audience_type: 'customers' as 'customers' | 'leads', discount_code: '',
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [detail, setDetail] = useState<MarketingCampaign | null>(null);
  const [preview, setPreview] = useState<MarketingCampaignPreview | null>(null);
  const [recipients, setRecipients] = useState<MarketingCampaignRecipient[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [consentForm, setConsentForm] = useState({ channel: 'email' as 'email' | 'whatsapp', identifier: '', action: 'opt-in' as 'opt-in' | 'opt-out', reason: '' });
  const [consentSubmitting, setConsentSubmitting] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  const loadCampaigns = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoadingCampaigns(true);
    else setRefreshing(true);
    setError(null);
    try {
      setCampaigns(await marketingApi.listCampaigns());
    } catch (err: any) {
      setError(err?.message || 'Failed to load campaigns');
    } finally {
      setLoadingCampaigns(false);
      setRefreshing(false);
    }
  }, []);

  const loadConsents = useCallback(async () => {
    setLoadingConsents(true);
    try {
      setConsents(await marketingApi.listConsents({ limit: 100 }));
    } catch (err: any) {
      setError(err?.message || 'Failed to load consent records');
    } finally {
      setLoadingConsents(false);
    }
  }, []);

  const loadRetention = useCallback(async () => {
    setLoadingAssessments(true);
    setRetentionError(null);
    try {
      const [rows, settings] = await Promise.all([
        retentionApi.listAssessments({ limit: 100 }),
        retentionApi.getSettings(),
      ]);
      setAssessments(rows);
      setRetentionSettings(settings);
      setThresholdInput(String(settings.inactivity_threshold_days));
    } catch (err: any) {
      setRetentionError(err?.message || 'Failed to load retention data');
    } finally {
      setLoadingAssessments(false);
    }
  }, []);

  useEffect(() => { loadCampaigns(); }, [loadCampaigns]);
  useEffect(() => { if (tab === 'consent') loadConsents(); }, [tab, loadConsents]);
  useEffect(() => { if (tab === 'retention') loadRetention(); }, [tab, loadRetention]);

  const runRetentionScan = async () => {
    setScanning(true);
    setRetentionError(null);
    try {
      await retentionApi.runScan();
      await loadRetention();
    } catch (err: any) {
      setRetentionError(err?.message || 'Scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const saveThreshold = async () => {
    const days = parseInt(thresholdInput, 10);
    if (!Number.isFinite(days) || days < 1) {
      setRetentionError('Enter a whole number of days (1 or more).');
      return;
    }
    setRetentionError(null);
    try {
      const settings = await retentionApi.updateSettings(days);
      setRetentionSettings(settings);
    } catch (err: any) {
      setRetentionError(err?.message || 'Failed to update the threshold.');
    }
  };

  const runHandoff = async (assessmentId: number) => {
    setHandoffBusyId(assessmentId);
    setRetentionError(null);
    try {
      await retentionApi.handoff(assessmentId);
      await loadCampaigns(true);
      setTab('campaigns');
    } catch (err: any) {
      setRetentionError(err?.message || 'Handoff failed.');
    } finally {
      setHandoffBusyId(null);
    }
  };

  const stats = useMemo(() => {
    const byStatus: Record<string, number> = {};
    for (const c of campaigns) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    return byStatus;
  }, [campaigns]);

  const kpis: { label: string; value: number; icon: any; tone: Tone }[] = [
    { label: 'Draft', value: stats.draft || 0, icon: Megaphone, tone: 'slate' },
    { label: 'Approved', value: stats.approved || 0, icon: ShieldCheck, tone: 'sky' },
    { label: 'Sending', value: stats.sending || 0, icon: Send, tone: 'amber' },
    { label: 'Completed', value: stats.completed || 0, icon: CheckCircle2, tone: 'brand' },
  ];

  const openDetail = async (campaign: MarketingCampaign) => {
    setDetail(campaign);
    setDetailLoading(true);
    setActionError(null);
    try {
      const [p, r] = await Promise.all([
        marketingApi.previewCampaign(campaign.id),
        marketingApi.listRecipients(campaign.id, { limit: 100 }),
      ]);
      setPreview(p);
      setRecipients(r);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to load campaign detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (campaignId: number) => {
    const [c, p, r] = await Promise.all([
      marketingApi.getCampaign(campaignId),
      marketingApi.previewCampaign(campaignId),
      marketingApi.listRecipients(campaignId, { limit: 100 }),
    ]);
    setDetail(c);
    setPreview(p);
    setRecipients(r);
    setCampaigns((prev) => prev.map((x) => (x.id === c.id ? c : x)));
  };

  const runAction = async (fn: () => Promise<any>) => {
    if (!detail) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await fn();
      await refreshDetail(detail.id);
    } catch (err: any) {
      setActionError(err?.message || 'That action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitCreate = async () => {
    setCreateError(null);
    if (!createForm.name.trim() || !createForm.body_template.trim()) {
      setCreateError('Name and campaign copy are required.');
      return;
    }
    if (createForm.channel === 'email' && !createForm.subject.trim()) {
      setCreateError('An email campaign requires a subject.');
      return;
    }
    setCreating(true);
    try {
      await marketingApi.createCampaign({
        name: createForm.name.trim(), channel: createForm.channel, body_template: createForm.body_template,
        audience_type: createForm.audience_type,
        subject: createForm.channel === 'email' ? createForm.subject : undefined,
        discount_code: createForm.discount_code || undefined,
      });
      setCreateOpen(false);
      setCreateForm({ name: '', channel: 'whatsapp', subject: '', body_template: '', audience_type: 'customers', discount_code: '' });
      await loadCampaigns(true);
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create campaign.');
    } finally {
      setCreating(false);
    }
  };

  const submitConsent = async () => {
    setConsentError(null);
    if (!consentForm.identifier.trim()) {
      setConsentError('Enter an email or phone number.');
      return;
    }
    setConsentSubmitting(true);
    try {
      const body = { channel: consentForm.channel, identifier: consentForm.identifier.trim(), reason: consentForm.reason || undefined };
      if (consentForm.action === 'opt-in') await marketingApi.optIn(body);
      else await marketingApi.optOut(body);
      setConsentForm({ channel: 'email', identifier: '', action: 'opt-in', reason: '' });
      await loadConsents();
    } catch (err: any) {
      setConsentError(err?.message || 'That action failed.');
    } finally {
      setConsentSubmitting(false);
    }
  };

  if (!user) return null;

  if (!isStaff) {
    return (
      <div className="crm-smooth max-w-2xl mx-auto mt-16 flex flex-col items-center text-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 flex items-center justify-center">
          <Megaphone size={26} className="text-rose-600" />
        </div>
        <h2 className="text-base font-bold text-[var(--text-primary)]">Access restricted</h2>
        <p className="text-sm text-[var(--text-muted)] max-w-sm">Your role doesn&apos;t have permission to view marketing campaigns.</p>
      </div>
    );
  }

  return (
    <div className="crm-smooth max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <PageIntro
        icon={Megaphone}
        title="Marketing"
        description="Real campaign drafts over persisted customers/leads — audience, consent eligibility, and delivery outcomes are all live, not simulated. Approving a campaign never skips a recipient's current, real consent at send time."
        stat={`${campaigns.length} campaigns`}
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => loadCampaigns(true)} disabled={refreshing} className="btn-outline" title="Refresh">
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={() => setCreateOpen(true)} className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] transition-all shadow-sm flex items-center gap-2">
              <Plus size={14} /><span>New Campaign</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">{error}</div>
      )}

      <div className="@container">
        <ul className="grid grid-cols-1 sm:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <li key={kpi.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">{kpi.label}</span>
                    <IconChip icon={Icon} tone={kpi.tone} />
                  </span>
                  <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                    {loadingCampaigns ? '—' : kpi.value}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        <div className="p-4 border-b border-[var(--border-soft)]">
          <nav className="-mb-px flex gap-6" aria-label="Tabs">
            {([{ id: 'campaigns', label: 'Campaigns' }, { id: 'consent', label: 'Consent & Opt-outs' }, { id: 'retention', label: 'Retention' }] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  tab === t.id ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold' : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        {tab === 'campaigns' ? (
          loadingCampaigns ? (
            <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
              <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
              <p className="text-xs font-medium">Loading campaigns...</p>
            </div>
          ) : campaigns.length === 0 ? (
            <div className="p-16 text-center space-y-3">
              <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
                <Megaphone size={24} />
              </div>
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Campaigns Yet</h4>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[42rem] text-left text-[13px]">
                <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Campaign</th>
                    <th className="py-3 px-4 font-medium">Channel</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Recipients</th>
                    <th className="py-3 px-4 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {campaigns.map((c) => {
                    const tone = TONES[STATUS_TONE[c.status] || 'slate'];
                    return (
                      <tr key={c.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer" onClick={() => openDetail(c)}>
                        <td className="py-3.5 px-4 font-medium text-[var(--text-primary)]">#{c.id} {c.name}</td>
                        <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                          {c.channel === 'email' ? <Mail size={12} /> : <MessageCircle size={12} />}{c.channel}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium ring-1 ${tone.badge}`}>{c.status}</span>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">{c.total_recipients}</td>
                        <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)] tabular-nums">{c.created_at ? new Date(c.created_at).toLocaleString('en-IN') : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'consent' ? (
          <div className="p-4 flex flex-col gap-4">
            {isStaff && (
              <div className="rounded-lg border border-[var(--border-soft)] p-4 flex flex-col gap-3">
                <h4 className="text-xs font-semibold text-[var(--text-primary)]">Record consent on behalf of a lead/customer</h4>
                {consentError && <p className="text-xs text-rose-600 dark:text-rose-400">{consentError}</p>}
                <div className="flex flex-wrap items-end gap-3">
                  <select value={consentForm.channel} onChange={(e) => setConsentForm((f) => ({ ...f, channel: e.target.value as 'email' | 'whatsapp' }))} className="text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2">
                    <option value="email">Email</option>
                    <option value="whatsapp">WhatsApp</option>
                  </select>
                  <input type="text" placeholder="Email or phone" value={consentForm.identifier} onChange={(e) => setConsentForm((f) => ({ ...f, identifier: e.target.value }))} className="text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 flex-1 min-w-[12rem]" />
                  <select value={consentForm.action} onChange={(e) => setConsentForm((f) => ({ ...f, action: e.target.value as 'opt-in' | 'opt-out' }))} className="text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2">
                    <option value="opt-in">Opt in</option>
                    <option value="opt-out">Opt out</option>
                  </select>
                  <input type="text" placeholder="Reason / source (optional)" value={consentForm.reason} onChange={(e) => setConsentForm((f) => ({ ...f, reason: e.target.value }))} className="text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 flex-1 min-w-[12rem]" />
                  <button type="button" onClick={submitConsent} disabled={consentSubmitting} className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] disabled:opacity-50 flex items-center gap-2">
                    {consentSubmitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}<span>Save</span>
                  </button>
                </div>
              </div>
            )}

            {loadingConsents ? (
              <div className="p-10 flex items-center justify-center text-[var(--text-muted)]"><Loader2 size={24} className="animate-spin" /></div>
            ) : consents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-10">No consent records yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-[13px]">
                  <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Identifier</th>
                      <th className="py-2 px-3 font-medium">Channel</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium">Source</th>
                      <th className="py-2 px-3 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {consents.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-3 font-mono text-xs">{c.identifier}</td>
                        <td className="py-2.5 px-3 text-xs">{c.channel}</td>
                        <td className="py-2.5 px-3 text-xs">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${c.status === 'opted_in' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400'}`}>
                            {c.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-[var(--text-muted)]">{c.source}</td>
                        <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] tabular-nums">{c.updated_at ? new Date(c.updated_at).toLocaleString('en-IN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 flex flex-col gap-4">
            {canChangeRetentionSettings && (
              <div className="rounded-lg border border-[var(--border-soft)] p-4 flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Settings2 size={14} /><span>Inactivity threshold (days)</span>
                </div>
                <input
                  type="number" min={1} value={thresholdInput} onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-24 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2"
                />
                <button type="button" onClick={saveThreshold} className="btn-outline text-xs">Save</button>
                {retentionSettings?.is_override && (
                  <span className="text-[11px] text-[var(--text-muted)]">Overriding the default of 30 days.</span>
                )}
                <button type="button" onClick={runRetentionScan} disabled={scanning} className="ml-auto px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] disabled:opacity-50 flex items-center gap-2">
                  {scanning ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}<span>Run scan now</span>
                </button>
              </div>
            )}

            {retentionError && <p className="text-xs text-rose-600 dark:text-rose-400">{retentionError}</p>}

            {loadingAssessments ? (
              <div className="p-10 flex items-center justify-center text-[var(--text-muted)]"><Loader2 size={24} className="animate-spin" /></div>
            ) : assessments.length === 0 ? (
              <div className="p-16 text-center space-y-3">
                <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
                  <TrendingDown size={24} />
                </div>
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Retention Assessments Yet</h4>
                <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                  The daily scheduled scan generates these automatically, or an authorized staff member can run one now above.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[46rem] text-left text-[13px]">
                  <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Customer</th>
                      <th className="py-2 px-3 font-medium">Risk</th>
                      <th className="py-2 px-3 font-medium">Recommendation</th>
                      <th className="py-2 px-3 font-medium">Evidence</th>
                      <th className="py-2 px-3 font-medium">Consent</th>
                      <th className="py-2 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {assessments.map((a) => {
                      const riskTone = TONES[RISK_TONE[a.churn_risk_level || ''] || 'slate'];
                      const canHandoff = isStaff && a.action_recommendation === 'winback_campaign' && a.consent_channel_eligible;
                      return (
                        <tr key={a.id}>
                          <td className="py-2.5 px-3 font-mono text-xs">#{a.customer_id}</td>
                          <td className="py-2.5 px-3">
                            {a.has_insufficient_history ? (
                              <span className="text-[11px] text-[var(--text-muted)]">insufficient history</span>
                            ) : (
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ring-1 ${riskTone.badge}`}>{a.churn_risk_level}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-xs">{a.action_recommendation}</td>
                          <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] max-w-[20rem] truncate" title={a.reasoning}>{a.reasoning}</td>
                          <td className="py-2.5 px-3 text-xs">
                            {a.consent_channel_eligible ? (
                              <span className="text-emerald-700 dark:text-emerald-400">{a.eligible_channel}</span>
                            ) : (
                              <span className="text-[var(--text-muted)]">none</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {canHandoff && (
                              <button
                                type="button" disabled={handoffBusyId === a.id} onClick={() => runHandoff(a.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white text-[11px] font-semibold hover:bg-[var(--brand-hover)] disabled:opacity-50 inline-flex items-center gap-1.5"
                              >
                                {handoffBusyId === a.id ? <Loader2 size={12} className="animate-spin" /> : <ArrowRightCircle size={12} />}
                                <span>Draft campaign</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {createOpen && (
        <PortalModal isOpen onClose={creating ? undefined : () => setCreateOpen(false)} title="New Campaign Draft" subtitle="Creates a draft only — nothing sends until you approve it.">
          <div className="flex flex-col gap-4 p-1">
            <input type="text" placeholder="Campaign name" value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm" autoFocus />
            <div className="flex gap-3">
              <select value={createForm.channel} onChange={(e) => setCreateForm((f) => ({ ...f, channel: e.target.value as 'email' | 'whatsapp' }))} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm flex-1">
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
              </select>
              <select value={createForm.audience_type} onChange={(e) => setCreateForm((f) => ({ ...f, audience_type: e.target.value as 'customers' | 'leads' }))} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm flex-1">
                <option value="customers">Existing customers</option>
                <option value="leads">CRM leads</option>
              </select>
            </div>
            {createForm.channel === 'email' && (
              <input type="text" placeholder="Email subject" value={createForm.subject} onChange={(e) => setCreateForm((f) => ({ ...f, subject: e.target.value }))} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm" />
            )}
            <textarea placeholder="Campaign copy — use {{name}} for personalization" value={createForm.body_template} onChange={(e) => setCreateForm((f) => ({ ...f, body_template: e.target.value }))} rows={4} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm" />
            <input type="text" placeholder="Discount code (optional)" value={createForm.discount_code} onChange={(e) => setCreateForm((f) => ({ ...f, discount_code: e.target.value }))} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm" />
            {createError && <p className="text-xs text-rose-600 dark:text-rose-400">{createError}</p>}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} disabled={creating} className="btn-outline text-xs">Cancel</button>
              <button type="button" onClick={submitCreate} disabled={creating} className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] disabled:opacity-50 flex items-center gap-2">
                {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}<span>Create Draft</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {detail && (
        <PortalModal isOpen onClose={actionBusy ? undefined : () => setDetail(null)} title={`#${detail.id} ${detail.name}`} subtitle={`${detail.channel} · ${detail.status}`} maxWidth="max-w-2xl">
          <div className="flex flex-col gap-4 p-1">
            {detailLoading ? (
              <div className="p-8 flex items-center justify-center"><Loader2 size={24} className="animate-spin" /></div>
            ) : (
              <>
                {preview && (
                  <div className="flex gap-4 text-sm">
                    <div><span className="text-[var(--text-muted)]">Audience: </span><span className="font-semibold tabular-nums">{preview.total_candidates}</span></div>
                    <div><span className="text-[var(--text-muted)]">Currently eligible: </span><span className="font-semibold tabular-nums">{preview.eligible_count}</span></div>
                  </div>
                )}
                <p className="text-xs text-[var(--text-muted)] whitespace-pre-wrap border border-[var(--border-soft)] rounded-lg p-3">{detail.body_template}</p>

                {actionError && <p className="text-xs text-rose-600 dark:text-rose-400">{actionError}</p>}

                <div className="flex flex-wrap items-center gap-2">
                  {detail.status === 'draft' && canApprove && (
                    <button type="button" disabled={actionBusy} onClick={() => runAction(() => marketingApi.approveCampaign(detail.id))} className="px-3 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50">
                      <ShieldCheck size={14} />Approve
                    </button>
                  )}
                  {(detail.status === 'approved' || detail.status === 'sending') && canApprove && (
                    <button type="button" disabled={actionBusy} onClick={() => runAction(() => marketingApi.sendCampaign(detail.id))} className="px-3 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50">
                      <Send size={14} />Send next batch
                    </button>
                  )}
                  {(detail.status === 'draft' || detail.status === 'approved') && canApprove && (
                    <button type="button" disabled={actionBusy} onClick={() => runAction(() => marketingApi.cancelCampaign(detail.id))} className="btn-outline text-xs flex items-center gap-2">
                      <XCircle size={14} />Cancel
                    </button>
                  )}
                  <button type="button" disabled={actionBusy} onClick={() => refreshDetail(detail.id)} className="btn-outline text-xs flex items-center gap-2">
                    <Eye size={14} />Refresh
                  </button>
                </div>

                {recipients.length > 0 && (
                  <div className="max-h-56 overflow-y-auto border border-[var(--border-soft)] rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border-soft)] text-[var(--text-subtle)] sticky top-0 bg-[var(--bg-card)]">
                        <tr><th className="py-2 px-3">Recipient</th><th className="py-2 px-3">Status</th><th className="py-2 px-3">Detail</th></tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-soft)]">
                        {recipients.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2 px-3 font-mono">{r.identifier}</td>
                            <td className="py-2 px-3">{r.status}</td>
                            <td className="py-2 px-3 text-[var(--text-muted)]">{r.failure_reason || r.provider_message_id || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </PortalModal>
      )}
    </div>
  );
}
