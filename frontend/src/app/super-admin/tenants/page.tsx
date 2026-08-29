'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  Building2, Plus, Search, Filter, CheckCircle2, 
  ExternalLink, KeyRound, AlertTriangle, Clock
} from 'lucide-react';
import { superadminApi, TenantInfo, SaaSPlan } from '@/lib/api';

export default function TenantsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  // Form State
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

  const loadData = () => {
    setLoading(true);
    Promise.all([
      superadminApi.listTenants(statusFilter === 'all' ? undefined : statusFilter),
      superadminApi.listPlans()
    ]).then(([tData, pData]) => {
      setTenants(tData);
      setPlans(pData);
      if (pData.length > 0 && !form.plan_id) {
        setForm(prev => ({ ...prev, plan_id: pData[0].id, custom_monthly_price: pData[0].price_monthly }));
      }
    }).catch(console.error).finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const generatedSlug = val.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').slice(0, 30);
    setForm(prev => ({ ...prev, company_name: val, slug: generatedSlug }));
  };

  const handleCreateTenant = async () => {
    setSubmitting(true);
    try {
      await superadminApi.createTenant(form);
      setShowWizard(false);
      setWizardStep(1);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Tenant onboarding failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFeature = (fkey: string) => {
    setForm(prev => {
      const exists = prev.initial_features.includes(fkey);
      return {
        ...prev,
        initial_features: exists 
          ? prev.initial_features.filter(k => k !== fkey)
          : [...prev.initial_features, fkey]
      };
    });
  };

  const handleImpersonate = async (tenantId: number) => {
    if (!confirm('Start impersonation session for this tenant?')) return;
    try {
      const res = await superadminApi.impersonateTenant(tenantId);
      localStorage.setItem('icms_token', res.access_token);
      localStorage.setItem('icms_impersonating_tenant', JSON.stringify({ id: res.tenant_id, name: res.tenant_name }));
      window.location.href = '/admin';
    } catch (err: any) {
      alert(err.message || 'Impersonation failed');
    }
  };

  const filteredTenants = tenants.filter(t => {
    const matchSearch = t.company_name.toLowerCase().includes(search.toLowerCase()) ||
      t.slug.toLowerCase().includes(search.toLowerCase()) ||
      (t.email && t.email.toLowerCase().includes(search.toLowerCase()));
    return matchSearch;
  });

  const selectedPlan = plans.find(p => p.id === Number(form.plan_id));
  const effectiveMonthly = form.custom_monthly_price > 0 ? form.custom_monthly_price : (selectedPlan?.price_monthly || 0);
  const totalAmount = effectiveMonthly * (form.subscription_duration_months || 1);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">Tenants & Organizations</h1>
          <p className="text-gray-400 text-xs mt-1">Multi-tenant client organizations, SaaS provisioning, and subscription renewals</p>
        </div>
        <button
          onClick={() => { setShowWizard(true); setWizardStep(1); }}
          className="flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black transition-all shadow-lg shadow-amber-500/20"
        >
          <Plus size={16} />
          <span>New Tenant Wizard</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#111620] p-4 rounded-2xl border border-gray-800/80">
        <div className="relative w-full sm:w-80">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search organizations or slug..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#18202C] border border-gray-700/80 rounded-xl pl-9 pr-3.5 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
          {['all', 'active', 'trial', 'expired', 'suspended'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                statusFilter === st 
                  ? 'bg-amber-500 text-[#090C10]' 
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Tenant Directory Table */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-3xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-gray-800 bg-[#141B26] text-gray-400 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Organization</th>
                <th className="py-3.5 px-4">Plan</th>
                <th className="py-3.5 px-4">Subscription End</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-center">Shipments</th>
                <th className="py-3.5 px-4 text-center">Users</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-500">Loading tenants...</td>
                </tr>
              ) : filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-500">No organizations found matching criteria.</td>
                </tr>
              ) : (
                filteredTenants.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-800/30 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-white text-sm">{t.company_name}</div>
                      <div className="text-[11px] font-mono text-amber-400/80">{t.slug} • {t.email || 'No email'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-gray-300 font-medium">
                      <span className="px-2.5 py-1 bg-gray-800 text-gray-200 rounded-lg text-[11px] font-semibold border border-gray-700">
                        {t.plan_name || 'Standard'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {t.subscription_ends_at ? (
                        <div>
                          <div className="text-gray-300 font-semibold">{new Date(t.subscription_ends_at).toLocaleDateString()}</div>
                          {t.is_expired ? (
                            <span className="text-[10px] text-red-400 font-bold">Expired (Locked)</span>
                          ) : (
                            <span className="text-[10px] text-amber-400 font-semibold">{t.days_until_expiration}d remaining</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-500">Continuous</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                        t.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                        t.status === 'expired' ? 'bg-red-500/10 text-red-400 border border-red-500/20 font-black' :
                        t.status === 'suspended' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' :
                        'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                      }`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono text-gray-300">{t.shipments_count}</td>
                    <td className="py-3.5 px-4 text-center font-mono text-gray-300">{t.users_count}</td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleImpersonate(t.id)}
                          className="p-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 rounded-lg transition-colors"
                          title="Impersonate Tenant Admin"
                        >
                          <KeyRound size={14} />
                        </button>
                        <Link
                          href={`/super-admin/tenants/${t.id}`}
                          className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-white rounded-lg font-bold text-xs transition-colors"
                        >
                          Manage
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4-STEP ONBOARDING WIZARD MODAL */}
      {showWizard && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-gray-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-white">Tenant Onboarding Wizard</h2>
                <p className="text-xs text-gray-400">Step {wizardStep} of 4</p>
              </div>
              <button onClick={() => setShowWizard(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            {/* Step 1: Company Profile */}
            {wizardStep === 1 && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-amber-400">1. Company Profile & Regional Details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Company Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Apex Express Cargo"
                      value={form.company_name}
                      onChange={handleNameChange}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Tenant Slug *</label>
                    <input
                      type="text"
                      required
                      value={form.slug}
                      onChange={(e) => setForm(prev => ({ ...prev, slug: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-amber-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Official Email *</label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm(prev => ({ ...prev, email: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm(prev => ({ ...prev, phone: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">City</label>
                    <input
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm(prev => ({ ...prev, city: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">GSTIN / Tax ID</label>
                    <input
                      type="text"
                      value={form.gst_number}
                      onChange={(e) => setForm(prev => ({ ...prev, gst_number: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Tenant Admin Account */}
            {wizardStep === 2 && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-amber-400">2. Primary Administrator Account</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Admin Full Name *</label>
                    <input
                      type="text"
                      required
                      value={form.admin_name}
                      onChange={(e) => setForm(prev => ({ ...prev, admin_name: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Admin Login Email *</label>
                    <input
                      type="email"
                      required
                      value={form.admin_email}
                      onChange={(e) => setForm(prev => ({ ...prev, admin_email: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Admin Password *</label>
                    <input
                      type="password"
                      required
                      placeholder="Minimum 8 characters"
                      value={form.admin_password}
                      onChange={(e) => setForm(prev => ({ ...prev, admin_password: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Admin Phone</label>
                    <input
                      type="text"
                      value={form.admin_phone}
                      onChange={(e) => setForm(prev => ({ ...prev, admin_phone: e.target.value }))}
                      className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 3: SaaS Plan, Duration & Features */}
            {wizardStep === 3 && (
              <div className="space-y-5">
                <h3 className="text-sm font-bold text-amber-400">3. SaaS Plan & Subscription Duration</h3>
                
                {/* Plan Selector */}
                <div className="grid grid-cols-3 gap-3">
                  {plans.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => setForm(prev => ({ ...prev, plan_id: p.id, custom_monthly_price: p.price_monthly }))}
                      className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                        Number(form.plan_id) === p.id 
                          ? 'border-amber-400 bg-amber-500/10 text-white' 
                          : 'border-gray-800 bg-[#18202C] text-gray-400 hover:border-gray-700'
                      }`}
                    >
                      <div className="font-bold text-xs text-white">{p.name}</div>
                      <div className="text-sm font-black text-amber-400 mt-1">₹{p.price_monthly}<span className="text-[10px] text-gray-400 font-normal">/mo</span></div>
                      <div className="text-[10px] text-gray-400 mt-2">{p.max_shipments_per_month} shipments/mo</div>
                    </div>
                  ))}
                </div>

                {/* Duration Selector */}
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-2">
                    Subscription Duration (Billing Commitment)
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 6, 12].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setForm(prev => ({ ...prev, subscription_duration_months: m }))}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                          form.subscription_duration_months === m
                            ? 'bg-amber-500 text-[#090C10] border-amber-400 font-black shadow-md shadow-amber-500/20'
                            : 'bg-[#18202C] text-gray-300 border-gray-700 hover:border-gray-600'
                        }`}
                      >
                        {m} {m === 1 ? 'Month' : 'Months'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Feature Toggles */}
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-2">
                    Enable Module Entitlements
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { key: 'crm', label: 'CRM & Sales' },
                      { key: 'operations', label: 'Operations & Booking' },
                      { key: 'tracking', label: 'Live Tracking' },
                      { key: 'invoices', label: 'Invoices & Billing' },
                      { key: 'reports', label: 'Analytics & Reports' },
                      { key: 'ai_agent', label: 'AI Virtual Assistant' },
                    ].map((f) => (
                      <label 
                        key={f.key}
                        className="flex items-center gap-2 p-2 bg-[#18202C] rounded-xl border border-gray-800 cursor-pointer text-xs text-gray-200"
                      >
                        <input
                          type="checkbox"
                          checked={form.initial_features.includes(f.key)}
                          onChange={() => handleToggleFeature(f.key)}
                          className="accent-amber-400"
                        />
                        <span>{f.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Step 4: Review & Provision */}
            {wizardStep === 4 && (
              <div className="space-y-4 text-xs">
                <h3 className="text-sm font-bold text-amber-400">4. Review & Instant Provisioning</h3>
                
                <div className="bg-[#18202C] p-4 rounded-2xl border border-gray-800 space-y-2">
                  <div className="flex justify-between"><span className="text-gray-400">Company:</span> <strong className="text-white">{form.company_name}</strong></div>
                  <div className="flex justify-between"><span className="text-gray-400">Slug:</span> <span className="font-mono text-amber-300">{form.slug}</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Admin Account:</span> <span className="text-white">{form.admin_name} ({form.admin_email})</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">SaaS Plan:</span> <span className="text-white">{selectedPlan?.name} (₹{effectiveMonthly}/mo)</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Duration:</span> <span className="text-amber-400 font-bold">{form.subscription_duration_months} Months</span></div>
                  <div className="flex justify-between border-t border-gray-700 pt-2"><span className="text-gray-400 font-bold">Total Initial Amount:</span> <strong className="text-emerald-400 text-sm">₹{totalAmount.toLocaleString('en-IN')}</strong></div>
                </div>

                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-[11px]">
                  <strong>Automatic Lockout Policy:</strong> Account will remain active for {form.subscription_duration_months} months. If renewal payment is not received at the end of duration (+3 days grace period), tenant access will be automatically locked.
                </div>
              </div>
            )}

            {/* Navigation Controls */}
            <div className="flex items-center justify-between border-t border-gray-800 pt-4">
              <button
                type="button"
                onClick={() => setWizardStep(prev => Math.max(1, prev - 1))}
                disabled={wizardStep === 1}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold disabled:opacity-30"
              >
                Back
              </button>

              {wizardStep < 4 ? (
                <button
                  type="button"
                  onClick={() => setWizardStep(prev => Math.min(4, prev + 1))}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20"
                >
                  Continue →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCreateTenant}
                  disabled={submitting}
                  className="px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#090C10] rounded-xl text-xs font-black shadow-lg shadow-emerald-500/20 disabled:opacity-50"
                >
                  {submitting ? 'Provisioning...' : 'Provision Tenant Account'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
