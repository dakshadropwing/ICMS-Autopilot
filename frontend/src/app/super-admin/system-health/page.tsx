'use client';

import { useEffect, useState, useCallback } from 'react';
import { superadminApi, SystemHealthData } from '@/lib/api';
import {
  Activity, Server, Database, Radio, RefreshCw,
  CheckCircle2, AlertCircle, ShieldCheck, Cpu
} from 'lucide-react';

export default function SystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try {
      const data = await superadminApi.getSystemHealth();
      setHealth(data);
    } catch (e) {
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await superadminApi.getSystemHealth();
        if (isMounted) {
          setHealth(data);
        }
      } catch (e) {
        if (isMounted) {
          setHealth(null);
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
    <div className="space-y-6 max-w-5xl mx-auto text-gray-200">
      <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 shadow-xl flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-white">Platform System Health & Runtime Metrics</h2>
          <p className="text-xs text-gray-400 mt-0.5">Real-time health telemetry across database, API gateway and external carrier pipes.</p>
        </div>
        <button
          onClick={loadHealth}
          className="flex items-center space-x-2 px-4 py-2 bg-[#121824] hover:bg-gray-800 text-gray-300 rounded-xl text-xs font-bold border border-gray-800"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && !health ? (
        <div className="py-20 text-center text-gray-500">
          <RefreshCw className="animate-spin mx-auto text-amber-400 mb-2" size={28} />
          <span>Polling platform telemetry...</span>
        </div>
      ) : health ? (
        <div className="space-y-6">
          {/* Overall Health Status Banner */}
          <div className="p-6 bg-gradient-to-r from-emerald-950/40 via-[#0E131B] to-emerald-950/40 border border-emerald-500/30 rounded-3xl flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">All Platform Services Operational</h3>
                <p className="text-xs text-gray-400 mt-0.5">Telemetry verified at {new Date(health.timestamp).toLocaleTimeString()}</p>
              </div>
            </div>
            <span className="px-3.5 py-1.5 bg-emerald-500 text-[#090C10] rounded-xl font-black text-xs uppercase tracking-wider shadow-md">
              {health.overall_status}
            </span>
          </div>

          {/* Infrastructure Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 space-y-2">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-xs font-bold uppercase">PostgreSQL Database</span>
                <Database size={18} className="text-emerald-400" />
              </div>
              <div className="text-xl font-black text-white">{health.database.status}</div>
              <div className="text-[11px] text-gray-400">{health.database.type} · Active Pool</div>
            </div>

            <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 space-y-2">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-xs font-bold uppercase">API Engine</span>
                <Server size={18} className="text-blue-400" />
              </div>
              <div className="text-xl font-black text-white">{health.api_server.status}</div>
              <div className="text-[11px] text-gray-400">{health.api_server.framework}</div>
            </div>

            <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 space-y-2">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-xs font-bold uppercase">Process Memory</span>
                <Cpu size={18} className="text-amber-400" />
              </div>
              <div className="text-xl font-black text-white">{health.memory_usage_mb} MB</div>
              <div className="text-[11px] text-gray-400">RAM Allocated</div>
            </div>
          </div>

          {/* Carrier Integrations Status */}
          <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 shadow-xl space-y-4">
            <h3 className="font-bold text-white text-base">Carrier & Payment Pipes</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {health.integrations.map((item, idx) => (
                <div key={idx} className="p-3.5 bg-[#121824] rounded-2xl border border-gray-800 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-white text-xs">{item.provider}</div>
                    <div className="text-[10px] text-gray-500 uppercase font-semibold">{item.category}</div>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 rounded text-[10px] font-bold">
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
