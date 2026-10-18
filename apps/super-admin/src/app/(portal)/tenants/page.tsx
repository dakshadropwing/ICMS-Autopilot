'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2, Plus, Search, KeyRound, X, Loader2, Trash2, CheckCircle2, Globe, RefreshCw
} from 'lucide-react';
import { superadminApi, TenantInfo, SaaSPlan } from '@/lib/api';
import { ErrorState, EmptyState, SkeletonTable, PageHeader, ConfirmModal } from '@/components/ui';
import {
  isValidEmail,
  isValidPhone,
  isValidGSTIN,
  isValidSlug,
  isValidCity,
  validatePasswordStrength,
} from '@/lib/validation';

function statusBadge(s: string, provStatus?: string) {
  if (provStatus && provStatus !== 'ready') {
    if (provStatus === 'failed') return 'badge badge-error';
    return 'badge badge-warning';
  }
  const map: Record<string, string> = {
    active: 'badge badge-success',
    trial: 'badge badge-warning',
    expired: 'badge badge-error',
    suspended: 'badge badge-error',
  };
  return map[s] ?? 'badge badge-neutral';
}

export default function TenantsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [wizardError, setWizardError] = useState('');
  const [impersonateTarget, setImpersonateTarget] = useState<TenantInfo | null>(null);
  const [impersonating, setImpersonating] = useState(false);
  const [impersonateError, setImpersonateError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TenantInfo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  const [form, setForm] = useState({
    company_name: '',
    slug: '',
    legal_name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    gst_number: '',
    admin_name: '',
    admin_email: '',
    admin_password: '',
    admin_phone: '',
    plan_id: 1,
    subscription_duration_months: 1,
    custom_monthly_price: 0,
    initial_features: ['crm', 'operations', 'tracking', 'invoices', 'reports'] as string[],
  });

  const clearFieldError = (field: string) => {
    setFieldErrors(prev => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const updateFormField = <K extends keyof typeof form>(field: K, value: typeof form[K]) => {
    setForm(prev => ({ ...prev, [field]: value }));
    clearFieldError(field as string);
  };

  const [retryingId, setRetryingId] = useState<number | null>(null);

  const handleRetryProvisioning = async (tenant: TenantInfo) => {
    setRetryingId(tenant.id);
    try {
      await superadminApi.retryTenantProvisioning(tenant.id);
      setSuccessNotice(`Provisioning retry initiated successfully for "${tenant.company_name}".`);
      loadData();
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Retry provisioning failed');
    } finally {
      setRetryingId(null);
    }
  };

  const loadData = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([
      superadminApi.listTenants(statusFilter === 'all' || statusFilter === 'failed' ? undefined : statusFilter),
      superadminApi.listPlans(),
    ]).then(([tData, pData]) => {
      setTenants(tData);
      setPlans(pData);
      if (pData.length > 0 && !form.plan_id) {
        setForm(prev => ({ ...prev, plan_id: pData[0].id, custom_monthly_price: pData[0].price_monthly }));
      }
    }).catch((e: { message?: string }) => setLoadError(e.message || 'Failed to load tenants'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadData(); }, [statusFilter]);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const slug = val.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
    setForm(prev => ({ ...prev, company_name: val, slug: prev.slug && prev.slug !== prev.company_name.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 30) ? prev.slug : slug }));
    clearFieldError('company_name');
    clearFieldError('slug');
  };

  const validateStep1 = () => {
    const errs: Record<string, string> = {};
    const compName = form.company_name.trim();
    if (!compName) {
      errs.company_name = 'Company name is required';
    } else if (compName.length < 2) {
      errs.company_name = 'Company name must be at least 2 characters';
    } else if (compName.length > 100) {
      errs.company_name = 'Company name must be under 100 characters';
    }

    const slug = form.slug.trim();
    if (!slug) {
      errs.slug = 'Tenant slug is required';
    } else if (!isValidSlug(slug)) {
      errs.slug = 'Slug must be 2–40 lowercase alphanumeric characters with hyphens only (e.g. acme-cargo)';
    }

    const email = form.email.trim();
    if (!email) {
      errs.email = 'Official company email is required';
    } else if (!isValidEmail(email)) {
      errs.email = 'Enter a valid official email address (e.g. contact@company.com)';
    }

    const phone = form.phone.trim();
    if (phone && !isValidPhone(phone)) {
      errs.phone = 'Enter a valid phone number (7–15 digits)';
    }

    const city = form.city.trim();
    if (city && !isValidCity(city)) {
      errs.city = 'Enter a valid city name (letters & spaces only)';
    }

    const gst = form.gst_number.trim();
    if (gst && !isValidGSTIN(gst, form.country === 'India')) {
      errs.gst_number = form.country === 'India'
        ? 'Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5)'
        : 'Enter a valid Tax ID (4–24 alphanumeric characters)';
    }

    return errs;
  };

  const validateStep2 = () => {
    const errs: Record<string, string> = {};
    const adminName = form.admin_name.trim();
    if (!adminName) {
      errs.admin_name = 'Admin full name is required';
    } else if (adminName.length < 2) {
      errs.admin_name = 'Admin name must be at least 2 characters';
    } else if (adminName.length > 100) {
      errs.admin_name = 'Admin name must be under 100 characters';
    }

    const adminEmail = form.admin_email.trim();
    if (!adminEmail) {
      errs.admin_email = 'Admin login email is required';
    } else if (!isValidEmail(adminEmail)) {
      errs.admin_email = 'Enter a valid admin email address';
    }

    const pwCheck = validatePasswordStrength(form.admin_password);
    if (!pwCheck.valid) {
      errs.admin_password = pwCheck.message || 'Password must be at least 8 characters with letters and numbers';
    }

    const adminPhone = form.admin_phone.trim();
    if (adminPhone && !isValidPhone(adminPhone)) {
      errs.admin_phone = 'Enter a valid admin phone number (7–15 digits)';
    }

    return errs;
  };

  const validateStep3 = () => {
    const errs: Record<string, string> = {};
    if (!form.plan_id || Number(form.plan_id) <= 0) {
      errs.plan_id = 'Select a plan to continue';
    }
    if (!form.subscription_duration_months || form.subscription_duration_months < 1 || form.subscription_duration_months > 60) {
      errs.subscription_duration_months = 'Duration must be between 1 and 60 months';
    }
    if (!form.initial_features || form.initial_features.length === 0) {
      errs.initial_features = 'Select at least one module entitlement';
    }
    return errs;
  };

  const validateStep = (step: number) => {
    if (step === 1) return validateStep1();
    if (step === 2) return validateStep2();
    if (step === 3) return validateStep3();
    return {};
  };

  const handleWizardContinue = () => {
    const errs = validateStep(wizardStep);
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setFieldErrors({});
    setWizardStep(p => Math.min(4, p + 1));
  };

  const handleCreateTenant = async () => {
    // Defense in depth: re-validate every step before provisioning.
    const errs1 = validateStep1();
    const errs2 = validateStep2();
    const errs3 = validateStep3();
    const errs = { ...errs1, ...errs2, ...errs3 };
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      if (Object.keys(errs1).length > 0) setWizardStep(1);
      else if (Object.keys(errs2).length > 0) setWizardStep(2);
      else setWizardStep(3);
      return;
    }
    setFieldErrors({});
    setWizardError('');
    setSubmitting(true);
    try {
      await superadminApi.createTenant({
        ...form,
        company_name: form.company_name.trim(),
        slug: form.slug.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        city: form.city.trim() || undefined,
        gst_number: form.gst_number.trim() || undefined,
        admin_name: form.admin_name.trim(),
        admin_email: form.admin_email.trim(),
        admin_phone: form.admin_phone.trim() || undefined,
      });
      setShowWizard(false);
      setWizardStep(1);
      loadData();
    } catch (err: unknown) {
      setWizardError(err instanceof Error ? err.message : 'Tenant onboarding failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFeature = (fkey: string) => {
    setForm(prev => {
      const nextFeatures = prev.initial_features.includes(fkey)
        ? prev.initial_features.filter(k => k !== fkey)
        : [...prev.initial_features, fkey];
      return { ...prev, initial_features: nextFeatures };
    });
    clearFieldError('initial_features');
  };

  const handleImpersonate = async (tenant: TenantInfo) => {
    setImpersonateError('');
    setImpersonating(true);
    try {
      const res = await superadminApi.impersonateTenant(tenant.id);
      const adminBase = process.env.NEXT_PUBLIC_ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_APP_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3001` : 'http://localhost:3001');
      window.location.href = `${adminBase}?imp=${res.exchange_code}`;
    } catch (err: unknown) {
      setImpersonateError(err instanceof Error ? err.message : 'Impersonation failed');
      setImpersonating(false);
    }
  };

  const handleDeleteTenant = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await superadminApi.deleteTenant(deleteTarget.id);
      const name = deleteTarget.company_name;
      setDeleteTarget(null);
      setSuccessNotice(`Tenant "${name}" was permanently deleted.`);
      setTimeout(() => setSuccessNotice(''), 5000);
      loadData();
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete tenant');
    } finally {
      setDeleting(false);
    }
  };

  const filteredTenants = tenants.filter(t => {
    if (statusFilter === 'failed' && t.provisioning_status !== 'failed') {
      return false;
    }
    const q = search.toLowerCase();
    return t.company_name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      (t.email && t.email.toLowerCase().includes(q));
  });

  const selectedPlan = plans.find(p => p.id === Number(form.plan_id));
  const effectiveMonthly = form.custom_monthly_price > 0 ? form.custom_monthly_price : (selectedPlan?.price_monthly ?? 0);
  const totalAmount = effectiveMonthly * (form.subscription_duration_months || 1);

  const inputCls = 'input';
  const labelCls = 'block text-xs font-semibold mb-1.5';

  return (
    <div className="space-y-5">
      <ConfirmModal
        open={!!impersonateTarget}
        title="Start Impersonation Session"
        description={impersonateTarget ? `You will be signed in as the admin of ${impersonateTarget.company_name}. Use this only for support/debugging.` : ''}
        confirmLabel="Start Session"
        confirmVariant="warning"
        loading={impersonating}
        onConfirm={() => impersonateTarget && handleImpersonate(impersonateTarget)}
        onCancel={() => { setImpersonateTarget(null); setImpersonateError(''); }}
      />

      <ConfirmModal
        open={!!deleteTarget}
        title={`Delete Tenant "${deleteTarget?.company_name}"?`}
        description={deleteTarget ? `This will permanently delete ${deleteTarget.company_name} (/${deleteTarget.slug}), including all associated configurations, domains, and user accounts. This action cannot be undone.` : ''}
        confirmLabel="Delete Tenant"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleDeleteTenant}
        onCancel={() => { setDeleteTarget(null); setDeleteError(''); }}
      />

      <PageHeader
        title="Tenants"
        subtitle="Client organizations, SaaS provisioning and subscription renewals"
        actions={
          <button
            onClick={() => { setShowWizard(true); setWizardStep(1); setFieldErrors({}); setWizardError(''); }}
            className="btn btn-primary"
          >
            <Plus size={14} />New Tenant
          </button>
        }
      />

      {/* Filters */}
      <div className="panel p-3" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 200 }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
          <input
            type="text"
            placeholder="Search organizations or slug…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={inputCls}
            style={{ paddingLeft: 32 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {['all', 'active', 'trial', 'expired', 'suspended', 'failed'].map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={statusFilter === st ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
              style={{ textTransform: 'capitalize' }}
            >
              {st === 'failed' ? 'Setup Failed' : st}
            </button>
          ))}
        </div>
      </div>

      {successNotice && (
        <div className="panel p-4" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={15} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600, flex: 1 }}>{successNotice}</span>
          <button onClick={() => setSuccessNotice('')} className="btn btn-ghost btn-sm p-1"><X size={12} /></button>
        </div>
      )}
      {deleteError && (
        <div className="panel p-4" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <X size={15} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--error-text)', flex: 1 }}>{deleteError}</span>
          <button onClick={() => setDeleteError('')} className="btn btn-ghost btn-sm p-1"><X size={12} /></button>
        </div>
      )}
      {loadError && !loading && <ErrorState compact message={loadError} onRetry={loadData} />}
      {impersonateError && !impersonateTarget && (
        <div style={{ fontSize: 13, color: 'var(--error-text)' }}>{impersonateError}</div>
      )}

      {loading ? <SkeletonTable rows={6} /> : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Organization</th>
                  <th>Plan</th>
                  <th>Subscription End</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Shipments</th>
                  <th style={{ textAlign: 'center' }}>Users</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTenants.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={Building2}
                        title="No tenants found"
                        description="Provision the first tenant to get started."
                        action={
                          <button onClick={() => { setShowWizard(true); setWizardStep(1); setFieldErrors({}); setWizardError(''); }} className="btn btn-primary btn-sm">
                            <Plus size={12} />New Tenant
                          </button>
                        }
                      />
                    </td>
                  </tr>
                ) : filteredTenants.map(t => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>{t.company_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-3)', fontFamily: 'monospace' }}>{t.slug} · {t.email || 'No email'}</div>
                    </td>
                    <td>
                      <span className="badge badge-neutral">{t.plan_name || 'Standard'}</span>
                    </td>
                    <td>
                      {t.subscription_ends_at ? (
                        <div>
                          <div style={{ fontWeight: 500 }}>{new Date(t.subscription_ends_at).toLocaleDateString()}</div>
                          {t.is_expired
                            ? <span style={{ fontSize: 11, color: 'var(--error-text)' }}>Expired</span>
                            : <span style={{ fontSize: 11, color: 'var(--warning-text)' }}>{t.days_until_expiration}d remaining</span>
                          }
                        </div>
                      ) : <span style={{ color: 'var(--text-4)' }}>Continuous</span>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        <span className={statusBadge(t.status, t.provisioning_status)}>
                          {t.provisioning_status && t.provisioning_status !== 'ready'
                            ? (t.provisioning_status === 'failed' ? 'Setup Failed' : `Provisioning (${t.provisioning_status})`)
                            : t.status}
                        </span>
                        {t.provisioning_status === 'failed' && (
                          <button
                            onClick={() => handleRetryProvisioning(t)}
                            disabled={retryingId === t.id}
                            className="btn btn-primary btn-sm"
                            style={{ padding: '2px 6px', fontSize: 10, height: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            title="Retry failed tenant provisioning"
                          >
                            <RefreshCw size={10} className={retryingId === t.id ? 'animate-spin' : ''} />
                            {retryingId === t.id ? 'Retrying…' : 'Retry'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{t.shipments_count}</td>
                    <td style={{ textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{t.users_count}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <a
                          href={`${typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3000` : 'http://localhost:3000'}?tenant=${t.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                          title="Open Customer Portal for this Tenant (Port 3000)"
                          style={{ padding: '4px 8px' }}
                        >
                          <Globe size={13} />
                        </a>
                        <button
                          onClick={() => { setImpersonateError(''); setImpersonateTarget(t); }}
                          className="btn btn-secondary btn-sm"
                          title="Impersonate Tenant Admin (Port 3001)"
                          style={{ padding: '4px 8px' }}
                        >
                          <KeyRound size={13} />
                        </button>
                        <Link href={`/tenants/${t.id}`} className="btn btn-secondary btn-sm">
                          Manage
                        </Link>
                        <button
                          onClick={() => { setDeleteError(''); setDeleteTarget(t); }}
                          className="btn btn-secondary btn-sm"
                          title="Delete Tenant"
                          style={{ padding: '4px 8px', color: 'var(--error-text)', borderColor: 'var(--error-border)' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4-Step Wizard Modal */}
      {showWizard && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-2xl shadow-xl" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 16, marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>Tenant Onboarding Wizard</h2>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Step {wizardStep} of 4</p>
              </div>
              <button onClick={() => setShowWizard(false)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>

            {/* Step indicator */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
              {[1,2,3,4].map(s => (
                <div key={s} style={{
                  flex: 1, height: 3, borderRadius: 2,
                  background: s <= wizardStep ? 'var(--btn-primary-bg)' : 'var(--border)',
                  transition: 'background 200ms ease',
                }} />
              ))}
            </div>

            {/* Step 1 */}
            {wizardStep === 1 && (
              <div className="space-y-4">
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', marginBottom: 12 }}>1. Company Profile</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Company Name *</label>
                    <input
                      className={inputCls}
                      type="text"
                      placeholder="e.g. Apex Express Cargo"
                      value={form.company_name}
                      onChange={handleNameChange}
                      style={{ borderColor: fieldErrors.company_name ? 'var(--error-border, #ef4444)' : undefined }}
                      required
                    />
                    {fieldErrors.company_name && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.company_name}</div>}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Tenant Slug *</label>
                    <input
                      className={inputCls}
                      type="text"
                      placeholder="e.g. apex-express"
                      value={form.slug}
                      onChange={e => updateFormField('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                      style={{ fontFamily: 'monospace', borderColor: fieldErrors.slug ? 'var(--error-border, #ef4444)' : undefined }}
                    />
                    {fieldErrors.slug ? (
                      <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.slug}</div>
                    ) : (
                      <div style={{ fontSize: 10, color: 'var(--text-4)', marginTop: 2 }}>Subdomain & URL path identifier</div>
                    )}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Official Email *</label>
                    <input
                      className={inputCls}
                      type="email"
                      placeholder="contact@company.com"
                      value={form.email}
                      onChange={e => updateFormField('email', e.target.value)}
                      style={{ borderColor: fieldErrors.email ? 'var(--error-border, #ef4444)' : undefined }}
                      required
                    />
                    {fieldErrors.email && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.email}</div>}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Phone Number</label>
                    <input
                      className={inputCls}
                      type="tel"
                      placeholder="+91 98765 43210"
                      value={form.phone}
                      onChange={e => updateFormField('phone', e.target.value)}
                      style={{ borderColor: fieldErrors.phone ? 'var(--error-border, #ef4444)' : undefined }}
                    />
                    {fieldErrors.phone && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.phone}</div>}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>City</label>
                    <input
                      className={inputCls}
                      type="text"
                      placeholder="e.g. Mumbai, Dubai"
                      value={form.city}
                      onChange={e => updateFormField('city', e.target.value)}
                      style={{ borderColor: fieldErrors.city ? 'var(--error-border, #ef4444)' : undefined }}
                    />
                    {fieldErrors.city && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.city}</div>}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>GSTIN / Tax ID</label>
                    <input
                      className={inputCls}
                      type="text"
                      placeholder="e.g. 29ABCDE1234F1Z5"
                      value={form.gst_number}
                      onChange={e => updateFormField('gst_number', e.target.value.toUpperCase())}
                      style={{ fontFamily: 'monospace', borderColor: fieldErrors.gst_number ? 'var(--error-border, #ef4444)' : undefined }}
                    />
                    {fieldErrors.gst_number && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.gst_number}</div>}
                  </div>
                </div>
              </div>
            )}

            {/* Step 2 */}
            {wizardStep === 2 && (
              <div className="space-y-4">
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', marginBottom: 12 }}>2. Primary Administrator Account</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Admin Full Name *</label>
                    <input
                      className={inputCls}
                      type="text"
                      placeholder="e.g. Rahul Sharma"
                      value={form.admin_name}
                      onChange={e => updateFormField('admin_name', e.target.value)}
                      style={{ borderColor: fieldErrors.admin_name ? 'var(--error-border, #ef4444)' : undefined }}
                      required
                    />
                    {fieldErrors.admin_name && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.admin_name}</div>}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Admin Login Email *</label>
                    <input
                      className={inputCls}
                      type="email"
                      placeholder="admin@company.com"
                      value={form.admin_email}
                      onChange={e => updateFormField('admin_email', e.target.value)}
                      style={{ borderColor: fieldErrors.admin_email ? 'var(--error-border, #ef4444)' : undefined }}
                      required
                    />
                    {fieldErrors.admin_email && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.admin_email}</div>}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Admin Password *</label>
                    <input
                      className={inputCls}
                      type="password"
                      placeholder="Minimum 8 characters (letters & numbers)"
                      value={form.admin_password}
                      onChange={e => updateFormField('admin_password', e.target.value)}
                      style={{ borderColor: fieldErrors.admin_password ? 'var(--error-border, #ef4444)' : undefined }}
                      required
                    />
                    {fieldErrors.admin_password ? (
                      <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.admin_password}</div>
                    ) : (
                      <div style={{ fontSize: 10, color: 'var(--text-4)', marginTop: 2 }}>Min 8 chars, alphanumeric</div>
                    )}
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--text-2)' }}>Admin Phone</label>
                    <input
                      className={inputCls}
                      type="tel"
                      placeholder="+91 98765 43210"
                      value={form.admin_phone}
                      onChange={e => updateFormField('admin_phone', e.target.value)}
                      style={{ borderColor: fieldErrors.admin_phone ? 'var(--error-border, #ef4444)' : undefined }}
                    />
                    {fieldErrors.admin_phone && <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.admin_phone}</div>}
                  </div>
                </div>
              </div>
            )}

            {/* Step 3 */}
            {wizardStep === 3 && (
              <div className="space-y-5">
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', marginBottom: 4 }}>3. SaaS Plan & Features</h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                  {plans.map(p => (
                    <div
                      key={p.id}
                      onClick={() => {
                        setForm(prev => ({ ...prev, plan_id: p.id, custom_monthly_price: p.price_monthly }));
                        clearFieldError('plan_id');
                      }}
                      style={{
                        padding: '12px', borderRadius: 8, cursor: 'pointer',
                        border: `2px solid ${Number(form.plan_id) === p.id ? 'var(--btn-primary-bg)' : 'var(--border)'}`,
                        background: Number(form.plan_id) === p.id ? 'var(--surface-subtle)' : 'var(--surface)',
                        transition: 'all 120ms ease',
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)' }}>{p.name}</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)', margin: '4px 0' }}>₹{p.price_monthly}<span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-3)' }}>/mo</span></div>
                      <div style={{ fontSize: 11, color: 'var(--text-3)' }}>{p.max_shipments_per_month} shipments/mo</div>
                    </div>
                  ))}
                </div>
                {fieldErrors.plan_id && <div style={{ fontSize: 11, color: 'var(--error-text)' }}>{fieldErrors.plan_id}</div>}

                <div>
                  <label className={labelCls} style={{ color: 'var(--text-2)' }}>Subscription Duration</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[1, 2, 3, 6, 12].map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setForm(p => ({ ...p, subscription_duration_months: m }));
                          clearFieldError('subscription_duration_months');
                        }}
                        className={form.subscription_duration_months === m ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                      >
                        {m} {m === 1 ? 'Month' : 'Months'}
                      </button>
                    ))}
                  </div>
                  {fieldErrors.subscription_duration_months && (
                    <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.subscription_duration_months}</div>
                  )}
                </div>

                <div>
                  <label className={labelCls} style={{ color: 'var(--text-2)' }}>Module Entitlements</label>
                  <div className="rg-3" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                    {[
                      { key: 'crm',        label: 'CRM & Sales' },
                      { key: 'operations', label: 'Operations' },
                      { key: 'tracking',   label: 'Live Tracking' },
                      { key: 'invoices',   label: 'Invoices & Billing' },
                      { key: 'reports',    label: 'Analytics' },
                      { key: 'ai_agent',   label: 'AI Assistant' },
                    ].map(f => (
                      <label key={f.key} style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        padding: '8px 10px', borderRadius: 6, cursor: 'pointer',
                        border: '1px solid var(--border)', background: 'var(--surface)',
                        fontSize: 12, color: 'var(--text-2)',
                      }}>
                        <input
                          type="checkbox"
                          checked={form.initial_features.includes(f.key)}
                          onChange={() => handleToggleFeature(f.key)}
                        />
                        {f.label}
                      </label>
                    ))}
                  </div>
                  {fieldErrors.initial_features && (
                    <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 4 }}>{fieldErrors.initial_features}</div>
                  )}
                </div>
              </div>
            )}

            {/* Step 4 */}
            {wizardStep === 4 && (
              <div className="space-y-4">
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', marginBottom: 4 }}>4. Review & Provision</h3>
                <div className="panel p-4 space-y-2" style={{ fontSize: 13 }}>
                  {[
                    ['Company', form.company_name],
                    ['Slug', form.slug],
                    ['Admin', `${form.admin_name} (${form.admin_email})`],
                    ['Plan', `${selectedPlan?.name} (₹${effectiveMonthly}/mo)`],
                    ['Duration', `${form.subscription_duration_months} months`],
                  ].map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                      <span style={{ color: 'var(--text-3)' }}>{k}</span>
                      <span style={{ fontWeight: 500, color: 'var(--text-1)' }}>{v}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 4 }}>
                    <span style={{ color: 'var(--text-2)', fontWeight: 600 }}>Total Initial Amount</span>
                    <span style={{ fontWeight: 700, color: 'var(--success-text)', fontSize: 15 }}>₹{totalAmount.toLocaleString('en-IN')}</span>
                  </div>
                </div>
                <div className="rounded-md px-4 py-3 text-sm" style={{ background: 'var(--info-bg)', border: '1px solid var(--info-border)', color: 'var(--info-text)' }}>
                  Account will be auto-locked after {form.subscription_duration_months} months if renewal is not completed (3-day grace period applies).
                </div>
                {wizardError && (
                  <div style={{ fontSize: 13, color: 'var(--error-text)', background: 'var(--error-bg)', border: '1px solid var(--error-border)', borderRadius: 6, padding: '10px 12px' }}>
                    {wizardError}
                  </div>
                )}
              </div>
            )}

            {/* Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 16, marginTop: 20 }}>
              <button
                type="button"
                onClick={() => { setFieldErrors({}); setWizardStep(p => Math.max(1, p - 1)); }}
                disabled={wizardStep === 1}
                className="btn btn-secondary"
              >
                Back
              </button>
              {wizardStep < 4 ? (
                <button
                  type="button"
                  onClick={handleWizardContinue}
                  className="btn btn-primary"
                >
                  Continue →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCreateTenant}
                  disabled={submitting}
                  className="btn btn-primary"
                >
                  {submitting && <Loader2 size={13} className="animate-spin" />}
                  {submitting ? 'Provisioning…' : 'Provision Tenant'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
