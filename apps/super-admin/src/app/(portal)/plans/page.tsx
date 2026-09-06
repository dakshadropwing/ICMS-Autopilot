'use client';

import React, { useEffect, useState } from 'react';
import { Layers, Plus, Edit2, Check, X, Loader2 } from 'lucide-react';
import { superadminApi, SaaSPlan } from '@/lib/api';
import { PageHeader, EmptyState, SkeletonCard } from '@/components/ui';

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

  const handleOpenEdit = (p: SaaSPlan) => {
    setEditingPlan(p);
    setFeaturesError(null);
    setForm({ name: p.name, code: p.code, price_monthly: p.price_monthly, price_annual: p.price_annual, max_users: p.max_users, max_shipments_per_month: p.max_shipments_per_month, max_customers: p.max_customers, features: p.features || '{}', is_active: p.is_active });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      JSON.parse(form.features);
    } catch {
      setFeaturesError('Invalid JSON syntax');
      return;
    }
    setFeaturesError(null);
    setSubmitting(true);
    try {
      if (editingPlan) {
        await superadminApi.updatePlan(editingPlan.id, form);
      } else {
        await superadminApi.createPlan(form);
      }
      setEditingPlan(null);
      setShowCreateModal(false);
      loadPlans();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to save plan');
    } finally { setSubmitting(false); }
  };

  const inp = 'input';
  const lbl = 'block text-xs font-semibold mb-1.5';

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

      {loading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {[1, 2, 3].map(i => <SkeletonCard key={i} />)}
        </div>
      ) : plans.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Layers} title="No plans configured" description="Create the first SaaS plan to get started." />
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {plans.map(p => {
            const parsedFeatureList = parsePlanFeatures(p.features);
            const featureBullets = parsedFeatureList ?? [
              `Up to ${p.max_users} team seats`,
              `${p.max_shipments_per_month} shipments / month`,
              `${p.max_customers} customer records`,
              'Live Tracking & Operations',
            ];
            return (
            <div key={p.id} className="panel p-5" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Layers size={18} style={{ color: 'var(--text-3)' }} />
                </div>
                <button onClick={() => handleOpenEdit(p)} className="btn btn-ghost btn-sm p-1.5" title="Edit plan"><Edit2 size={13} /></button>
              </div>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>{p.name}</h3>
                <div style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-3)', marginTop: 2 }}>{p.code}</div>
              </div>
              <div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-1)' }}>
                  ₹{p.price_monthly.toLocaleString('en-IN')}
                  <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-3)' }}> / month</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>₹{p.price_annual.toLocaleString('en-IN')} annually</div>
              </div>
              <div className="space-y-2" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                {featureBullets.map(feat => (
                  <div key={feat} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-2)' }}>
                    <Check size={12} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
                    {feat}
                  </div>
                ))}
              </div>
              <button onClick={() => handleOpenEdit(p)} className="btn btn-secondary w-full justify-center" style={{ marginTop: 'auto' }}>
                Edit Plan
              </button>
            </div>
            );
          })}
        </div>
      )}

      {/* Edit / Create Modal */}
      {(editingPlan || showCreateModal) && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-xl shadow-xl" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 20 }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>
                {editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Create New Plan'}
              </h2>
              <button onClick={() => { setEditingPlan(null); setShowCreateModal(false); setFeaturesError(null); }} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Plan Name *</label>
                  <input className={inp} type="text" required value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Plan Code *</label>
                  <input className={inp} type="text" required disabled={!!editingPlan} value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))} style={{ fontFamily: 'monospace', opacity: editingPlan ? 0.6 : 1 }} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Price Monthly (₹) *</label>
                  <input className={inp} type="number" required min={0} value={form.price_monthly} onChange={e => setForm(p => ({ ...p, price_monthly: parseFloat(e.target.value) || 0 }))} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Price Annual (₹) *</label>
                  <input className={inp} type="number" required min={0} value={form.price_annual} onChange={e => setForm(p => ({ ...p, price_annual: parseFloat(e.target.value) || 0 }))} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Max Users</label>
                  <input className={inp} type="number" required min={1} value={form.max_users} onChange={e => setForm(p => ({ ...p, max_users: parseInt(e.target.value) || 1 }))} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Shipments/Month</label>
                  <input className={inp} type="number" required min={10} value={form.max_shipments_per_month} onChange={e => setForm(p => ({ ...p, max_shipments_per_month: parseInt(e.target.value) || 10 }))} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Max Customers</label>
                  <input className={inp} type="number" required min={50} value={form.max_customers} onChange={e => setForm(p => ({ ...p, max_customers: parseInt(e.target.value) || 50 }))} />
                </div>
              </div>
              <div>
                <label className={lbl} style={{ color: 'var(--text-2)' }}>Feature Configuration (JSON)</label>
                <textarea className={inp} rows={3} value={form.features} onChange={e => { setForm(p => ({ ...p, features: e.target.value })); setFeaturesError(null); }} style={{ fontFamily: 'monospace', resize: 'vertical' }} />
                {featuresError && (
                  <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 6 }}>{featuresError}</div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <button type="button" onClick={() => { setEditingPlan(null); setShowCreateModal(false); setFeaturesError(null); }} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                  {submitting && <Loader2 size={13} className="animate-spin" />}
                  {submitting ? 'Saving…' : 'Save Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
