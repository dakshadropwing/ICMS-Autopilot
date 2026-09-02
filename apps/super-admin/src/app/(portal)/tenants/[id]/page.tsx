'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2, ArrowLeft, KeyRound, CheckCircle2,
  XCircle, ToggleLeft, ToggleRight, Settings, Send,
  Package, Users, ShieldAlert, Clock, Calendar, Check,
  Globe, Palette, Activity, AlertCircle, RefreshCw,
  Edit2, Save, Trash2, Plus, Eye, EyeOff, ChevronRight,
  User, Mail, Phone, MapPin, FileText, Shield, X,
} from 'lucide-react';
import { superadminApi, TenantInfo, PlatformAuditLog, TenantUserOut, SaaSPlan } from '@/lib/api';

type Tab = 'overview' | 'subscription' | 'branding' | 'domains' | 'features' | 'users' | 'integrations' | 'activity';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'subscription', label: 'Subscription' },
  { id: 'branding', label: 'Branding' },
  { id: 'domains', label: 'Domains' },
  { id: 'features', label: 'Features' },
  { id: 'users', label: 'Users' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'activity', label: 'Activity' },
];

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
    status === 'trial'  ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
    status === 'expired' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
    status === 'suspended' ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' :
    'bg-gray-800 text-gray-400 border-gray-700';
  return (
    <span className={`px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border ${cls}`}>
      {status}
    </span>
  );
}

function ConfirmDialog({
  title, message, danger, onConfirm, onCancel,
}: {
  title: string; message: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111620] border border-gray-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          {danger && <AlertCircle size={20} className="text-red-400 shrink-0 mt-0.5" />}
          <div>
            <h3 className="font-bold text-white">{title}</h3>
            <p className="text-xs text-gray-400 mt-1">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button onClick={onCancel} className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold">
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-black ${danger ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-amber-500 hover:bg-amber-400 text-[#090C10]'}`}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Overview Tab ─────────────────────────────────────────────────────────────
function OverviewTab({ tenant }: { tenant: TenantInfo }) {
  const rows = [
    { label: 'Company Name', value: tenant.company_name },
    { label: 'Legal Name', value: tenant.legal_name || '—' },
    { label: 'Email', value: tenant.email || '—' },
    { label: 'Phone', value: tenant.phone || '—' },
    { label: 'City', value: tenant.city || '—' },
    { label: 'State', value: tenant.state || '—' },
    { label: 'Country', value: tenant.country || '—' },
    { label: 'GST / Tax ID', value: tenant.gst_number || '—' },
    { label: 'Created At', value: new Date(tenant.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) },
    { label: 'Activation Date', value: tenant.activation_date ? new Date(tenant.activation_date).toLocaleDateString() : '—' },
    { label: 'Last Payment', value: tenant.last_payment_date ? new Date(tenant.last_payment_date).toLocaleDateString() : '—' },
  ];

  return (
    <div className="space-y-6">
      {/* Identity */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-4">Identity & Contact</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex items-start gap-2">
              <dt className="text-xs text-gray-500 w-28 shrink-0">{label}</dt>
              <dd className="text-xs text-white font-medium break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Usage */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Total Shipments', value: tenant.shipments_count ?? 0, color: 'text-amber-400' },
          { label: 'Team Users', value: tenant.users_count ?? 0, color: 'text-blue-400' },
          { label: 'Customers', value: tenant.customers_count ?? 0, color: 'text-emerald-400' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
            <div className="text-xs text-gray-400 mb-2">{label}</div>
            <div className={`text-2xl font-black ${color}`}>{value.toLocaleString('en-IN')}</div>
          </div>
        ))}
      </div>

      {/* Warnings */}
      {tenant.is_expired && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-xs font-black text-red-400">SUBSCRIPTION EXPIRED — ACCOUNT LOCKED</div>
            <div className="text-xs text-gray-400 mt-1">
              This tenant's access has been locked. The subscription ended on{' '}
              {tenant.subscription_ends_at ? new Date(tenant.subscription_ends_at).toLocaleDateString() : 'N/A'}.
              Renew subscription in the Subscription tab to restore access.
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

  // Extend modal
  const [extendModal, setExtendModal] = useState(false);
  const [extendMonths, setExtendMonths] = useState(1);
  const [extendReason, setExtendReason] = useState('');
  const [extending, setExtending] = useState(false);

  // Change plan modal
  const [planModal, setPlanModal] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [planReason, setPlanReason] = useState('');
  const [changingPlan, setChangingPlan] = useState(false);

  // Cancel confirm
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    superadminApi.listPlans().then(setPlans).catch(() => {});
  }, []);

  const showNotice = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 6000); };

  const handleSendReminder = async () => {
    setSending(true); setError('');
    try {
      const res = await superadminApi.sendAIReminder({ tenant_id: tenant.id, channel: 'all' });
      showNotice(`Renewal reminder dispatched to ${res.tenant_name} via all channels.`);
    } catch (e: any) { setError(e.message || 'Failed to send reminder'); }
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
    } catch (e: any) { setError(e.message || 'Extension failed'); }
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
    } catch (e: any) { setError(e.message || 'Plan change failed'); }
    finally { setChangingPlan(false); }
  };

  const handleCancel = async () => {
    setCancelling(true); setError('');
    try {
      const res = await superadminApi.cancelSubscription(tenant.id, { reason: cancelReason });
      setCancelConfirm(false);
      showNotice(res.message);
      onRefresh();
    } catch (e: any) { setError(e.message || 'Cancellation failed'); }
    finally { setCancelling(false); }
  };

  const daysLeft = tenant.days_until_expiration;
  const isExpired = tenant.is_expired;
  const endsAt = tenant.subscription_ends_at;

  return (
    <div className="space-y-6">
      {/* Extend Modal */}
      {extendModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="font-black text-white">Extend Subscription</h3>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Months to Add (1–24)</label>
              <input type="number" min={1} max={24} value={extendMonths}
                onChange={e => setExtendMonths(Number(e.target.value))}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400" />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Reason (optional)</label>
              <input type="text" value={extendReason} onChange={e => setExtendReason(e.target.value)}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400" />
            </div>
            {error && <div className="text-red-400 text-xs">{error}</div>}
            <div className="flex justify-end gap-3">
              <button onClick={() => setExtendModal(false)} className="px-4 py-2 bg-gray-800 text-gray-300 rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleExtend} disabled={extending} className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black disabled:opacity-50">
                {extending ? 'Extending...' : `Extend +${extendMonths}mo`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Plan Modal */}
      {planModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="font-black text-white">Change Subscription Plan</h3>
            <div className="text-xs text-gray-400">Current plan: <span className="text-white font-bold">{tenant.plan_name || '—'}</span></div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Select New Plan</label>
              <select value={selectedPlanId ?? ''} onChange={e => setSelectedPlanId(Number(e.target.value))}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400">
                <option value="">— Choose plan —</option>
                {plans.filter(p => p.is_active).map(p => (
                  <option key={p.id} value={p.id}>{p.name} (₹{p.price_monthly}/mo)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Reason</label>
              <input type="text" value={planReason} onChange={e => setPlanReason(e.target.value)}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400" />
            </div>
            {error && <div className="text-red-400 text-xs">{error}</div>}
            <div className="flex justify-end gap-3">
              <button onClick={() => setPlanModal(false)} className="px-4 py-2 bg-gray-800 text-gray-300 rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleChangePlan} disabled={changingPlan || !selectedPlanId} className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black disabled:opacity-50">
                {changingPlan ? 'Changing...' : 'Change Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirm Modal */}
      {cancelConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-red-500/30 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertCircle size={20} className="text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-black text-white">Cancel Subscription</h3>
                <p className="text-xs text-gray-400 mt-1">
                  This marks the subscription as cancelled. The tenant retains access until the expiry date ({endsAt ? new Date(endsAt).toLocaleDateString() : 'N/A'}).
                </p>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Cancellation Reason</label>
              <input type="text" value={cancelReason} onChange={e => setCancelReason(e.target.value)}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400" />
            </div>
            {error && <div className="text-red-400 text-xs">{error}</div>}
            <div className="flex justify-end gap-3">
              <button onClick={() => setCancelConfirm(false)} className="px-4 py-2 bg-gray-800 text-gray-300 rounded-xl text-xs font-bold">Keep Active</button>
              <button onClick={handleCancel} disabled={cancelling} className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black disabled:opacity-50">
                {cancelling ? 'Cancelling...' : 'Cancel Subscription'}
              </button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-3 text-emerald-300 text-xs font-bold">
          <CheckCircle2 size={16} className="shrink-0" />{notice}
        </div>
      )}
      {error && !extendModal && !planModal && !cancelConfirm && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-3 text-red-300 text-xs font-bold">
          <XCircle size={16} className="shrink-0" />{error}
        </div>
      )}

      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6 space-y-5">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-400">Subscription Details</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { label: 'Current Plan', value: tenant.plan_name || '—' },
            { label: 'Status', value: <StatusBadge status={tenant.status} /> },
            { label: 'Start Date', value: tenant.activation_date ? new Date(tenant.activation_date).toLocaleDateString() : '—' },
            { label: 'End / Renewal Date', value: endsAt ? new Date(endsAt).toLocaleDateString() : 'Continuous' },
            { label: 'Time Remaining', value: isExpired ? <span className="text-red-400 font-bold text-xs">EXPIRED</span> : daysLeft !== null && daysLeft !== undefined ? <span className={`font-bold text-xs ${daysLeft <= 7 ? 'text-red-400' : daysLeft <= 30 ? 'text-amber-400' : 'text-emerald-400'}`}>{daysLeft} days</span> : '—' },
            { label: 'Last Payment', value: tenant.last_payment_date ? new Date(tenant.last_payment_date).toLocaleDateString() : '—' },
          ].map(({ label, value }) => (
            <div key={label} className="bg-[#18202C] rounded-xl p-4 border border-gray-800">
              <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-1">{label}</div>
              <div className="text-sm font-bold text-white">{value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Actions */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6 space-y-4">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-400">Lifecycle Actions</h3>
        <div className="flex flex-wrap gap-3">
          <button onClick={() => { setError(''); setExtendModal(true); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 rounded-xl text-xs font-bold">
            <Calendar size={14} />Extend Subscription
          </button>
          <button onClick={() => { setError(''); setPlanModal(true); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-400 rounded-xl text-xs font-bold">
            <Package size={14} />Change Plan
          </button>
          <button onClick={handleSendReminder} disabled={sending}
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 rounded-xl text-xs font-bold disabled:opacity-50">
            <Send size={14} />{sending ? 'Sending...' : 'Send Renewal Reminder'}
          </button>
          <button onClick={() => { setError(''); setCancelConfirm(true); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 rounded-xl text-xs font-bold ml-auto">
            <XCircle size={14} />Cancel Subscription
          </button>
        </div>
      </div>

      {/* Usage */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-4">Usage</h3>
        <div className="space-y-3">
          {[
            { label: 'Shipments', used: tenant.shipments_count },
            { label: 'Team Users', used: tenant.users_count },
            { label: 'Customers', used: tenant.customers_count },
          ].map(({ label, used }) => (
            <div key={label} className="flex items-center justify-between py-2 border-b border-gray-800/60 last:border-0">
              <div className="text-xs font-bold text-white">{label}</div>
              <div className="text-sm font-black text-white">{(used ?? 0).toLocaleString('en-IN')}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Branding Tab ──────────────────────────────────────────────────────────────
function BrandingTab({ tenantId }: { tenantId: number }) {
  const [branding, setBranding] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ company_name: '', primary_color: '#f59e0b', logo_url: '', support_email: '', support_phone: '' });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLoading(true); setError('');
    superadminApi.getBranding(tenantId)
      .then((data) => {
        setBranding(data);
        setForm({
          company_name: data.company_name || '',
          primary_color: data.primary_color || '#f59e0b',
          logo_url: data.logo_url || '',
          support_email: data.support_email || '',
          support_phone: data.support_phone || '',
        });
      })
      .catch((e) => setError(e.message || 'Failed to load branding'))
      .finally(() => setLoading(false));
  }, [tenantId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setSaved(false); setError('');
    try {
      await superadminApi.updateBranding(tenantId, form);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: any) { setError(e.message || 'Save failed'); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="py-16 text-center text-gray-500 text-sm"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={20} />Loading branding...</div>;
  if (error && !branding) return <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>;

  return (
    <div className="space-y-6">
      {saved && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-3 text-emerald-300 text-xs font-bold">
          <CheckCircle2 size={16} />Branding configuration saved successfully.
        </div>
      )}
      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-wider text-gray-400">Brand Identity</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Display Name</label>
              <input
                type="text"
                value={form.company_name}
                onChange={e => setForm(p => ({ ...p, company_name: e.target.value }))}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Primary Brand Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.primary_color}
                  onChange={e => setForm(p => ({ ...p, primary_color: e.target.value }))}
                  className="w-10 h-9 rounded-lg border border-gray-700 bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={form.primary_color}
                  onChange={e => setForm(p => ({ ...p, primary_color: e.target.value }))}
                  className="flex-1 bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Logo URL</label>
              <input
                type="url"
                value={form.logo_url}
                onChange={e => setForm(p => ({ ...p, logo_url: e.target.value }))}
                placeholder="https://..."
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Support Email</label>
              <input
                type="email"
                value={form.support_email}
                onChange={e => setForm(p => ({ ...p, support_email: e.target.value }))}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Support Phone</label>
              <input
                type="text"
                value={form.support_phone}
                onChange={e => setForm(p => ({ ...p, support_phone: e.target.value }))}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        {form.logo_url && (
          <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
            <h3 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-3">Logo Preview</h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={form.logo_url} alt="Logo" className="h-12 object-contain rounded" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20 disabled:opacity-50 transition-all"
          >
            <Save size={14} />
            {saving ? 'Saving...' : 'Save Branding'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ── Domains Tab ───────────────────────────────────────────────────────────────
function DomainsTab({ tenantId }: { tenantId: number }) {
  const [domains, setDomains] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<{ id: number; domain: string } | null>(null);

  const load = () => {
    setLoading(true); setError('');
    superadminApi.getDomains(tenantId)
      .then(setDomains)
      .catch(e => setError(e.message || 'Failed to load domains'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [tenantId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    setAdding(true); setError('');
    try {
      await superadminApi.addDomain(tenantId, { domain: newDomain.trim() });
      setNewDomain('');
      load();
    } catch (e: any) { setError(e.message || 'Failed to add domain'); }
    finally { setAdding(false); }
  };

  const handleDelete = async () => {
    if (!confirm) return;
    try {
      await superadminApi.deleteDomain(tenantId, confirm.id);
      setConfirm(null);
      load();
    } catch (e: any) { setError(e.message || 'Failed to remove domain'); }
  };

  const statusColor = (s: string) =>
    s === 'verified' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
    s === 'pending'  ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
    'bg-red-500/10 text-red-400 border-red-500/20';

  return (
    <div className="space-y-6">
      {confirm && (
        <ConfirmDialog
          title="Remove Domain"
          message={`Remove "${confirm.domain}" from this tenant? This action cannot be undone.`}
          danger
          onConfirm={handleDelete}
          onCancel={() => setConfirm(null)}
        />
      )}

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>
      )}

      {/* Add Domain */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-4">Add Custom Domain</h3>
        <form onSubmit={handleAdd} className="flex items-center gap-3">
          <input
            type="text"
            value={newDomain}
            onChange={e => setNewDomain(e.target.value)}
            placeholder="e.g. logistics.example.com"
            className="flex-1 bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
          />
          <button
            type="submit"
            disabled={adding || !newDomain.trim()}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black disabled:opacity-50"
          >
            <Plus size={14} />
            {adding ? 'Adding...' : 'Add'}
          </button>
        </form>
      </div>

      {/* Domain List */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-gray-500 text-sm">
            <RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={18} />Loading domains...
          </div>
        ) : domains.length === 0 ? (
          <div className="py-12 text-center text-gray-500 text-sm">No custom domains configured.</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-[#141B26] border-b border-gray-800">
              <tr className="text-gray-400 text-[10px] uppercase tracking-wider">
                <th className="py-3 px-5 text-left">Domain</th>
                <th className="py-3 px-5 text-left">Status</th>
                <th className="py-3 px-5 text-left">Primary</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {domains.map((d: any) => (
                <tr key={d.id} className="hover:bg-gray-800/20 transition-colors">
                  <td className="py-3.5 px-5 font-mono text-white">{d.domain}</td>
                  <td className="py-3.5 px-5">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${statusColor(d.verification_status || 'pending')}`}>
                      {d.verification_status || 'Pending'}
                    </span>
                  </td>
                  <td className="py-3.5 px-5">
                    {d.is_primary ? <span className="px-2 py-0.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded text-[10px] font-bold">Primary</span> : <span className="text-gray-600">—</span>}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <button
                      onClick={() => setConfirm({ id: d.id, domain: d.domain })}
                      className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                      title="Remove domain"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Features Tab ──────────────────────────────────────────────────────────────
function FeaturesTab({ tenantId }: { tenantId: number }) {
  const [features, setFeatures] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [editingConfig, setEditingConfig] = useState<{ key: string; is_enabled: boolean; config: string } | null>(null);

  const load = () => {
    setLoading(true); setError('');
    superadminApi.listFeatures(tenantId)
      .then(setFeatures)
      .catch(e => setError(e.message || 'Failed to load features'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [tenantId]);

  const handleToggle = async (featureKey: string, currentEnabled: boolean, config: string) => {
    setSaving(featureKey);
    try {
      await superadminApi.updateFeature(tenantId, { feature_key: featureKey, is_enabled: !currentEnabled, config: config || '{}' });
      setFeatures(prev => prev.map(f => (f.feature_key === featureKey ? { ...f, is_enabled: !currentEnabled } : f)));
    } catch (e: any) { setError(e.message || 'Toggle failed'); }
    finally { setSaving(null); }
  };

  const handleSaveConfig = async () => {
    if (!editingConfig) return;
    setSaving('config');
    try {
      JSON.parse(editingConfig.config); // validate JSON
      await superadminApi.updateFeature(tenantId, { feature_key: editingConfig.key, is_enabled: editingConfig.is_enabled, config: editingConfig.config });
      setEditingConfig(null);
      load();
    } catch (e: any) { setError(e.message || 'Invalid JSON or save failed'); }
    finally { setSaving(null); }
  };

  if (loading) return <div className="py-16 text-center text-gray-500 text-sm"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={20} />Loading features...</div>;
  if (error) return <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>;

  const enabledCount = features.filter(f => f.is_enabled).length;

  return (
    <div className="space-y-4">
      {editingConfig && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Configure: <span className="text-amber-400">{editingConfig.key.replace(/_/g, ' ')}</span></h3>
              <button onClick={() => setEditingConfig(null)} className="text-gray-400 hover:text-white"><X size={18} /></button>
            </div>
            <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
              <input type="checkbox" checked={editingConfig.is_enabled} onChange={e => setEditingConfig(p => p ? ({ ...p, is_enabled: e.target.checked }) : null)} className="accent-amber-400" />
              Feature enabled for this tenant
            </label>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Config JSON</label>
              <textarea
                rows={5}
                value={editingConfig.config}
                onChange={e => setEditingConfig(p => p ? ({ ...p, config: e.target.value }) : null)}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            {error && <div className="text-xs text-red-400">{error}</div>}
            <div className="flex justify-end gap-3">
              <button onClick={() => setEditingConfig(null)} className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleSaveConfig} disabled={saving === 'config'} className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black disabled:opacity-50">
                {saving === 'config' ? 'Saving...' : 'Save Config'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="text-xs text-gray-400">{enabledCount} of {features.length} features enabled</div>
        <button onClick={load} className="text-xs text-gray-500 hover:text-white flex items-center gap-1"><RefreshCw size={12} />Refresh</button>
      </div>

      {features.length === 0 ? (
        <div className="py-12 text-center text-gray-500 text-sm bg-[#111620] border border-gray-800/80 rounded-2xl">No feature flags configured.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {features.map((feat: any) => {
            const key = feat.feature_key;
            const isEnabled = feat.is_enabled;
            const isSaving = saving === key;
            return (
              <div key={key} className={`bg-[#111620] border rounded-xl p-4 flex items-center justify-between transition-colors ${isEnabled ? 'border-gray-700' : 'border-gray-800/50 opacity-70'}`}>
                <div className="min-w-0 flex-1 mr-3">
                  <div className="text-xs font-bold text-white capitalize">{key.replace(/_/g, ' ')}</div>
                  <div className="text-[10px] font-mono text-gray-500 mt-0.5">{key}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setEditingConfig({ key, is_enabled: isEnabled, config: feat.config || '{}' })}
                    className="p-1.5 text-gray-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-colors"
                    title="Edit config"
                  >
                    <Settings size={13} />
                  </button>
                  <button
                    onClick={() => handleToggle(key, isEnabled, feat.config || '{}')}
                    disabled={isSaving}
                    className={`relative inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors duration-200 ${isEnabled ? 'bg-emerald-500' : 'bg-gray-700'} ${isSaving ? 'opacity-50' : ''}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${isEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Users Tab ─────────────────────────────────────────────────────────────────
function UsersTab({ tenantId, tenant }: { tenantId: number; tenant: TenantInfo }) {
  return (
    <div className="space-y-6">
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6">
        <div className="flex items-start gap-3 mb-4">
          <AlertCircle size={18} className="text-amber-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-bold text-white">Backend API Required</div>
            <p className="text-xs text-gray-400 mt-1">
              Tenant user management requires a dedicated backend endpoint. Currently the API reports {tenant.users_count} user(s) for this tenant.
            </p>
          </div>
        </div>
        <div className="bg-[#18202C] rounded-xl p-4 border border-gray-800 space-y-2 text-[10px] font-mono text-gray-500">
          <div className="text-gray-300 font-bold mb-2">REQUIRED BACKEND API CONTRACT:</div>
          <div>GET  /api/superadmin/tenants/:id/users — list users, paginated, with role/status/last_login</div>
          <div>POST /api/superadmin/tenants/:id/users/invite — invite new user (email, role)</div>
          <div>PATCH /api/superadmin/tenants/:id/users/:userId/status — activate/deactivate</div>
          <div>PATCH /api/superadmin/tenants/:id/users/:userId/role — change role</div>
          <div>Response: {'{ id, email, full_name, role, is_active, created_at, last_login_at }'}</div>
        </div>
      </div>
      <div className="text-center py-8 text-gray-600 text-sm">
        <Users size={32} className="mx-auto mb-3 text-gray-700" />
        User management will appear here once the backend API is available.
      </div>
    </div>
  );
}

// ── Integrations Tab ──────────────────────────────────────────────────────────
function IntegrationsTab({ tenantId }: { tenantId: number }) {
  return (
    <div className="space-y-6">
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6">
        <div className="flex items-start gap-3 mb-4">
          <AlertCircle size={18} className="text-amber-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-bold text-white">Tenant Integration Visibility</div>
            <p className="text-xs text-gray-400 mt-1">
              Per-tenant integration status and configuration overrides require backend API support.
              Platform-level integrations are managed in <Link href="/integrations" className="text-amber-400 hover:underline">Global Integrations</Link>.
            </p>
          </div>
        </div>
        <div className="bg-[#18202C] rounded-xl p-4 border border-gray-800 space-y-2 text-[10px] font-mono text-gray-500">
          <div className="text-gray-300 font-bold mb-2">REQUIRED BACKEND API CONTRACT:</div>
          <div>GET  /api/superadmin/tenants/:id/integrations — list tenant-level integration overrides</div>
          <div>PATCH /api/superadmin/tenants/:id/integrations/:code — update tenant-specific credentials</div>
          <div>POST /api/superadmin/tenants/:id/integrations/:code/test — test tenant integration</div>
          <div>Note: Secrets must NEVER be returned to the frontend — use masked representations only</div>
        </div>
      </div>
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
    superadminApi.listAuditLogs(tenantId)
      .then(data => setLogs(data || []))
      .catch(e => setError(e.message || 'Failed to load activity'))
      .finally(() => setLoading(false));
  }, [tenantId]);

  if (loading) return <div className="py-16 text-center text-gray-500 text-sm"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={20} />Loading activity...</div>;
  if (error) return <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>;

  return (
    <div className="space-y-4">
      {logs.length === 0 ? (
        <div className="py-12 text-center text-gray-500 text-sm bg-[#111620] border border-gray-800/80 rounded-2xl">No activity recorded for this tenant.</div>
      ) : (
        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-[#141B26] border-b border-gray-800">
              <tr className="text-gray-400 text-[10px] uppercase tracking-wider">
                <th className="py-3 px-5 text-left">When</th>
                <th className="py-3 px-5 text-left">Actor</th>
                <th className="py-3 px-5 text-left">Action</th>
                <th className="py-3 px-5 text-left">Entity</th>
                <th className="py-3 px-5 text-left">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {logs.map(log => (
                <tr key={log.id} className="hover:bg-gray-800/20 transition-colors">
                  <td className="py-3 px-5 text-gray-400 whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                  <td className="py-3 px-5">
                    <div className="font-bold text-white">{log.actor_email || 'System'}</div>
                    <div className="text-[9px] text-amber-400 uppercase">{log.actor_role}</div>
                  </td>
                  <td className="py-3 px-5">
                    <span className="px-2 py-0.5 bg-gray-800 text-amber-300 rounded font-mono text-[10px]">{log.action}</span>
                  </td>
                  <td className="py-3 px-5 text-gray-300">{log.entity_type}{log.entity_id ? ` #${log.entity_id}` : ''}</td>
                  <td className="py-3 px-5 text-gray-500 max-w-xs truncate">{log.reason || log.new_value || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function TenantControlCenterPage() {
  const params = useParams();
  const router = useRouter();
  const tenantId = Number(params?.id);

  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [notice, setNotice] = useState('');

  // Status change
  const [statusConfirm, setStatusConfirm] = useState<string | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);

  // Impersonation
  const [impersonateConfirm, setImpersonateConfirm] = useState(false);
  const [impersonating, setImpersonating] = useState(false);

  const loadTenant = useCallback(() => {
    if (!tenantId) return;
    setLoading(true); setError('');
    superadminApi.getTenant(tenantId)
      .then(setTenant)
      .catch(e => setError(e.message || 'Failed to load tenant'))
      .finally(() => setLoading(false));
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
    } catch (e: any) { setError(e.message || 'Status update failed'); }
    finally { setChangingStatus(false); }
  };

  const handleImpersonate = async () => {
    setImpersonating(true);
    try {
      const res = await superadminApi.impersonateTenant(tenantId);
      localStorage.setItem('icms_impersonating_tenant', tenant?.company_name || String(tenantId));
      // Exchange code flow: one-time code in URL, admin layout redeems it — JWT never in URL
      window.location.href = `${process.env.NEXT_PUBLIC_ADMIN_URL || '/admin'}?imp=${res.exchange_code}`;
    } catch (e: any) {
      setError(e.message || 'Impersonation failed');
      setImpersonateConfirm(false);
      setImpersonating(false);
    }
  };

  if (loading && !tenant) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <RefreshCw className="animate-spin text-amber-400" size={24} />
        <span className="ml-3 text-sm text-gray-400">Loading tenant...</span>
      </div>
    );
  }

  if (error && !tenant) {
    return (
      <div className="max-w-xl mx-auto mt-12 p-6 bg-red-500/10 border border-red-500/30 rounded-2xl">
        <div className="text-red-400 font-bold mb-2">Failed to load tenant</div>
        <div className="text-xs text-red-300">{error}</div>
        <button onClick={loadTenant} className="mt-4 px-4 py-2 bg-gray-800 text-white rounded-xl text-xs font-bold">Retry</button>
      </div>
    );
  }

  if (!tenant) return null;

  const statusOptions = ['active', 'trial', 'suspended', 'expired'].filter(s => s !== tenant.status);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Impersonation Warning Modal */}
      {impersonateConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-amber-500/40 rounded-2xl p-7 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-amber-500/10 rounded-xl text-amber-400 shrink-0"><ShieldAlert size={22} /></div>
              <div>
                <h3 className="font-black text-white text-base">Impersonation Warning</h3>
                <p className="text-xs text-gray-400 mt-2">
                  You are about to act <strong className="text-white">on behalf of {tenant.company_name}</strong> in their tenant admin application.
                </p>
                <ul className="text-xs text-gray-400 mt-3 space-y-1.5 list-disc list-inside">
                  <li>All actions you take are fully audited and attributed to your identity</li>
                  <li>An impersonation banner will remain visible at all times</li>
                  <li>Your super admin session is preserved — exit at any time</li>
                  <li>Do not disclose credentials or sensitive data while impersonating</li>
                </ul>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-gray-800">
              <button onClick={() => setImpersonateConfirm(false)} className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={handleImpersonate}
                disabled={impersonating}
                className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20 disabled:opacity-50"
              >
                <KeyRound size={14} />
                {impersonating ? 'Starting...' : 'Enter Tenant App'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status change confirmation */}
      {statusConfirm && (
        <ConfirmDialog
          title={`Change Status to "${statusConfirm}"`}
          message={
            statusConfirm === 'suspended'
              ? `This will immediately suspend ${tenant.company_name}'s access to the platform. Their team will not be able to log in until the status is restored.`
              : statusConfirm === 'expired'
              ? `Marking as expired will lock ${tenant.company_name}'s access. This simulates a subscription expiry.`
              : `Change ${tenant.company_name}'s status to "${statusConfirm}".`
          }
          danger={statusConfirm === 'suspended' || statusConfirm === 'expired'}
          onConfirm={handleStatusChange}
          onCancel={() => setStatusConfirm(null)}
        />
      )}

      {/* Back nav */}
      <div className="flex items-center gap-3">
        <Link href="/tenants" className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors font-medium">
          <ArrowLeft size={14} />
          All Tenants
        </Link>
        <ChevronRight size={12} className="text-gray-700" />
        <span className="text-xs text-white font-bold">{tenant.company_name}</span>
      </div>

      {/* Notices */}
      {notice && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-3 text-emerald-300 text-xs font-bold">
          <CheckCircle2 size={16} className="shrink-0" />{notice}
        </div>
      )}
      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-3 text-red-300 text-xs font-bold">
          <XCircle size={16} className="shrink-0" />{error}
          <button onClick={() => setError('')} className="ml-auto"><X size={14} /></button>
        </div>
      )}

      {/* Tenant Header */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 text-2xl font-black shrink-0">
              {tenant.company_name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-xl font-black text-white">{tenant.company_name}</h1>
                <StatusBadge status={tenant.status} />
                {tenant.is_expired && (
                  <span className="px-2 py-0.5 bg-red-500/20 text-red-300 rounded text-[9px] font-black uppercase border border-red-500/30">LOCKED</span>
                )}
              </div>
              <div className="text-xs font-mono text-amber-400 mt-1">/{tenant.slug} · ID #{tenant.id}</div>
              <div className="text-xs text-gray-400 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                {tenant.email && <span>{tenant.email}</span>}
                {tenant.phone && <span>{tenant.phone}</span>}
                {tenant.city && <span>{tenant.city}</span>}
                {tenant.plan_name && <span className="text-white font-semibold">Plan: {tenant.plan_name}</span>}
                {tenant.subscription_ends_at && (
                  <span className={tenant.is_expired ? 'text-red-400 font-bold' : tenant.days_until_expiration !== null && (tenant.days_until_expiration ?? 999) <= 30 ? 'text-amber-400 font-semibold' : 'text-gray-400'}>
                    {tenant.is_expired ? 'EXPIRED' : `Expires ${new Date(tenant.subscription_ends_at).toLocaleDateString()}`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Status change */}
            {statusOptions.map(s => (
              <button
                key={s}
                onClick={() => setStatusConfirm(s)}
                disabled={changingStatus}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize border transition-all disabled:opacity-50 ${
                  s === 'suspended' || s === 'expired'
                    ? 'border-red-800 text-red-400 hover:bg-red-500/10'
                    : 'border-gray-700 text-gray-400 hover:text-white hover:bg-gray-800'
                }`}
              >
                Set {s}
              </button>
            ))}
            <button
              onClick={() => setImpersonateConfirm(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20 transition-all"
            >
              <KeyRound size={13} />
              Impersonate
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-gray-800 pb-0">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-xs font-bold whitespace-nowrap border-b-2 transition-all -mb-px ${
              tab === t.id
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-gray-500 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div>
        {tab === 'overview' && <OverviewTab tenant={tenant} />}
        {tab === 'subscription' && <SubscriptionTab tenant={tenant} onRefresh={loadTenant} />}
        {tab === 'branding' && <BrandingTab tenantId={tenantId} />}
        {tab === 'domains' && <DomainsTab tenantId={tenantId} />}
        {tab === 'features' && <FeaturesTab tenantId={tenantId} />}
        {tab === 'users' && <UsersTab tenantId={tenantId} tenant={tenant} />}
        {tab === 'integrations' && <IntegrationsTab tenantId={tenantId} />}
        {tab === 'activity' && <ActivityTab tenantId={tenantId} />}
      </div>
    </div>
  );
}
