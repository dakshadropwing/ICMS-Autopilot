'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plug, RefreshCw, Settings, ShieldCheck, Undo2, X, Eye, EyeOff, Loader2,
  CheckCircle2, XCircle, AlertTriangle, Truck, CreditCard, MessageSquare,
} from 'lucide-react';
import { superadminApi, TenantIntegrationOverride, IntegrationField, IntegrationTestResult } from '@/lib/api';
import { EmptyState, ErrorState, ConfirmModal } from '@/components/ui';

const GROUPS: { id: string; label: string; icon: React.ElementType }[] = [
  { id: 'courier', label: 'Couriers', icon: Truck },
  { id: 'payment', label: 'Payments', icon: CreditCard },
  { id: 'messaging', label: 'Messaging', icon: MessageSquare },
];

function errMsg(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

function fmtDate(s: string | null): string {
  if (!s) return '';
  const d = new Date(s);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function fieldsOf(p: TenantIntegrationOverride): IntegrationField[] {
  return p.fields ?? [];
}

function sourceLine(p: TenantIntegrationOverride): { text: string; color: string } {
  if (p.has_custom_credentials) return { text: "Using this tenant's own credentials", color: 'var(--success-text)' };
  if (p.platform_has_credentials) return { text: "Using the platform's shared credentials", color: 'var(--info-text)' };
  return { text: 'No credentials configured', color: 'var(--warning-text)' };
}

const chip = (kind: 'ok' | 'miss'): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999,
  background: kind === 'ok' ? 'var(--success-bg)' : 'var(--warning-bg)',
  color: kind === 'ok' ? 'var(--success-text)' : 'var(--warning-text)',
  border: `1px solid ${kind === 'ok' ? 'var(--success-border)' : 'var(--warning-border)'}`,
});

function Notice({ kind, children, onClose }: { kind: 'success' | 'warning' | 'error'; children: React.ReactNode; onClose?: () => void }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} style={{
      display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 8, fontSize: 13,
      background: `var(--${kind}-bg)`, color: `var(--${kind}-text)`, border: `1px solid var(--${kind}-border)`,
    }}>
      {kind === 'success' ? <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} /> : <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />}
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
      {onClose && <button type="button" onClick={onClose} aria-label="Dismiss" className="btn btn-ghost btn-sm" style={{ padding: 2, minHeight: 0, color: 'inherit' }}><X size={13} /></button>}
    </div>
  );
}

// ── Configure modal ──────────────────────────────────────────────────────────
function ConfigureModal({ tenantId, provider, onClose, onSaved }: {
  tenantId: number; provider: TenantIntegrationOverride; onClose: () => void;
  onSaved: (synced: boolean) => void;
}) {
  const fields = fieldsOf(provider);
  const saved = provider.credentials_masked || {};
  const [enabled, setEnabled] = useState(provider.is_enabled);
  const [env, setEnv] = useState(provider.environment === 'production' ? 'production' : 'sandbox');
  const [values, setValues] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [cleared, setCleared] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [onClose, saving]);

  const typed = (k: string) => (values[k] ?? '').trim();

  const validate = (): string | null => {
    const anyTyped = fields.some(f => typed(f.key));
    const remainingSaved = Object.keys(saved).filter(k => !cleared.includes(k));
    const willUseOwn = remainingSaved.length > 0 || anyTyped;
    if (!willUseOwn) return null;
    const missing = fields.filter(f => f.required && !typed(f.key) && !(f.key in saved && !cleared.includes(f.key)));
    if (missing.length) {
      return `${missing.map(f => f.label).join(', ')} ${missing.length > 1 ? 'are' : 'is'} required to use this tenant's own credentials. Fill ${missing.length > 1 ? 'them' : 'it'} in, or use "Use platform defaults" to drop custom credentials.`;
    }
    return null;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validate();
    if (v) { setError(v); return; }
    const credentials: Record<string, string> = {};
    fields.forEach(f => { const t = typed(f.key); if (t) credentials[f.key] = t; });
    setSaving(true); setError(null);
    try {
      const res = await superadminApi.updateTenantIntegration(tenantId, provider.provider_code, {
        is_enabled: enabled, environment: env, credentials, clear_fields: cleared.filter(k => !(k in credentials)),
      });
      onSaved(res.synced_to_platform !== false);
    } catch (err) {
      setError(errMsg(err, 'Could not save the integration. Check your connection and try again.'));
      setSaving(false);
    }
  };

  const toggleClear = (k: string) => setCleared(c => c.includes(k) ? c.filter(x => x !== k) : [...c, k]);

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={`Configure ${provider.provider_name || provider.provider_code}`}
        className="panel shadow-xl" style={{ width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>Configure {provider.provider_name || provider.provider_code}</h3>
            <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Saved secrets are never shown again. Leave a field blank to keep its current value.</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close" style={{ alignSelf: 'flex-start' }}><X size={14} /></button>
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-1)', fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" role="switch" checked={enabled} onChange={e => setEnabled(e.target.checked)} style={{ width: 16, height: 16 }} />
            Enabled for this tenant
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-2, var(--text-1))' }}>
            Environment
            <select className="input" value={env} onChange={e => setEnv(e.target.value)} style={{ width: 'auto' }}>
              <option value="sandbox">Sandbox</option>
              <option value="production">Production</option>
            </select>
          </label>
        </div>

        {fields.length === 0 && (
          <Notice kind="warning">This provider does not expose configurable credential fields yet, so only the enabled switch and environment can be changed.</Notice>
        )}

        {fields.map(f => {
          const isSaved = f.key in saved;
          const isCleared = cleared.includes(f.key);
          const id = `intf-${provider.provider_code}-${f.key}`;
          return (
            <div key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <label htmlFor={id} style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)' }}>
                  {f.label}{f.required && <span style={{ color: 'var(--error-text)' }} aria-label="required"> *</span>}
                </label>
                {isSaved && (
                  <button type="button" onClick={() => toggleClear(f.key)} className="btn btn-ghost btn-sm"
                    style={{ minHeight: 0, padding: '0 4px', fontSize: 11, color: isCleared ? 'var(--text-2, var(--text-1))' : 'var(--error-text)', textDecoration: 'underline' }}>
                    {isCleared ? 'Undo remove' : 'Remove'}
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input id={id} className="input" style={{ flex: 1, minWidth: 0 }} autoComplete="off" spellCheck={false}
                  type={f.secret && !shown[f.key] ? 'password' : 'text'}
                  value={values[f.key] ?? ''} disabled={isCleared && !values[f.key]}
                  placeholder={isCleared ? 'Will be removed on save' : isSaved ? 'Saved — leave blank to keep' : f.required ? 'Required' : 'Optional'}
                  onChange={e => { setError(null); setValues(v => ({ ...v, [f.key]: e.target.value })); }} />
                {f.secret && (
                  <button type="button" className="btn btn-secondary btn-sm" aria-label={shown[f.key] ? `Hide ${f.label}` : `Show ${f.label}`}
                    aria-pressed={!!shown[f.key]} onClick={() => setShown(s => ({ ...s, [f.key]: !s[f.key] }))}>
                    {shown[f.key] ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                )}
              </div>
              {isSaved && !isCleared && <span style={{ fontSize: 11, color: 'var(--text-4)' }}>Current: <code>{saved[f.key]}</code></span>}
              {f.help && <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{f.help}</span>}
            </div>
          );
        })}

        {error && <Notice kind="error">{error}</Notice>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <Loader2 size={13} className="animate-spin" />} Save changes
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

// ── Provider card ────────────────────────────────────────────────────────────
function ProviderCard({ p, testing, result, testError, onConfigure, onTest, onReset }: {
  p: TenantIntegrationOverride; testing: boolean; result?: IntegrationTestResult; testError?: string;
  onConfigure: () => void; onTest: () => void; onReset: () => void;
}) {
  const src = sourceLine(p);
  const fields = fieldsOf(p);
  const masked = p.credentials_masked || {};
  const savedKeys = Object.keys(masked);
  const label = (k: string) => fields.find(f => f.key === k)?.label || k;
  const name = p.provider_name || p.provider_code;
  return (
    <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>{name}</span>
        <span className={`badge ${p.is_enabled ? 'badge-success' : 'badge-neutral'}`}>{p.is_enabled ? 'Enabled' : 'Disabled'}</span>
        <span className={`badge ${p.environment === 'production' ? 'badge-warning' : 'badge-info'}`}>{p.environment === 'production' ? 'Production' : 'Sandbox'}</span>
      </div>
      <div style={{ fontSize: 12, fontWeight: 600, color: src.color }}>{src.text}</div>

      {fields.some(f => f.required) && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} aria-label="Required fields">
          {fields.filter(f => f.required).map(f => {
            const ok = f.key in masked;
            return <span key={f.key} style={chip(ok ? 'ok' : 'miss')}>{ok ? <CheckCircle2 size={11} /> : <XCircle size={11} />}{f.label}: {ok ? 'set' : 'missing'}</span>;
          })}
        </div>
      )}
      {savedKeys.length > 0 && (
        <div style={{ display: 'flex', gap: '2px 14px', flexWrap: 'wrap', fontSize: 11, color: 'var(--text-3)' }}>
          {savedKeys.map(k => <span key={k}>{label(k)}: <code style={{ color: 'var(--text-1)' }}>{masked[k]}</code></span>)}
        </div>
      )}
      {p.last_tested_at && (
        <div style={{ fontSize: 11, color: 'var(--text-4)' }}>
          Last checked {fmtDate(p.last_tested_at)} — {p.last_test_success ? 'passed' : 'failed'}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={onConfigure}><Settings size={13} /> Configure</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onTest} disabled={testing}>
          {testing ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} Check configuration
        </button>
        {p.has_custom_credentials && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}><Undo2 size={13} /> Use platform defaults</button>
        )}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-4)' }}>Does not contact the provider.</div>

      {testError && <Notice kind="error">{testError}</Notice>}
      {result && (
        <div role="status" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, background: 'var(--surface-subtle)', fontSize: 12 }}>
          <div style={{ fontWeight: 700, color: result.success ? 'var(--success-text)' : 'var(--error-text)', marginBottom: 6 }}>
            {result.success ? 'Configuration looks complete' : 'Configuration incomplete'}
            <span style={{ fontWeight: 400, color: 'var(--text-3)' }}> · checked {result.using === 'tenant' ? "tenant's own" : 'platform'} credentials</span>
          </div>
          {result.checks.length > 0 && (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {result.checks.map(c => (
                <li key={c.field} style={{ display: 'flex', gap: 6, alignItems: 'center', color: c.ok ? 'var(--success-text)' : 'var(--error-text)' }}>
                  {c.ok ? '✓' : '✗'} <span style={{ color: 'var(--text-1)' }}>{c.label}</span>
                </li>
              ))}
            </ul>
          )}
          {result.message && <div style={{ marginTop: 6, color: 'var(--text-2, var(--text-1))', overflowWrap: 'anywhere' }}>{result.message}</div>}
        </div>
      )}
    </div>
  );
}

// ── Tab ──────────────────────────────────────────────────────────────────────
export default function IntegrationsTab({ tenantId }: { tenantId: number }) {
  const [items, setItems] = useState<TenantIntegrationOverride[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TenantIntegrationOverride | null>(null);
  const [results, setResults] = useState<Record<string, IntegrationTestResult>>({});
  const [testErrors, setTestErrors] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<TenantIntegrationOverride | null>(null);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setItems(await superadminApi.listTenantIntegrations(tenantId) || []); }
    catch (e) { setError(errMsg(e, 'Could not load integrations.')); }
    finally { setLoading(false); }
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const runTest = async (p: TenantIntegrationOverride) => {
    setTesting(p.provider_code);
    setTestErrors(t => { const n = { ...t }; delete n[p.provider_code]; return n; });
    try {
      const r = await superadminApi.testTenantIntegration(tenantId, p.provider_code);
      setResults(prev => ({ ...prev, [p.provider_code]: r }));
    } catch (e) {
      setTestErrors(t => ({ ...t, [p.provider_code]: errMsg(e, 'The configuration check could not run.') }));
    } finally { setTesting(null); }
  };

  const doReset = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      await superadminApi.resetTenantIntegration(tenantId, resetTarget.provider_code);
      setNotice({ kind: 'success', text: `${resetTarget.provider_name || resetTarget.provider_code} now uses the platform's shared credentials.` });
      setResults(r => { const n = { ...r }; delete n[resetTarget.provider_code]; return n; });
      setResetTarget(null);
      load();
    } catch (e) {
      setNotice({ kind: 'error', text: errMsg(e, 'Could not reset to platform defaults.') });
      setResetTarget(null);
    } finally { setResetting(false); }
  };

  if (loading && !items) {
    return <div aria-busy="true" className="animate-pulse" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[0, 1, 2].map(i => <div key={i} style={{ height: 120, borderRadius: 10, background: 'var(--surface-subtle)', border: '1px solid var(--border)' }} />)}
    </div>;
  }
  if (error && !items) return <ErrorState title="Could not load integrations" message={error} onRetry={load} />;

  const list = items || [];
  const known = GROUPS.map(g => g.id);
  const groups = [
    ...GROUPS.map(g => ({ ...g, rows: list.filter(p => p.category === g.id) })),
    { id: 'other', label: 'Other', icon: Plug, rows: list.filter(p => !known.includes(p.category || '')) },
  ].filter(g => g.rows.length > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 16, width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <p style={{ fontSize: 13, color: 'var(--text-3)', maxWidth: 640, lineHeight: 1.5, flex: '1 1 320px', minWidth: 0 }}>
          Credentials saved here override the platform defaults for this tenant only. Secrets are never shown again after saving —
          you can only replace or remove them.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading} aria-label="Refresh integrations">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {notice && <Notice kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Notice>}
      {error && <Notice kind="error">Refresh failed: {error}</Notice>}

      {list.length === 0 && (
        <EmptyState icon={Plug} title="No integrations available" description="The platform has no providers configured for tenants yet." />
      )}

      {groups.map(g => (
        <section key={g.id} aria-label={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', minWidth: 0 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-3)' }}>
            <g.icon size={14} aria-hidden /> {g.label}
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 12, width: '100%' }}>
            {g.rows.map(p => (
              <ProviderCard key={p.provider_code} p={p}
                testing={testing === p.provider_code} result={results[p.provider_code]} testError={testErrors[p.provider_code]}
                onConfigure={() => setEditing(p)} onTest={() => runTest(p)} onReset={() => setResetTarget(p)} />
            ))}
          </div>
        </section>
      ))}

      {editing && (
        <ConfigureModal tenantId={tenantId} provider={editing} onClose={() => setEditing(null)}
          onSaved={synced => {
            const name = editing.provider_name || editing.provider_code;
            setNotice(synced
              ? { kind: 'success', text: `${name} saved.` }
              : { kind: 'warning', text: 'Saved, but the core platform could not be updated yet — it will apply after the next sync.' });
            setResults(r => { const n = { ...r }; delete n[editing.provider_code]; return n; });
            setEditing(null);
            load();
          }} />
      )}

      <ConfirmModal open={!!resetTarget} title="Use platform defaults?" confirmLabel="Remove custom credentials" confirmVariant="danger"
        loading={resetting} onConfirm={doReset} onCancel={() => !resetting && setResetTarget(null)}
        description={`This deletes ${resetTarget?.provider_name || resetTarget?.provider_code || 'this provider'}'s saved credentials for this tenant. The platform's shared credentials will be used instead. The deleted secrets cannot be recovered.`} />
    </div>
  );
}
