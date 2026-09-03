'use client';

import { useEffect, useState, useCallback } from 'react';
import { superadminApi, SystemHealthData } from '@/lib/api';
import {
  Activity, Server, Database, Radio, RefreshCw,
  CheckCircle2, AlertCircle, Cpu, XCircle, Clock,
} from 'lucide-react';

function StatusDot({ status }: { status: string }) {
  const ok = status === 'healthy' || status === 'ok' || status === 'configured';
  const degraded = status === 'degraded' || status === 'partial';
  return (
    <span className={`inline-block w-2 h-2 rounded-full ${ok ? 'bg-emerald-400' : degraded ? 'bg-amber-400' : 'bg-red-400'}`} />
  );
}

function StatusBadge({ status }: { status: string }) {
  const ok = status === 'healthy' || status === 'ok' || status === 'configured';
  const degraded = status === 'degraded' || status === 'partial';
  const cls = ok
    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    : degraded
    ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    : 'bg-red-500/10 text-red-400 border-red-500/20';
  return <span className={`px-2.5 py-0.5 rounded text-[10px] font-black uppercase border ${cls}`}>{status}</span>;
}

export default function SystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.getSystemHealth();
      setHealth(data);
      setLastRefreshed(new Date());
    } catch (e: any) {
      setError(e.message || 'Failed to fetch system health');
      setHealth(null);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadHealth();
    // Poll every 60 seconds
    const interval = setInterval(loadHealth, 60_000);
    return () => clearInterval(interval);
  }, [loadHealth]);

  const isHealthy = health?.overall_status === 'healthy' || health?.overall_status === 'ok';
  const isDegraded = health?.overall_status === 'degraded';

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">System Health</h1>
          <p className="text-xs text-gray-400 mt-1">
            Real-time platform infrastructure telemetry. Auto-refreshes every 60 seconds.
            {lastRefreshed && <span className="ml-2 text-gray-600">Last: {lastRefreshed.toLocaleTimeString()}</span>}
          </p>
        </div>
        <button
          onClick={loadHealth}
          className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold border border-gray-700"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh Now
        </button>
      </div>

      {error && (
        <div className="p-5 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-3">
          <XCircle size={18} className="text-red-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-red-400 font-bold text-sm">Health Check Failed</div>
            <div className="text-xs text-red-300 mt-1">{error}</div>
            <button onClick={loadHealth} className="mt-3 px-3 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded-lg text-xs font-bold transition-colors">
              Retry
            </button>
          </div>
        </div>
      )}

      {loading && !health ? (
        <div className="py-20 text-center text-gray-500">
          <RefreshCw className="animate-spin mx-auto text-amber-400 mb-3" size={28} />
          <span className="text-sm">Polling platform telemetry...</span>
        </div>
      ) : health ? (
        <div className="space-y-6">
          {/* Overall Status */}
          <div className={`p-6 border rounded-2xl flex items-center justify-between ${
            isHealthy ? 'bg-emerald-950/30 border-emerald-500/30' :
            isDegraded ? 'bg-amber-950/30 border-amber-500/30' :
            'bg-red-950/30 border-red-500/30'
          }`}>
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                isHealthy ? 'bg-emerald-500/10 text-emerald-400' :
                isDegraded ? 'bg-amber-500/10 text-amber-400' :
                'bg-red-500/10 text-red-400'
              }`}>
                {isHealthy ? <CheckCircle2 size={24} /> : isDegraded ? <AlertCircle size={24} /> : <XCircle size={24} />}
              </div>
              <div>
                <h3 className="text-base font-black text-white">
                  {isHealthy ? 'All Systems Operational' : isDegraded ? 'Platform Partially Degraded' : 'Platform Issues Detected'}
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Verified at {new Date(health.timestamp).toLocaleTimeString()}
                </p>
              </div>
            </div>
            <StatusBadge status={health.overall_status} />
          </div>

          {/* Core Infrastructure */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between text-gray-400 text-xs">
                <span className="font-bold uppercase tracking-wider">Database</span>
                <Database size={16} className="text-blue-400" />
              </div>
              <div className="flex items-center gap-2">
                <StatusDot status={health.database.status} />
                <span className="text-sm font-black text-white capitalize">{health.database.status}</span>
              </div>
              <div className="text-[11px] text-gray-500">{health.database.type}</div>
              {health.database.pool && (
                <div className="text-[10px] text-gray-600 font-mono">Pool: {health.database.pool}</div>
              )}
            </div>

            <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between text-gray-400 text-xs">
                <span className="font-bold uppercase tracking-wider">API Server</span>
                <Server size={16} className="text-emerald-400" />
              </div>
              <div className="flex items-center gap-2">
                <StatusDot status={health.api_server.status} />
                <span className="text-sm font-black text-white capitalize">{health.api_server.status}</span>
              </div>
              <div className="text-[11px] text-gray-500">{health.api_server.framework}</div>
              {health.api_server.version && (
                <div className="text-[10px] text-gray-600 font-mono">v{health.api_server.version}</div>
              )}
            </div>

            <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between text-gray-400 text-xs">
                <span className="font-bold uppercase tracking-wider">Memory</span>
                <Cpu size={16} className="text-amber-400" />
              </div>
              <div className="text-sm font-black text-white">{health.memory_usage_mb} MB</div>
              <div className="text-[11px] text-gray-500">Process RSS</div>
              <div className={`text-[10px] font-bold ${health.memory_usage_mb > 512 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {health.memory_usage_mb > 512 ? 'High usage' : 'Normal'}
              </div>
            </div>
          </div>

          {/* Integrations */}
          {health.integrations.length > 0 && (
            <div className="bg-[#111620] border border-gray-800/80 rounded-2xl p-6 space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-400">Integration Health</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {health.integrations.map((item, idx) => {
                  const ok = item.status === 'healthy' || item.status === 'ok' || item.status === 'configured';
                  return (
                    <div
                      key={idx}
                      className={`p-4 rounded-xl border flex items-center justify-between transition-colors ${
                        ok ? 'bg-[#141B26] border-gray-800' : 'bg-amber-950/20 border-amber-500/20'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-white text-xs">{item.provider}</div>
                        <div className="text-[9px] text-gray-500 uppercase tracking-wider mt-0.5">{item.category}</div>
                        <div className="text-[9px] text-gray-600 capitalize mt-0.5">{item.environment}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <StatusDot status={item.status} />
                        <span className={`text-[9px] font-bold capitalize ${ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {item.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Degraded alert */}
          {!isHealthy && (
            <div className="p-5 bg-amber-500/5 border border-amber-500/20 rounded-2xl flex items-start gap-3">
              <AlertCircle size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-400">
                <strong>Platform degradation detected.</strong> Review the components above and check your infrastructure.
                Alert the on-call engineer if degradation persists beyond 5 minutes.
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
