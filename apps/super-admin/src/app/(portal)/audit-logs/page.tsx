'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { superadminApi, PlatformAuditLog } from '@/lib/api';
import { History, RefreshCw, Search, X, ChevronRight, Eye } from 'lucide-react';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [detail, setDetail] = useState<PlatformAuditLog | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.listAuditLogs();
      setLogs(data || []);
    } catch (e: any) { setError(e.message || 'Failed to load audit logs'); setLogs([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = logs.filter(log => {
    const matchSearch = !search ||
      (log.actor_email || '').toLowerCase().includes(search.toLowerCase()) ||
      log.action.toLowerCase().includes(search.toLowerCase()) ||
      (log.entity_type || '').toLowerCase().includes(search.toLowerCase());
    const matchAction = !actionFilter || log.action === actionFilter;
    const matchRole = !roleFilter || log.actor_role === roleFilter;
    return matchSearch && matchAction && matchRole;
  });

  const uniqueActions = Array.from(new Set(logs.map(l => l.action))).sort();
  const uniqueRoles = Array.from(new Set(logs.map(l => l.actor_role).filter((r): r is string => !!r))).sort();

  const actionColor = (action: string) => {
    if (action.includes('impersonat')) return 'bg-amber-500/10 text-amber-300 border-amber-500/20';
    if (action.includes('create') || action.includes('provision')) return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20';
    if (action.includes('delete') || action.includes('suspend') || action.includes('lock')) return 'bg-red-500/10 text-red-300 border-red-500/20';
    if (action.includes('update') || action.includes('change')) return 'bg-blue-500/10 text-blue-300 border-blue-500/20';
    return 'bg-gray-800 text-gray-300 border-gray-700';
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-lg bg-[#0E131B] border-l border-gray-800 h-full overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-[#0E131B] border-b border-gray-800 p-5 flex items-center justify-between">
              <h2 className="font-black text-white text-sm">Audit Entry #{detail.id}</h2>
              <button onClick={() => setDetail(null)} className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-5 text-xs">
              {[
                { label: 'When', value: new Date(detail.created_at).toLocaleString() },
                { label: 'Actor', value: detail.actor_email || 'System' },
                { label: 'Actor Role', value: detail.actor_role || '—' },
                { label: 'Action', value: detail.action },
                { label: 'Entity Type', value: detail.entity_type || '—' },
                { label: 'Entity ID', value: detail.entity_id || '—' },
                { label: 'Tenant ID', value: detail.tenant_id ? String(detail.tenant_id) : '—' },
                { label: 'Reason', value: detail.reason || '—' },
              ].map(({ label, value }) => (
                <div key={label} className="border-b border-gray-800/60 pb-3 last:border-0">
                  <div className="text-gray-500 uppercase tracking-wider text-[9px] font-bold mb-1">{label}</div>
                  <div className="text-white font-medium break-all">{value}</div>
                </div>
              ))}
              {detail.old_value && (
                <div className="border-b border-gray-800/60 pb-3">
                  <div className="text-gray-500 uppercase tracking-wider text-[9px] font-bold mb-1">Previous Value</div>
                  <pre className="text-gray-300 text-[10px] bg-[#141B26] p-3 rounded-xl overflow-x-auto whitespace-pre-wrap">{detail.old_value}</pre>
                </div>
              )}
              {detail.new_value && (
                <div>
                  <div className="text-gray-500 uppercase tracking-wider text-[9px] font-bold mb-1">New Value</div>
                  <pre className="text-gray-300 text-[10px] bg-[#141B26] p-3 rounded-xl overflow-x-auto whitespace-pre-wrap">{detail.new_value}</pre>
                </div>
              )}
              {detail.tenant_id && (
                <div className="pt-3 border-t border-gray-800">
                  <Link href={`/tenants/${detail.tenant_id}`} className="flex items-center gap-1.5 text-amber-400 hover:underline text-xs font-bold">
                    <ChevronRight size={13} />View Tenant {detail.tenant_id}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Audit Logs</h1>
          <p className="text-xs text-gray-400 mt-1">Immutable platform-wide action history. {logs.length} events loaded.</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold border border-gray-700">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-[#111620] border border-gray-800/80 rounded-2xl p-4">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search actor, action, entity..."
            className="w-full bg-[#18202C] border border-gray-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-400"
          />
        </div>
        <select
          value={actionFilter}
          onChange={e => setActionFilter(e.target.value)}
          className="bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-300 focus:outline-none focus:border-amber-400"
        >
          <option value="">All Actions</option>
          {uniqueActions.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          className="bg-[#18202C] border border-gray-700 rounded-xl px-3 py-2 text-xs text-gray-300 focus:outline-none focus:border-amber-400"
        >
          <option value="">All Roles</option>
          {uniqueRoles.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        {(search || actionFilter || roleFilter) && (
          <button onClick={() => { setSearch(''); setActionFilter(''); setRoleFilter(''); }} className="text-xs text-gray-500 hover:text-white flex items-center gap-1">
            <X size={13} />Clear
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>
      )}

      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-[#141B26] border-b border-gray-800">
            <tr className="text-gray-400 text-[10px] uppercase tracking-wider">
              <th className="py-3.5 px-5 text-left">When</th>
              <th className="py-3.5 px-5 text-left">Actor</th>
              <th className="py-3.5 px-5 text-left">Action</th>
              <th className="py-3.5 px-5 text-left">Entity</th>
              <th className="py-3.5 px-5 text-left">Tenant</th>
              <th className="py-3.5 px-5 text-left">Detail</th>
              <th className="py-3.5 px-5 text-right">View</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60">
            {loading ? (
              <tr><td colSpan={7} className="py-12 text-center text-gray-500"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={18} />Loading audit logs...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="py-12 text-center text-gray-500">No audit events match the current filters.</td></tr>
            ) : filtered.map(log => (
              <tr key={log.id} className="hover:bg-gray-800/20 transition-colors cursor-pointer" onClick={() => setDetail(log)}>
                <td className="py-3.5 px-5 text-gray-400 whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                <td className="py-3.5 px-5">
                  <div className="font-bold text-white">{log.actor_email || 'System'}</div>
                  {log.actor_role && <div className="text-[9px] text-amber-400 uppercase">{log.actor_role}</div>}
                </td>
                <td className="py-3.5 px-5">
                  <span className={`px-2 py-0.5 rounded font-mono text-[10px] border ${actionColor(log.action)}`}>{log.action}</span>
                </td>
                <td className="py-3.5 px-5 text-gray-300">{log.entity_type}{log.entity_id ? ` #${log.entity_id}` : ''}</td>
                <td className="py-3.5 px-5">
                  {log.tenant_id
                    ? <span className="text-amber-400 font-mono text-[10px]">#{log.tenant_id}</span>
                    : <span className="text-gray-600">—</span>
                  }
                </td>
                <td className="py-3.5 px-5 text-gray-500 max-w-xs truncate">{log.reason || log.new_value || '—'}</td>
                <td className="py-3.5 px-5 text-right" onClick={e => { e.stopPropagation(); setDetail(log); }}>
                  <button className="p-1.5 text-gray-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-colors">
                    <Eye size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="text-center text-xs text-gray-600">
          Showing {filtered.length} of {logs.length} entries.{' '}
          {logs.length >= 100 && 'Pagination and date-range filtering require backend API enhancement.'}
        </div>
      )}
    </div>
  );
}
