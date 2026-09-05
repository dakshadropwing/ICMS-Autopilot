'use client';

import React, { useState } from 'react';
import { superadminApi } from '@/lib/api';
import { Wrench, Play, CheckCircle2, AlertCircle, RefreshCw, ShieldAlert, Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/ui';

type Action = {
  id: string;
  title: string;
  description: string;
  consequences: string;
  danger: boolean;
  run: () => Promise<string>;
};

function ActionCard({ action }: { action: Action }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);

  const handleRun = async () => {
    setRunning(true); setResult(''); setError(''); setConfirm(false);
    try {
      const msg = await action.run();
      setResult(msg);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Action failed'); }
    finally { setRunning(false); }
  };

  return (
    <div className="panel p-5 space-y-4" style={action.danger ? { borderColor: 'var(--warning-border)' } : {}}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        {action.danger
          ? <ShieldAlert size={18} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 1 }} />
          : <Wrench size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 1 }} />}
        <div>
          <h3 style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>{action.title}</h3>
          <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{action.description}</p>
          <p style={{ fontSize: 11, color: 'var(--warning-text)', marginTop: 6, fontWeight: 500 }}>
            {action.consequences}
          </p>
        </div>
      </div>

      {result && (
        <div className="panel p-3" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={14} style={{ color: 'var(--success-text)' }} />
          <span style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600 }}>{result}</span>
        </div>
      )}
      {error && (
        <div className="panel p-3" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={14} style={{ color: 'var(--error-text)' }} />
          <span style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</span>
        </div>
      )}

      {!confirm ? (
        <button
          onClick={() => setConfirm(true)}
          disabled={running}
          className={`btn btn-sm ${action.danger ? 'btn-secondary' : 'btn-secondary'}`}
          style={action.danger ? { color: 'var(--warning-text)', borderColor: 'var(--warning-border)', background: 'var(--warning-bg)' } : {}}
        >
          <Play size={12} />
          {running ? 'Running…' : `Run: ${action.title}`}
        </button>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--warning-text)', fontWeight: 600 }}>Confirm execution?</span>
          <button onClick={handleRun} disabled={running} className="btn btn-danger btn-sm">
            {running ? <Loader2 size={12} className="animate-spin" /> : null}
            {running ? 'Running…' : 'Execute'}
          </button>
          <button onClick={() => setConfirm(false)} className="btn btn-secondary btn-sm">Cancel</button>
        </div>
      )}
    </div>
  );
}

export default function MaintenancePage() {
  const ACTIONS: Action[] = [
    {
      id: 'expiration-scan',
      title: 'Subscription Expiration Scan',
      description: 'Scans all tenants for expired subscriptions and auto-locks accounts that are past the grace period without a valid payment.',
      consequences: 'Expired tenants without payment will be locked immediately. Active tenants are unaffected.',
      danger: true,
      run: async () => {
        const res = await superadminApi.triggerExpirationScan();
        return `Scan complete. ${res.locked_count} expired tenant account(s) locked. ${res.message}`;
      },
    },
    {
      id: 'ai-reminder-scan',
      title: 'Send AI Renewal Reminders (All Expiring)',
      description: 'Queries all tenants expiring in the next 30 days and sends AI-generated renewal reminders via Email, WhatsApp, and In-App notifications.',
      consequences: 'Sends renewal notifications to all expiring tenants that have not yet received a reminder in this cycle.',
      danger: false,
      run: async () => {
        const expiring = await superadminApi.getExpiringTenants();
        if (!expiring || expiring.length === 0) {
          return 'No expiring tenants found. No reminders sent.';
        }
        const results = await Promise.allSettled(
          expiring.map(t => superadminApi.sendAIReminder({ tenant_id: t.tenant_id, channel: 'all' }))
        );
        const succeeded = results.filter(r => r.status === 'fulfilled').length;
        const failed = results.length - succeeded;
        return `Sent ${succeeded} reminders successfully (${failed} failed).`;
      },
    },
  ];

  return (
    <div className="space-y-5" style={{ maxWidth: 800 }}>
      <PageHeader
        title="Maintenance"
        subtitle="Controlled platform maintenance operations. All actions are audited."
      />

      <div className="panel p-4" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'var(--warning-bg)', borderColor: 'var(--warning-border)' }}>
        <ShieldAlert size={16} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 1 }} />
        <p style={{ fontSize: 12, color: 'var(--warning-text)' }}>
          <strong>Operator Warning:</strong> Maintenance actions affect live tenant accounts. Each action displays its consequences before execution. A confirmation step is required for all operations. All executions are recorded in the Audit Log.
        </p>
      </div>

      <div className="space-y-4">
        {ACTIONS.map(action => <ActionCard key={action.id} action={action} />)}
      </div>

      <div className="panel p-4" style={{ background: 'var(--surface-subtle)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>Backend endpoints not yet exposed in this UI</div>
        {[
          'POST /api/superadmin/maintenance/purge-expired-data',
          'POST /api/superadmin/maintenance/reindex',
          'POST /api/superadmin/maintenance/cleanup-sessions',
          'GET  /api/superadmin/maintenance/jobs',
        ].map(ep => (
          <div key={ep} style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-4)', marginTop: 4 }}>{ep}</div>
        ))}
      </div>
    </div>
  );
}
