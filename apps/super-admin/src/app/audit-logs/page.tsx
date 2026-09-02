'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type PlatformAuditLog } from '@uniex/api-client';
import {
  History, RefreshCw, AlertCircle, Search, Filter
} from 'lucide-react';

export default function AuditLogsPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadAuditLogs();
  }, [loading, isLoggedIn, user, router]);

  const loadAuditLogs = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listAuditLogs();
      setLogs(data);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const filteredLogs = logs.filter((log) =>
    log.action.toLowerCase().includes(search.toLowerCase()) ||
    log.actor_email?.toLowerCase().includes(search.toLowerCase()) ||
    log.entity_type?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-amber-400" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <History className="w-7 h-7 text-amber-400" />
            Audit Logs
          </h1>
          <p className="text-gray-400 text-xs mt-1">Platform activity and changes</p>
        </div>
        <button
          onClick={loadAuditLogs}
          disabled={dataLoading}
          className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by action, user, or entity..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-gray-800/50 border border-gray-700 text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 transition-colors text-sm"
          />
        </div>
      </div>

      {/* Logs Table */}
      {dataLoading ? (
        <div className="space-y-3">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-12 bg-gray-800/30 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
          <History className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">No audit logs found</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 bg-gray-800/30">
                <th className="px-6 py-3 text-left font-bold text-white">Timestamp</th>
                <th className="px-6 py-3 text-left font-bold text-white">Actor</th>
                <th className="px-6 py-3 text-left font-bold text-white">Action</th>
                <th className="px-6 py-3 text-left font-bold text-white">Entity</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.map((log) => (
                <tr
                  key={log.id}
                  className="border-b border-gray-800 hover:bg-gray-800/20 transition-colors"
                >
                  <td className="px-6 py-3 text-gray-400 text-xs">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-6 py-3 text-white">
                    <div>
                      <p className="font-mono text-xs">{log.actor_email || 'System'}</p>
                      {log.actor_role && (
                        <p className="text-xs text-gray-400">{log.actor_role}</p>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-3 text-white font-mono text-xs uppercase">
                    {log.action}
                  </td>
                  <td className="px-6 py-3 text-gray-400 text-xs">
                    {log.entity_type} {log.entity_id && `(${log.entity_id})`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Stats Footer */}
      <div className="text-xs text-gray-500 text-center py-4 border-t border-gray-800">
        Showing {filteredLogs.length} of {logs.length} audit logs
      </div>

      {/* Info */}
      <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-400 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-blue-200">
          Audit logs track all platform actions for compliance and debugging. Includes tenant operations, user changes, and system events.
        </p>
      </div>
    </div>
  );
}
