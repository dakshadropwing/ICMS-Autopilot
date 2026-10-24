'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Webhook, Copy, Check, RefreshCw, Send, KeyRound, Loader2, AlertTriangle, ChevronRight, ChevronDown, RotateCcw } from 'lucide-react';
import { superadminApi, TenantInfo, TenantWebhookConfig, WebhookDeliveryRow, TenantWebhookSendResult } from '@/lib/api';
import { ErrorState, ConfirmModal } from '@/components/ui';

const NODE_SNIPPET = `const crypto = require('crypto');

function verify(rawBody, headers, secret) {
  const ts = headers['x-webhook-timestamp'];
  const expected = 'sha256=' + crypto
    .createHmac('sha256', secret)
    .update(ts + '.' + rawBody)
    .digest('hex');
  const given = headers['x-webhook-signature'] || '';
  return given.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}`;

const PY_SNIPPET = `import hmac, hashlib

def verify(raw_body: bytes, headers: dict, secret: str) -> bool:
    ts = headers["X-Webhook-Timestamp"]
    expected = "sha256=" + hmac.new(
        secret.encode(), ts.encode() + b"." + raw_body, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, headers.get("X-Webhook-Signature", ""))`;

function errMsg(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}
function fmtTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
function prettyBody(s: string | null): string {
  if (!s) return '(empty)';
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setFailed(false); setTimeout(() => setDone(false), 2000); }
    catch { setFailed(true); }
  };
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={copy} aria-label={label}>
      {done ? <Check size={13} /> : <Copy size={13} />} {done ? 'Copied' : failed ? 'Copy failed — select manually' : 'Copy'}
    </button>
  );
}

const preStyle: React.CSSProperties = {
  margin: 0, padding: 10, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)',
  color: 'var(--text-1)', fontSize: 11.5, lineHeight: 1.5, overflowX: 'auto', maxWidth: '100%', whiteSpace: 'pre',
};

function Banner({ kind, children }: { kind: 'error' | 'warning' | 'success'; children: React.ReactNode }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} style={{
      display: 'flex', gap: 8, padding: '10px 12px', borderRadius: 8, fontSize: 13, alignItems: 'flex-start',
      background: `var(--${kind}-bg)`, color: `var(--${kind}-text)`, border: `1px solid var(--${kind}-border)`,
    }}>
      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  );
}

function ResultBox({ r, title }: { r: TenantWebhookSendResult; title: string }) {
  const ok = r.status === 'success';
  return (
    <div role="status" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, background: 'var(--surface-subtle)', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontWeight: 700, color: ok ? 'var(--success-text)' : 'var(--error-text)' }}>
        {title}: {ok ? 'delivered' : 'failed'}
      </div>
      <div style={{ color: 'var(--text-3)' }}>
        HTTP {r.http_status ?? 'no response'} · {r.duration_ms != null ? `${r.duration_ms} ms` : 'no timing'} · {r.attempts} attempt{r.attempts === 1 ? '' : 's'}
      </div>
      {r.error && <div style={{ color: 'var(--error-text)', overflowWrap: 'anywhere' }}>Error: {r.error}</div>}
      {r.response_snippet && <pre style={preStyle}>{r.response_snippet}</pre>}
    </div>
  );
}

export default function WebhooksTab({ tenant, onRefresh }: { tenant: TenantInfo; onRefresh: () => void }) {
  const tid = tenant.id;
  const [cfg, setCfg] = useState<TenantWebhookConfig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [enabledDraft, setEnabledDraft] = useState(false);
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState<'all' | 'selected'>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState<string | null>(null);

  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TenantWebhookSendResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const [filter, setFilter] = useState<'all' | 'failed'>('all');
  const [rows, setRows] = useState<WebhookDeliveryRow[] | null>(null);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryMsg, setRetryMsg] = useState<{ id: number; r?: TenantWebhookSendResult; error?: string } | null>(null);

  const hydrate = (c: TenantWebhookConfig) => {
    setCfg(c);
    setEnabledDraft(c.enabled);
    setUrl(c.url || '');
    setMode(c.events === null ? 'all' : 'selected');
    setSelected(c.events || []);
  };

  const loadCfg = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try { hydrate(await superadminApi.getTenantWebhook(tid)); }
    catch (e) { setLoadError(errMsg(e, 'Could not load the webhook configuration.')); }
    finally { setLoading(false); }
  }, [tid]);

  const loadRows = useCallback(async () => {
    setRowsLoading(true); setRowsError(null);
    try { setRows(await superadminApi.listTenantWebhookDeliveries(tid, filter === 'failed' ? 'failed' : undefined)); }
    catch (e) { setRowsError(errMsg(e, 'Could not load recent deliveries.')); }
    finally { setRowsLoading(false); }
  }, [tid, filter]);

  useEffect(() => { loadCfg(); }, [loadCfg]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveOk(null);
    const u = url.trim();
    if (u && !/^https:\/\/[^\s/]+\.?[^\s]*$/i.test(u)) {
      setFormError('The URL must start with https:// — for example https://example.com/hooks/uniex. Plain http:// is not accepted.'); return;
    }
    if (enabledDraft && !u) { setFormError('Enter an endpoint URL before enabling webhooks.'); return; }
    if (mode === 'selected' && selected.length === 0) { setFormError('Select at least one event, or choose "All events".'); return; }
    setSaving(true); setFormError(null);
    try {
      const c = await superadminApi.saveTenantWebhook(tid, { url: u || null, events: mode === 'all' ? null : selected });
      hydrate(c);
      if (c.secret) setNewSecret(c.secret);
      setSaveOk(u ? 'Webhook endpoint saved.' : 'Webhook endpoint removed.');
      onRefresh();
      loadRows();
    } catch (err) { setFormError(errMsg(err, 'Could not save the webhook. Check your connection and try again.')); }
    finally { setSaving(false); }
  };

  const rotate = async () => {
    setRotating(true); setRotateError(null);
    try {
      const c = await superadminApi.rotateTenantWebhookSecret(tid);
      hydrate(c);
      setNewSecret(c.secret || null);
      if (!c.secret) setRotateError('The secret was rotated but the server did not return it. Rotate again to see it.');
      setRotateOpen(false);
    } catch (err) { setRotateError(errMsg(err, 'Could not rotate the secret.')); setRotateOpen(false); }
    finally { setRotating(false); }
  };

  const sendTest = async () => {
    setTesting(true); setTestError(null); setTestResult(null);
    try { setTestResult(await superadminApi.testTenantWebhook(tid)); }
    catch (err) { setTestError(errMsg(err, 'The test event could not be sent.')); }
    finally { setTesting(false); loadRows(); }
  };

  const retry = async (d: WebhookDeliveryRow) => {
    setRetrying(d.id); setRetryMsg(null);
    try { setRetryMsg({ id: d.id, r: await superadminApi.retryTenantWebhookDelivery(tid, d.id) }); }
    catch (err) { setRetryMsg({ id: d.id, error: errMsg(err, 'Retry failed.') }); }
    finally { setRetrying(null); loadRows(); }
  };

  if (loading && !cfg) {
    return <div aria-busy="true" className="animate-pulse" style={{ height: 320, borderRadius: 10, background: 'var(--surface-subtle)', border: '1px solid var(--border)' }} />;
  }
  if (loadError && !cfg) return <ErrorState title="Could not load webhook settings" message={loadError} onRetry={loadCfg} />;
  if (!cfg) return null;

  const stats = cfg.stats;
  const configured = !!cfg.url;
  const toggleEvent = (ev: string) => { setFormError(null); setSelected(s => s.includes(ev) ? s.filter(x => x !== ev) : [...s, ev]); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!configured && (
        <div className="panel" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
          <Webhook size={20} style={{ color: 'var(--text-3)', flexShrink: 0 }} aria-hidden />
          <div style={{ fontSize: 13, color: 'var(--text-3)' }}>
            <strong style={{ color: 'var(--text-1)' }}>No webhook configured.</strong> Webhooks let {tenant.company_name}&apos;s own systems receive a signed HTTPS call whenever shipment events happen.
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16, alignItems: 'start' }}>
        <form onSubmit={save} className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Endpoint</h3>

          <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 600, color: 'var(--text-1)', cursor: 'pointer' }}>
            <input type="checkbox" role="switch" checked={enabledDraft} onChange={e => setEnabledDraft(e.target.checked)} style={{ width: 16, height: 16 }} />
            Webhook enabled
            <span className={`badge ${cfg.enabled ? 'badge-success' : 'badge-neutral'}`}>{cfg.enabled ? 'Active' : 'Inactive'}</span>
          </label>
          <p style={{ fontSize: 11, color: 'var(--text-4)', marginTop: -8 }}>
            The server decides whether the webhook is active from the saved URL; clearing the URL turns it off.
          </p>

          <div>
            <label htmlFor="wh-url" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)' }}>Endpoint URL</label>
            <input id="wh-url" className="input" type="url" inputMode="url" placeholder="https://example.com/hooks/uniex" value={url}
              onChange={e => { setUrl(e.target.value); setFormError(null); }} style={{ marginTop: 4 }} autoComplete="off" />
          </div>

          <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <legend style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-1)', marginBottom: 6 }}>Events</legend>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-1)' }}>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                <input type="radio" name="wh-mode" checked={mode === 'all'} onChange={() => { setMode('all'); setFormError(null); }} /> All events
              </label>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                <input type="radio" name="wh-mode" checked={mode === 'selected'} onChange={() => setMode('selected')} /> Selected events
              </label>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto', opacity: mode === 'all' ? 0.5 : 1 }}>
              {cfg.all_events.map(ev => (
                <label key={ev.event} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, cursor: mode === 'all' ? 'default' : 'pointer' }}>
                  <input type="checkbox" disabled={mode === 'all'} checked={mode === 'all' || selected.includes(ev.event)} onChange={() => toggleEvent(ev.event)} style={{ marginTop: 2 }} />
                  <span style={{ minWidth: 0 }}>
                    <code style={{ color: 'var(--text-1)', fontWeight: 600 }}>{ev.event}</code>
                    <span style={{ display: 'block', color: 'var(--text-3)' }}>{ev.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {formError && <Banner kind="error">{formError}</Banner>}
          {saveOk && !formError && <Banner kind="success">{saveOk}</Banner>}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving && <Loader2 size={13} className="animate-spin" />} Save webhook</button>
            <button type="button" className="btn btn-secondary" onClick={sendTest} disabled={testing || !cfg.url} title={cfg.url ? undefined : 'Save an endpoint URL first'}>
              {testing ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Send test event
            </button>
          </div>
          {!cfg.url && <p style={{ fontSize: 11, color: 'var(--text-4)', marginTop: -6 }}>Save an endpoint URL before sending a test event.</p>}
          {testError && <Banner kind="error">{testError}</Banner>}
          {testResult && <ResultBox r={testResult} title="Test event" />}
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Signing secret</h3>
            {newSecret ? (
              <div style={{ border: '1px solid var(--warning-border)', background: 'var(--warning-bg)', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ color: 'var(--warning-text)', fontSize: 13 }}>Copy your signing secret now</strong>
                <code style={{ color: 'var(--text-1)', fontSize: 12, overflowWrap: 'anywhere', userSelect: 'all' }}>{newSecret}</code>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <CopyButton text={newSecret} label="Copy signing secret" />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewSecret(null)}>I have saved it</button>
                </div>
                <span style={{ fontSize: 11, color: 'var(--warning-text)' }}>It is never shown again. If you lose it, rotate the secret.</span>
              </div>
            ) : cfg.has_secret ? (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ fontSize: 12, color: 'var(--text-1)', overflowWrap: 'anywhere' }}>{cfg.secret_masked}</code>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRotateOpen(true)}><KeyRound size={13} /> Rotate secret</button>
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--text-3)' }}>No secret yet. One is generated and shown once when you save an endpoint URL.</p>
            )}
            {rotateError && <Banner kind="error">{rotateError}</Banner>}
          </div>

          <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Verify signatures</h3>
            <p style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.5 }}>
              Each request carries <code>X-Webhook-Event</code>, <code>X-Webhook-Timestamp</code> and <code>X-Webhook-Signature</code>.
              The signature is <code>sha256=</code> + HMAC-SHA256(secret, <code>&quot;&lt;timestamp&gt;.&lt;raw body&gt;&quot;</code>). Compute it over the raw body, not re-serialised JSON.
            </p>
            {([['Node.js', NODE_SNIPPET], ['Python', PY_SNIPPET]] as const).map(([lang, code]) => (
              <div key={lang} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>{lang}</span>
                  <CopyButton text={code} label={`Copy ${lang} snippet`} />
                </div>
                <pre style={preStyle}>{code}</pre>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Deliveries */}
      <div className="panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Recent deliveries</h3>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-neutral">{stats.recent} recent</span>
            <span className="badge badge-success">{stats.succeeded} succeeded</span>
            <span className={`badge ${stats.failed ? 'badge-error' : 'badge-neutral'}`}>{stats.failed} failed</span>
            {stats.last_delivery_at && <span style={{ fontSize: 11, color: 'var(--text-4)' }}>Last: {fmtTime(stats.last_delivery_at)}</span>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { loadRows(); }} aria-label="Refresh deliveries" disabled={rowsLoading}>
              <RefreshCw size={13} className={rowsLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
        <div role="tablist" aria-label="Delivery filter" style={{ display: 'flex', gap: 6 }}>
          {(['all', 'failed'] as const).map(f => (
            <button key={f} type="button" role="tab" aria-selected={filter === f} className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setFilter(f); setOpen(null); }}>
              {f === 'all' ? 'All' : 'Failed'}
            </button>
          ))}
        </div>

        {retryMsg?.error && <Banner kind="error">Retry of delivery #{retryMsg.id} failed: {retryMsg.error}</Banner>}
        {retryMsg?.r && <ResultBox r={retryMsg.r} title={`Retry of delivery #${retryMsg.id}`} />}
        {rowsError && <ErrorState compact title="Could not load deliveries" message={rowsError} onRetry={loadRows} />}

        {!rowsError && rows === null && <div className="animate-pulse" style={{ height: 80, borderRadius: 8, background: 'var(--surface-subtle)' }} aria-busy="true" />}
        {!rowsError && rows && rows.length === 0 && (
          <p style={{ fontSize: 13, color: 'var(--text-3)', padding: '16px 0', textAlign: 'center' }}>
            {filter === 'failed' ? 'No failed deliveries — everything sent so far was accepted by the endpoint.' : configured ? 'No deliveries yet. Send a test event to see one here.' : 'No deliveries yet. Save an endpoint URL to start receiving events.'}
          </p>
        )}
        {rows && rows.length > 0 && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th aria-label="Expand" /><th>Time</th><th>Event</th><th>Status</th><th>HTTP</th><th>Attempts</th><th>Duration</th><th /></tr></thead>
              <tbody>
                {rows.map(d => {
                  const isOpen = open === d.id;
                  return (
                    <React.Fragment key={d.id}>
                      <tr onClick={() => setOpen(isOpen ? null : d.id)} style={{ cursor: 'pointer' }}>
                        <td style={{ width: 28 }}>
                          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} details for delivery ${d.id}`}
                            onClick={e => { e.stopPropagation(); setOpen(isOpen ? null : d.id); }} style={{ padding: 2, minHeight: 0 }}>
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{fmtTime(d.created_at)}</td>
                        <td><code>{d.event}</code></td>
                        <td><span className={`badge ${d.status === 'success' ? 'badge-success' : 'badge-error'}`}>{d.status === 'success' ? 'Success' : 'Failed'}</span></td>
                        <td>{d.http_status ?? '—'}</td>
                        <td>{d.attempts}</td>
                        <td>{d.duration_ms != null ? `${d.duration_ms} ms` : '—'}</td>
                        <td>
                          {d.status === 'failed' && (
                            <button type="button" className="btn btn-secondary btn-sm" disabled={retrying === d.id}
                              onClick={e => { e.stopPropagation(); retry(d); }}>
                              {retrying === d.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Retry
                            </button>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={8} style={{ background: 'var(--surface-subtle)' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: '100%' }}>
                              <div style={{ fontSize: 11, color: 'var(--text-3)', overflowWrap: 'anywhere' }}>Sent to {d.url}</div>
                              {d.error && <div style={{ fontSize: 12, color: 'var(--error-text)', overflowWrap: 'anywhere' }}>Error: {d.error}</div>}
                              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>Request body</div>
                              <pre style={{ ...preStyle, maxHeight: 240 }}>{prettyBody(d.request_body)}</pre>
                              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>Response</div>
                              <pre style={{ ...preStyle, maxHeight: 160 }}>{d.response_snippet || '(no response body)'}</pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal open={rotateOpen} title="Rotate signing secret?" confirmLabel="Rotate secret" confirmVariant="danger" loading={rotating}
        onConfirm={rotate} onCancel={() => !rotating && setRotateOpen(false)}
        description="A new secret is generated and the current one stops working immediately. Receivers must be updated with the new secret, otherwise their signature checks will fail. The new secret is shown once." />
    </div>
  );
}
