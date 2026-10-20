'use client';

import React, { useEffect, useState } from 'react';
import { Layers, Plus, Edit2, Check, X, Loader2, Trash2 } from 'lucide-react';
import { superadminApi, SaaSPlan } from '@/lib/api';
import { PageHeader, EmptyState, SkeletonCard, ConfirmModal } from '@/components/ui';

function parsePlanFeatures(features?: string | null): string[] | null {
  if (!features) return null;
  try {
    const parsed = JSON.parse(features);
    if (Array.isArray(parsed)) {
      const list = parsed.filter((f): f is string => typeof f === 'string' && f.trim().length > 0);
      return list.length > 0 ? list : null;
    }
    if (parsed && typeof parsed === 'object') {
      const list = Object.entries(parsed)
        .filter(([, v]) => !!v)
        .map(([k]) => k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));
      return list.length > 0 ? list : null;
    }
    return null;
  } catch {
    return null;
  }
}

export default function PlansPage() {
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPlan, setEditingPlan] = useState<SaaSPlan | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [featuresError, setFeaturesError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '', code: '', price_monthly: 0, price_annual: 0,
    max_users: 10, max_shipments_per_month: 500, max_customers: 1000,
    features: '{}', is_active: true,
  });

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
    setFeaturesError(null);
    setFieldErrors({});
    setFormError(null);
    setForm({ name: p.name, code: p.code, price_monthly: p.price_monthly, price_annual: p.price_annual, max_users: p.max_users, max_shipments_per_month: p.max_shipments_per_month, max_customers: p.max_customers, features: p.features || '{}', is_active: p.is_active });
  };

  const validatePlanForm = () => {
    const errs: Record<string, string> = {};
    const name = form.name.trim();
    if (!name) {
      errs.name = 'Plan name is required';
    } else if (name.length < 2) {
      errs.name = 'Plan name must be at least 2 characters';
    }

    const code = form.code.trim();
    if (!code) {
      errs.code = 'Plan code is required';
    } else if (!/^[a-z0-9_]{2,30}$/.test(code)) {
      errs.code = 'Plan code must be 2–30 lowercase alphanumeric characters or underscores';
    }

    if (isNaN(form.price_monthly) || form.price_monthly < 0) {
      errs.price_monthly = 'Monthly price must be 0 or greater';
    }

    if (isNaN(form.price_annual) || form.price_annual < 0) {
      errs.price_annual = 'Annual price must be 0 or greater';
    }

    if (isNaN(form.max_users) || form.max_users < 1) {
      errs.max_users = 'Max users must be at least 1';
    }

    if (isNaN(form.max_shipments_per_month) || form.max_shipments_per_month < 1) {
      errs.max_shipments_per_month = 'Shipments per month must be at least 1';
    }

    if (isNaN(form.max_customers) || form.max_customers < 1) {
      errs.max_customers = 'Max customers must be at least 1';
    }

    try {
      const parsed = JSON.parse(form.features || '{}');
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        errs.features = 'Features must be a JSON object, e.g. {"crm": true}';
      }
    } catch {
      errs.features = 'Invalid JSON syntax';
    }

    return errs;
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validatePlanForm();
    setFieldErrors(errs);
    if (errs.features) {
      setFeaturesError(errs.features);
    } else {
      setFeaturesError(null);
    }
    if (Object.keys(errs).length > 0) return;

    setFormError(null);
    setSubmitting(true);
    try {
      if (editingPlan) {
        await superadminApi.updatePlan(editingPlan.id, {
          ...form,
          name: form.name.trim(),
          code: form.code.trim(),
        });
      } else {
        await superadminApi.createPlan({
          ...form,
          name: form.name.trim(),
          code: form.code.trim(),
        });
      }
      setEditingPlan(null);
      setShowCreateModal(false);
      loadPlans();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally { setSubmitting(false); }
  };

  const inp = 'input';
  const lbl = 'block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Plans & Pricing"
        subtitle="Configure subscription tiers, shipment quotas, user seats, and feature entitlements"
        actions={
          <button
            onClick={() => {
              setEditingPlan(null);
              setFeaturesError(null);
              setForm({ name: '', code: '', price_monthly: 1999, price_annual: 19999, max_users: 5, max_shipments_per_month: 250, max_customers: 500, features: '{"crm": true, "operations": true, "tracking": true}', is_active: true });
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
              <button onClick={() => { setEditingPlan(null); setShowCreateModal(false); setFeaturesError(null); setFieldErrors({}); setFormError(null); }} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>

            {formError && (
              <div style={{ fontSize: 12, color: 'var(--error-text)', background: 'var(--error-bg)', border: '1px solid var(--error-border)', borderRadius: 6, padding: '8px 12px', marginBottom: 14 }}>
                {formError}
              </div>
            )}

            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Plan Name *</label>
                  <input
                    className={inp}
                    type="text"
                    required
                    value={form.name}
                    onChange={e => { setForm(p => ({ ...p, name: e.target.value })); setFieldErrors(p => ({ ...p, name: '' })); }}
                    style={{ borderColor: fieldErrors.name ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.name && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.name}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Plan Code *</label>
                  <input
                    className={inp}
                    type="text"
                    required
                    disabled={!!editingPlan}
                    value={form.code}
                    onChange={e => { setForm(p => ({ ...p, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })); setFieldErrors(p => ({ ...p, code: '' })); }}
                    style={{ fontFamily: 'monospace', opacity: editingPlan ? 0.6 : 1, borderColor: fieldErrors.code ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.code && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.code}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Price Monthly (₹) *</label>
                  <input
                    className={inp}
                    type="number"
                    required
                    min={0}
                    value={form.price_monthly}
                    onChange={e => { setForm(p => ({ ...p, price_monthly: parseFloat(e.target.value) || 0 })); setFieldErrors(p => ({ ...p, price_monthly: '' })); }}
                    style={{ borderColor: fieldErrors.price_monthly ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.price_monthly && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.price_monthly}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Price Annual (₹) *</label>
                  <input
                    className={inp}
                    type="number"
                    required
                    min={0}
                    value={form.price_annual}
                    onChange={e => { setForm(p => ({ ...p, price_annual: parseFloat(e.target.value) || 0 })); setFieldErrors(p => ({ ...p, price_annual: '' })); }}
                    style={{ borderColor: fieldErrors.price_annual ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.price_annual && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.price_annual}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Max Users</label>
                  <input
                    className={inp}
                    type="number"
                    required
                    min={1}
                    value={form.max_users}
                    onChange={e => { setForm(p => ({ ...p, max_users: parseInt(e.target.value) || 1 })); setFieldErrors(p => ({ ...p, max_users: '' })); }}
                    style={{ borderColor: fieldErrors.max_users ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.max_users && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.max_users}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Shipments/Month</label>
                  <input
                    className={inp}
                    type="number"
                    required
                    min={1}
                    value={form.max_shipments_per_month}
                    onChange={e => { setForm(p => ({ ...p, max_shipments_per_month: parseInt(e.target.value) || 1 })); setFieldErrors(p => ({ ...p, max_shipments_per_month: '' })); }}
                    style={{ borderColor: fieldErrors.max_shipments_per_month ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.max_shipments_per_month && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.max_shipments_per_month}</div>}
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Max Customers</label>
                  <input
                    className={inp}
                    type="number"
                    required
                    min={1}
                    value={form.max_customers}
                    onChange={e => { setForm(p => ({ ...p, max_customers: parseInt(e.target.value) || 1 })); setFieldErrors(p => ({ ...p, max_customers: '' })); }}
                    style={{ borderColor: fieldErrors.max_customers ? 'var(--error-border, #ef4444)' : undefined }}
                  />
                  {fieldErrors.max_customers && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.max_customers}</div>}
                </div>
              </div>
              <div>
                <label className={lbl} style={{ color: 'var(--text-2)' }}>Feature Configuration (JSON)</label>
                <textarea
                  className={inp}
                  rows={3}
                  value={form.features}
                  onChange={e => { setForm(p => ({ ...p, features: e.target.value })); setFeaturesError(null); }}
                  style={{ fontFamily: 'monospace', resize: 'vertical', borderColor: featuresError ? 'var(--error-border, #ef4444)' : undefined }}
                />
                {featuresError && (
                  <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 6 }}>{featuresError}</div>
                )}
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
                  <button type="button" onClick={() => { setEditingPlan(null); setShowCreateModal(false); setFeaturesError(null); setFieldErrors({}); setFormError(null); }} className="btn btn-secondary">Cancel</button>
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
