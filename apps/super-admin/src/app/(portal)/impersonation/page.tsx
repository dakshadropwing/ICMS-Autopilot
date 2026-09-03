'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, PlatformAuditLog } from '@/lib/api';
import { KeyRound, RefreshCw, AlertCircle, ShieldAlert, Eye } from 'lucide-react';

export default function ImpersonationPage() {
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true); setError('');
    // Filter audit logs for impersonation actions
    superadminApi.listAuditLogs()
      .then(data => setLogs((data || []).filter(l => l.action && l.action.toLowerCase().includes('impersonat'))))
      .catch((e: any) => setError(e.message || 'Failed to load impersonation history'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Impersonation History</h1>
          <p className="text-xs text-gray-400 mt-1">Complete audit trail of all impersonation sessions performed by platform operators</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold border border-gray-700">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
      </div>

      {/* Policy */}
      <div className="p-5 bg-[#111620] border border-amber-500/20 rounded-2xl flex items-start gap-4">
        <ShieldAlert size={20} className="text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-2">
          <div className="text-sm font-bold text-white">Impersonation Security Policy</div>
          <ul className="text-xs text-gray-400 space-y-1.5 list-disc list-inside">
            <li>Every impersonation session is recorded with operator identity, tenant, timestamp, and audit reference</li>
            <li>Impersonation uses a one-time exchange code — the super admin JWT is never exposed to the tenant application</li>
            <li>A visible banner is displayed throughout the session; it cannot be dismissed</li>
            <li>Impersonation sessions cannot be extended — a new session must be explicitly initiated</li>
            <li>Actions performed during impersonation are attributed to both the operator and the tenant</li>
          </ul>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />{error}
        </div>
      )}

      {/* History Table */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-500"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={20} />Loading impersonation history...</div>
        ) : logs.length === 0 ? (
          <div className="py-16 text-center text-gray-500">
            <KeyRound size={28} className="mx-auto mb-3 text-gray-700" />
            No impersonation sessions recorded.
            {/* Note: if the audit log doesn't include impersonation events yet, this is a backend dependency */}
            <div className="text-[10px] mt-2 text-gray-600">
              Note: This requires the audit log to record impersonation events with action="impersonation_start".
            </div>
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-[#141B26] border-b border-gray-800">
              <tr className="text-gray-400 text-[10px] uppercase tracking-wider">
                <th className="py-3.5 px-5 text-left">When</th>
                <th className="py-3.5 px-5 text-left">Operator</th>
                <th className="py-3.5 px-5 text-left">Action</th>
                <th className="py-3.5 px-5 text-left">Tenant</th>
                <th className="py-3.5 px-5 text-left">Reason / Reference</th>
                <th className="py-3.5 px-5 text-right">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {logs.map(log => (
                <tr key={log.id} className="hover:bg-gray-800/20 transition-colors">
                  <td className="py-3.5 px-5 text-gray-400 whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                  <td className="py-3.5 px-5">
                    <div className="font-bold text-white">{log.actor_email || 'System'}</div>
                    <div className="text-[9px] text-amber-400 uppercase">{log.actor_role}</div>
                  </td>
                  <td className="py-3.5 px-5">
                    <span className="px-2 py-0.5 bg-amber-500/10 text-amber-300 rounded font-mono text-[10px] border border-amber-500/20">{log.action}</span>
                  </td>
                  <td className="py-3.5 px-5">
                    {log.tenant_id ? (
                      <Link href={`/tenants/${log.tenant_id}`} className="text-amber-400 hover:underline font-mono text-[10px]">#{log.tenant_id}</Link>
                    ) : <span className="text-gray-600">—</span>}
                  </td>
                  <td className="py-3.5 px-5 text-gray-500 max-w-xs truncate">{log.reason || log.new_value || '—'}</td>
                  <td className="py-3.5 px-5 text-right">
                    <Link href={`/audit-logs`} className="p-1.5 text-gray-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-colors inline-flex">
                      <Eye size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
