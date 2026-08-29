'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Building2, ArrowLeft, KeyRound, CheckCircle2, 
  XCircle, ToggleLeft, ToggleRight, Settings, Send,
  Package, Users, ShieldAlert, Clock, Calendar, Check
} from 'lucide-react';
import { superadminApi, TenantInfo } from '@/lib/api';

export default function TenantDetailPage() {
  const params = useParams();
  const router = useRouter();
  const tenantId = Number(params?.id);

  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingConfig, setEditingConfig] = useState<{ key: string; is_enabled: boolean; config: string } | null>(null);
  const [savingFeature, setSavingFeature] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [notice, setNotice] = useState('');

  const loadTenant = () => {
    if (!tenantId) return;
    setLoading(true);
    superadminApi.getTenant(tenantId)
      .then(setTenant)
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadTenant();
  }, [tenantId]);

  const handleToggleFeature = async (featureKey: string, currentEnabled: boolean, currentConfig?: string) => {
    try {
      await superadminApi.updateFeature(tenantId, {
        feature_key: featureKey,
        is_enabled: !currentEnabled,
        config: currentConfig || '{}',
      });
      loadTenant();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle feature');
    }
  };

  const handleSaveFeatureConfig = async () => {
    if (!editingConfig) return;
    setSavingFeature(true);
    try {
      await superadminApi.updateFeature(tenantId, {
        feature_key: editingConfig.key,
        is_enabled: editingConfig.is_enabled,
        config: editingConfig.config,
      });
      setEditingConfig(null);
      loadTenant();
    } catch (err: any) {
      alert(err.message || 'Failed to update feature configuration');
    } finally {
      setSavingFeature(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!confirm(`Change tenant status to '${newStatus}'?`)) return;
    try {
      await superadminApi.updateTenantStatus(tenantId, newStatus);
      loadTenant();
    } catch (err: any) {
      alert(err.message || 'Status update failed');
    }
  };

  const handleImpersonate = async () => {
    try {
      const res = await superadminApi.impersonateTenant(tenantId);
      localStorage.setItem('icms_token', res.access_token);
      localStorage.setItem('icms_impersonating_tenant', JSON.stringify({ id: res.tenant_id, name: res.tenant_name }));
      window.location.href = '/admin';
    } catch (err: any) {
      alert(err.message || 'Impersonation failed');
    }
  };

  const handleSendReminder = async () => {
    setSendingReminder(true);
    try {
      const res = await superadminApi.sendAIReminder({
        tenant_id: tenantId,
        channel: 'all',
      });
      setNotice(`AI Renewal Reminder dispatched to ${res.tenant_name}!`);
      setTimeout(() => setNotice(''), 5000);
      loadTenant();
    } catch (err: any) {
      alert(err.message || 'Failed to send reminder');
    } finally {
      setSendingReminder(false);
    }
  };

  if (loading || !tenant) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-gray-400 text-sm">Loading tenant organization profile...</div>
      </div>
    );
  }

  const features = tenant.features || [
    { key: 'crm', enabled: true, config: '{}' },
    { key: 'operations', enabled: true, config: '{}' },
    { key: 'tracking', enabled: true, config: '{}' },
    { key: 'invoices', enabled: true, config: '{}' },
    { key: 'reports', enabled: true, config: '{}' },
    { key: 'ai_agent', enabled: false, config: '{"virtual_support": true, "lead_qualifier": true}' },
    { key: 'custom_branding', enabled: false, config: '{"whitelabel_domain": false}' },
    { key: 'whatsapp_api', enabled: false, config: '{"automated_awb_dispatch": true}' },
    { key: 'developer_webhooks', enabled: false, config: '{"max_endpoints": 5}' },
  ];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header Back Link */}
      <div className="flex items-center justify-between">
        <Link 
          href="/super-admin/tenants"
          className="inline-flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Back to Tenants Directory</span>
        </Link>
        <div className="flex items-center gap-3">
          <button
            onClick={handleSendReminder}
            disabled={sendingReminder}
            className="flex items-center space-x-2 px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
          >
            <Send size={14} />
            <span>{sendingReminder ? 'Sending...' : 'Send AI Reminder'}</span>
          </button>
          <button
            onClick={handleImpersonate}
            className="flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black transition-all shadow-lg shadow-amber-500/20"
          >
            <KeyRound size={14} />
            <span>Impersonate Tenant Admin</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center gap-3 text-emerald-300 text-xs font-bold">
          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Tenant Profile Banner */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
            <Building2 size={32} />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-black text-white">{tenant.company_name}</h1>
              <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                tenant.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                tenant.status === 'expired' ? 'bg-red-500/10 text-red-400 border border-red-500/20 font-black' :
                'bg-amber-500/10 text-amber-400 border border-amber-500/20'
              }`}>
                {tenant.status}
              </span>
            </div>
            <div className="text-xs font-mono text-amber-400 mt-1">slug: {tenant.slug} • ID #{tenant.id}</div>
            <p className="text-xs text-gray-400 mt-2">{tenant.email || 'No email'} • {tenant.phone || 'No phone'} • {tenant.city || 'India'}</p>
          </div>
        </div>

        {/* Status Actions */}
        <div className="flex items-center gap-2 self-start md:self-center">
          {['active', 'trial', 'expired', 'suspended'].map((st) => (
            <button
              key={st}
              onClick={() => handleStatusChange(st)}
              disabled={tenant.status === st}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-colors ${
                tenant.status === st 
                  ? 'bg-gray-800 text-gray-400 border border-gray-700 cursor-default' 
                  : 'bg-[#18202C] hover:bg-gray-700 text-gray-300 border border-gray-700/80'
              }`}
            >
              Set {st}
            </button>
          ))}
        </div>
      </div>

      {/* Subscription & Telemetry Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>SaaS Plan</span>
            <Package size={16} className="text-amber-400" />
          </div>
          <div className="text-lg font-black text-white">{tenant.plan_name || 'Professional'}</div>
          <div className="text-[11px] text-gray-400 mt-1">Tier Code: standard</div>
        </div>

        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Subscription Expiration</span>
            <Calendar size={16} className="text-amber-400" />
          </div>
          <div className="text-lg font-black text-white">
            {tenant.subscription_ends_at ? new Date(tenant.subscription_ends_at).toLocaleDateString() : 'Continuous'}
          </div>
          <div className="text-[11px] mt-1 font-semibold">
            {tenant.is_expired ? (
              <span className="text-red-400 font-bold">Locked (Payment Past Due)</span>
            ) : tenant.days_until_expiration !== null ? (
              <span className="text-amber-400">{tenant.days_until_expiration} days remaining</span>
            ) : (
              <span className="text-gray-400">Active</span>
            )}
          </div>
        </div>

        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Total Shipments</span>
            <Package size={16} className="text-blue-400" />
          </div>
          <div className="text-lg font-black text-white">{tenant.shipments_count || 0}</div>
          <div className="text-[11px] text-gray-400 mt-1">Booked AWBs</div>
        </div>

        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Platform Users</span>
            <Users size={16} className="text-emerald-400" />
          </div>
          <div className="text-lg font-black text-white">{tenant.users_count || 0}</div>
          <div className="text-[11px] text-gray-400 mt-1">Staff & Team accounts</div>
        </div>
      </div>

      {/* Feature Flags & Configurator */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-3xl p-6 sm:p-8 space-y-6">
        <div>
          <h2 className="text-base font-black text-white">Feature Flags & Module Entitlements</h2>
          <p className="text-xs text-gray-400 mt-1">Enable, disable, or provide custom JSON configuration parameters for this organization</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {features.map((feat: any) => {
            const isEnabled = feat.enabled !== undefined ? feat.enabled : feat.is_enabled;
            const fkey = feat.key || feat.feature_key;
            return (
              <div 
                key={fkey}
                className="bg-[#18202C] border border-gray-800 rounded-2xl p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-xs text-white capitalize">{fkey.replace(/_/g, ' ')}</span>
                    <button
                      onClick={() => handleToggleFeature(fkey, isEnabled, feat.config)}
                      className={`p-1 rounded-lg transition-colors ${isEnabled ? 'text-emerald-400' : 'text-gray-500'}`}
                      title={isEnabled ? 'Click to Disable' : 'Click to Enable'}
                    >
                      {isEnabled ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
                    </button>
                  </div>
                  <div className="text-[11px] font-mono text-gray-400 truncate">key: {fkey}</div>
                  <div className="text-[10px] text-gray-500 mt-2 font-mono truncate">
                    config: {feat.config || '{}'}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-700/60 flex items-center justify-between">
                  <span className={`text-[10px] font-bold uppercase ${isEnabled ? 'text-emerald-400' : 'text-gray-500'}`}>
                    {isEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                  <button
                    onClick={() => setEditingConfig({ key: fkey, is_enabled: isEnabled, config: feat.config || '{}' })}
                    className="flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 font-bold"
                  >
                    <Settings size={12} />
                    <span>Config JSON</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* EDIT FEATURE JSON CONFIG MODAL */}
      {editingConfig && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Configure Feature: <span className="text-amber-400 capitalize">{editingConfig.key.replace(/_/g, ' ')}</span>
              </h3>
              <button onClick={() => setEditingConfig(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            <div className="space-y-3">
              <label className="flex items-center gap-2 text-xs text-white">
                <input
                  type="checkbox"
                  checked={editingConfig.is_enabled}
                  onChange={(e) => setEditingConfig(prev => prev ? ({ ...prev, is_enabled: e.target.checked }) : null)}
                  className="accent-amber-400"
                />
                <span>Feature Enabled for Tenant</span>
              </label>

              <div>
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  Custom Feature Configuration (JSON)
                </label>
                <textarea
                  rows={5}
                  value={editingConfig.config}
                  onChange={(e) => setEditingConfig(prev => prev ? ({ ...prev, config: e.target.value }) : null)}
                  className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingConfig(null)}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveFeatureConfig}
                disabled={savingFeature}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20"
              >
                {savingFeature ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
