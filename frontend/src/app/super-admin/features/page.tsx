'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { 
  superadminApi, TenantInfo, GlobalIntegrationItem 
} from '@/lib/api';
import { 
  Sliders, RefreshCw, CheckCircle2, XCircle, Settings, ShieldCheck, 
  Search, Filter, Check, X, Truck, CreditCard, MessageSquare, 
  Cpu, Layers, Sparkles, AlertCircle, Save, Globe, Lock, ExternalLink
} from 'lucide-react';

interface FeatureCategory {
  id: string;
  name: string;
  icon: any;
  color: string;
  items: {
    key: string;
    label: string;
    description: string;
    badge?: string;
  }[];
}

const CATEGORIES: FeatureCategory[] = [
  {
    id: 'core',
    name: 'Core Platform Modules',
    icon: Layers,
    color: 'text-amber-400',
    items: [
      { key: 'crm', label: 'CRM & Sales Pipeline', description: 'Lead tracking, client followups, quotation generator' },
      { key: 'operations', label: 'Operations & Booking', description: '3-step shipment booking, run sheets, barcode scanner' },
      { key: 'tracking', label: 'Live Tracking Engine', description: 'Real-time public milestone tracking, AWB tracking widget' },
      { key: 'invoices', label: 'Invoices & Billing', description: 'Automated customs invoices, GST calculation, commercial docs' },
      { key: 'reports', label: 'Analytics & Day-End Reports', description: 'P&L reconciliations, gross margin reports, audit logs' },
      { key: 'ai_agent', label: 'AI Virtual Assistant', description: 'Automated customer support chatbot & rate assistant' },
      { key: 'custom_branding', label: 'White-Label Branding', description: 'Custom domain, tenant logo on AWBs, custom email headers' },
      { key: 'developer_webhooks', label: 'Developer Webhooks', description: 'Real-time REST webhooks for external ERP integrations' },
    ],
  },
  {
    id: 'carriers',
    name: 'Carrier & Linehaul Integrations',
    icon: Truck,
    color: 'text-blue-400',
    items: [
      { key: 'fedex', label: 'FedEx International', description: 'Direct FedEx API rate queries, label generation & pickups', badge: 'Carrier' },
      { key: 'dhl', label: 'DHL Express Worldwide', description: 'DHL Express API linehaul integration & live checkpoints', badge: 'Carrier' },
      { key: 'ups', label: 'UPS Worldwide', description: 'UPS rating and automated master AWB dispatch', badge: 'Carrier' },
      { key: 'aramex', label: 'Aramex Global', description: 'Middle East & worldwide courier gateway integration', badge: 'Carrier' },
      { key: 'bluedart', label: 'Blue Dart Express', description: 'Domestic & SAARC premium express delivery linehaul', badge: 'Carrier' },
      { key: 'dtdc', label: 'DTDC International', description: 'Global freight and cross-border packet network', badge: 'Carrier' },
    ],
  },
  {
    id: 'payments',
    name: 'Payment Gateways & Finance',
    icon: CreditCard,
    color: 'text-emerald-400',
    items: [
      { key: 'razorpay', label: 'Razorpay Online Checkout', description: 'UPI, cards, net banking with HMAC-SHA256 signature verification' },
      { key: 'cash_on_pickup', label: 'Cash on Pickup + OTP', description: '4-digit SMS OTP verification on collection by field staff' },
      { key: 'stripe', label: 'Stripe International Cards', description: 'Cross-border USD/EUR/GBP credit card processing' },
    ],
  },
  {
    id: 'messaging',
    name: 'Messaging & Notifications',
    icon: MessageSquare,
    color: 'text-purple-400',
    items: [
      { key: 'whatsapp_api', label: 'Twilio WhatsApp Direct', description: 'Automated milestone updates & PDF invoices sent to WhatsApp' },
      { key: 'twofactor_sms', label: '2Factor Primary SMS', description: 'High-priority transactional SMS for OTPs & pickup alerts' },
      { key: 'msg91_sms', label: 'MSG91 SMS Gateway', description: 'Fallback transactional SMS route for booking notifications' },
    ],
  },
];

const ALL_FEATURE_KEYS = CATEGORIES.flatMap(c => c.items.map(i => i.key));

export default function FeaturesPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedTenantId, setSelectedTenantId] = useState<number | null>(null);
  
  // Map of tenantId -> Record<featureKey, { enabled: boolean; config: string }>
  const [featuresMap, setFeaturesMap] = useState<Record<number, Record<string, { enabled: boolean; config: string }>>>({});
  
  // Saving states
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  
  // Modal for JSON config
  const [configModal, setConfigModal] = useState<{
    tenantId: number;
    tenantName: string;
    featureKey: string;
    featureLabel: string;
    config: string;
  } | null>(null);
  const [modalConfigText, setModalConfigText] = useState('{}');
  const [configError, setConfigError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const tenantList = await superadminApi.listTenants();
      setTenants(tenantList);
      
      if (tenantList.length > 0 && selectedTenantId === null) {
        setSelectedTenantId(tenantList[0].id);
      }

      // Load features for each tenant
      const fMap: Record<number, Record<string, { enabled: boolean; config: string }>> = {};
      
      await Promise.all(
        tenantList.map(async (t) => {
          try {
            const fList = await superadminApi.listFeatures(t.id);
            const tenantFlags: Record<string, { enabled: boolean; config: string }> = {};
            
            // Default all known features to enabled unless specified false
            ALL_FEATURE_KEYS.forEach((k) => {
              tenantFlags[k] = { enabled: true, config: '{}' };
            });

            // Override with stored DB records
            fList.forEach((f) => {
              tenantFlags[f.feature_key] = {
                enabled: f.is_enabled,
                config: f.config || '{}',
              };
            });

            fMap[t.id] = tenantFlags;
          } catch (e) {
            console.error(`Failed to load features for tenant ${t.id}`, e);
          }
        })
      );

      setFeaturesMap(fMap);
    } catch (e) {
      console.error('Failed to load tenants or features', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered tenants
  const filteredTenants = useMemo(() => {
    return tenants.filter((t) => {
      const matchSearch = t.company_name.toLowerCase().includes(search.toLowerCase()) || 
                          t.slug.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [tenants, search, statusFilter]);

  const activeTenant = useMemo(() => {
    return tenants.find((t) => t.id === selectedTenantId) || tenants[0] || null;
  }, [tenants, selectedTenantId]);

  // Toggle single feature flag
  const handleToggleFeature = async (tenantId: number, featureKey: string, currentEnabled: boolean) => {
    const newEnabled = !currentEnabled;
    const saveId = `${tenantId}_${featureKey}`;
    setSavingKey(saveId);

    // Optimistic UI update
    setFeaturesMap((prev) => ({
      ...prev,
      [tenantId]: {
        ...(prev[tenantId] || {}),
        [featureKey]: {
          enabled: newEnabled,
          config: prev[tenantId]?.[featureKey]?.config || '{}',
        },
      },
    }));

    try {
      await superadminApi.updateFeature(tenantId, {
        feature_key: featureKey,
        is_enabled: newEnabled,
        config: featuresMap[tenantId]?.[featureKey]?.config || '{}',
      });
      showToast(`Updated "${featureKey}" for tenant`);
    } catch (err: any) {
      // Revert optimistic update
      setFeaturesMap((prev) => ({
        ...prev,
        [tenantId]: {
          ...(prev[tenantId] || {}),
          [featureKey]: {
            enabled: currentEnabled,
            config: prev[tenantId]?.[featureKey]?.config || '{}',
          },
        },
      }));
      alert(err.message || 'Failed to update feature flag');
    } finally {
      setSavingKey(null);
    }
  };

  // Bulk enable / disable by category or all
  const handleBulkToggle = async (tenantId: number, keys: string[], enable: boolean) => {
    const saveId = `${tenantId}_bulk`;
    setSavingKey(saveId);

    // Optimistic update
    setFeaturesMap((prev) => {
      const current = { ...(prev[tenantId] || {}) };
      keys.forEach((k) => {
        current[k] = { enabled: enable, config: current[k]?.config || '{}' };
      });
      return { ...prev, [tenantId]: current };
    });

    try {
      const payload = keys.map((k) => ({
        feature_key: k,
        is_enabled: enable,
        config: featuresMap[tenantId]?.[k]?.config || '{}',
      }));
      await superadminApi.batchUpdateFeatures(tenantId, payload);
      showToast(`${enable ? 'Enabled' : 'Disabled'} ${keys.length} flags successfully`);
    } catch (err: any) {
      alert(err.message || 'Failed bulk update');
      loadData(); // Reload clean state
    } finally {
      setSavingKey(null);
    }
  };

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const openConfigModal = (tenantId: number, tenantName: string, featureKey: string, featureLabel: string) => {
    const curConfig = featuresMap[tenantId]?.[featureKey]?.config || '{}';
    let formatted = curConfig;
    try {
      formatted = JSON.stringify(JSON.parse(curConfig), null, 2);
    } catch (e) {}
    
    setConfigModal({
      tenantId,
      tenantName,
      featureKey,
      featureLabel,
      config: curConfig,
    });
    setModalConfigText(formatted);
    setConfigError(null);
  };

  const handleSaveModalConfig = async () => {
    if (!configModal) return;
    try {
      // Validate JSON
      const parsed = JSON.parse(modalConfigText);
      const stringified = JSON.stringify(parsed);

      setSavingKey('modal_save');
      await superadminApi.updateFeature(configModal.tenantId, {
        feature_key: configModal.featureKey,
        is_enabled: featuresMap[configModal.tenantId]?.[configModal.featureKey]?.enabled ?? true,
        config: stringified,
      });

      // Update state
      setFeaturesMap((prev) => ({
        ...prev,
        [configModal.tenantId]: {
          ...(prev[configModal.tenantId] || {}),
          [configModal.featureKey]: {
            enabled: prev[configModal.tenantId]?.[configModal.featureKey]?.enabled ?? true,
            config: stringified,
          },
        },
      }));

      showToast(`Saved configuration for ${configModal.featureLabel}`);
      setConfigModal(null);
    } catch (err: any) {
      setConfigError(err.message || 'Invalid JSON syntax');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto text-gray-200 pb-16">
      {/* Toast Notification */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center space-x-2 animate-in fade-in slide-in-from-bottom-5">
          <CheckCircle2 size={18} />
          <span className="text-xs font-bold">{successToast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Sliders size={18} />
            </span>
            <h1 className="text-2xl font-black text-white tracking-tight">Tenant Feature & Integration Flags</h1>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Enable, disable, and customize specific modules and courier/payment/SMS integrations for every tenant organization
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center space-x-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold transition-colors border border-gray-700 self-start"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-amber-400' : ''} />
            <span>Refresh All</span>
          </button>
        </div>
      </div>

      {/* Tenant Selector & Filter Bar */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-4 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              placeholder="Search tenant by name or slug..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[#18202C] border border-gray-700/80 rounded-xl pl-9 pr-3.5 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex items-center space-x-1 bg-[#18202C] p-1 rounded-xl border border-gray-800">
            {['all', 'active', 'trial', 'expired'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                  statusFilter === st 
                    ? 'bg-amber-500 text-black shadow' 
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {activeTenant && (
          <div className="flex items-center space-x-2">
            <span className="text-xs text-gray-400">Viewing Tenant:</span>
            <select
              value={selectedTenantId || ''}
              onChange={(e) => setSelectedTenantId(Number(e.target.value))}
              className="bg-[#18202C] border border-amber-500/40 text-amber-400 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              {filteredTenants.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#111620] text-white">
                  {t.company_name} (/{t.slug})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="py-24 text-center text-gray-500 bg-[#111620] border border-gray-800/80 rounded-3xl">
          <RefreshCw className="animate-spin mx-auto text-amber-400 mb-3" size={28} />
          <span className="text-sm font-medium">Loading feature and integration flags...</span>
        </div>
      ) : !activeTenant ? (
        <div className="py-20 text-center text-gray-400 bg-[#111620] border border-gray-800/80 rounded-3xl">
          <AlertCircle size={32} className="mx-auto text-amber-400/80 mb-2" />
          <p className="font-bold text-sm">No tenants match the current search filter.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Tenant Overview Card */}
          <div className="bg-gradient-to-r from-[#141B26] to-[#10141C] border border-gray-800/80 rounded-3xl p-6 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-xl shrink-0">
                {activeTenant.company_name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center space-x-3">
                  <h2 className="text-xl font-black text-white">{activeTenant.company_name}</h2>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    activeTenant.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                    activeTenant.status === 'expired' ? 'bg-red-500/10 text-red-400 border border-red-500/20' :
                    'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  }`}>
                    {activeTenant.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400 mt-1">
                  <span className="font-mono text-amber-400">/{activeTenant.slug}</span>
                  <span>•</span>
                  <span>Plan: <strong className="text-white">{activeTenant.plan_name || 'Standard'}</strong></span>
                  <span>•</span>
                  <span>Total Users: <strong className="text-white">{activeTenant.users_count}</strong></span>
                  <span>•</span>
                  <span>Shipments: <strong className="text-white">{activeTenant.shipments_count}</strong></span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
              <button
                onClick={() => handleBulkToggle(activeTenant.id, ALL_FEATURE_KEYS, true)}
                className="px-3.5 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5"
              >
                <Check size={13} />
                <span>Enable All</span>
              </button>
              <button
                onClick={() => handleBulkToggle(activeTenant.id, ALL_FEATURE_KEYS, false)}
                className="px-3.5 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5"
              >
                <X size={13} />
                <span>Disable All</span>
              </button>
              <Link
                href={`/super-admin/tenants/${activeTenant.id}`}
                className="px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5"
              >
                <ExternalLink size={13} />
                <span>Tenant Details</span>
              </Link>
            </div>
          </div>

          {/* Feature Categories Grid */}
          <div className="space-y-6">
            {CATEGORIES.map((cat) => {
              const CatIcon = cat.icon;
              const catKeys = cat.items.map((i) => i.key);
              const tenantFlags = featuresMap[activeTenant.id] || {};
              const enabledCount = catKeys.filter((k) => tenantFlags[k]?.enabled ?? true).length;

              return (
                <div 
                  key={cat.id} 
                  className="bg-[#111620] border border-gray-800/80 rounded-3xl p-6 shadow-xl space-y-4"
                >
                  {/* Category Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-800/80">
                    <div className="flex items-center space-x-3">
                      <div className={`p-2 rounded-xl bg-gray-900 border border-gray-800 ${cat.color}`}>
                        <CatIcon size={18} />
                      </div>
                      <div>
                        <h3 className="font-bold text-white text-base flex items-center gap-2">
                          {cat.name}
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 font-mono">
                            {enabledCount} / {cat.items.length} Enabled
                          </span>
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => handleBulkToggle(activeTenant.id, catKeys, true)}
                        className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 px-2 py-1 bg-emerald-500/5 hover:bg-emerald-500/10 rounded-lg transition-colors border border-emerald-500/20"
                      >
                        Enable Section
                      </button>
                      <button
                        onClick={() => handleBulkToggle(activeTenant.id, catKeys, false)}
                        className="text-[11px] font-bold text-gray-400 hover:text-gray-300 px-2 py-1 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors border border-gray-700"
                      >
                        Disable Section
                      </button>
                    </div>
                  </div>

                  {/* Feature Items List */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                    {cat.items.map((item) => {
                      const isEnabled = tenantFlags[item.key]?.enabled ?? true;
                      const config = tenantFlags[item.key]?.config || '{}';
                      const hasCustomConfig = config && config !== '{}';
                      const isSaving = savingKey === `${activeTenant.id}_${item.key}` || savingKey === `${activeTenant.id}_bulk`;

                      return (
                        <div
                          key={item.key}
                          className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
                            isEnabled
                              ? 'bg-[#151D28] border-gray-700/80 shadow-md'
                              : 'bg-[#0E1219]/60 border-gray-800/50 opacity-60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center space-x-2">
                                <span className="font-bold text-white text-xs">{item.label}</span>
                                {item.badge && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                    {item.badge}
                                  </span>
                                )}
                                {hasCustomConfig && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                                    JSON Configured
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-gray-400 leading-relaxed">{item.description}</p>
                              <div className="text-[10px] font-mono text-gray-500">key: {item.key}</div>
                            </div>

                            {/* Toggle Switch */}
                            <button
                              onClick={() => handleToggleFeature(activeTenant.id, item.key, isEnabled)}
                              disabled={isSaving}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                isEnabled ? 'bg-emerald-500' : 'bg-gray-700'
                              } ${isSaving ? 'opacity-50 cursor-wait' : ''}`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                                  isEnabled ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {/* Footer Actions */}
                          <div className="flex items-center justify-between pt-2 border-t border-gray-800/60 text-[11px]">
                            <div className="flex items-center space-x-1.5">
                              <span className={`w-2 h-2 rounded-full ${isEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-gray-600'}`} />
                              <span className={`font-semibold ${isEnabled ? 'text-emerald-400' : 'text-gray-500'}`}>
                                {isEnabled ? 'Active for Tenant' : 'Disabled'}
                              </span>
                            </div>

                            <button
                              onClick={() => openConfigModal(activeTenant.id, activeTenant.company_name, item.key, item.label)}
                              className="flex items-center space-x-1 text-gray-400 hover:text-amber-400 px-2 py-1 rounded-lg hover:bg-gray-800 transition-colors font-medium"
                            >
                              <Settings size={12} />
                              <span>Custom JSON Config</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* JSON Config Modal */}
      {configModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-[#111620] border border-gray-700 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base">Custom JSON Configuration</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Tenant: <strong className="text-white">{configModal.tenantName}</strong> • Feature: <strong className="text-amber-400">{configModal.featureLabel}</strong>
                </p>
              </div>
              <button
                onClick={() => setConfigModal(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-gray-300 flex items-center justify-between">
                <span>Config Parameters (JSON Object)</span>
                <span className="text-[10px] text-gray-500 font-normal">e.g. rate limits, custom credentials, endpoints</span>
              </label>
              <textarea
                rows={8}
                value={modalConfigText}
                onChange={(e) => {
                  setModalConfigText(e.target.value);
                  setConfigError(null);
                }}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-3 text-xs font-mono text-amber-300 focus:outline-none focus:border-amber-400 leading-relaxed"
                placeholder='{\n  "custom_api_key": "xxx",\n  "max_sub_users": 20,\n  "sandbox": true\n}'
              />
              {configError && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium flex items-center space-x-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{configError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-800">
              <button
                type="button"
                onClick={() => setConfigModal(null)}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveModalConfig}
                disabled={savingKey === 'modal_save'}
                className="flex items-center space-x-1.5 px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black rounded-xl text-xs font-black transition-all shadow-lg shadow-amber-500/20 disabled:opacity-50"
              >
                <Save size={14} />
                <span>{savingKey === 'modal_save' ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
