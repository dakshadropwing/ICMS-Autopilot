'use client';

import React, { useState, useEffect } from 'react';
import {
  CreditCard, CheckCircle2, AlertTriangle, ShieldAlert, Sparkles,
  Users, Package, UserCheck, ArrowUpRight, Clock, HelpCircle,
  Lock, Check, RefreshCw, Send, Zap, ChevronRight, X
} from 'lucide-react';
import { tenantApi, type TenantSubscriptionOverview, type SubscriptionPlanItem } from '@uniex/api-client';
import { Button } from '@uniex/shared-ui';
import PageIntro from './PageIntro';

const DEFAULT_PLANS: SubscriptionPlanItem[] = [
  { id: 1, name: 'Starter', code: 'starter', price_monthly: 2999, price_annual: 29990, max_users: 5, max_shipments_per_month: 500, max_customers: 1000, features: {}, is_active: true },
  { id: 2, name: 'Professional', code: 'professional', price_monthly: 7999, price_annual: 79990, max_users: 25, max_shipments_per_month: 5000, max_customers: 10000, features: {}, is_active: true },
  { id: 3, name: 'Enterprise', code: 'enterprise', price_monthly: 19999, price_annual: 199990, max_users: 200, max_shipments_per_month: 50000, max_customers: 100000, features: {}, is_active: true },
];

const FEATURE_CATALOG: { key: string; label: string; desc: string; starter: boolean; pro: boolean; ent: boolean }[] = [
  { key: 'operations', label: 'Core Operations', desc: 'Parcel booking, hub intake, bag tagging & linehaul manifest', starter: true, pro: true, ent: true },
  { key: 'tracking', label: 'Milestone Tracking', desc: 'Real-time multi-carrier tracking timeline & public checkpoints', starter: true, pro: true, ent: true },
  { key: 'invoices', label: 'GST Invoicing', desc: 'Automated tax invoicing, PDF aero-bills & cash reconciliation', starter: true, pro: true, ent: true },
  { key: 'reports', label: 'Analytics & Day-End', desc: 'Exportable operational analytics and hub performance metrics', starter: false, pro: true, ent: true },
  { key: 'crm', label: 'Sales CRM & Quotations', desc: 'Lead pipeline, followups, rate quoting & customer price rules', starter: false, pro: true, ent: true },
  { key: 'whatsapp_api', label: 'WhatsApp Notifications', desc: 'Automated WhatsApp alerts to receivers on booking & dispatch', starter: false, pro: true, ent: true },
  { key: 'custom_branding', label: 'White-Label Branding', desc: 'Custom domain hostname, logo, colors & portal styling', starter: false, pro: true, ent: true },
  { key: 'direct_thermal', label: 'Direct Thermal 4×6 AWB', desc: 'High-speed vector ZPL/EPL printing for industrial thermal printers', starter: false, pro: true, ent: true },
  { key: 'hub_sortation', label: 'Advanced Hub Sortation', desc: 'Barcode-driven MAWB bagging, cage tracking & linehaul manifests', starter: false, pro: true, ent: true },
  { key: 'developer_webhooks', label: 'Developer Webhooks & API', desc: 'Real-time outbound event hooks and API key authentication', starter: false, pro: false, ent: true },
];

export default function SubscriptionSection() {
  const [data, setData] = useState<TenantSubscriptionOverview | null>(null);
  const [availablePlans, setAvailablePlans] = useState<SubscriptionPlanItem[]>(DEFAULT_PLANS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Upgrade Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [targetPlan, setTargetPlan] = useState<string>('professional');
  const [contactPhone, setContactPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [upgradeSuccess, setUpgradeSuccess] = useState<string | null>(null);

  const loadSubscription = async () => {
    try {
      setLoading(true);
      setError(null);
      const [subRes, plansRes] = await Promise.all([
        tenantApi.getSubscription(),
        tenantApi.getPlans().catch((err) => {
          console.warn('Could not load dynamic plans, using defaults:', err);
          return DEFAULT_PLANS;
        }),
      ]);
      setData(subRes);
      if (plansRes && plansRes.length > 0) {
        setAvailablePlans(plansRes);
        // Default target plan to next tier up
        const nextPlan = plansRes.find(p => p.price_monthly > (subRes.price_monthly || 0));
        if (nextPlan) {
          setTargetPlan(nextPlan.code);
        } else if (plansRes.length > 1) {
          setTargetPlan(plansRes[1].code);
        }
      }
    } catch (err: any) {
      console.error('Failed to load subscription details:', err);
      setError(err?.message || 'Could not retrieve subscription overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubscription();
  }, []);

  const handleUpgradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = await tenantApi.requestUpgrade({
        target_plan_code: targetPlan,
        contact_phone: contactPhone,
        notes: notes,
      });
      setUpgradeSuccess(res.message);
      setTimeout(() => {
        setModalOpen(false);
        setUpgradeSuccess(null);
        setNotes('');
      }, 2500);
    } catch (err: any) {
      alert(err?.message || 'Failed to submit upgrade inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-[var(--text-secondary)]">
        <RefreshCw className="animate-spin mb-3 text-[var(--brand-primary)]" size={28} />
        <p className="text-xs font-semibold uppercase tracking-wider">Loading plan & quotas...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-300 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ShieldAlert size={20} />
            <p className="text-xs font-bold">{error || 'Unable to load subscription data.'}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={loadSubscription}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const shipmentPct = Math.min(100, Math.round((data.current_month_shipments / (data.max_shipments_per_month || 1)) * 100));
  const userPct = Math.min(100, Math.round((data.current_users_count / (data.max_users || 1)) * 100));
  const custPct = Math.min(100, Math.round((data.current_customers_count / (data.max_customers || 1)) * 100));

  const isExpired = data.status === 'expired' || (data.days_remaining !== null && data.days_remaining !== undefined && data.days_remaining <= 0);
  const isExpiringSoon = data.days_remaining !== null && data.days_remaining !== undefined && data.days_remaining > 0 && data.days_remaining <= 7;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageIntro
        icon={CreditCard}
        title="Subscription & SaaS Plan"
        description="Monitor your active software tier, quota consumption, and platform feature entitlements."
      />

      {/* Expiration Banner */}
      {isExpired && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-rose-800 dark:text-rose-200">
            <AlertTriangle className="shrink-0 text-rose-600 dark:text-rose-400" size={20} />
            <div>
              <p className="text-xs font-bold">Subscription Expired</p>
              <p className="text-[11px] opacity-80">Your subscription ended. Please renew to keep bookings and manifest generation active.</p>
            </div>
          </div>
          <Button size="sm" onClick={() => setModalOpen(true)} className="bg-rose-600 hover:bg-rose-700 text-white font-bold shrink-0">
            Renew License
          </Button>
        </div>
      )}

      {isExpiringSoon && !isExpired && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-amber-800 dark:text-amber-200">
            <Clock className="shrink-0 text-amber-600 dark:text-amber-400" size={20} />
            <div>
              <p className="text-xs font-bold">License Renews in {data.days_remaining} Days</p>
              <p className="text-[11px] opacity-80">Plan expiration date: {data.subscription_ends_at?.split('T')[0]}. Contact our sales desk for seamless renewal.</p>
            </div>
          </div>
          <Button size="sm" onClick={() => setModalOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0">
            Extend License
          </Button>
        </div>
      )}

      {/* Main Grid: Plan Summary & Quotas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Card 1: Active Tier */}
        <div className="p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--text-tertiary)]">Active SaaS Plan</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                data.status === 'active'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}>
                {data.status}
              </span>
            </div>

            <div>
              <h2 className="text-2xl font-black text-[var(--text-primary)] tracking-tight">{data.plan_name}</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 font-medium">B2B Logistics Cloud Platform</p>
            </div>

            <div className="pt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-[var(--text-primary)]">
                ₹{Number(data.price_monthly).toLocaleString('en-IN')}
              </span>
              <span className="text-xs font-semibold text-[var(--text-tertiary)]">/ month</span>
            </div>

            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2 text-xs">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Billing Frequency:</span>
                <span className="font-bold text-[var(--text-primary)] capitalize">{data.billing_cycle}</span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Renews On:</span>
                <span className="font-bold text-[var(--text-primary)]">{data.subscription_ends_at ? data.subscription_ends_at.split('T')[0] : 'Perpetual / Ongoing'}</span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Days Remaining:</span>
                <span className="font-bold text-[var(--text-primary)]">{data.days_remaining !== null && data.days_remaining !== undefined ? `${data.days_remaining} Days` : 'Unlimited'}</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
            <Button
              className="w-full justify-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold text-xs py-2.5 rounded-xl shadow-md cursor-pointer"
              onClick={() => setModalOpen(true)}
            >
              <Sparkles size={14} />
              Upgrade Tier
            </Button>
          </div>
        </div>

        {/* Card 2 & 3: Quota Meters */}
        <div className="lg:col-span-2 p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">Monthly Resource Consumption</h3>
              <p className="text-xs text-[var(--text-secondary)]">Track usage against your provisioned plan limits for this calendar month.</p>
            </div>
            <button
              onClick={loadSubscription}
              className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 font-bold cursor-pointer transition-colors"
            >
              <RefreshCw size={12} /> Refresh
            </button>
          </div>

          <div className="space-y-6">
            
            {/* Shipment Meter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                    <Package size={16} />
                  </div>
                  <div>
                    <span className="font-bold text-[var(--text-primary)] block">Monthly Booked Shipments</span>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Actual parcel bookings created this month</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-sm font-black text-[var(--text-primary)]">
                    {data.current_month_shipments.toLocaleString()}
                  </span>
                  <span className="text-xs text-[var(--text-tertiary)]"> / {data.max_shipments_per_month.toLocaleString()}</span>
                  <span className="text-[11px] block font-bold text-blue-600 dark:text-blue-400">{shipmentPct}% used</span>
                </div>
              </div>
              <div className="h-2.5 w-full bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    shipmentPct > 90 ? 'bg-rose-500' : shipmentPct > 70 ? 'bg-amber-500' : 'bg-blue-600'
                  }`}
                  style={{ width: `${shipmentPct}%` }}
                />
              </div>
            </div>

            {/* Staff Users Meter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
                    <UserCheck size={16} />
                  </div>
                  <div>
                    <span className="font-bold text-[var(--text-primary)] block">Staff & Operator Accounts</span>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Active dispatchers, managers, hub staff and admins</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-sm font-black text-[var(--text-primary)]">{data.current_users_count}</span>
                  <span className="text-xs text-[var(--text-tertiary)]"> / {data.max_users}</span>
                  <span className="text-[11px] block font-bold text-purple-600 dark:text-purple-400">{userPct}% used</span>
                </div>
              </div>
              <div className="h-2.5 w-full bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    userPct > 90 ? 'bg-rose-500' : userPct > 70 ? 'bg-amber-500' : 'bg-purple-600'
                  }`}
                  style={{ width: `${userPct}%` }}
                />
              </div>
            </div>

            {/* Customer Accounts Meter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                    <Users size={16} />
                  </div>
                  <div>
                    <span className="font-bold text-[var(--text-primary)] block">Active Customer Accounts</span>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Self-serve shippers and registered B2B clients</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-sm font-black text-[var(--text-primary)]">{data.current_customers_count}</span>
                  <span className="text-xs text-[var(--text-tertiary)]"> / {data.max_customers}</span>
                  <span className="text-[11px] block font-bold text-emerald-600 dark:text-emerald-400">{custPct}% used</span>
                </div>
              </div>
              <div className="h-2.5 w-full bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    custPct > 90 ? 'bg-rose-500' : custPct > 70 ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                  style={{ width: `${custPct}%` }}
                />
              </div>
            </div>

          </div>
        </div>

      </div>

      {/* Feature Entitlements Catalog */}
      <div className="p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">Platform Feature Entitlements</h3>
          <p className="text-xs text-[var(--text-secondary)]">Modules provisioned on your organization license. Upgrading unlocks enterprise integrations and automations.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-2">
          {FEATURE_CATALOG.map((f) => {
            const isEnabled = Boolean(data.features[f.key]);
            return (
              <div
                key={f.key}
                className={`p-4 rounded-2xl border transition-all ${
                  isEnabled
                    ? 'bg-[var(--bg-card)] border-[var(--border-subtle)]'
                    : 'bg-[var(--bg-tertiary)]/30 border-dashed border-[var(--border-subtle)] opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">{f.label}</span>
                  {isEnabled ? (
                    <span className="flex items-center gap-1 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                      <Check size={10} strokeWidth={3} /> Enabled
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] font-extrabold text-[var(--text-tertiary)] bg-[var(--bg-surface)] px-2 py-0.5 rounded-full border border-[var(--border-strong)]">
                      <Lock size={10} /> Locked
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Upgrade Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles size={18} className="text-[var(--brand-primary)]" />
                <h3 className="text-base font-bold text-[var(--text-primary)]">Upgrade Platform License</h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {upgradeSuccess ? (
              <div className="py-8 text-center space-y-3">
                <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 size={24} />
                </div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">{upgradeSuccess}</h4>
                <p className="text-xs text-[var(--text-secondary)]">An account executive has received your request and will follow up shortly.</p>
              </div>
            ) : (
              <form onSubmit={handleUpgradeSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2">Select Target Plan</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {availablePlans.map((plan) => {
                      const isCurrent = (data?.plan_code?.toLowerCase() === plan.code.toLowerCase()) ||
                                        (data?.plan_id === plan.id);
                      const isSelected = targetPlan === plan.code;

                      return (
                        <button
                          key={plan.id}
                          type="button"
                          disabled={isCurrent}
                          onClick={() => setTargetPlan(plan.code)}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            isCurrent
                              ? 'opacity-60 bg-[var(--bg-surface)] border-[var(--border-subtle)] cursor-not-allowed'
                              : isSelected
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 ring-1 ring-[var(--brand-primary)] cursor-pointer'
                              : 'border-[var(--border-strong)] bg-[var(--bg-card)] hover:border-[var(--text-secondary)] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="block text-xs font-black text-[var(--text-primary)]">{plan.name}</span>
                            {isCurrent && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--brand-primary)]/20 text-[var(--brand-primary)]">Current</span>
                            )}
                          </div>
                          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5 font-semibold">
                            ₹{Math.round(plan.price_monthly).toLocaleString('en-IN')} / mo
                          </span>
                          <span className="block text-[10px] text-[var(--brand-primary)] font-bold mt-1.5">
                            {plan.max_shipments_per_month.toLocaleString('en-IN')} shipments, {plan.max_users} staff
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">Direct Contact Phone</label>
                  <input
                    type="text"
                    required
                    placeholder="+91 98765 43210"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">Requirement Notes (Optional)</label>
                  <textarea
                    rows={3}
                    placeholder="Tell us about your estimated monthly parcel volume or custom integration needs..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] resize-none"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2.5 border-t border-[var(--border-subtle)]">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setModalOpen(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submitting}
                    className="bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold gap-2"
                  >
                    {submitting ? <RefreshCw className="animate-spin" size={14} /> : <Send size={14} />}
                    Submit Inquiry
                  </Button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

    </div>
  );
}
