'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  developerApi,
  getApiBaseUrl,
  type ApiKeyItem,
  type ApiKeyCreatedItem,
  type WebhookItem,
  type WebhookDeliveryLogItem,
  type DeveloperOverview,
} from '@uniex/api-client';
import {
  Key,
  Send,
  Plus,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Zap,
  Clock,
  ShieldCheck,
  Code2,
  Terminal,
  ExternalLink,
  ChevronRight,
  Eye,
  EyeOff,
  Power,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';

/** Copy text even where the async clipboard API is unavailable (plain http, older browsers). */
function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error('copy failed'));
    } catch (e) { reject(e); }
  });
}

/** Modals render on document.body so they stay centred on the screen however the page is laid out. */
function ModalPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

export default function DeveloperSettingsPanel() {
  const apiBase = getApiBaseUrl();
  const [overview, setOverview] = useState<DeveloperOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Key creation modal state
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>(['shipments:read', 'rates:read']);
  const [newKeyExpiry, setNewKeyExpiry] = useState<number | undefined>(30);
  const [keyCreating, setKeyCreating] = useState(false);
  const [createdKeyData, setCreatedKeyData] = useState<ApiKeyCreatedItem | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);

  // Webhook creation modal state
  const [showWhModal, setShowWhModal] = useState(false);
  const [whUrl, setWhUrl] = useState('');
  const [whDesc, setWhDesc] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>([
    'shipment.created',
    'shipment.status_updated',
    'shipment.delivered',
    'ndr.raised',
  ]);
  const [whCreating, setWhCreating] = useState(false);

  // Test ping & logs state
  const [pingingId, setPingingId] = useState<number | null>(null);
  const [pingResult, setPingResult] = useState<{ id: number; log: WebhookDeliveryLogItem } | null>(null);
  const [activeLogSub, setActiveLogSub] = useState<WebhookItem | null>(null);
  const [deliveryLogs, setDeliveryLogs] = useState<WebhookDeliveryLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [copiedSecretId, setCopiedSecretId] = useState<number | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await developerApi.getOverview();
      setOverview(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load developer configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle Key creation
  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;

    setKeyCreating(true);
    try {
      const created = await developerApi.createApiKey({
        name: newKeyName.trim(),
        scopes: newKeyScopes,
        expires_in_days: newKeyExpiry || undefined,
      });
      setCreatedKeyData(created);
      setShowKeyModal(false);
      setNewKeyName('');
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to generate API Key');
    } finally {
      setKeyCreating(false);
    }
  };

  const handleRevokeKey = async (id: number) => {
    if (!confirm('Are you sure you want to revoke this API key? External systems using it will immediately lose access.')) {
      return;
    }
    try {
      await developerApi.revokeApiKey(id);
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke key');
    }
  };

  const handleToggleKey = async (id: number) => {
    try {
      await developerApi.toggleApiKey(id);
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to toggle key status');
    }
  };

  // Handle Webhook creation
  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whUrl.trim()) return;

    setWhCreating(true);
    try {
      await developerApi.createWebhook({
        url: whUrl.trim(),
        description: whDesc.trim() || undefined,
        events: whEvents.length > 0 ? whEvents : ['*'],
      });
      setShowWhModal(false);
      setWhUrl('');
      setWhDesc('');
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to register webhook endpoint');
    } finally {
      setWhCreating(false);
    }
  };

  const handleDeleteWebhook = async (id: number) => {
    if (!confirm('Are you sure you want to delete this webhook subscription?')) return;
    try {
      await developerApi.deleteWebhook(id);
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete webhook');
    }
  };

  const handleTestPing = async (id: number) => {
    setPingingId(id);
    setPingResult(null);
    try {
      const logs = await developerApi.testWebhookPing(id);
      if (logs && logs.length > 0) {
        setPingResult({ id, log: logs[0] });
      }
    } catch (err: any) {
      setError(err?.message || 'Test ping failed');
    } finally {
      setPingingId(null);
    }
  };

  const handleOpenLogs = async (sub: WebhookItem) => {
    setActiveLogSub(sub);
    setLogsLoading(true);
    try {
      const logs = await developerApi.getWebhookLogs(sub.id);
      setDeliveryLogs(logs);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch delivery logs');
    } finally {
      setLogsLoading(false);
    }
  };

  const handleRegenerateSecret = async (id: number) => {
    if (!confirm('Are you sure you want to regenerate this webhook HMAC secret? Any active external receiver will fail signature verification until updated.')) {
      return;
    }
    setRegeneratingId(id);
    try {
      await developerApi.regenerateWebhookSecret(id);
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to regenerate secret');
    } finally {
      setRegeneratingId(null);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-[var(--text-muted)]">
        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[var(--brand-primary)]" />
        <p className="text-sm">Loading Developer Ecosystem...</p>
      </div>
    );
  }

  if (!overview) {
    const notInPlan = /not enabled|plan/i.test(error || '');
    return (
      <div className="max-w-xl rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-8 text-center space-y-3">
        <AlertCircle className="mx-auto text-amber-500" size={28} />
        <h3 className="text-sm font-bold text-[var(--text-primary)]">
          {notInPlan ? 'API & Webhooks isn’t included in your plan' : 'Couldn’t load API & Webhooks'}
        </h3>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          {notInPlan
            ? 'Ask your platform administrator to enable “Developer API & Webhooks” for your organisation.'
            : (error || 'Something went wrong while loading this page.')}
        </p>
        {!notInPlan && (
          <Button type="button" variant="primary" onClick={loadData} className="mx-auto">
            <RefreshCw size={14} />
            <span>Try again</span>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl">
      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-xs hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* ── API Keys Section ── */}
      <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Key size={16} className="text-[var(--brand-primary)]" />
              Scoped Developer API Keys
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Cryptographically hashed bearer tokens for direct B2B carrier integrations, ERPs, and automated booking systems.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => setShowKeyModal(true)}
            className="btn-compact text-xs font-semibold h-9 px-3.5 gap-1.5 shrink-0"
          >
            <Plus size={14} />
            <span>Generate Key</span>
          </Button>
        </div>

        {overview?.api_keys && overview.api_keys.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)] text-[var(--text-muted)] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Name & Token Prefix</th>
                  <th className="py-2.5 px-3">Permissions</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Last Used</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {overview.api_keys.map((k) => (
                  <tr key={k.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[var(--text-primary)]">{k.name}</div>
                      <code className="text-[11px] text-[var(--brand-primary)] font-mono">
                        {k.key_prefix}...
                      </code>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {k.scopes.map((s) => (
                          <span
                            key={s}
                            className="inline-block px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-secondary)]"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          k.is_active
                            ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                            : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
                        }`}
                      >
                        {k.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[var(--text-muted)] font-mono text-[11px]">
                      {k.last_used_at
                        ? new Date(k.last_used_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Never used'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleKey(k.id)}
                          title={k.is_active ? 'Deactivate' : 'Activate'}
                          className="p-1.5 rounded-lg border border-[var(--border-soft)] hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors"
                        >
                          <Power size={13} className={k.is_active ? 'text-emerald-500' : 'text-gray-400'} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeKey(k.id)}
                          title="Revoke key permanently"
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 transition-colors"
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
        ) : (
          <div className="p-8 text-center text-[var(--text-muted)] border border-dashed border-[var(--border-soft)] rounded-xl">
            <Key size={28} className="mx-auto mb-2 opacity-30 text-[var(--brand-primary)]" />
            <p className="text-xs font-semibold text-[var(--text-primary)]">No API Keys Generated</p>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Create an API key to securely query rates and create shipments from your application.
            </p>
          </div>
        )}
      </div>

      {/* ── Outbound Webhooks Section ── */}
      <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Send size={16} className="text-[var(--brand-primary)]" />
              Outbound Webhook Dispatcher
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Real-time HTTP POST event notifications signed with HMAC-SHA256 for tracking, delivery status, and NDR exceptions.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => setShowWhModal(true)}
            className="btn-compact text-xs font-semibold h-9 px-3.5 gap-1.5 shrink-0"
          >
            <Plus size={14} />
            <span>Add Endpoint</span>
          </Button>
        </div>

        {overview?.webhooks && overview.webhooks.length > 0 ? (
          <div className="space-y-4">
            {overview.webhooks.map((sub) => (
              <div
                key={sub.id}
                className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/40 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text-primary)] break-all">
                      {sub.url}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${
                        sub.is_active
                          ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                          : 'bg-red-500/10 text-red-500 border border-red-500/20'
                      }`}
                    >
                      {sub.is_active ? 'Healthy' : `Failed (${sub.failure_count} errors)`}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pingingId === sub.id}
                      onClick={() => handleTestPing(sub.id)}
                      className="btn-compact text-xs font-semibold h-8 px-2.5 gap-1"
                    >
                      {pingingId === sub.id ? (
                        <RefreshCw size={12} className="animate-spin text-[var(--brand-primary)]" />
                      ) : (
                        <Zap size={12} className="text-amber-500" />
                      )}
                      <span>Ping</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleOpenLogs(sub)}
                      className="btn-compact text-xs font-semibold h-8 px-2.5 gap-1"
                    >
                      <Clock size={12} />
                      <span>Logs</span>
                    </Button>

                    <button
                      type="button"
                      onClick={() => handleDeleteWebhook(sub.id)}
                      title="Delete webhook"
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {sub.description && (
                  <p className="text-xs text-[var(--text-muted)]">{sub.description}</p>
                )}

                {/* Subscribed events */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[var(--text-muted)] font-medium">Events:</span>
                  {sub.events.map((ev) => (
                    <span
                      key={ev}
                      className="px-2 py-0.5 rounded-md bg-[var(--bg-card)] border border-[var(--border-soft)] font-mono text-[10px] text-[var(--brand-primary)]"
                    >
                      {ev}
                    </span>
                  ))}
                </div>

                {/* Signing secret */}
                <div className="flex items-center gap-2 pt-1 text-xs">
                  <span className="text-[var(--text-muted)] text-[11px] font-medium">HMAC Secret:</span>
                  <code className="font-mono text-[11px] bg-[var(--bg-card)] px-2 py-0.5 rounded border border-[var(--border-soft)] text-[var(--text-secondary)]">
                    {sub.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      copyText(sub.secret).catch(() => setError('Could not copy automatically — select the text and copy it manually.'));
                      setCopiedSecretId(sub.id);
                      setTimeout(() => setCopiedSecretId(null), 2000);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    title="Copy Secret"
                  >
                    {copiedSecretId === sub.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                  </button>
                  <button
                    type="button"
                    disabled={regeneratingId === sub.id}
                    onClick={() => handleRegenerateSecret(sub.id)}
                    className="inline-flex items-center gap-1 ml-2 px-2.5 py-1 rounded-md border border-[var(--border-soft)] hover:bg-[var(--bg-card)] text-[11px] font-semibold text-[var(--brand-primary)] hover:border-[var(--brand-primary)] transition cursor-pointer disabled:opacity-50"
                    title="Regenerate signing secret"
                  >
                    <RefreshCw size={11} className={regeneratingId === sub.id ? 'animate-spin' : ''} />
                    <span>{regeneratingId === sub.id ? 'Regenerating…' : 'Regenerate Secret'}</span>
                  </button>
                </div>

                {/* Ping Result Alert */}
                {pingResult && pingResult.id === sub.id && (
                  <div
                    className={`p-3 rounded-lg text-xs flex items-center justify-between border ${
                      pingResult.log.status === 'SUCCESS'
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                        : 'bg-red-500/10 border-red-500/20 text-red-500'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-medium">
                      {pingResult.log.status === 'SUCCESS' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                      <span>
                        Ping returned HTTP {pingResult.log.response_status_code || 'Error'}{' '}
                        ({pingResult.log.execution_duration_ms}ms)
                      </span>
                    </div>
                    {pingResult.log.error_message && (
                      <span className="text-[11px] opacity-80">{pingResult.log.error_message}</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 text-center text-[var(--text-muted)] border border-dashed border-[var(--border-soft)] rounded-xl">
            <Send size={28} className="mx-auto mb-2 opacity-30 text-[var(--brand-primary)]" />
            <p className="text-xs font-semibold text-[var(--text-primary)]">No Webhook Endpoints Configured</p>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Add your server URL to start receiving automated shipment and NDR status pushes.
            </p>
          </div>
        )}
      </div>

      {/* ── Quick Developer Guide & Headers ── */}
      <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-4 shadow-xs">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-2">
          <Code2 size={14} className="text-[var(--brand-primary)]" />
          Integration Snippet: Authentication & Signature Verification
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)] space-y-2">
            <span className="text-[11px] font-bold text-[var(--text-primary)] block">cURL REST Request</span>
            <pre className="text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto p-2 bg-[var(--bg-card)] rounded-lg border border-[var(--border-soft)]">
{`curl -X GET "${apiBase}/api/admin/shipments" \\
  -H "X-API-Key: unx_live_your_key_here"`}
            </pre>
          </div>

          <div className="p-3.5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)] space-y-2">
            <span className="text-[11px] font-bold text-[var(--text-primary)] block">Webhook Signature Header</span>
            <pre className="text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto p-2 bg-[var(--bg-card)] rounded-lg border border-[var(--border-soft)]">
{`// Verify HMAC-SHA256 signature
X-UniEx-Signature: t=1728920100,v1=a9c2...
hash = crypto.createHmac('sha256', secret)
  .update(\`t=\${t}.\${body}\`).digest('hex')`}
            </pre>
          </div>
        </div>
      </div>

      {/* ── Modal: Generate API Key ── */}
      {showKeyModal && (
        <ModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md bg-[var(--bg-card)] rounded-2xl border border-[var(--border-soft)] p-6 shadow-2xl text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Key size={16} className="text-[var(--brand-primary)]" />
                Generate Developer API Key
              </h3>
              <button onClick={() => setShowKeyModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                <XCircle size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateKey} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Key Name / Description *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Shopify Production Store, ERP Webhook"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-xs"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1.5">Permission Scopes</label>
                <div className="grid grid-cols-2 gap-2 p-3 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                  {overview?.available_scopes.map((scope) => (
                    <label key={scope} className="flex items-center gap-2 cursor-pointer font-mono text-[11px]">
                      <input
                        type="checkbox"
                        checked={newKeyScopes.includes(scope)}
                        onChange={(e) => {
                          if (e.target.checked) setNewKeyScopes([...newKeyScopes, scope]);
                          else setNewKeyScopes(newKeyScopes.filter((s) => s !== scope));
                        }}
                        className="rounded border-[var(--border-soft)] text-[var(--brand-primary)]"
                      />
                      <span>{scope}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-semibold block mb-1">Expiration</label>
                <select
                  value={newKeyExpiry || ''}
                  onChange={(e) => setNewKeyExpiry(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-xs"
                >
                  <option value="30">30 Days</option>
                  <option value="90">90 Days</option>
                  <option value="365">1 Year</option>
                  <option value="">Never Expires (Enterprise)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
                <Button type="button" variant="outline" onClick={() => setShowKeyModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={keyCreating}>
                  {keyCreating ? 'Generating...' : 'Create Key'}
                </Button>
              </div>
            </form>
          </div>
        </div></ModalPortal>
      )}

      {/* ── Modal: Key Generated Display ── */}
      {createdKeyData && (
        <ModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg bg-[var(--bg-card)] rounded-2xl border border-[var(--border-soft)] p-6 shadow-2xl text-[var(--text-primary)] space-y-4">
            <div className="flex items-center gap-2 text-emerald-500">
              <CheckCircle2 size={20} />
              <h3 className="text-base font-bold">API Key Generated Successfully</h3>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Please copy your API secret key now and store it in a secure password manager. For security reasons,{' '}
              <strong className="text-rose-500">you will not be able to view this full key again</strong>.
            </p>

            <div className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
              <code className="text-xs font-mono font-bold text-[var(--brand-primary)] break-all select-all">
                {createdKeyData.raw_key}
              </code>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  copyText(createdKeyData.raw_key).catch(() => setError('Could not copy automatically — select the key and copy it manually.'));
                  setKeyCopied(true);
                  setTimeout(() => setKeyCopied(false), 2000);
                }}
                className="btn-compact text-xs font-semibold h-8 px-3 shrink-0 gap-1"
              >
                {keyCopied ? <Check size={13} /> : <Copy size={13} />}
                <span>{keyCopied ? 'Copied!' : 'Copy'}</span>
              </Button>
            </div>

            <div className="pt-2 text-right">
              <Button type="button" variant="outline" onClick={() => setCreatedKeyData(null)}>
                I have saved this key
              </Button>
            </div>
          </div>
        </div></ModalPortal>
      )}

      {/* ── Modal: Add Webhook ── */}
      {showWhModal && (
        <ModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md bg-[var(--bg-card)] rounded-2xl border border-[var(--border-soft)] p-6 shadow-2xl text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Send size={16} className="text-[var(--brand-primary)]" />
                Register Outbound Webhook
              </h3>
              <button onClick={() => setShowWhModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                <XCircle size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateWebhook} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Target Endpoint URL (HTTPS) *</label>
                <input
                  type="url"
                  required
                  placeholder="https://yourserver.com/api/webhooks/uniex"
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Description (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. ERP Inbound Order Sync"
                  value={whDesc}
                  onChange={(e) => setWhDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-xs"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1.5">Subscribed Events</label>
                <div className="grid grid-cols-2 gap-2 p-3 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] max-h-48 overflow-y-auto">
                  {overview?.supported_events.map((ev) => (
                    <label key={ev} className="flex items-center gap-2 cursor-pointer font-mono text-[11px]">
                      <input
                        type="checkbox"
                        checked={whEvents.includes(ev)}
                        onChange={(e) => {
                          if (e.target.checked) setWhEvents([...whEvents, ev]);
                          else setWhEvents(whEvents.filter((item) => item !== ev));
                        }}
                        className="rounded border-[var(--border-soft)] text-[var(--brand-primary)]"
                      />
                      <span>{ev}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
                <Button type="button" variant="outline" onClick={() => setShowWhModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={whCreating}>
                  {whCreating ? 'Saving...' : 'Register Webhook'}
                </Button>
              </div>
            </form>
          </div>
        </div></ModalPortal>
      )}

      {/* ── Modal: Webhook Delivery Logs ── */}
      {activeLogSub && (
        <ModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-2xl max-h-[85dvh] flex flex-col bg-[var(--bg-card)] rounded-2xl border border-[var(--border-soft)] p-4 sm:p-6 shadow-2xl text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Clock size={16} className="text-[var(--brand-primary)]" />
                  Recent Delivery Logs
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5 truncate max-w-md">
                  {activeLogSub.url}
                </p>
              </div>
              <button onClick={() => setActiveLogSub(null)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                <XCircle size={18} />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto space-y-3">
              {logsLoading ? (
                <div className="p-8 text-center text-[var(--text-muted)]">
                  <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[var(--brand-primary)]" />
                  <p className="text-xs">Fetching delivery logs...</p>
                </div>
              ) : deliveryLogs.length === 0 ? (
                <p className="p-8 text-center text-xs text-[var(--text-muted)]">No delivery attempts recorded yet.</p>
              ) : (
                deliveryLogs.map((log) => (
                  <div key={log.id} className="p-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[var(--brand-primary)]">{log.event_type}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          log.status === 'SUCCESS' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-red-500/10 text-red-500'
                        }`}
                      >
                        HTTP {log.response_status_code || 'Error'} ({log.execution_duration_ms}ms)
                      </span>
                    </div>
                    {log.error_message && (
                      <p className="text-[11px] text-red-500 font-mono">{log.error_message}</p>
                    )}
                    <div className="text-[10px] text-[var(--text-muted)] font-mono">
                      {new Date(log.created_at).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div></ModalPortal>
      )}
    </div>
  );
}
