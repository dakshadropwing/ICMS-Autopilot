'use client';
import { markImpersonationStarted } from '@/lib/impersonation';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Building2, ArrowLeft, KeyRound, CheckCircle2,
  XCircle, Settings, Send,
  Package, Users, ShieldAlert, Calendar,
  Globe, AlertCircle, RefreshCw,
  Save, Trash2, Plus, ChevronRight,
  User, X, Loader2, Download, LogOut, Gauge,
} from 'lucide-react';
import { superadminApi, usageApi, publicApi, TenantInfo, PlatformAuditLog, TenantUserOut, SaaSPlan, TenantIntegrationOverride } from '@/lib/api';
import { ConfirmModal, ErrorState, EmptyState, SkeletonTable } from '@/components/ui';
import { isValidEmail, isValidPhone, isValidDomain, isValidHexColor, isValidUrl } from '@/lib/validation';
import { auditCellText, prettyJson } from '@/lib/audit-format';
import ProvisioningBanner from './tabs/ProvisioningBanner';
import KycStatusBadge from '@/components/KycStatusBadge';
import BrandingTab from './tabs/BrandingTab';
import DomainsTab from './tabs/DomainsTab';
import FeaturesTab from './tabs/FeaturesTab';
import IntegrationsTab from './tabs/IntegrationsTab';
import WebhooksTab from './tabs/WebhooksTab';
import UsageTab from './tabs/UsageTab';

type Tab = 'overview' | 'subscription' | 'branding' | 'domains' | 'features' | 'users' | 'integrations' | 'webhooks' | 'usage' | 'activity';

const VALID_TABS: Tab[] = ['overview', 'subscription', 'branding', 'domains', 'features', 'users', 'integrations', 'webhooks', 'usage', 'activity'];

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'subscription', label: 'Subscription' },
  { id: 'branding', label: 'Branding' },
  { id: 'domains', label: 'Domains' },
  { id: 'features', label: 'Features' },
  { id: 'users', label: 'Users' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'usage', label: 'Usage' },
  { id: 'activity', label: 'Activity' },
];

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === 'active'    ? 'badge badge-success' :
    status === 'trial'     ? 'badge badge-info' :
    status === 'expired'   ? 'badge badge-error' :
    status === 'suspended' ? 'badge badge-error' :
    'badge badge-neutral';
  return <span className={cls}>{status}</span>;
}

// ── Overview Tab ──────────────────────────────────────────────────────────────
function OverviewTab({ tenant, onRefresh }: { tenant: TenantInfo; onRefresh: () => void }) {
  const [editModal, setEditModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const [form, setForm] = useState({
    company_name: tenant.company_name || '',
    legal_name: tenant.legal_name || '',
    email: tenant.email || '',
    phone: tenant.phone || '',
    address: tenant.address || '',
    city: tenant.city || '',
    state: tenant.state || '',
    country: tenant.country || 'India',
    gst_number: tenant.gst_number || '',
    webhook_url: tenant.webhook_url || '',
    rate_limit_rpm: tenant.rate_limit_rpm ?? 120,
  });

  const handleOpenEdit = () => {
    setForm({
      company_name: tenant.company_name || '',
      legal_name: tenant.legal_name || '',
      email: tenant.email || '',
      phone: tenant.phone || '',
      address: tenant.address || '',
      city: tenant.city || '',
      state: tenant.state || '',
      country: tenant.country || 'India',
      gst_number: tenant.gst_number || '',
      webhook_url: tenant.webhook_url || '',
      rate_limit_rpm: tenant.rate_limit_rpm ?? 120,
    });
    setEditError('');
    setEditModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company_name.trim()) {
      setEditError('Company name is required');
      return;
    }
    setSaving(true);
    setEditError('');
    try {
      await superadminApi.updateTenant(tenant.id, {
        company_name: form.company_name.trim(),
        legal_name: form.legal_name.trim() || undefined,
        email: form.email.trim() || undefined,
        phone: form.phone.trim() || undefined,
        address: form.address.trim() || undefined,
        city: form.city.trim() || undefined,
        state: form.state.trim() || undefined,
        country: form.country.trim() || undefined,
        gst_number: form.gst_number.trim() || undefined,
        webhook_url: form.webhook_url.trim() || undefined,
        rate_limit_rpm: Number(form.rate_limit_rpm) || 120,
      });
      setEditModal(false);
      onRefresh();
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Failed to update tenant profile');
    } finally {
      setSaving(false);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    setExportError('');
    try {
      const bundle = await superadminApi.exportTenantData(tenant.id);
      const jsonStr = JSON.stringify(bundle, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tenant_${tenant.slug}_compliance_export_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setExportError(e.message || 'Failed to generate tenant data export');
    } finally {
      setExporting(false);
    }
  };

  const rows = [
    { label: 'Company Name', value: tenant.company_name },
    { label: 'Legal Name', value: tenant.legal_name || '—' },
    { label: 'Email', value: tenant.email || '—' },
    { label: 'Phone', value: tenant.phone || '—' },
    { label: 'Rate Limit (RPM)', value: `${tenant.rate_limit_rpm ?? 120} req / min` },
    { label: 'Address', value: tenant.address || '—' },
    { label: 'City', value: tenant.city || '—' },
    { label: 'State', value: tenant.state || '—' },
    { label: 'Country', value: tenant.country || '—' },
    { label: 'GST / Tax ID', value: tenant.gst_number || '—' },
    { label: 'Created At', value: new Date(tenant.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) },
    { label: 'Activation Date', value: tenant.activation_date ? new Date(tenant.activation_date).toLocaleDateString() : '—' },
    { label: 'Last Payment', value: tenant.last_payment_date ? new Date(tenant.last_payment_date).toLocaleDateString() : '—' },
  ];

  return (
    <div className="space-y-5">
      {editModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-lg shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
              <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)' }}>Edit Organization Profile</h3>
              <button onClick={() => setEditModal(false)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Company Name *</label>
                  <input
                    type="text"
                    required
                    value={form.company_name}
                    onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Legal / Registered Name</label>
                  <input
                    type="text"
                    value={form.legal_name}
                    onChange={e => setForm(f => ({ ...f, legal_name: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Official Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>City</label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={e => setForm(f => ({ ...f, city: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>State / Province</label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={e => setForm(f => ({ ...f, state: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Country</label>
                  <input
                    type="text"
                    value={form.country}
                    onChange={e => setForm(f => ({ ...f, country: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>GSTIN / Tax ID</label>
                  <input
                    type="text"
                    value={form.gst_number}
                    onChange={e => setForm(f => ({ ...f, gst_number: e.target.value.toUpperCase() }))}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Rate Limit (RPM)</label>
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    value={form.rate_limit_rpm}
                    onChange={e => setForm(f => ({ ...f, rate_limit_rpm: Number(e.target.value) || 120 }))}
                    className="input"
                  />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', marginBottom: 4 }}>Address</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                  className="input"
                  style={{ height: 'auto', resize: 'vertical' }}
                />
              </div>
              {editError && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{editError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <button type="button" onClick={() => setEditModal(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving && <Loader2 size={13} className="animate-spin" />}
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="panel p-5">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)' }}>Identity & Contact</h3>
          <button onClick={handleOpenEdit} className="btn btn-secondary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Settings size={12} />Edit Profile
          </button>
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
          {rows.map(({ label, value }) => (
            <div key={label} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <dt style={{ fontSize: 12, color: 'var(--text-3)', width: 110, flexShrink: 0 }}>{label}</dt>
              <dd style={{ fontSize: 13, color: 'var(--text-1)', fontWeight: 500, wordBreak: 'break-all' }}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Compliance & Data Takeout */}
      <div className="panel p-5" style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', marginBottom: 4 }}>
              Data Portability & GDPR Compliance Export
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
              Generate an official, complete JSON archive containing all tenant metadata, users, addresses, shipments, invoices, claims, and audit logs.
            </p>
          </div>
          <button
            onClick={handleExportData}
            disabled={exporting}
            className="btn btn-secondary btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            {exporting ? 'Generating Archive…' : 'Export Full Data Bundle (JSON)'}
          </button>
        </div>
        {exportError && (
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--error-text)' }}>
            {exportError}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {[
          { label: 'Total Shipments', value: tenant.shipments_count ?? 0 },
          { label: 'Team Users', value: tenant.users_count ?? 0 },
          { label: 'Customers', value: tenant.customers_count ?? 0 },
        ].map(({ label, value }) => (
          <div key={label} className="panel p-5">
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{label}</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums' }}>{value.toLocaleString('en-IN')}</div>
          </div>
        ))}
      </div>

      {tenant.is_expired && (
        <div className="panel p-4" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <AlertCircle size={16} style={{ color: 'var(--error-text)', flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--error-text)' }}>SUBSCRIPTION EXPIRED — ACCOUNT LOCKED</div>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>
              Subscription ended on {tenant.subscription_ends_at ? new Date(tenant.subscription_ends_at).toLocaleDateString() : 'N/A'}. Renew in the Subscription tab.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Subscription Tab ──────────────────────────────────────────────────────────
function SubscriptionTab({ tenant, onRefresh }: { tenant: TenantInfo; onRefresh: () => void }) {
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [plans, setPlans] = useState<SaaSPlan[]>([]);

  const [extendModal, setExtendModal] = useState(false);
  const [extendMonths, setExtendMonths] = useState(1);
  const [extendReason, setExtendReason] = useState('');
  const [extending, setExtending] = useState(false);

  const [planModal, setPlanModal] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [planReason, setPlanReason] = useState('');
  const [changingPlan, setChangingPlan] = useState(false);

  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => { superadminApi.listPlans().then(setPlans).catch(() => {}); }, []);

  const showNotice = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 6000); };

  const handleSendReminder = async () => {
    setSending(true); setError('');
    try {
      const res = await superadminApi.sendAIReminder({ tenant_id: tenant.id, channel: 'all' });
      showNotice(`Renewal reminder dispatched to ${res.tenant_name} via all channels.`);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to send reminder'); }
    finally { setSending(false); }
  };

  const handleExtend = async () => {
    if (extendMonths < 1 || extendMonths > 24) { setError('Extension must be 1–24 months'); return; }
    setExtending(true); setError('');
    try {
      const res = await superadminApi.extendSubscription(tenant.id, { months: extendMonths, reason: extendReason });
      setExtendModal(false);
      showNotice(`Subscription extended by ${extendMonths} month(s). New expiry: ${new Date(res.new_expiry).toLocaleDateString()}`);
      onRefresh();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Extension failed'); }
    finally { setExtending(false); }
  };

  const handleChangePlan = async () => {
    if (!selectedPlanId) return;
    setChangingPlan(true); setError('');
    try {
      const res = await superadminApi.changeSubscriptionPlan(tenant.id, { plan_id: selectedPlanId, reason: planReason });
      setPlanModal(false);
      showNotice(`Plan changed from "${res.old_plan}" → "${res.new_plan}" successfully.`);
      onRefresh();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Plan change failed'); }
    finally { setChangingPlan(false); }
  };

  const handleCancel = async () => {
    setCancelling(true); setError('');
    try {
      const res = await superadminApi.cancelSubscription(tenant.id, { reason: cancelReason });
      setCancelConfirm(false);
      showNotice(res.message);
      onRefresh();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Cancellation failed'); }
    finally { setCancelling(false); }
  };

  const daysLeft = tenant.days_until_expiration;
  const isExpired = tenant.is_expired;
  const endsAt = tenant.subscription_ends_at;

  const lbl = { display: 'block', fontSize: 12, fontWeight: 600 as const, color: 'var(--text-3)', textTransform: 'uppercase' as const, letterSpacing: '0.05em', marginBottom: 6 };
  const inp = 'input';

  return (
    <div className="space-y-5">
      {/* Extend Modal */}
      {extendModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
              <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)' }}>Extend Subscription</h3>
              <button onClick={() => setExtendModal(false)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <div><label style={lbl}>Months to Add (1–24)</label>
              <input type="number" min={1} max={24} value={extendMonths} onChange={e => setExtendMonths(Number(e.target.value))} className={inp} /></div>
            <div><label style={lbl}>Reason (optional)</label>
              <input type="text" value={extendReason} onChange={e => setExtendReason(e.target.value)} className={inp} /></div>
            {error && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <button onClick={() => setExtendModal(false)} className="btn btn-secondary">Cancel</button>
              <button onClick={handleExtend} disabled={extending} className="btn btn-primary">
                {extending && <Loader2 size={13} className="animate-spin" />}
                {extending ? 'Extending…' : `Extend +${extendMonths}mo`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Plan Modal */}
      {planModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
              <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)' }}>Change Subscription Plan</h3>
              <button onClick={() => setPlanModal(false)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-3)' }}>Current plan: <strong style={{ color: 'var(--text-1)' }}>{tenant.plan_name || '—'}</strong></div>
            <div><label style={lbl}>Select New Plan</label>
              <select value={selectedPlanId ?? ''} onChange={e => setSelectedPlanId(Number(e.target.value))} className={inp}>
                <option value="">— Choose plan —</option>
                {plans.filter(p => p.is_active).map(p => (
                  <option key={p.id} value={p.id}>{p.name} (₹{p.price_monthly}/mo)</option>
                ))}
              </select>
            </div>
            <div><label style={lbl}>Reason</label>
              <input type="text" value={planReason} onChange={e => setPlanReason(e.target.value)} className={inp} /></div>
            {error && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <button onClick={() => setPlanModal(false)} className="btn btn-secondary">Cancel</button>
              <button onClick={handleChangePlan} disabled={changingPlan || !selectedPlanId} className="btn btn-primary">
                {changingPlan && <Loader2 size={13} className="animate-spin" />}{changingPlan ? 'Changing…' : 'Change Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirm Modal */}
      {cancelConfirm && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ borderColor: 'var(--error-border)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <AlertCircle size={20} style={{ color: 'var(--error-text)', flexShrink: 0, marginTop: 1 }} />
              <div>
                <h3 style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>Cancel Subscription</h3>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>
                  This marks the subscription as cancelled. The tenant retains access until {endsAt ? new Date(endsAt).toLocaleDateString() : 'the expiry date'}.
                </p>
              </div>
            </div>
            <div><label style={lbl}>Cancellation Reason</label>
              <input type="text" value={cancelReason} onChange={e => setCancelReason(e.target.value)} className={inp} /></div>
            {error && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <button onClick={() => setCancelConfirm(false)} className="btn btn-secondary">Keep Active</button>
              <button onClick={handleCancel} disabled={cancelling} className="btn btn-danger">
                {cancelling && <Loader2 size={13} className="animate-spin" />}{cancelling ? 'Cancelling…' : 'Cancel Subscription'}
              </button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="panel p-4" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={15} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600 }}>{notice}</span>
        </div>
      )}
      {error && !extendModal && !planModal && !cancelConfirm && (
        <div className="panel p-4" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <XCircle size={15} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</span>
        </div>
      )}

      <div className="panel p-5 space-y-4">
        <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)' }}>Subscription Details</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
          {[
            { label: 'Current Plan', value: tenant.plan_name || '—' },
            { label: 'Status', value: <StatusBadge status={tenant.status} /> },
            { label: 'Start Date', value: tenant.activation_date ? new Date(tenant.activation_date).toLocaleDateString() : '—' },
            { label: 'End / Renewal Date', value: endsAt ? new Date(endsAt).toLocaleDateString() : 'Continuous' },
            { label: 'Time Remaining', value: isExpired ? <span style={{ color: 'var(--error-text)', fontWeight: 700 }}>EXPIRED</span> : daysLeft !== null && daysLeft !== undefined ? <span style={{ fontWeight: 700, color: daysLeft <= 7 ? 'var(--error-text)' : daysLeft <= 30 ? 'var(--warning-text)' : 'var(--success-text)' }}>{daysLeft} days</span> : '—' },
            { label: 'Last Payment', value: tenant.last_payment_date ? new Date(tenant.last_payment_date).toLocaleDateString() : '—' },
          ].map(({ label, value }) => (
            <div key={label} className="panel p-3" style={{ background: 'var(--surface-subtle)' }}>
              <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{label}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)' }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel p-5 space-y-3">
        <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)' }}>Lifecycle Actions</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button onClick={() => { setError(''); setExtendModal(true); }} className="btn btn-secondary" style={{ color: 'var(--success-text)', borderColor: 'var(--success-border)', background: 'var(--success-bg)' }}>
            <Calendar size={13} />Extend Subscription
          </button>
          <button onClick={() => { setError(''); setPlanModal(true); }} className="btn btn-secondary" style={{ color: 'var(--info-text)', borderColor: 'var(--info-border)', background: 'var(--info-bg)' }}>
            <Package size={13} />Change Plan
          </button>
          <button onClick={handleSendReminder} disabled={sending} className="btn btn-secondary">
            <Send size={13} />{sending ? 'Sending…' : 'Send Renewal Reminder'}
          </button>
          <button onClick={() => { setError(''); setCancelConfirm(true); }} className="btn btn-danger" style={{ marginLeft: 'auto' }}>
            <XCircle size={13} />Cancel Subscription
          </button>
        </div>
      </div>

      <div className="panel p-5">
        <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)', marginBottom: 12 }}>Usage</h3>
        {[
          { label: 'Shipments', used: tenant.shipments_count },
          { label: 'Team Users', used: tenant.users_count },
          { label: 'Customers', used: tenant.customers_count },
        ].map(({ label, used }) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{label}</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-1)' }}>{(used ?? 0).toLocaleString('en-IN')}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Users Tab ─────────────────────────────────────────────────────────────────
function UsersTab({ tenantId, tenant }: { tenantId: number; tenant: TenantInfo }) {
  const [users, setUsers] = useState<TenantUserOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [inviteModal, setInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: '', full_name: '', role: 'admin', phone: '' });
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ temp_password?: string; email: string } | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<TenantUserOut | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [editUserTarget, setEditUserTarget] = useState<TenantUserOut | null>(null);
  const [editUserForm, setEditUserForm] = useState({ full_name: '', phone: '', role: 'admin', is_active: true, password: '' });
  const [savingUser, setSavingUser] = useState(false);
  const [editUserError, setEditUserError] = useState('');

  const showNotice = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 5000); };

  const load = () => {
    setLoading(true); setError('');
    superadminApi.listTenantUsers(tenantId).then(data => setUsers(data || [])).catch(e => setError(e.message || 'Failed to load users')).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [tenantId]);

  const handleOpenEditUser = (user: TenantUserOut) => {
    setEditUserTarget(user);
    setEditUserForm({
      full_name: user.full_name || '',
      phone: user.phone || '',
      role: user.role,
      is_active: user.is_active,
      password: '',
    });
    setEditUserError('');
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserTarget) return;
    setSavingUser(true);
    setEditUserError('');
    try {
      await superadminApi.updateTenantUser(tenantId, editUserTarget.id, {
        full_name: editUserForm.full_name.trim() || undefined,
        phone: editUserForm.phone.trim() || undefined,
        role: editUserForm.role,
        is_active: editUserForm.is_active,
        password: editUserForm.password.trim() || undefined,
      });
      showNotice(`User ${editUserTarget.email} updated successfully.`);
      setEditUserTarget(null);
      load();
    } catch (err: unknown) {
      setEditUserError(err instanceof Error ? err.message : 'Failed to update user');
    } finally {
      setSavingUser(false);
    }
  };

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const validateInvite = () => {
    const errs: Record<string, string> = {};
    if (!inviteForm.full_name.trim()) {
      errs.full_name = 'Full name is required';
    } else if (inviteForm.full_name.trim().length < 2) {
      errs.full_name = 'Full name must be at least 2 characters';
    }

    if (!inviteForm.email.trim()) {
      errs.email = 'Email address is required';
    } else if (!isValidEmail(inviteForm.email.trim())) {
      errs.email = 'Enter a valid email address';
    }

    if (inviteForm.phone && inviteForm.phone.trim() && !isValidPhone(inviteForm.phone.trim())) {
      errs.phone = 'Enter a valid phone number (7–15 digits)';
    }

    return errs;
  };

  const handleInvite = async () => {
    const errs = validateInvite();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setInviting(true); setError('');
    try {
      const res = await superadminApi.inviteTenantUser(tenantId, {
        ...inviteForm,
        full_name: inviteForm.full_name.trim(),
        email: inviteForm.email.trim(),
        phone: inviteForm.phone?.trim() || undefined,
      } as Parameters<typeof superadminApi.inviteTenantUser>[1]);
      setInviteResult({ temp_password: res.temp_password, email: res.email });
      showNotice(`User ${res.email} invited.`);
      load();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to invite user'); }
    finally { setInviting(false); }
  };

  const handleDeactivate = async (user: TenantUserOut) => {
    setDeactivating(true); setError('');
    try {
      await superadminApi.deactivateTenantUser(tenantId, user.id);
      setUsers(prev => prev.filter(u => u.id !== user.id));
      showNotice(`User ${user.email} deactivated.`);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to deactivate user'); }
    finally { setDeactivating(false); setDeactivateTarget(null); }
  };

  const roleCls = (role: string) =>
    role === 'admin' ? 'badge badge-warning' : role === 'superadmin' ? 'badge badge-error' : 'badge badge-neutral';

  const lbl = { display: 'block' as const, fontSize: 12, fontWeight: 600 as const, color: 'var(--text-3)', textTransform: 'uppercase' as const, letterSpacing: '0.05em', marginBottom: 6 };

  return (
    <div className="space-y-4">
      {/* Invite Modal */}
      {inviteModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
              <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)' }}>Invite Tenant User</h3>
              <button onClick={() => { setInviteModal(false); setInviteResult(null); setError(''); setFieldErrors({}); }} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            {inviteResult ? (
              <div className="space-y-3">
                <div className="panel p-4" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--success-text)', marginBottom: 4 }}>User invited: {inviteResult.email}</div>
                  {inviteResult.temp_password && (
                    <div style={{ fontSize: 12, color: 'var(--text-2)' }}>Temp password: <code style={{ background: 'var(--surface-subtle)', padding: '1px 4px', borderRadius: 4, fontFamily: 'monospace' }}>{inviteResult.temp_password}</code><div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>Share securely. Not shown again.</div></div>
                  )}
                </div>
                <button onClick={() => { setInviteModal(false); setInviteResult(null); setFieldErrors({}); }} className="btn btn-primary w-full justify-center" style={{ display: 'flex' }}>Done</button>
              </div>
            ) : (
              <form onSubmit={e => { e.preventDefault(); handleInvite(); }} className="space-y-3">
                <div>
                  <label style={lbl}>Full Name *</label>
                  <input
                    type="text"
                    required
                    value={inviteForm.full_name}
                    onChange={e => { setInviteForm(f => ({ ...f, full_name: e.target.value })); setFieldErrors(p => ({ ...p, full_name: '' })); }}
                    placeholder="Jane Smith"
                    className="input"
                    style={{ borderColor: fieldErrors.full_name ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.full_name && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.full_name}</div>}
                </div>
                <div>
                  <label style={lbl}>Email Address *</label>
                  <input
                    type="email"
                    required
                    value={inviteForm.email}
                    onChange={e => { setInviteForm(f => ({ ...f, email: e.target.value })); setFieldErrors(p => ({ ...p, email: '' })); }}
                    placeholder="user@company.com"
                    className="input"
                    style={{ borderColor: fieldErrors.email ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.email && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.email}</div>}
                </div>
                <div>
                  <label style={lbl}>Role</label>
                  <select value={inviteForm.role} onChange={e => setInviteForm(f => ({ ...f, role: e.target.value }))} className="input">
                    <option value="admin">Admin</option>
                    <option value="pickup_executive">Pickup Executive</option>
                    <option value="customer">Customer</option>
                  </select>
                </div>
                {error && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <button type="button" onClick={() => { setInviteModal(false); setError(''); setFieldErrors({}); }} className="btn btn-secondary">Cancel</button>
                  <button type="submit" disabled={inviting} className="btn btn-primary">
                    {inviting && <Loader2 size={13} className="animate-spin" />}{inviting ? 'Inviting…' : 'Invite User'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {editUserTarget && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
              <div>
                <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)' }}>Edit Tenant User</h3>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{editUserTarget.email}</p>
              </div>
              <button onClick={() => setEditUserTarget(null)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-3">
              <div>
                <label style={lbl}>Full Name</label>
                <input
                  type="text"
                  value={editUserForm.full_name}
                  onChange={e => setEditUserForm(f => ({ ...f, full_name: e.target.value }))}
                  className="input"
                />
              </div>
              <div>
                <label style={lbl}>Phone</label>
                <input
                  type="text"
                  value={editUserForm.phone}
                  onChange={e => setEditUserForm(f => ({ ...f, phone: e.target.value }))}
                  className="input"
                />
              </div>
              <div>
                <label style={lbl}>Role</label>
                <select
                  value={editUserForm.role}
                  onChange={e => setEditUserForm(f => ({ ...f, role: e.target.value }))}
                  className="input"
                >
                  <option value="admin">Admin</option>
                  <option value="pickup_executive">Pickup Executive</option>
                  <option value="customer">Customer</option>
                </select>
              </div>
              <div>
                <label style={lbl}>Reset Password (leave empty to keep unchanged)</label>
                <input
                  type="password"
                  placeholder="Enter new password…"
                  value={editUserForm.password}
                  onChange={e => setEditUserForm(f => ({ ...f, password: e.target.value }))}
                  className="input"
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-2)', cursor: 'pointer', marginTop: 8 }}>
                <input
                  type="checkbox"
                  checked={editUserForm.is_active}
                  onChange={e => setEditUserForm(f => ({ ...f, is_active: e.target.checked }))}
                />
                User account active
              </label>
              {editUserError && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{editUserError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <button type="button" onClick={() => setEditUserTarget(null)} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={savingUser} className="btn btn-primary">
                  {savingUser && <Loader2 size={13} className="animate-spin" />}
                  {savingUser ? 'Saving…' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deactivateTarget}
        title="Deactivate User"
        description={`This will prevent ${deactivateTarget?.email} from logging in. The account is not deleted.`}
        confirmLabel="Deactivate"
        confirmVariant="danger"
        loading={deactivating}
        onConfirm={() => deactivateTarget && handleDeactivate(deactivateTarget)}
        onCancel={() => { setDeactivateTarget(null); setError(''); }}
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{users.length} user{users.length !== 1 ? 's' : ''} in this tenant</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={load} className="btn btn-ghost btn-sm"><RefreshCw size={12} />Refresh</button>
          <button onClick={() => { setInviteModal(true); setInviteResult(null); setError(''); }} className="btn btn-primary btn-sm">
            <Plus size={12} />Invite User
          </button>
        </div>
      </div>

      {notice && <div className="panel p-3" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
        <CheckCircle2 size={14} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
        <span style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600 }}>{notice}</span>
      </div>}
      {error && !inviteModal && !deactivateTarget && !editUserTarget && <ErrorState compact message={error} />}

      {loading ? <SkeletonTable rows={4} /> : users.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Users} title="No users in this tenant" action={<button onClick={() => setInviteModal(true)} className="btn btn-secondary btn-sm">Invite First User</button>} />
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {users.map(user => (
              <div key={user.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <User size={15} style={{ color: 'var(--text-3)' }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>{user.full_name || user.email}</span>
                    <span className={roleCls(user.role)}>{user.role}</span>
                    {!user.is_active && <span className="badge badge-neutral">Inactive</span>}
                    {user.is_verified && <span className="badge badge-success">Verified</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>{user.email}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-4)', marginTop: 1 }}>Added {new Date(user.created_at).toLocaleDateString()}</div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    onClick={() => handleOpenEditUser(user)}
                    className="btn btn-secondary btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    title="Edit user details or reset password"
                  >
                    <Settings size={12} />Edit
                  </button>
                  {user.is_active && user.role !== 'superadmin' && (
                    <button onClick={() => setDeactivateTarget(user)} className="btn btn-secondary btn-sm" style={{ color: 'var(--error-text)', borderColor: 'var(--error-border)', background: 'var(--error-bg)' }}>
                      <Trash2 size={12} />Deactivate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Activity Tab ──────────────────────────────────────────────────────────────
function ActivityTab({ tenantId }: { tenantId: number }) {
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true); setError('');
    superadminApi.listAuditLogs(tenantId).then(data => setLogs(data || [])).catch(e => setError(e.message || 'Failed to load activity')).finally(() => setLoading(false));
  }, [tenantId]);

  if (loading) return <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '40px 0', justifyContent: 'center' }}><Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-4)' }} /></div>;
  if (error) return <ErrorState compact message={error} />;

  return (
    <div>
      {logs.length === 0 ? (
        <div className="panel"><EmptyState icon={RefreshCw} title="No activity recorded for this tenant" /></div>
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th></tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>{new Date(log.created_at).toLocaleString()}</td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)' }}>{log.actor_email || 'System'}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{log.actor_role}</div>
                    </td>
                    <td><span style={{ fontFamily: 'monospace', fontSize: 12, background: 'var(--surface-subtle)', padding: '1px 6px', borderRadius: 4, color: 'var(--text-2)' }}>{log.action}</span></td>
                    <td style={{ color: 'var(--text-2)', fontSize: 14 }}>{log.entity_type}{log.entity_id ? ` #${log.entity_id}` : ''}</td>
                    <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>{auditCellText(log.reason, log.new_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function TenantControlCenterPage() {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tenantId = Number(params?.id);

  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const initialTab = (() => {
    const t = searchParams.get('tab');
    return VALID_TABS.includes(t as Tab) ? (t as Tab) : 'overview';
  })();
  const [tab, setTab] = useState<Tab>(initialTab);

  // Keep tab state in sync with the `tab` query param (e.g. browser back/forward).
  useEffect(() => {
    const t = searchParams.get('tab');
    const nextTab = VALID_TABS.includes(t as Tab) ? (t as Tab) : 'overview';
    setTab(prev => (prev === nextTab ? prev : nextTab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleTabChange = useCallback((next: Tab) => {
    setTab(next);
    const qs = new URLSearchParams(searchParams.toString());
    qs.set('tab', next);
    router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, router]);
  const [notice, setNotice] = useState('');
  const [statusConfirm, setStatusConfirm] = useState<string | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const [impersonateConfirm, setImpersonateConfirm] = useState(false);
  const [impersonating, setImpersonating] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingTenant, setDeletingTenant] = useState(false);

  const loadTenant = useCallback(() => {
    if (!tenantId) return;
    setLoading(true); setError('');
    superadminApi.getTenant(tenantId).then(setTenant).catch(e => setError(e.message || 'Failed to load tenant')).finally(() => setLoading(false));
  }, [tenantId]);

  useEffect(() => { loadTenant(); }, [loadTenant]);

  const handleStatusChange = async () => {
    if (!statusConfirm) return;
    setChangingStatus(true);
    try {
      await superadminApi.updateTenantStatus(tenantId, statusConfirm);
      setStatusConfirm(null);
      setNotice(`Status changed to "${statusConfirm}" successfully.`);
      setTimeout(() => setNotice(''), 4000);
      loadTenant();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Status update failed'); }
    finally { setChangingStatus(false); }
  };

  const handleImpersonate = async () => {
    setImpersonating(true);
    try {
      const res = await superadminApi.impersonateTenant(tenantId);
      markImpersonationStarted(tenant?.company_name || String(tenantId), res.tenant_id, res.audit_ref);
      const adminBase = process.env.NEXT_PUBLIC_ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_APP_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3001` : 'http://localhost:3001');
      window.location.href = `${adminBase}#imp=${res.exchange_code}`;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Impersonation failed');
      setImpersonateConfirm(false);
      setImpersonating(false);
    }
  };

  const handleDeleteTenant = async () => {
    if (!tenant) return;
    setDeletingTenant(true);
    setError('');
    try {
      await superadminApi.deleteTenant(tenantId);
      router.push('/tenants');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete tenant');
      setDeleteConfirm(false);
      setDeletingTenant(false);
    }
  };

  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const handleRevokeSessions = async () => {
    if (!tenant) return;
    setRevokingSessions(true);
    setError('');
    try {
      const res = await superadminApi.revokeTenantSessions(tenantId);
      setNotice(res.message || `Signed out ${res.users_affected ?? 0} user(s).`);
      setTimeout(() => setNotice(''), 5000);
      setRevokeConfirm(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to revoke tenant sessions');
    } finally {
      setRevokingSessions(false);
    }
  };

  if (loading && !tenant) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '50vh', gap: 12 }}>
        <Loader2 size={22} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading tenant…</span>
      </div>
    );
  }

  if (error && !tenant) {
    return (
      <div style={{ maxWidth: 500, margin: '40px auto' }}>
        <ErrorState message={error} onRetry={loadTenant} title="Failed to load tenant" />
      </div>
    );
  }

  if (!tenant) return null;

  const statusOptions = ['active', 'trial', 'suspended', 'expired'].filter(s => s !== tenant.status);

  return (
    <div className="space-y-5">
      {/* Impersonation Warning Modal */}
      {impersonateConfirm && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl space-y-4" style={{ borderColor: 'var(--warning-border)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <ShieldAlert size={20} style={{ color: 'var(--warning-text)' }} />
              </div>
              <div>
                <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)', marginBottom: 8 }}>Impersonation Warning</h3>
                <p style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 10 }}>
                  You are about to act <strong>on behalf of {tenant.company_name}</strong> in their tenant admin application.
                </p>
                <ul style={{ fontSize: 12, color: 'var(--text-3)', paddingLeft: 16, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <li>All actions you take are fully audited and attributed to your identity</li>
                  <li>An impersonation banner will remain visible at all times</li>
                  <li>Your super admin session is preserved — exit at any time</li>
                  <li>Do not disclose credentials or sensitive data while impersonating</li>
                </ul>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <button onClick={() => setImpersonateConfirm(false)} className="btn btn-secondary">Cancel</button>
              <button onClick={handleImpersonate} disabled={impersonating} className="btn btn-primary">
                <KeyRound size={13} />
                {impersonating && <Loader2 size={13} className="animate-spin" />}
                {impersonating ? 'Starting…' : 'Enter Tenant App'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!statusConfirm}
        title={`Change Status to "${statusConfirm}"`}
        description={
          statusConfirm === 'suspended'
            ? `This will immediately suspend ${tenant.company_name}'s access. Their team cannot log in until restored.`
            : statusConfirm === 'expired'
            ? `Marking as expired will lock ${tenant.company_name}'s access. This simulates a subscription expiry.`
            : `Change ${tenant.company_name}'s status to "${statusConfirm}".`
        }
        confirmLabel={`Set ${statusConfirm}`}
        confirmVariant={statusConfirm === 'suspended' || statusConfirm === 'expired' ? 'danger' : 'primary'}
        loading={changingStatus}
        onConfirm={handleStatusChange}
        onCancel={() => setStatusConfirm(null)}
      />

      <ConfirmModal
        open={deleteConfirm}
        title={`Delete Tenant "${tenant.company_name}"?`}
        description={`This will permanently delete ${tenant.company_name} (/${tenant.slug}), including all associated configurations, domains, and user accounts. This action cannot be undone.`}
        confirmLabel="Delete Tenant"
        confirmVariant="danger"
        loading={deletingTenant}
        onConfirm={handleDeleteTenant}
        onCancel={() => setDeleteConfirm(false)}
      />

      <ConfirmModal
        open={revokeConfirm}
        title={`Revoke All Sessions for "${tenant.company_name}"?`}
        description="This will immediately invalidate all active user sessions and refresh tokens for this tenant. All logged-in staff and customer users will be forced to log in again. Use this if security has been compromised or after an administrative action."
        confirmLabel="Revoke All Sessions"
        confirmVariant="danger"
        loading={revokingSessions}
        onConfirm={handleRevokeSessions}
        onCancel={() => setRevokeConfirm(false)}
      />

      {/* Back nav */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Link href="/tenants" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-3)', textDecoration: 'none' }}>
          <ArrowLeft size={13} />All Tenants
        </Link>
        <ChevronRight size={12} style={{ color: 'var(--text-4)' }} />
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)' }}>{tenant.company_name}</span>
      </div>

      <ProvisioningBanner tenant={tenant} onRefresh={loadTenant} />

      {notice && (
        <div className="panel p-4" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={15} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600 }}>{notice}</span>
        </div>
      )}
      {error && (
        <div className="panel p-4" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <XCircle size={15} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--error-text)', flex: 1 }}>{error}</span>
          <button onClick={() => setError('')} className="btn btn-ghost btn-sm p-1"><X size={12} /></button>
        </div>
      )}

      {/* Tenant Header */}
      <div className="panel p-5">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 800, color: 'var(--text-1)', flexShrink: 0 }}>
              {tenant.company_name.charAt(0)}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                <h1 className="text-xl md:text-2xl font-bold text-gray-900" style={{ color: 'var(--text-1)' }}>{tenant.company_name}</h1>
                <StatusBadge status={tenant.status} />
                <Link href="/kyc" title="Business verification" style={{ textDecoration: 'none' }}><KycStatusBadge status={tenant.kyc_status} /></Link>
                {tenant.is_expired && <span className="badge badge-error">LOCKED</span>}
              </div>
              <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-3)', marginBottom: 4 }}>/{tenant.slug} · ID #{tenant.id}</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {tenant.email && <span>{tenant.email}</span>}
                {tenant.phone && <span>{tenant.phone}</span>}
                {tenant.city && <span>{tenant.city}</span>}
                {tenant.plan_name && <span style={{ fontWeight: 600, color: 'var(--text-2)' }}>Plan: {tenant.plan_name}</span>}
                {tenant.subscription_ends_at && (
                  <span style={{ fontWeight: tenant.is_expired ? 700 : 500, color: tenant.is_expired ? 'var(--error-text)' : (tenant.days_until_expiration ?? 999) <= 30 ? 'var(--warning-text)' : 'var(--text-3)' }}>
                    {tenant.is_expired ? 'EXPIRED' : `Expires ${new Date(tenant.subscription_ends_at).toLocaleDateString()}`}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {statusOptions.map(s => (
              <button key={s} onClick={() => setStatusConfirm(s)} disabled={changingStatus} className={`btn btn-secondary btn-sm ${s === 'suspended' || s === 'expired' ? '' : ''}`} style={{ textTransform: 'capitalize', color: s === 'suspended' || s === 'expired' ? 'var(--error-text)' : undefined, borderColor: s === 'suspended' || s === 'expired' ? 'var(--error-border)' : undefined }}>
                Set {s}
              </button>
            ))}
            <a
              href={`${process.env.NEXT_PUBLIC_PORTAL_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3000` : 'http://localhost:3000')}?tenant=${tenant.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
              title="Open Customer Portal for this Tenant (Port 3000)"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Globe size={13} />Customer Portal
            </a>
            <button onClick={() => setImpersonateConfirm(true)} className="btn btn-primary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <KeyRound size={13} />Launch Tenant Admin
            </button>
            <button
              onClick={() => setRevokeConfirm(true)}
              className="btn btn-secondary btn-sm"
              style={{ color: 'var(--warning-text)', borderColor: 'var(--warning-border)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              title="Force terminate all active sessions & refresh tokens for this tenant"
            >
              <ShieldAlert size={13} />Revoke Sessions
            </button>
            <button
              onClick={() => setDeleteConfirm(true)}
              className="btn btn-secondary btn-sm"
              style={{ color: 'var(--error-text)', borderColor: 'var(--error-border)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Trash2 size={13} />Delete Tenant
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-scroll">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => handleTabChange(t.id)}
            style={{
              padding: '9px 16px',
              fontSize: 12.5,
              fontWeight: tab === t.id ? 700 : 500,
              whiteSpace: 'nowrap',
              color: tab === t.id ? 'var(--text-1)' : 'var(--text-3)',
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              borderBottomWidth: 2,
              borderBottomStyle: 'solid',
              borderBottomColor: tab === t.id ? 'var(--accent)' : 'transparent',
              cursor: 'pointer',
              transition: 'color 0.15s, border-color 0.15s',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div>
        {tab === 'overview' && <OverviewTab tenant={tenant} onRefresh={loadTenant} />}
        {tab === 'subscription' && <SubscriptionTab tenant={tenant} onRefresh={loadTenant} />}
        {tab === 'branding' && <BrandingTab tenantId={tenantId} />}
        {tab === 'domains' && <DomainsTab tenantId={tenantId} />}
        {tab === 'features' && <FeaturesTab tenantId={tenantId} />}
        {tab === 'users' && <UsersTab tenantId={tenantId} tenant={tenant} />}
        {tab === 'integrations' && <IntegrationsTab tenantId={tenantId} />}
        {tab === 'webhooks' && <WebhooksTab tenant={tenant} onRefresh={loadTenant} />}
        {tab === 'usage' && <UsageTab tenant={tenant} />}
        {tab === 'activity' && <ActivityTab tenantId={tenantId} />}
      </div>
    </div>
  );
}
