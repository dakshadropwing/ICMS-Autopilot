'use client';

import React, { useEffect, useState } from 'react';
import { Layers, Plus, Edit2, Check, X, Loader2, Trash2 } from 'lucide-react';
import { superadminApi, SaaSPlan } from '@/lib/api';
import { PageHeader, EmptyState, SkeletonCard, ConfirmModal } from '@/components/ui';

/** Minimums every plan must meet (the server enforces the same). */
const MIN_PRICE = 1;
const MIN_USERS = 1;
const MIN_SHIPMENTS = 1;
const MIN_CUSTOMERS = 1;

/** The features a plan can include, grouped so they are easy to scan and tick. */
const FEATURE_GROUPS: { title: string; items: { key: string; label: string; hint: string }[] }[] = [
  {
    title: 'Operations',
    items: [
      { key: 'shipment_booking', label: 'Shipment booking', hint: 'Create and manage bookings' },
      { key: 'tracking', label: 'Live tracking', hint: 'Tracking and status updates' },
      { key: 'multi_carrier', label: 'Multi-carrier rates', hint: 'Compare and book across carriers' },
      { key: 'customer_portal', label: 'Customer portal', hint: 'Self-service portal for shippers' },
    ],
  },
  {
    title: 'Sales & finance',
    items: [
      { key: 'crm', label: 'CRM', hint: 'Leads, pipeline and quotations' },
      { key: 'invoicing', label: 'Invoicing', hint: 'Proforma and tax invoices' },
      { key: 'basic_reports', label: 'Reports & analytics', hint: 'Operational and financial reports' },
    ],
  },
  {
    title: 'Messaging',
    items: [
      { key: 'whatsapp_alerts', label: 'WhatsApp alerts', hint: 'Shipment updates over WhatsApp' },
    ],
  },
  {
    title: 'Branding & integration',
    items: [
      { key: 'white_label', label: 'White label', hint: 'Tenant branding on all screens' },
      { key: 'custom_domain', label: 'Custom domain', hint: 'Serve the app on the tenant\u2019s own domain' },
      { key: 'api_access', label: 'API access', hint: 'API keys and webhooks' },
      { key: 'sso', label: 'Single sign-on', hint: 'SSO for the tenant\u2019s staff' },
    ],
  },
  {
    title: 'Support',
    items: [
      { key: 'priority_support', label: 'Priority support', hint: 'Faster response from the platform team' },
    ],
  },
];
const KNOWN_FEATURES = new Map(FEATURE_GROUPS.flatMap(g => g.items.map(i => [i.key, i] as const)));

const prettyKey = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const featureLabel = (key: string) => KNOWN_FEATURES.get(key)?.label ?? prettyKey(key);

/** Plans store features either as {"key": true} or (older ones) as a list of keys. */
function featuresToMap(features?: string | null): Record<string, boolean> {
  if (!features) return {};
  try {
    const parsed = JSON.parse(features);
    if (Array.isArray(parsed)) {
      return Object.fromEntries(parsed.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).map(f => [f, true]));
    }
    if (parsed && typeof parsed === 'object') {
      return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, !!v]));
    }
  } catch { /* fall through */ }
  return {};
}

function parsePlanFeatures(features?: string | null): string[] | null {
  const enabled = Object.entries(featuresToMap(features)).filter(([, on]) => on).map(([k]) => featureLabel(k));
  return enabled.length > 0 ? enabled : null;
}

type PlanForm = {
  name: string; code: string; price_monthly: string; price_annual: string;
  max_users: string; max_shipments_per_month: string; max_customers: string;
  features: Record<string, boolean>; is_active: boolean;
};

const blankForm = (): PlanForm => ({
  name: '', code: '', price_monthly: '1999', price_annual: '19999',
  max_users: '5', max_shipments_per_month: '250', max_customers: '500',
  features: { crm: true, operations: true, tracking: true }, is_active: true,
});

export default function PlansPage() {
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPlan, setEditingPlan] = useState<SaaSPlan | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<PlanForm>(blankForm);

  const loadPlans = () => {
    setLoading(true);
    superadminApi.listPlans().then(setPlans).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { loadPlans(); }, []);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [planToDelete, setPlanToDelete] = useState<SaaSPlan | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [togglingPlanId, setTogglingPlanId] = useState<number | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 6000);
  };

  const handleToggleActive = async (plan: SaaSPlan) => {
    setTogglingPlanId(plan.id);
    try {
      const updated = await superadminApi.updatePlan(plan.id, { is_active: !plan.is_active });
      setPlans(prev => prev.map(p => (p.id === plan.id ? updated : p)));
      showNotice(`Plan "${plan.name}" is now ${updated.is_active ? 'active' : 'inactive'}.`);
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Failed to update plan status');
    } finally {
      setTogglingPlanId(null);
    }
  };

  const handleDeletePlan = async (plan: SaaSPlan) => {
    setDeletingPlan(true);
    setDeleteError(null);
    try {
      await superadminApi.deletePlan(plan.id);
      setPlans(prev => prev.filter(p => p.id !== plan.id));
      setPlanToDelete(null);
      showNotice(`Plan "${plan.name}" deleted successfully.`);
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete plan');
    } finally {
      setDeletingPlan(false);
    }
  };

  const handleEditPlan = (p: SaaSPlan) => {
    setEditingPlan(p);
    setShowCreateModal(false);
    setFieldErrors({});
    setFormError(null);
    setForm({
      name: p.name, code: p.code,
      price_monthly: String(p.price_monthly), price_annual: String(p.price_annual),
      max_users: String(p.max_users), max_shipments_per_month: String(p.max_shipments_per_month), max_customers: String(p.max_customers),
      features: featuresToMap(p.features), is_active: p.is_active,
    });
  };

  const validatePlanForm = () => {
    const errs: Record<string, string> = {};
    const name = form.name.trim();
    if (!name) errs.name = 'Plan name is required';
    else if (name.length < 2) errs.name = 'Plan name must be at least 2 characters';

    const code = form.code.trim();
    if (!code) errs.code = 'Plan code is required';
    else if (!/^[a-z0-9][a-z0-9_-]{1,29}$/.test(code)) errs.code = 'Plan code must be 2–30 characters: lowercase letters, digits, hyphens or underscores';

    const monthly = Number(form.price_monthly);
    const annual = Number(form.price_annual);
    if (form.price_monthly.trim() === '' || Number.isNaN(monthly) || monthly < MIN_PRICE) errs.price_monthly = `Monthly price must be at least ₹${MIN_PRICE}`;
    if (form.price_annual.trim() === '' || Number.isNaN(annual) || annual < MIN_PRICE) errs.price_annual = `Annual price must be at least ₹${MIN_PRICE}`;
    else if (!errs.price_monthly && annual < monthly) errs.price_annual = 'Annual price cannot be lower than one month\u2019s price';

    const whole = (v: string, min: number, label: string, key: string) => {
      const n = Number(v);
      if (v.trim() === '' || !Number.isInteger(n) || n < min) errs[key] = `${label} must be a whole number, at least ${min}`;
    };
    whole(form.max_users, MIN_USERS, 'Max users', 'max_users');
    whole(form.max_shipments_per_month, MIN_SHIPMENTS, 'Shipments per month', 'max_shipments_per_month');
    whole(form.max_customers, MIN_CUSTOMERS, 'Max customers', 'max_customers');

    return errs;
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validatePlanForm();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setFormError(null);
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim(),
        price_monthly: Number(form.price_monthly),
        price_annual: Number(form.price_annual),
        max_users: Number(form.max_users),
        max_shipments_per_month: Number(form.max_shipments_per_month),
        max_customers: Number(form.max_customers),
        // Only the ticked features are stored, as {"key": true}.
        features: JSON.stringify(Object.fromEntries(Object.entries(form.features).filter(([, on]) => on))),
        is_active: form.is_active,
      };
      if (editingPlan) {
        await superadminApi.updatePlan(editingPlan.id, payload);
      } else {
        await superadminApi.createPlan(payload);
      }
      setEditingPlan(null);
      setShowCreateModal(false);
      loadPlans();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally { setSubmitting(false); }
  };

  const inp = 'input';
  const lbl = 'block text-xs font-semibold uppercase tracking-wider text-[var(--text-3)] mb-1.5';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Plans & Pricing"
        subtitle="Configure subscription tiers, shipment quotas, user seats, and feature entitlements"
        actions={
          <button
            onClick={() => {
              setEditingPlan(null);
              setFieldErrors({});
              setFormError(null);
              setForm(blankForm());
              setShowCreateModal(true);
            }}
            className="btn btn-primary"
          >
            <Plus size={14} />Create Plan
          </button>
        }
      />

      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg border text-sm font-medium"
          style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}>
          {notice}
        </div>
      )}

      {loading ? (
        <div className="rg-pricing">
          {[1, 2, 3].map(i => <SkeletonCard key={i} />)}
        </div>
      ) : plans.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Layers} title="No plans configured" description="Create the first SaaS plan to get started." />
        </div>
      ) : (
        <div className="rg-pricing">
          {plans.map(p => {
            const parsedFeatureList = parsePlanFeatures(p.features);
            const featureBullets = parsedFeatureList ?? [
              `Up to ${p.max_users} team seats`,
              `${p.max_shipments_per_month} shipments / month`,
              `${p.max_customers} customer records`,
              'Live Tracking & Operations',
            ];
            const isEnterprise = p.code.includes('enterprise') || p.name.toLowerCase().includes('enterprise');
            const isPro = p.code.includes('pro') || p.name.toLowerCase().includes('pro');

            return (
            <div
              key={p.id}
              className="panel p-5"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                borderColor: isEnterprise ? 'var(--info-border)' : isPro ? 'var(--accent-border)' : undefined,
                position: 'relative',
              }}
            >
              {isPro && (
                <div style={{
                  position: 'absolute', top: -10, right: 16,
                  background: 'var(--accent)', color: '#fff', fontSize: 12, fontWeight: 700,
                  padding: '2px 10px', borderRadius: 10, textTransform: 'uppercase', letterSpacing: '0.06em',
                }}>
                  Popular Tier
                </div>
              )}
              {isEnterprise && (
                <div style={{
                  position: 'absolute', top: -10, right: 16,
                  background: 'var(--info-text)', color: '#fff', fontSize: 12, fontWeight: 700,
                  padding: '2px 10px', borderRadius: 10, textTransform: 'uppercase', letterSpacing: '0.06em',
                }}>
                  Enterprise Fleet
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Layers size={18} style={{ color: isEnterprise ? 'var(--info-text)' : isPro ? 'var(--accent)' : 'var(--text-3)' }} />
                  </div>
                  <button
                    onClick={() => handleToggleActive(p)}
                    disabled={togglingPlanId === p.id}
                    title={p.is_active ? 'Click to deactivate — hides this plan from new signups' : 'Click to activate — makes this plan selectable again'}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 5,
                      fontSize: 12, fontWeight: 600, letterSpacing: 0.2,
                      padding: '3px 8px', borderRadius: 99, border: '1px solid',
                      cursor: togglingPlanId === p.id ? 'default' : 'pointer',
                      opacity: togglingPlanId === p.id ? 0.6 : 1,
                      background: p.is_active ? 'var(--success-bg)' : 'var(--surface-subtle)',
                      borderColor: p.is_active ? 'var(--success-border)' : 'var(--border)',
                      color: p.is_active ? 'var(--success-text)' : 'var(--text-3)',
                    }}
                  >
                    {togglingPlanId === p.id ? <Loader2 size={10} className="animate-spin" /> : (
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
                    )}
                    {p.is_active ? 'Active' : 'Inactive'}
                  </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button onClick={() => handleEditPlan(p)} className="btn btn-ghost btn-sm p-1.5" title="Edit plan"><Edit2 size={13} /></button>
                  <button
                    onClick={() => { setPlanToDelete(p); setDeleteError(null); }}
                    className="btn btn-ghost btn-sm p-1.5"
                    style={{ color: 'var(--error-text)' }}
                    title="Delete plan"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>{p.name}</h3>
                <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-3)', marginTop: 2 }}>{p.code}</div>
              </div>
              <div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-1)' }}>
                  ₹{p.price_monthly.toLocaleString('en-IN')}
                  <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-3)' }}> / month</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>₹{p.price_annual.toLocaleString('en-IN')} billed annually</div>
              </div>
              <div className="space-y-2" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                {featureBullets.map(feat => (
                  <div key={feat} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-2)' }}>
                    <Check size={12} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
                    {feat}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                <button onClick={() => handleEditPlan(p)} className="btn btn-secondary flex-1 justify-center">
                  Edit Plan
                </button>
                <button
                  onClick={() => { setPlanToDelete(p); setDeleteError(null); }}
                  className="btn btn-ghost p-2"
                  style={{ color: 'var(--error-text)', border: '1px solid var(--border)' }}
                  title="Delete Plan"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Edit / Create Modal */}
      {(editingPlan || showCreateModal) && (
        <div className="modal-overlay">
          <div className="modal-panel p-6 max-w-xl shadow-xl">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 20 }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>
                {editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Create New Plan'}
              </h2>
              <button onClick={() => { setEditingPlan(null); setShowCreateModal(false); setFieldErrors({}); setFormError(null); }} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>

            {formError && (
              <div style={{ fontSize: 12, color: 'var(--error-text)', background: 'var(--error-bg)', border: '1px solid var(--error-border)', borderRadius: 6, padding: '8px 12px', marginBottom: 14 }}>
                {formError}
              </div>
            )}

            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }} htmlFor="plan-name">Plan Name *</label>
                  <input
                    id="plan-name" className={inp} type="text" required minLength={2} maxLength={60}
                    value={form.name}
                    onChange={e => { setForm(p => ({ ...p, name: e.target.value })); setFieldErrors(p => ({ ...p, name: '' })); }}
                    style={{ borderColor: fieldErrors.name ? 'var(--error-text)' : undefined }}
                  />
                  {fieldErrors.name && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.name}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }} htmlFor="plan-code">Plan Code *</label>
                  <input
                    id="plan-code" className={inp} type="text" required disabled={!!editingPlan} maxLength={30}
                    value={form.code}
                    onChange={e => { setForm(p => ({ ...p, code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })); setFieldErrors(p => ({ ...p, code: '' })); }}
                    style={{ fontFamily: 'monospace', opacity: editingPlan ? 0.6 : 1, borderColor: fieldErrors.code ? 'var(--error-text)' : undefined }}
                  />
                  {fieldErrors.code
                    ? <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.code}</div>
                    : <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{editingPlan ? 'Cannot be changed' : '2–30 characters; letters, digits, - and _'}</div>}
                </div>

                {([
                  { key: 'price_monthly', label: 'Price Monthly (₹) *', min: MIN_PRICE, step: '0.01', hint: `Min ₹${MIN_PRICE}` },
                  { key: 'price_annual', label: 'Price Annual (₹) *', min: MIN_PRICE, step: '0.01', hint: `Min ₹${MIN_PRICE}, not below the monthly price` },
                  { key: 'max_users', label: 'Max Users *', min: MIN_USERS, step: '1', hint: `Min ${MIN_USERS} seat` },
                  { key: 'max_shipments_per_month', label: 'Shipments / Month *', min: MIN_SHIPMENTS, step: '1', hint: `Min ${MIN_SHIPMENTS}` },
                  { key: 'max_customers', label: 'Max Customers *', min: MIN_CUSTOMERS, step: '1', hint: `Min ${MIN_CUSTOMERS}` },
                ] as const).map(f => (
                  <div key={f.key}>
                    <label className={lbl} style={{ color: 'var(--text-2)' }} htmlFor={`plan-${f.key}`}>{f.label}</label>
                    <input
                      id={`plan-${f.key}`} className={inp} type="number" required inputMode="decimal"
                      min={f.min} step={f.step}
                      value={form[f.key]}
                      onChange={e => { const v = e.target.value; setForm(p => ({ ...p, [f.key]: v })); setFieldErrors(p => ({ ...p, [f.key]: '' })); }}
                      style={{ borderColor: fieldErrors[f.key] ? 'var(--error-text)' : undefined }}
                    />
                    {fieldErrors[f.key]
                      ? <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors[f.key]}</div>
                      : <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{f.hint}</div>}
                  </div>
                ))}
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className={lbl} style={{ color: 'var(--text-2)', marginBottom: 0 }}>
                    Included Features <span style={{ textTransform: 'none', fontWeight: 500, color: 'var(--text-3)' }}>
                      ({Object.values(form.features).filter(Boolean).length} selected)
                    </span>
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(p => ({ ...p, features: { ...p.features, ...Object.fromEntries([...KNOWN_FEATURES.keys()].map(k => [k, true])) } }))}>Select all</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(p => ({ ...p, features: Object.fromEntries(Object.entries(p.features).filter(([k]) => !KNOWN_FEATURES.has(k)).map(([k, v]) => [k, v])) }))}>Clear</button>
                  </div>
                </div>
                <div style={{ border: '1px solid var(--border-strong)', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 260, overflowY: 'auto', background: 'var(--surface)' }}>
                  {FEATURE_GROUPS.map(group => (
                    <fieldset key={group.title} style={{ border: 'none', margin: 0, padding: 0 }}>
                      <legend style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{group.title}</legend>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 6 }}>
                        {group.items.map(item => {
                          const on = !!form.features[item.key];
                          return (
                            <label key={item.key} style={{
                              display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', padding: '8px 10px', borderRadius: 8,
                              border: `1px solid ${on ? 'var(--accent-border)' : 'var(--border)'}`, background: on ? 'var(--accent-light)' : 'transparent',
                            }}>
                              <input type="checkbox" checked={on} onChange={e => setForm(p => ({ ...p, features: { ...p.features, [item.key]: e.target.checked } }))} style={{ width: 15, height: 15, marginTop: 2 }} />
                              <span style={{ minWidth: 0 }}>
                                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{item.label}</span>
                                <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)' }}>{item.hint}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}
                  {/* Features already on the plan that this list does not know about are kept, not dropped. */}
                  {Object.keys(form.features).some(k => !KNOWN_FEATURES.has(k)) && (
                    <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
                      <legend style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Other</legend>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 6 }}>
                        {Object.keys(form.features).filter(k => !KNOWN_FEATURES.has(k)).map(k => (
                          <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}>
                            <input type="checkbox" checked={!!form.features[k]} onChange={e => setForm(p => ({ ...p, features: { ...p.features, [k]: e.target.checked } }))} style={{ width: 15, height: 15 }} />
                            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{prettyKey(k)}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--text-2)' }}>
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={e => setForm(p => ({ ...p, is_active: e.target.checked }))}
                  style={{ width: 15, height: 15 }}
                />
                Plan is active
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                  — {form.is_active ? 'selectable for new tenants' : 'hidden from new signups; existing tenants unaffected'}
                </span>
              </label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                {editingPlan ? (
                  <button
                    type="button"
                    onClick={() => {
                      const p = editingPlan;
                      setEditingPlan(null);
                      setPlanToDelete(p);
                      setDeleteError(null);
                    }}
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--error-text)', display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--error-border, #fca5a5)' }}
                  >
                    <Trash2 size={13} /> Delete Plan
                  </button>
                ) : <div />}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => { setEditingPlan(null); setShowCreateModal(false); setFieldErrors({}); setFormError(null); }} className="btn btn-secondary">Cancel</button>
                  <button type="submit" disabled={submitting} className="btn btn-primary">
                    {submitting && <Loader2 size={13} className="animate-spin" />}
                    {submitting ? 'Saving…' : 'Save Plan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Plan Confirm Modal */}
      <ConfirmModal
        open={!!planToDelete}
        title="Delete Plan"
        description={planToDelete ? `Are you sure you want to delete the plan "${planToDelete.name}" (${planToDelete.code})? This action cannot be undone.` : ''}
        confirmLabel="Delete Plan"
        confirmVariant="danger"
        loading={deletingPlan}
        onConfirm={() => planToDelete && handleDeletePlan(planToDelete)}
        onCancel={() => { setPlanToDelete(null); setDeleteError(null); }}
      >
        {deleteError && (
          <div style={{ marginTop: 12, fontSize: 12, color: 'var(--error-text)', background: 'var(--error-bg)', border: '1px solid var(--error-border)', borderRadius: 6, padding: '8px 12px' }}>
            {deleteError}
          </div>
        )}
      </ConfirmModal>
    </div>
  );
}
