'use client';

import React, { useEffect, useState } from 'react';
import { Network, Edit2, CheckCircle2, XCircle, Key, RefreshCw, Activity, X, Loader2, Eye, EyeOff, Copy, Check } from 'lucide-react';
import { superadminApi, GlobalIntegrationItem } from '@/lib/api';
import { PageHeader, EmptyState, ErrorState, SkeletonCard, InlineErrorPanel } from '@/components/ui';

export default function IntegrationsPage() {
  const [integrations, setIntegrations] = useState<GlobalIntegrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedInt, setSelectedInt] = useState<GlobalIntegrationItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; latency_ms: number } | null>(null);
  const [revealApiKey, setRevealApiKey] = useState(false);
  const [revealApiSecret, setRevealApiSecret] = useState(false);
  const [revealWebhook, setRevealWebhook] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [form, setForm] = useState({
    name: '', is_enabled: true, environment: 'sandbox',
    api_key: '', api_secret: '', account_number: '', meter_number: '',
    webhook_secret: '', supported_services: '*', supported_countries: '*',
  });

  const loadIntegrations = () => {
    setLoading(true); setError('');
    superadminApi.listIntegrations()
      .then(setIntegrations)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load integrations'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadIntegrations(); }, []);

  const handleOpenConfig = (item: GlobalIntegrationItem) => {
    setSelectedInt(item);
    setTestResult(null);
    let parsedCreds: Record<string, string> = {};
    try { if (item.credentials_json) parsedCreds = JSON.parse(item.credentials_json); } catch {}
    setForm({
      name: item.name, is_enabled: item.is_enabled, environment: item.environment || 'sandbox',
      api_key: parsedCreds.api_key || '', api_secret: parsedCreds.api_secret || '',
      account_number: parsedCreds.account_number || '', meter_number: parsedCreds.meter_number || '',
      webhook_secret: parsedCreds.webhook_secret || '',
      supported_services: item.supported_services || '*',
      supported_countries: item.supported_countries || '*',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInt) return;
    setSaving(true);
    try {
      await superadminApi.updateIntegration(selectedInt.provider_code, form);
      setSelectedInt(null);
      loadIntegrations();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to save credentials');
    } finally { setSaving(false); }
  };

  const handleTestConnection = async () => {
    if (!selectedInt) return;
    setTesting(true); setTestResult(null);
    try {
      const res = await superadminApi.testIntegration(selectedInt.provider_code, {
        environment: form.environment, api_key: form.api_key,
        api_secret: form.api_secret, account_number: form.account_number,
      });
      setTestResult(res);
    } catch (err: unknown) {
      setTestResult({ success: false, message: err instanceof Error ? err.message : 'Connection failed', latency_ms: 0 });
    } finally { setTesting(false); }
  };

  const categoryLabel = (cat: string) =>
    cat === 'courier' ? 'Linehaul & Carrier Integrations' :
    cat === 'payment' ? 'Payment Gateways' :
    'Messaging & Notifications';

  const inp = 'input';
  const lbl = 'block text-xs font-semibold uppercase tracking-wider text-[var(--text-3)] mb-1.5';

  return (
    <div className="space-y-6">
      <InlineErrorPanel message={actionError} onDismiss={() => setActionError(null)} />
      <PageHeader
        title="Integrations"
        subtitle="Configure API credentials for FedEx, DHL, UPS, Razorpay, Twilio, and more"
        actions={
          <button onClick={loadIntegrations} className="btn btn-secondary">
            <RefreshCw size={13} />Refresh
          </button>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={loadIntegrations} />
      ) : loading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
          {[1,2,3,4,5,6].map(i => <SkeletonCard key={i} />)}
        </div>
      ) : integrations.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Network} title="No integrations configured" description="Integrations will appear here once set up." />
        </div>
      ) : (
        ['courier', 'payment', 'messaging'].map(cat => {
          const items = integrations.filter(i => i.category === cat);
          if (!items.length) return null;
          return (
            <div key={cat} className="space-y-3">
              <h2 style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)' }}>
                {categoryLabel(cat)}
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
                {items.map(item => (
                  <div key={item.id} className="panel p-4" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Network size={15} style={{ color: 'var(--text-3)' }} />
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)' }}>{item.name}</div>
                          <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-3)' }}>{item.provider_code}</div>
                        </div>
                      </div>
                      <span className={item.is_enabled ? 'badge badge-success' : 'badge badge-neutral'}>
                        {item.is_enabled ? 'Active' : 'Off'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-3)', background: 'var(--surface-subtle)', borderRadius: 6, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Environment</span>
                        <span style={{ fontWeight: 500, color: 'var(--text-2)', textTransform: 'capitalize' }}>{item.environment}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Updated</span>
                        <span style={{ fontWeight: 500, color: 'var(--text-2)' }}>{new Date(item.updated_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <button onClick={() => handleOpenConfig(item)} className="btn btn-secondary w-full justify-center" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Key size={13} />Configure Credentials
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}

      {/* Config Modal */}
      {selectedInt && (
        <div className="modal-overlay">
          <div className="modal-panel p-6 max-w-xl shadow-xl">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>Configure {selectedInt.name}</h2>
                <p style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-3)', marginTop: 2 }}>{selectedInt.provider_code.toUpperCase()} · B2B Credential Vault</p>
              </div>
              <button onClick={() => setSelectedInt(null)} className="btn btn-ghost btn-sm p-1.5"><X size={15} /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Status</label>
                  <select className={inp} value={form.is_enabled ? 'true' : 'false'} onChange={e => setForm(p => ({ ...p, is_enabled: e.target.value === 'true' }))}>
                    <option value="true">Enabled</option>
                    <option value="false">Disabled</option>
                  </select>
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Environment</label>
                  <select className={inp} value={form.environment} onChange={e => setForm(p => ({ ...p, environment: e.target.value }))}>
                    <option value="sandbox">Sandbox / Staging</option>
                    <option value="production">Production (Live)</option>
                  </select>
                </div>
              </div>

              {/* API Key with Reveal & Copy */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label className={lbl} style={{ color: 'var(--text-2)', marginBottom: 0 }}>API Key / Client ID</label>
                  <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Strictly encrypted in vault</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className={inp}
                    type={revealApiKey ? 'text' : 'password'}
                    maxLength={256}
                    placeholder="Enter API Key / Client ID"
                    value={form.api_key}
                    onChange={e => setForm(p => ({ ...p, api_key: e.target.value }))}
                    style={{ fontFamily: 'monospace', flex: 1 }}
                  />
                  <button
                    type="button"
                    onClick={() => setRevealApiKey(!revealApiKey)}
                    className="btn btn-secondary btn-sm"
                    title={revealApiKey ? 'Hide Secret' : 'Reveal Secret'}
                    style={{ padding: '0 10px' }}
                  >
                    {revealApiKey ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (form.api_key) {
                        navigator.clipboard.writeText(form.api_key);
                        setCopiedKey(true);
                        setTimeout(() => setCopiedKey(false), 2000);
                      }
                    }}
                    className="btn btn-secondary btn-sm"
                    title="Copy API Key"
                    style={{ padding: '0 10px' }}
                  >
                    {copiedKey ? <Check size={13} style={{ color: 'var(--success-text)' }} /> : <Copy size={13} />}
                  </button>
                </div>
              </div>

              {/* API Secret with Reveal & Copy */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label className={lbl} style={{ color: 'var(--text-2)', marginBottom: 0 }}>API Secret / Private Password</label>
                  <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Carrier HMAC auth token</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className={inp}
                    type={revealApiSecret ? 'text' : 'password'}
                    maxLength={256}
                    placeholder="Enter API Secret / Password"
                    value={form.api_secret}
                    onChange={e => setForm(p => ({ ...p, api_secret: e.target.value }))}
                    style={{ fontFamily: 'monospace', flex: 1 }}
                  />
                  <button
                    type="button"
                    onClick={() => setRevealApiSecret(!revealApiSecret)}
                    className="btn btn-secondary btn-sm"
                    title={revealApiSecret ? 'Hide Secret' : 'Reveal Secret'}
                    style={{ padding: '0 10px' }}
                  >
                    {revealApiSecret ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (form.api_secret) {
                        navigator.clipboard.writeText(form.api_secret);
                        setCopiedSecret(true);
                        setTimeout(() => setCopiedSecret(false), 2000);
                      }
                    }}
                    className="btn btn-secondary btn-sm"
                    title="Copy API Secret"
                    style={{ padding: '0 10px' }}
                  >
                    {copiedSecret ? <Check size={13} style={{ color: 'var(--success-text)' }} /> : <Copy size={13} />}
                  </button>
                </div>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Account Number</label>
                  <input className={inp} type="text" maxLength={256} placeholder="e.g. 51008742" value={form.account_number} onChange={e => setForm(p => ({ ...p, account_number: e.target.value }))} style={{ fontFamily: 'monospace' }} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Meter / Webhook Key</label>
                  <input className={inp} type="text" maxLength={256} placeholder="e.g. 11904721" value={form.meter_number} onChange={e => setForm(p => ({ ...p, meter_number: e.target.value }))} style={{ fontFamily: 'monospace' }} />
                </div>
              </div>

              {/* Webhook Secret with Reveal & Copy */}
              <div>
                <label className={lbl} style={{ color: 'var(--text-2)' }}>Inbound Webhook Verification Secret</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className={inp}
                    type={revealWebhook ? 'text' : 'password'}
                    maxLength={256}
                    placeholder="Used to cryptographically verify inbound webhook signatures"
                    value={form.webhook_secret}
                    onChange={e => setForm(p => ({ ...p, webhook_secret: e.target.value }))}
                    style={{ fontFamily: 'monospace', flex: 1 }}
                  />
                  <button
                    type="button"
                    onClick={() => setRevealWebhook(!revealWebhook)}
                    className="btn btn-secondary btn-sm"
                    title={revealWebhook ? 'Hide Secret' : 'Reveal Secret'}
                    style={{ padding: '0 10px' }}
                  >
                    {revealWebhook ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (form.webhook_secret) {
                        navigator.clipboard.writeText(form.webhook_secret);
                        setCopiedWebhook(true);
                        setTimeout(() => setCopiedWebhook(false), 2000);
                      }
                    }}
                    className="btn btn-secondary btn-sm"
                    title="Copy Webhook Secret"
                    style={{ padding: '0 10px' }}
                  >
                    {copiedWebhook ? <Check size={13} style={{ color: 'var(--success-text)' }} /> : <Copy size={13} />}
                  </button>
                </div>
              </div>

              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Supported Services</label>
                  <input className={inp} type="text" maxLength={256} placeholder="* for all, or comma-separated codes" value={form.supported_services} onChange={e => setForm(p => ({ ...p, supported_services: e.target.value }))} style={{ fontFamily: 'monospace' }} />
                </div>
                <div>
                  <label className={lbl} style={{ color: 'var(--text-2)' }}>Supported Countries</label>
                  <input className={inp} type="text" maxLength={256} placeholder="* for all, or comma-separated ISO codes" value={form.supported_countries} onChange={e => setForm(p => ({ ...p, supported_countries: e.target.value }))} style={{ fontFamily: 'monospace' }} />
                </div>
              </div>

              {/* Test connection */}
              <div className="panel p-4 space-y-3">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Activity size={14} style={{ color: 'var(--text-3)' }} />
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)' }}>Connection Test</span>
                  </div>
                  <button type="button" onClick={handleTestConnection} disabled={testing || !form.api_key} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    {testing && <Loader2 size={11} className="animate-spin" />}
                    {testing ? 'Testing…' : 'Test Connection'}
                  </button>
                </div>
                {testResult && (
                  <div className="flex items-start gap-3 p-3 rounded-md" style={{
                    background: testResult.success ? 'var(--success-bg)' : 'var(--error-bg)',
                    border: `1px solid ${testResult.success ? 'var(--success-border)' : 'var(--error-border)'}`,
                    color: testResult.success ? 'var(--success-text)' : 'var(--error-text)',
                    fontSize: 12,
                  }}>
                    {testResult.success ? <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} /> : <XCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />}
                    <div>
                      <div style={{ fontWeight: 600 }}>{testResult.message}</div>
                      {testResult.latency_ms > 0 && <div style={{ fontSize: 12, marginTop: 2, opacity: 0.9 }}>Latency: {testResult.latency_ms}ms</div>}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <button type="button" onClick={() => setSelectedInt(null)} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving && <Loader2 size={13} className="animate-spin" />}
                  {saving ? 'Saving…' : 'Save & Activate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
