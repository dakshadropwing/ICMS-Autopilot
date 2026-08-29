'use client';

import React, { useEffect, useState } from 'react';
import { 
  Network, Edit2, CheckCircle2, XCircle, AlertCircle, 
  ExternalLink, Key, Zap, RefreshCw, ShieldCheck, Activity
} from 'lucide-react';
import { superadminApi, GlobalIntegrationItem } from '@/lib/api';

export default function IntegrationsPage() {
  const [integrations, setIntegrations] = useState<GlobalIntegrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedInt, setSelectedInt] = useState<GlobalIntegrationItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; latency_ms: number } | null>(null);

  // Form State
  const [form, setForm] = useState({
    name: '',
    is_enabled: true,
    environment: 'sandbox',
    api_key: '',
    api_secret: '',
    account_number: '',
    meter_number: '',
    webhook_secret: '',
    supported_services: '*',
    supported_countries: '*',
  });

  const loadIntegrations = () => {
    setLoading(true);
    superadminApi.listIntegrations()
      .then(setIntegrations)
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const handleOpenConfig = (item: GlobalIntegrationItem) => {
    setSelectedInt(item);
    setTestResult(null);

    let parsedCreds: any = {};
    try {
      if (item.credentials_json) {
        parsedCreds = JSON.parse(item.credentials_json);
      }
    } catch (e) {
      parsedCreds = {};
    }

    setForm({
      name: item.name,
      is_enabled: item.is_enabled,
      environment: item.environment || 'sandbox',
      api_key: parsedCreds.api_key || '',
      api_secret: parsedCreds.api_secret || '',
      account_number: parsedCreds.account_number || '',
      meter_number: parsedCreds.meter_number || '',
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
    } catch (err: any) {
      alert(err.message || 'Failed to save credentials');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (!selectedInt) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await superadminApi.testIntegration(selectedInt.provider_code, {
        environment: form.environment,
        api_key: form.api_key,
        api_secret: form.api_secret,
        account_number: form.account_number,
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Connection handshake failed',
        latency_ms: 0,
      });
    } finally {
      setTesting(false);
    }
  };

  const categories = ['courier', 'payment', 'messaging'];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">Global Courier & Payment Gateways</h1>
          <p className="text-gray-400 text-xs mt-1">Configure live API credentials for FedEx, DHL, UPS, Aramex, Razorpay & Twilio</p>
        </div>
        <button
          onClick={loadIntegrations}
          className="flex items-center space-x-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold transition-colors border border-gray-700 self-start"
        >
          <RefreshCw size={14} />
          <span>Refresh Providers</span>
        </button>
      </div>

      {/* Categories */}
      {categories.map((cat) => {
        const catIntegrations = integrations.filter(i => i.category === cat);
        if (catIntegrations.length === 0) return null;

        return (
          <div key={cat} className="space-y-4">
            <h2 className="text-xs font-black uppercase tracking-wider text-amber-400">
              {cat === 'courier' ? 'International Linehauls & Express Carriers' :
               cat === 'payment' ? 'Payment Gateways & Settlement Pipelines' :
               'Transactional Messaging & Notifications'}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {catIntegrations.map((item) => (
                <div 
                  key={item.id}
                  className="bg-[#111620] border border-gray-800/80 hover:border-gray-700 rounded-3xl p-5 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl">
                          <Network size={18} />
                        </div>
                        <div>
                          <h3 className="font-bold text-sm text-white">{item.name}</h3>
                          <span className="text-[10px] font-mono text-gray-400">{item.provider_code}</span>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                        item.is_enabled ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-gray-800 text-gray-400'
                      }`}>
                        {item.is_enabled ? 'Active' : 'Disabled'}
                      </span>
                    </div>

                    <div className="space-y-2 text-xs text-gray-400 my-4 bg-[#18202C] p-3 rounded-2xl border border-gray-800">
                      <div className="flex justify-between">
                        <span>Environment:</span>
                        <span className="font-mono text-white capitalize">{item.environment}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Status:</span>
                        <span className={item.is_enabled ? 'text-emerald-400 font-bold' : 'text-gray-500'}>
                          {item.is_enabled ? 'Live Gateway Connected' : 'Unconfigured'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Updated:</span>
                        <span className="text-gray-400">{new Date(item.updated_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={() => handleOpenConfig(item)}
                      className="w-full flex items-center justify-center gap-2 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-xs font-bold transition-colors"
                    >
                      <Key size={13} />
                      <span>Configure API Credentials</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* DYNAMIC CREDENTIALS & HANDSHAKE TESTER MODAL */}
      {selectedInt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-white">Configure {selectedInt.name}</h2>
                <p className="text-xs text-gray-400 font-mono">{selectedInt.provider_code.toUpperCase()} Gateway Integration</p>
              </div>
              <button onClick={() => setSelectedInt(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Status</label>
                  <select
                    value={form.is_enabled ? 'true' : 'false'}
                    onChange={(e) => setForm(prev => ({ ...prev, is_enabled: e.target.value === 'true' }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  >
                    <option value="true">Enabled (Active)</option>
                    <option value="false">Disabled</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Environment</label>
                  <select
                    value={form.environment}
                    onChange={(e) => setForm(prev => ({ ...prev, environment: e.target.value }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  >
                    <option value="sandbox">Sandbox / Test</option>
                    <option value="production">Production (Live)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  API Key / Client ID *
                </label>
                <input
                  type="password"
                  placeholder="Enter API Key"
                  value={form.api_key}
                  onChange={(e) => setForm(prev => ({ ...prev, api_key: e.target.value }))}
                  className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs font-mono text-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  API Secret / Password *
                </label>
                <input
                  type="password"
                  placeholder="Enter API Secret or Private Key"
                  value={form.api_secret}
                  onChange={(e) => setForm(prev => ({ ...prev, api_secret: e.target.value }))}
                  className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                    Account / Shipper Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 51008742"
                    value={form.account_number}
                    onChange={(e) => setForm(prev => ({ ...prev, account_number: e.target.value }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                    Meter Number (FedEx) / Webhook Key
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 11904721"
                    value={form.meter_number}
                    onChange={(e) => setForm(prev => ({ ...prev, meter_number: e.target.value }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs font-mono text-white"
                  />
                </div>
              </div>

              {/* TEST CONNECTION HANDSHAKE */}
              <div className="p-4 bg-[#18202C] rounded-2xl border border-gray-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity size={16} className="text-amber-400" />
                    <span className="text-xs font-bold text-white">Connection Verification Handshake</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testing || !form.api_key}
                    className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold transition-all disabled:opacity-40"
                  >
                    {testing ? 'Testing...' : 'Test Connection'}
                  </button>
                </div>

                {testResult && (
                  <div className={`p-3 rounded-xl text-xs flex items-start gap-2.5 ${
                    testResult.success 
                      ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' 
                      : 'bg-red-500/10 border border-red-500/30 text-red-300'
                  }`}>
                    {testResult.success ? (
                      <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold">{testResult.message}</div>
                      {testResult.latency_ms > 0 && (
                        <div className="text-[10px] text-gray-400 mt-1">Roundtrip Latency: {testResult.latency_ms} ms</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setSelectedInt(null)}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20"
                >
                  {saving ? 'Saving Credentials...' : 'Save & Activate Integration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
