'use client';

import { useEffect, useState, useCallback } from 'react';
import { superadminApi, PlatformAuditLog } from '@/lib/api';
import { History, RefreshCw, Shield, AlertCircle } from 'lucide-react';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await superadminApi.listAuditLogs();
      setLogs(data || []);
    } catch (e) {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await superadminApi.listAuditLogs();
        if (isMounted) {
          setLogs(data || []);
        }
      } catch (e) {
        if (isMounted) {
          setLogs([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="space-y-6 max-w-6xl mx-auto text-gray-200">
      <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 shadow-xl flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-white">Platform Audit Trail & Security Logs</h2>
          <p className="text-xs text-gray-400 mt-0.5">Immutable cross-tenant record of configuration updates, impersonation and system events.</p>
        </div>
        <button
          onClick={loadLogs}
          className="p-2 bg-[#121824] hover:bg-gray-800 text-gray-300 rounded-xl border border-gray-800"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="bg-[#0E131B] rounded-3xl border border-gray-800/80 shadow-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#121824] text-gray-400 uppercase text-[10px] font-black tracking-wider border-b border-gray-800">
            <tr>
              <th className="px-6 py-4">Timestamp</th>
              <th className="px-6 py-4">Actor</th>
              <th className="px-6 py-4">Action</th>
              <th className="px-6 py-4">Target Entity</th>
              <th className="px-6 py-4">Reason / Changes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60 text-gray-300">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                  <RefreshCw className="animate-spin mx-auto text-amber-400 mb-2" size={20} />
                  <span>Loading security audit logs...</span>
                </td>
              </tr>
            ) : logs.length > 0 ? (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-gray-800/30">
                  <td className="px-6 py-4 text-gray-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-6 py-4">
                    <div className="font-bold text-white">{log.actor_email || 'System'}</div>
                    <span className="text-[10px] text-amber-400 font-mono uppercase font-bold">{log.actor_role}</span>
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-0.5 bg-gray-800 text-amber-300 rounded font-mono font-bold text-[10px]">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-gray-300 font-semibold">
                    {log.entity_type} {log.entity_id ? `(#${log.entity_id})` : ''}
                  </td>
                  <td className="px-6 py-4 text-gray-400 text-xs max-w-xs truncate">
                    {log.reason || log.new_value || '—'}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                  No security audit events recorded.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
