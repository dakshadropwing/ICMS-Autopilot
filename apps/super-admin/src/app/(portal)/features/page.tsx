'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo } from '@/lib/api';
import {
  Sliders, RefreshCw, CheckCircle2, Settings, Search,
  Check, X, Truck, CreditCard, MessageSquare,
  Layers, AlertCircle, Save, ExternalLink, Loader2
} from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/ui';

interface FeatureCategory {
  id: string;
  name: string;
  icon: React.ElementType;
  items: { key: string; label: string; description: string; badge?: string }[];
}

const CATEGORIES: FeatureCategory[] = [
  {
    id: 'core', name: 'Core Platform Modules', icon: Layers,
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
    id: 'carriers', name: 'Carrier & Linehaul Integrations', icon: Truck,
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
    id: 'payments', name: 'Payment Gateways & Finance', icon: CreditCard,
    items: [
      { key: 'razorpay', label: 'Razorpay Online Checkout', description: 'UPI, cards, net banking with HMAC-SHA256 signature verification' },
      { key: 'cash_on_pickup', label: 'Cash on Pickup + OTP', description: '4-digit SMS OTP verification on collection by field staff' },
      { key: 'stripe', label: 'Stripe International Cards', description: 'Cross-border USD/EUR/GBP credit card processing' },
    ],
  },
  {
    id: 'messaging', name: 'Messaging & Notifications', icon: MessageSquare,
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
  const [featuresMap, setFeaturesMap] = useState<Record<number, Record<string, { enabled: boolean; config: string }>>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [configModal, setConfigModal] = useState<{
    tenantId: number; tenantName: string; featureKey: string; featureLabel: string; config: string;
  } | null>(null);
  const [modalConfigText, setModalConfigText] = useState('{}');
  const [configError, setConfigError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const tenantList = await superadminApi.listTenants();
      setTenants(tenantList);
      if (tenantList.length > 0 && selectedTenantId === null) setSelectedTenantId(tenantList[0].id);

      const fMap: Record<number, Record<string, { enabled: boolean; config: string }>> = {};
      await Promise.all(
        tenantList.map(async (t) => {
          try {
            const fList = await superadminApi.listFeatures(t.id);
            const tenantFlags: Record<string, { enabled: boolean; config: string }> = {};
            ALL_FEATURE_KEYS.forEach(k => { tenantFlags[k] = { enabled: true, config: '{}' }; });
            fList.forEach(f => { tenantFlags[f.feature_key] = { enabled: f.is_enabled, config: f.config || '{}' }; });
            fMap[t.id] = tenantFlags;
          } catch { /* ignore per-tenant failure */ }
        })
      );
      setFeaturesMap(fMap);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  useEffect(() => { loadData(); }, []);

  const filteredTenants = useMemo(() =>
    tenants.filter(t => {
      const matchSearch = t.company_name.toLowerCase().includes(search.toLowerCase()) || t.slug.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchSearch && matchStatus;
    }), [tenants, search, statusFilter]);

  const activeTenant = useMemo(() => tenants.find(t => t.id === selectedTenantId) || tenants[0] || null, [tenants, selectedTenantId]);

  const handleToggleFeature = async (tenantId: number, featureKey: string, currentEnabled: boolean) => {
    const newEnabled = !currentEnabled;
    setSavingKey(`${tenantId}_${featureKey}`);
    setFeaturesMap(prev => ({
      ...prev,
      [tenantId]: { ...(prev[tenantId] || {}), [featureKey]: { enabled: newEnabled, config: prev[tenantId]?.[featureKey]?.config || '{}' } },
    }));
    try {
      await superadminApi.updateFeature(tenantId, { feature_key: featureKey, is_enabled: newEnabled, config: featuresMap[tenantId]?.[featureKey]?.config || '{}' });
      showToast(`Updated "${featureKey}" for tenant`);
    } catch (err: unknown) {
      setFeaturesMap(prev => ({
        ...prev,
        [tenantId]: { ...(prev[tenantId] || {}), [featureKey]: { enabled: currentEnabled, config: prev[tenantId]?.[featureKey]?.config || '{}' } },
      }));
      alert(err instanceof Error ? err.message : 'Failed to update feature flag');
    } finally { setSavingKey(null); }
  };

  const handleBulkToggle = async (tenantId: number, keys: string[], enable: boolean) => {
    setSavingKey(`${tenantId}_bulk`);
    setFeaturesMap(prev => {
      const current = { ...(prev[tenantId] || {}) };
      keys.forEach(k => { current[k] = { enabled: enable, config: current[k]?.config || '{}' }; });
      return { ...prev, [tenantId]: current };
    });
    try {
      const payload = keys.map(k => ({ feature_key: k, is_enabled: enable, config: featuresMap[tenantId]?.[k]?.config || '{}' }));
      await superadminApi.batchUpdateFeatures(tenantId, payload);
      showToast(`${enable ? 'Enabled' : 'Disabled'} ${keys.length} flags successfully`);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed bulk update');
      loadData();
    } finally { setSavingKey(null); }
  };

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const openConfigModal = (tenantId: number, tenantName: string, featureKey: string, featureLabel: string) => {
    const curConfig = featuresMap[tenantId]?.[featureKey]?.config || '{}';
    let formatted = curConfig;
    try { formatted = JSON.stringify(JSON.parse(curConfig), null, 2); } catch { /* ignore */ }
    setConfigModal({ tenantId, tenantName, featureKey, featureLabel, config: curConfig });
    setModalConfigText(formatted);
    setConfigError(null);
  };

  const handleSaveModalConfig = async () => {
    if (!configModal) return;
    try {
      const parsed = JSON.parse(modalConfigText);
      const stringified = JSON.stringify(parsed);
      setSavingKey('modal_save');
      await superadminApi.updateFeature(configModal.tenantId, {
        feature_key: configModal.featureKey,
        is_enabled: featuresMap[configModal.tenantId]?.[configModal.featureKey]?.enabled ?? true,
        config: stringified,
      });
      setFeaturesMap(prev => ({
        ...prev,
        [configModal.tenantId]: {
          ...(prev[configModal.tenantId] || {}),
          [configModal.featureKey]: { enabled: prev[configModal.tenantId]?.[configModal.featureKey]?.enabled ?? true, config: stringified },
        },
      }));
      showToast(`Saved configuration for ${configModal.featureLabel}`);
      setConfigModal(null);
    } catch (err: unknown) {
      setConfigError(err instanceof Error ? err.message : 'Invalid JSON syntax');
    } finally { setSavingKey(null); }
  };

  return (
    <div className="space-y-5">
      {/* Success Toast */}
      {successToast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 60, background: 'var(--success-bg)', border: '1px solid var(--success-border)', color: 'var(--success-text)', padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, boxShadow: '0 4px 20px rgba(0,0,0,0.12)' }}>
          <CheckCircle2 size={15} />{successToast}
        </div>
      )}

      <PageHeader
        title="Tenant Feature Flags"
        subtitle="Enable, disable, and customize specific modules and courier/payment/messaging integrations per tenant"
        actions={
          <button onClick={loadData} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh All
          </button>
        }
      />

      {/* Filter Bar */}
      <div className="panel p-4" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 220px' }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
          <input type="text" placeholder="Search tenant by name or slug…" value={search} onChange={e => setSearch(e.target.value)} className="input" style={{ paddingLeft: 32 }} />
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {['all', 'active', 'trial', 'expired'].map(st => (
            <button key={st} onClick={() => setStatusFilter(st)} className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-secondary'}`} style={{ textTransform: 'capitalize' }}>{st}</button>
          ))}
        </div>
        {activeTenant && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Tenant:</span>
            <select value={selectedTenantId || ''} onChange={e => setSelectedTenantId(Number(e.target.value))} className="input" style={{ width: 'auto', fontWeight: 600 }}>
              {filteredTenants.map(t => (
                <option key={t.id} value={t.id}>{t.company_name} (/{t.slug})</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading feature flags…</span>
        </div>
      ) : !activeTenant ? (
        <div className="panel">
          <EmptyState icon={AlertCircle} title="No tenants match filter" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Tenant Card */}
          <div className="panel p-5" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 18, color: 'var(--text-1)' }}>
                {activeTenant.company_name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>{activeTenant.company_name}</h2>
                  <span className={`badge ${activeTenant.status === 'active' ? 'badge-success' : activeTenant.status === 'expired' ? 'badge-error' : 'badge-warning'}`}>{activeTenant.status}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                  <span style={{ fontFamily: 'monospace' }}>/{activeTenant.slug}</span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span>Plan: <strong style={{ color: 'var(--text-1)' }}>{activeTenant.plan_name || 'Standard'}</strong></span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span>{activeTenant.users_count} users</span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span>{activeTenant.shipments_count} shipments</span>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => handleBulkToggle(activeTenant.id, ALL_FEATURE_KEYS, true)} className="btn btn-secondary btn-sm" style={{ color: 'var(--success-text)', borderColor: 'var(--success-border)', background: 'var(--success-bg)' }}>
                <Check size={12} />Enable All
              </button>
              <button onClick={() => handleBulkToggle(activeTenant.id, ALL_FEATURE_KEYS, false)} className="btn btn-secondary btn-sm" style={{ color: 'var(--error-text)', borderColor: 'var(--error-border)', background: 'var(--error-bg)' }}>
                <X size={12} />Disable All
              </button>
              <Link href={`/tenants/${activeTenant.id}`} className="btn btn-secondary btn-sm">
                <ExternalLink size={12} />Tenant Details
              </Link>
            </div>
          </div>

          {/* Categories */}
          {CATEGORIES.map(cat => {
            const CatIcon = cat.icon;
            const catKeys = cat.items.map(i => i.key);
            const tenantFlags = featuresMap[activeTenant.id] || {};
            const enabledCount = catKeys.filter(k => tenantFlags[k]?.enabled ?? true).length;
            return (
              <div key={cat.id} className="panel overflow-hidden">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <CatIcon size={16} style={{ color: 'var(--text-3)' }} />
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-1)' }}>{cat.name}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-4)', fontFamily: 'monospace' }}>{enabledCount}/{cat.items.length} on</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => handleBulkToggle(activeTenant.id, catKeys, true)} className="btn btn-secondary btn-sm" style={{ fontSize: 11, color: 'var(--success-text)' }}>Enable All</button>
                    <button onClick={() => handleBulkToggle(activeTenant.id, catKeys, false)} className="btn btn-secondary btn-sm" style={{ fontSize: 11 }}>Disable All</button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', padding: 12, gap: 12 }}>
                  {cat.items.map(item => {
                    const isEnabled = tenantFlags[item.key]?.enabled ?? true;
                    const config = tenantFlags[item.key]?.config || '{}';
                    const hasCustomConfig = config && config !== '{}';
                    const isSaving = savingKey === `${activeTenant.id}_${item.key}` || savingKey === `${activeTenant.id}_bulk`;
                    return (
                      <div key={item.key} className="panel p-4" style={{ opacity: isEnabled ? 1 : 0.6, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                              <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-1)' }}>{item.label}</span>
                              {item.badge && <span className="badge badge-info" style={{ fontSize: 9 }}>{item.badge}</span>}
                              {hasCustomConfig && <span className="badge badge-neutral" style={{ fontSize: 9 }}>JSON Configured</span>}
                            </div>
                            <p style={{ fontSize: 11, color: 'var(--text-3)', lineHeight: 1.5 }}>{item.description}</p>
                            <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-4)', marginTop: 4 }}>{item.key}</div>
                          </div>
                          {/* Toggle */}
                          <button
                            onClick={() => handleToggleFeature(activeTenant.id, item.key, isEnabled)}
                            disabled={isSaving}
                            style={{ flexShrink: 0, position: 'relative', display: 'inline-flex', height: 22, width: 40, borderRadius: 11, border: 'none', cursor: isSaving ? 'wait' : 'pointer', background: isEnabled ? 'var(--success-text)' : 'var(--border-strong)', transition: 'background 0.2s', opacity: isSaving ? 0.5 : 1, padding: 0 }}
                          >
                            <span style={{ display: 'inline-block', height: 18, width: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'transform 0.2s', transform: isEnabled ? 'translateX(20px)' : 'translateX(2px)', margin: 2 }} />
                          </button>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 11 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: isEnabled ? 'var(--success-text)' : 'var(--border-strong)', display: 'inline-block' }} />
                            <span style={{ color: isEnabled ? 'var(--success-text)' : 'var(--text-4)', fontWeight: 600 }}>{isEnabled ? 'Active' : 'Disabled'}</span>
                          </div>
                          <button onClick={() => openConfigModal(activeTenant.id, activeTenant.company_name, item.key, item.label)} className="btn btn-ghost btn-sm" style={{ fontSize: 11 }}>
                            <Settings size={11} />JSON Config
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
      )}

      {/* JSON Config Modal */}
      {configModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-xl shadow-xl space-y-4">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 4 }}>
              <div>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Custom JSON Configuration</h3>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                  Tenant: <strong style={{ color: 'var(--text-1)' }}>{configModal.tenantName}</strong> · Feature: <strong style={{ color: 'var(--text-1)' }}>{configModal.featureLabel}</strong>
                </p>
              </div>
              <button onClick={() => setConfigModal(null)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <div>
              <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>
                <span>Config Parameters (JSON Object)</span>
                <span style={{ fontSize: 10, color: 'var(--text-4)', fontWeight: 400 }}>e.g. rate limits, custom credentials, endpoints</span>
              </label>
              <textarea
                rows={8}
                value={modalConfigText}
                onChange={e => { setModalConfigText(e.target.value); setConfigError(null); }}
                className="input"
                style={{ fontFamily: 'monospace', fontSize: 12, resize: 'vertical', lineHeight: 1.6 }}
                placeholder={'{\n  "custom_api_key": "xxx",\n  "max_sub_users": 20,\n  "sandbox": true\n}'}
              />
              {configError && (
                <div className="panel p-2.5 mt-2" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertCircle size={13} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: 'var(--error-text)' }}>{configError}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button type="button" onClick={() => setConfigModal(null)} className="btn btn-secondary">Cancel</button>
              <button type="button" onClick={handleSaveModalConfig} disabled={savingKey === 'modal_save'} className="btn btn-primary">
                {savingKey === 'modal_save' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                {savingKey === 'modal_save' ? 'Saving…' : 'Save Configuration'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
