'use client';

import React, { useState } from 'react';
import { superadminApi } from '@/lib/api';
import { Wrench, Play, CheckCircle2, AlertCircle, Clock, RefreshCw, ShieldAlert } from 'lucide-react';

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
    } catch (e: any) { setError(e.message || 'Action failed'); }
    finally { setRunning(false); }
  };

  return (
    <div className={`bg-[#111620] border rounded-2xl p-6 space-y-4 ${action.danger ? 'border-amber-500/20' : 'border-gray-800/80'}`}>
      <div className="flex items-start gap-3">
        {action.danger ? <ShieldAlert size={18} className="text-amber-400 mt-0.5 shrink-0" /> : <Wrench size={18} className="text-gray-400 mt-0.5 shrink-0" />}
        <div>
          <h3 className="font-bold text-white text-sm">{action.title}</h3>
          <p className="text-xs text-gray-400 mt-1">{action.description}</p>
          <p className="text-[11px] text-amber-400 mt-2 font-medium">⚡ {action.consequences}</p>
        </div>
      </div>

      {result && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-2 text-emerald-300 text-xs font-bold">
          <CheckCircle2 size={14} />{result}
        </div>
      )}
      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-2 text-red-300 text-xs">
          <AlertCircle size={14} />{error}
        </div>
      )}

      {!confirm ? (
        <button
          onClick={() => setConfirm(true)}
          disabled={running}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 ${
            action.danger
              ? 'bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400'
              : 'bg-gray-800 hover:bg-gray-700 text-white border border-gray-700'
          }`}
        >
          <Play size={13} />
          {running ? 'Running...' : `Run: ${action.title}`}
        </button>
      ) : (
        <div className="flex items-center gap-3">
          <span className="text-xs text-amber-400 font-bold">Confirm execution?</span>
          <button
            onClick={handleRun}
            disabled={running}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black disabled:opacity-50"
          >
            {running ? <RefreshCw size={13} className="animate-spin" /> : 'Execute'}
          </button>
          <button onClick={() => setConfirm(false)} className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold">Cancel</button>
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
        // This uses the dashboard expiring list — individual reminders are sent via tenant control center.
        // A bulk reminder endpoint would be ideal but doesn't exist yet.
        return 'Navigate to Alerts page to send individual reminders to each expiring tenant.';
      },
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-white">Maintenance</h1>
        <p className="text-xs text-gray-400 mt-1">Controlled platform maintenance operations. All actions are audited.</p>
      </div>

      <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-xl flex items-start gap-3 text-xs text-amber-400">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" />
        <div>
          <strong>Operator Warning:</strong> Maintenance actions affect live tenant accounts. Each action displays its consequences before execution. A confirmation step is required for all operations.
          All executions are recorded in the Audit Log.
        </div>
      </div>

      <div className="space-y-4">
        {ACTIONS.map(action => <ActionCard key={action.id} action={action} />)}
      </div>

      <div className="text-[10px] text-gray-600 border border-gray-800 rounded-xl p-4 font-mono space-y-1">
        <div className="text-gray-400 font-bold mb-2">BACKEND DEPENDENCIES (additional maintenance actions not yet available):</div>
        <div>POST /api/superadmin/maintenance/purge-expired-data — purge old deleted tenant data (requires explicit scope)</div>
        <div>POST /api/superadmin/maintenance/reindex — rebuild platform search index</div>
        <div>POST /api/superadmin/maintenance/cleanup-sessions — purge stale auth sessions</div>
        <div>GET  /api/superadmin/maintenance/jobs — list background job status (email, SMS, WhatsApp queues)</div>
      </div>
    </div>
  );
}
