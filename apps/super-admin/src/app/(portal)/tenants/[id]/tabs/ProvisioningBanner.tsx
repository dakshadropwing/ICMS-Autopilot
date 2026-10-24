'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Circle } from 'lucide-react';
import { superadminApi, TenantInfo, TenantProvisioningOut } from '@/lib/api';

const STEPS: { key: string; label: string }[] = [
  { key: 'created', label: 'Organisation created' },
  { key: 'subscription_created', label: 'Subscription set up' },
  { key: 'features_configured', label: 'Features configured' },
  { key: 'admin_user_created', label: 'Admin account created' },
  { key: 'ready', label: 'Ready' },
];
const DONE = new Set(['ready', 'completed']);
const STALL_AFTER_MS = 90_000;

/**
 * Shows onboarding progress for a tenant that is not fully set up. Disappears once the tenant is ready.
 * While steps are still running it refreshes itself; if nothing moves for a while it says so and offers
 * to resume, instead of spinning forever.
 */
export default function ProvisioningBanner({ tenant, onRefresh }: { tenant: TenantInfo; onRefresh: () => void }) {
  const status = tenant.provisioning_status || 'ready';
  const [detail, setDetail] = useState<TenantProvisioningOut | null>(null);
  const [since] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setDetail(await superadminApi.getTenantProvisioning(tenant.id)); } catch { /* the tenant header still shows the status */ }
  }, [tenant.id]);

  const finished = DONE.has(status);

  useEffect(() => {
    if (finished) return;
    load();
    const poll = setInterval(() => { load(); onRefresh(); setNow(Date.now()); }, 5000);
    return () => clearInterval(poll);
  }, [finished, load, onRefresh]);

  if (finished) return null;

  const failed = status === 'failed';
  const current = failed ? (detail?.events.filter(e => e.outcome === 'failed').slice(-1)[0]?.step ?? '') : status;
  const currentIdx = Math.max(0, STEPS.findIndex(s => s.key === current));
  const stalled = !failed && now - since > STALL_AFTER_MS;

  const resume = async () => {
    setRetrying(true); setError('');
    try { await superadminApi.retryTenantProvisioning(tenant.id); await load(); onRefresh(); }
    catch (e: unknown) { setError(e instanceof Error ? e.message : 'Could not resume setup'); }
    finally { setRetrying(false); }
  };

  const tone = failed ? 'error' : stalled ? 'warning' : 'info';
  return (
    <div className="panel p-4" style={{ background: `var(--${tone}-bg)`, borderColor: `var(--${tone}-border)` }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 240, flex: 1 }}>
          {failed ? <AlertCircle size={18} style={{ color: 'var(--error-text)', marginTop: 1 }} />
            : stalled ? <AlertCircle size={18} style={{ color: 'var(--warning-text)', marginTop: 1 }} />
            : <Loader2 size={18} className="animate-spin" style={{ color: 'var(--info-text)', marginTop: 1 }} />}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: `var(--${tone}-text)` }}>
              {failed ? 'Setting up this organisation did not finish'
                : stalled ? 'Setup is taking longer than expected'
                : 'Setting up this organisation…'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 3 }}>
              {failed
                ? (tenant.provisioning_error || 'A setup step failed. Nothing was lost — resuming continues from the step that failed.')
                : stalled
                ? 'No step has completed for a while. You can resume setup; finished steps are never repeated.'
                : 'This usually takes a few seconds. The page updates by itself.'}
            </div>
          </div>
        </div>
        {(failed || stalled) && (
          <button onClick={resume} disabled={retrying} className="btn btn-primary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={12} className={retrying ? 'animate-spin' : ''} />{retrying ? 'Resuming…' : 'Resume setup'}
          </button>
        )}
      </div>
      <ol style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '6px 18px', margin: '12px 0 0', padding: 0 }}>
        {STEPS.map((s, i) => {
          const done = i < currentIdx;
          const active = i === currentIdx;
          return (
            <li key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: active ? 700 : 500, color: done ? 'var(--success-text)' : active ? `var(--${tone}-text)` : 'var(--text-4)' }}>
              {done ? <CheckCircle2 size={13} /> : active && !failed && !stalled ? <Loader2 size={13} className="animate-spin" /> : active ? <AlertCircle size={13} /> : <Circle size={13} />}
              {s.label}
            </li>
          );
        })}
      </ol>
      {error && <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 8 }}>{error}</div>}
    </div>
  );
}
