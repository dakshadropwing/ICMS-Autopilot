'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Globe, Plus, Loader2, Check, Copy, ChevronDown, ChevronRight, ShieldCheck,
  Star, Trash2, RefreshCw, AlertCircle, CheckCircle2, Lock,
} from 'lucide-react';
import { superadminApi, DomainDnsInfo, DomainVerifyResult, DomainSslResult } from '@/lib/api';
import { ConfirmModal, ErrorState, EmptyState, SkeletonTable } from '@/components/ui';
import { isValidDomain } from '@/lib/validation';

interface DomainRow {
  id: number;
  tenant_id: number;
  domain: string;
  is_primary: boolean;
  is_verified: boolean;
  ssl_status: string;
}

/** Mirror of the server-side normalisation, used only for the hint. */
function normalizeDomain(raw: string): string {
  let v = raw.trim().toLowerCase();
  v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  v = v.split(/[/?#]/)[0];
  v = v.replace(/^.*@/, '');
  v = v.replace(/:\d+$/, '');
  return v.replace(/\.$/, '');
}

function errMsg(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

function fmtDate(s: string | null): string {
  if (!s) return '—';
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch { /* clipboard unavailable */ }
  };
  return (
    <button type="button" className="btn btn-outline btn-xs" onClick={copy} aria-label={`Copy ${label}`}>
      {done ? <Check size={12} /> : <Copy size={12} />}{done ? 'Copied' : 'Copy'}
    </button>
  );
}

function Progress({ verified, httpsReady }: { verified: boolean; httpsReady: boolean }) {
  const steps = ['Added', 'DNS verified', 'HTTPS ready'];
  const current = httpsReady ? 3 : verified ? 2 : 1; // last completed step
  return (
    <ol style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', listStyle: 'none', padding: 0, margin: 0 }} aria-label="Domain setup progress">
      {steps.map((s, i) => {
        const n = i + 1;
        const done = n <= current;
        const isNext = n === current + 1;
        return (
          <li key={s} aria-current={isNext ? 'step' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: isNext ? 700 : 500, color: done ? 'var(--success-text)' : isNext ? 'var(--text-1)' : 'var(--text-4)' }}>
            <span style={{
              width: 20, height: 20, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700,
              background: done ? 'var(--success-bg)' : 'var(--surface-subtle)',
              border: `1px solid ${done ? 'var(--success-border)' : isNext ? 'var(--text-2)' : 'var(--border)'}`,
            }}>{done ? <Check size={12} /> : n}</span>
            {s}
          </li>
        );
      })}
    </ol>
  );
}

function DomainCard({ tenantId, row, onChanged, onRemove }: {
  tenantId: number; row: DomainRow; onChanged: () => void; onRemove: (r: DomainRow) => void;
}) {
  const [open, setOpen] = useState(!row.is_verified);
  const [dns, setDns] = useState<DomainDnsInfo | null>(null);
  const [dnsErr, setDnsErr] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<DomainVerifyResult | null>(null);
  const [verifyErr, setVerifyErr] = useState('');
  const [sslBusy, setSslBusy] = useState(false);
  const [ssl, setSsl] = useState<DomainSslResult | null>(null);
  const [sslErr, setSslErr] = useState('');
  const [primBusy, setPrimBusy] = useState(false);
  const [primErr, setPrimErr] = useState('');

  const httpsReady = row.ssl_status === 'active';

  useEffect(() => {
    if (row.is_verified || !open || dns) return;
    let cancelled = false;
    superadminApi.getDomainDns(tenantId, row.id)
      .then(d => { if (!cancelled) setDns(d); })
      .catch(e => { if (!cancelled) setDnsErr(errMsg(e, 'Could not load DNS instructions')); });
    return () => { cancelled = true; };
  }, [open, row.is_verified, row.id, tenantId, dns]);

  const verify = async () => {
    setVerifying(true); setVerifyErr(''); setVerifyRes(null);
    try {
      const r = await superadminApi.verifyTenantDomain(tenantId, row.id);
      setVerifyRes(r);
      if (r.verified) onChanged();
    } catch (e) { setVerifyErr(errMsg(e, 'Verification failed')); }
    finally { setVerifying(false); }
  };

  const checkSsl = async () => {
    setSslBusy(true); setSslErr(''); setSsl(null);
    try {
      const r = await superadminApi.checkTenantDomainSsl(tenantId, row.id);
      setSsl(r);
      if (r.ssl_status !== row.ssl_status) onChanged();
    } catch (e) { setSslErr(errMsg(e, 'HTTPS check failed')); }
    finally { setSslBusy(false); }
  };

  const makePrimary = async () => {
    setPrimBusy(true); setPrimErr('');
    try { await superadminApi.makeTenantDomainPrimary(tenantId, row.id); onChanged(); }
    catch (e) { setPrimErr(errMsg(e, 'Could not make primary')); }
    finally { setPrimBusy(false); }
  };

  const panelId = `dns-panel-${row.id}`;
  const mono: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all', overflowWrap: 'anywhere' };
  const box: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)' };
  const lblStyle: React.CSSProperties = { fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)', marginBottom: 4 };

  return (
    <li className="panel p-4" style={{ listStyle: 'none', minWidth: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
          <Globe size={16} style={{ color: 'var(--text-3)', flexShrink: 0 }} aria-hidden />
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)', overflowWrap: 'anywhere', minWidth: 0 }}>{row.domain}</span>
          {row.is_primary && <span className="badge badge-info"><Star size={10} aria-hidden /> Primary</span>}
          {row.is_verified ? <span className="badge badge-success">Verified</span> : <span className="badge badge-warning">Unverified</span>}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {row.is_verified && (
            <>
              <button type="button" className="btn btn-outline btn-sm" onClick={checkSsl} disabled={sslBusy}>
                {sslBusy ? <Loader2 size={13} className="animate-spin" /> : <Lock size={13} />} Check HTTPS
              </button>
              {!row.is_primary && (
                <button type="button" className="btn btn-outline btn-sm" onClick={makePrimary} disabled={primBusy}>
                  {primBusy ? <Loader2 size={13} className="animate-spin" /> : <Star size={13} />} Make primary
                </button>
              )}
            </>
          )}
          <button type="button" className="btn btn-danger btn-sm" onClick={() => onRemove(row)} aria-label={`Remove ${row.domain}`}>
            <Trash2 size={13} /> Remove
          </button>
        </div>
      </div>

      <div style={{ marginTop: 12 }}><Progress verified={row.is_verified} httpsReady={httpsReady} /></div>
      {row.is_verified && !httpsReady && (
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 8 }}>
          HTTPS status is <strong>{row.ssl_status}</strong>. Use “Check HTTPS” once DNS points at the platform.
        </div>
      )}

      {primErr && <div role="alert" style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 8 }}>{primErr}</div>}
      {sslErr && <div role="alert" style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 8 }}>{sslErr}</div>}
      {ssl && (
        <div role="status" style={{
          marginTop: 10, padding: '10px 12px', borderRadius: 8, fontSize: 12,
          background: ssl.ok ? 'var(--success-bg)' : 'var(--error-bg)',
          border: `1px solid ${ssl.ok ? 'var(--success-border)' : 'var(--error-border)'}`,
          color: ssl.ok ? 'var(--success-text)' : 'var(--error-text)',
        }}>
          <div style={{ fontWeight: 700, display: 'flex', gap: 6, alignItems: 'center' }}>
            {ssl.ok ? <ShieldCheck size={14} /> : <AlertCircle size={14} />}{ssl.ok ? 'Certificate is valid' : 'Certificate check failed'}
          </div>
          <div style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{ssl.message}</div>
          {(ssl.issuer || ssl.expires_at) && (
            <div style={{ marginTop: 4 }}>Issuer: {ssl.issuer || '—'} · Expires: {fmtDate(ssl.expires_at)}</div>
          )}
        </div>
      )}

      {!row.is_verified && (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={panelId}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} DNS setup
          </button>
          {open && (
            <div id={panelId} style={{ marginTop: 8, display: 'grid', gap: 12 }}>
              {dnsErr && <div role="alert" style={{ fontSize: 12, color: 'var(--error-text)' }}>{dnsErr}</div>}
              {!dns && !dnsErr && <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Loading DNS instructions…</div>}
              {dns && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={lblStyle}>Record type</div>
                      <div style={box}><code style={mono}>{dns.record_type || 'TXT'}</code></div>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={lblStyle}>Name</div>
                      <div style={box}><code style={{ ...mono, flex: 1, minWidth: 0 }}>{dns.record_name}</code><CopyButton value={dns.record_name} label="record name" /></div>
                    </div>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={lblStyle}>Value</div>
                    <div style={box}><code style={{ ...mono, flex: 1, minWidth: 0 }}>{dns.record_value}</code><CopyButton value={dns.record_value} label="record value" /></div>
                  </div>
                  {dns.steps?.length > 0 && (
                    <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: 'var(--text-2)', display: 'grid', gap: 4 }}>
                      {dns.steps.map((s, i) => <li key={i}>{s}</li>)}
                    </ol>
                  )}
                </>
              )}
              <div>
                <button type="button" className="btn btn-primary btn-sm" onClick={verify} disabled={verifying}>
                  {verifying ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Verify now
                </button>
              </div>
              {verifyErr && <div role="alert" style={{ fontSize: 12, color: 'var(--error-text)' }}>{verifyErr}</div>}
              {verifyRes && (
                <div role="status" style={{
                  padding: '10px 12px', borderRadius: 8, fontSize: 12,
                  background: verifyRes.verified ? 'var(--success-bg)' : 'var(--warning-bg)',
                  border: `1px solid ${verifyRes.verified ? 'var(--success-border)' : 'var(--warning-border)'}`,
                  color: verifyRes.verified ? 'var(--success-text)' : 'var(--warning-text)',
                }}>
                  <div style={{ fontWeight: 700, display: 'flex', gap: 6, alignItems: 'center' }}>
                    {verifyRes.verified ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                    {verifyRes.verified ? 'Domain verified' : 'Not verified yet'}
                  </div>
                  <div style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{verifyRes.message}</div>
                  {!verifyRes.verified && (
                    <div style={{ marginTop: 6, display: 'grid', gap: 3 }}>
                      {verifyRes.expected_record && <div>Expected: <code style={mono}>{verifyRes.expected_record}</code></div>}
                      <div>
                        Found: {verifyRes.found_records && verifyRes.found_records.length > 0
                          ? verifyRes.found_records.map((r, i) => <code key={i} style={{ ...mono, display: 'block' }}>{r}</code>)
                          : <em>no TXT records found</em>}
                      </div>
                      <div>DNS changes can take a few minutes to hours to propagate.</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function DomainsTab({ tenantId }: { tenantId: number }) {
  const [rows, setRows] = useState<DomainRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [addErr, setAddErr] = useState('');
  const [toRemove, setToRemove] = useState<DomainRow | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeErr, setRemoveErr] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try { setRows(await superadminApi.getDomains(tenantId)); }
    catch (e) { setError(errMsg(e, 'Failed to load domains')); }
    finally { setLoading(false); }
  }, [tenantId]);

  useEffect(() => { void load(); }, [load]);

  const normalized = normalizeDomain(input);
  const valid = normalized !== '' && isValidDomain(normalized);
  const showInvalid = input.trim() !== '' && !valid;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || adding) return;
    setAdding(true); setAddErr('');
    try {
      await superadminApi.addDomain(tenantId, { domain: input.trim() });
      setInput('');
      await load(true);
    } catch (err) { setAddErr(errMsg(err, 'Could not add domain')); }
    finally { setAdding(false); }
  };

  const remove = async () => {
    if (!toRemove) return;
    setRemoving(true); setRemoveErr('');
    try {
      await superadminApi.deleteDomain(tenantId, toRemove.id);
      setToRemove(null);
      await load(true);
    } catch (err) { setRemoveErr(errMsg(err, 'Could not remove domain')); }
    finally { setRemoving(false); }
  };

  return (
    <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
      <div className="panel p-4" style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>
        A custom domain lets this tenant&apos;s staff and customers reach the platform at their own address (for example
        {' '}<code>track.example.com</code>) once DNS points to it. Verification proves the tenant owns the domain by
        asking them to publish a TXT record, so nobody can claim a name they do not control.
      </div>

      <form onSubmit={add} className="panel p-4" style={{ display: 'grid', gap: 8 }} noValidate>
        <label htmlFor={`add-domain-${tenantId}`} style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Add a domain</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <input
            id={`add-domain-${tenantId}`}
            className="input"
            style={{ flex: '1 1 220px', minWidth: 0, borderColor: showInvalid || addErr ? 'var(--error-border)' : undefined }}
            value={input}
            onChange={e => { setInput(e.target.value); setAddErr(''); }}
            placeholder="shop.example.com"
            autoComplete="off" autoCapitalize="none" spellCheck={false}
            aria-invalid={showInvalid || !!addErr}
            aria-describedby={`add-domain-hint-${tenantId}`}
          />
          <button type="submit" className="btn btn-primary" disabled={!valid || adding}>
            {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add domain
          </button>
        </div>
        <div id={`add-domain-hint-${tenantId}`} aria-live="polite" style={{ fontSize: 12, color: showInvalid || addErr ? 'var(--error-text)' : 'var(--text-3)', overflowWrap: 'anywhere' }}>
          {addErr
            ? addErr
            : showInvalid
              ? `“${normalized || input.trim()}” is not a valid domain name (e.g. shop.example.com).`
              : valid
                ? <>Will be saved as <strong>{normalized}</strong></>
                : 'Enter a hostname. Scheme, path and port are removed automatically.'}
        </div>
      </form>

      {loading ? <SkeletonTable rows={3} />
        : error ? <ErrorState message={error} onRetry={() => void load()} />
        : rows && rows.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={Globe}
              title="No custom domains yet"
              description="Add the address this tenant wants customers to use, then follow the DNS steps to verify it."
              action={<button type="button" className="btn btn-primary" onClick={() => document.getElementById(`add-domain-${tenantId}`)?.focus()}><Plus size={14} /> Add the first domain</button>}
            />
          </div>
        ) : (
          <ul style={{ display: 'grid', gap: 12, padding: 0, margin: 0 }}>
            {(rows || []).map(r => (
              <DomainCard key={r.id} tenantId={tenantId} row={r} onChanged={() => void load(true)} onRemove={d => { setRemoveErr(''); setToRemove(d); }} />
            ))}
          </ul>
        )}

      <ConfirmModal
        open={!!toRemove}
        title={`Remove ${toRemove?.domain ?? 'domain'}?`}
        description="The tenant will no longer be reachable at this address."
        confirmLabel="Remove domain"
        confirmVariant="danger"
        loading={removing}
        onConfirm={remove}
        onCancel={() => { if (!removing) setToRemove(null); }}
      >
        {toRemove?.is_primary && (
          <div style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', color: 'var(--warning-text)' }}>
            This is the primary domain. Links and emails that use it will stop working until another domain is made primary.
          </div>
        )}
        {removeErr && <div role="alert" style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 8 }}>{removeErr}</div>}
      </ConfirmModal>
    </div>
  );
}
