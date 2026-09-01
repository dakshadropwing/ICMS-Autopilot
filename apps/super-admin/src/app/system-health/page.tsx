'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type SystemHealthData } from '@uniex/api-client';
import {
  Activity, RefreshCw, AlertCircle, CheckCircle, AlertTriangle, Server
} from 'lucide-react';

export default function SystemHealthPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadHealth();
  }, [loading, isLoggedIn, user, router]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(loadHealth, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh]);

  const loadHealth = async () => {
    try {
      const data = await superadminApi.getSystemHealth();
      setHealth(data);
    } catch (err) {
      console.error('Failed to load system health:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case 'healthy':
        return <CheckCircle className="w-6 h-6 text-emerald-400" />;
      case 'degraded':
        return <AlertTriangle className="w-6 h-6 text-amber-400" />;
      case 'unhealthy':
        return <AlertCircle className="w-6 h-6 text-rose-400" />;
      default:
        return <AlertCircle className="w-6 h-6 text-gray-400" />;
    }
  };

  const statusBg = (status: string) => {
    switch (status) {
      case 'healthy':
        return 'bg-emerald-500/10 text-emerald-300';
      case 'degraded':
        return 'bg-amber-500/10 text-amber-300';
      case 'unhealthy':
        return 'bg-rose-500/10 text-rose-300';
      default:
        return 'bg-gray-500/10 text-gray-300';
    }
  };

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
            <Activity className="w-7 h-7 text-amber-400" />
            System Health
          </h1>
          <p className="text-gray-400 text-xs mt-1">Infrastructure and service status</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="w-4 h-4 rounded cursor-pointer"
            />
            Auto-refresh (5s)
          </label>
          <button
            onClick={loadHealth}
            disabled={dataLoading}
            className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4 inline mr-2" />
            Refresh
          </button>
        </div>
      </div>

      {dataLoading ? (
        <div className="space-y-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-32 bg-gray-800/30 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : health ? (
        <>
          {/* Overall Status */}
          <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-white text-lg">Overall Status</h2>
              <div className="flex items-center gap-3">
                {statusIcon(health.overall_status)}
                <span
                  className={`px-3 py-1 rounded-full text-sm font-bold ${statusBg(
                    health.overall_status
                  )}`}
                >
                  {health.overall_status}
                </span>
              </div>
            </div>
            <p className="text-xs text-gray-400">
              Last updated: {new Date(health.timestamp).toLocaleString()}
            </p>
          </div>

          {/* Component Status */}
          <div className="space-y-4">
            <h2 className="font-bold text-white text-lg">Component Status</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Database */}
              <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-white">Database</h3>
                  {statusIcon(health.database.status)}
                </div>
                <div className="space-y-2 text-xs">
                  <div>
                    <p className="text-gray-400">Type</p>
                    <p className="text-white">{health.database.type}</p>
                  </div>
                  <div>
                    <p className="text-gray-400">Pool</p>
                    <p className="text-white font-mono">{health.database.pool}</p>
                  </div>
                </div>
              </div>

              {/* API Server */}
              <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-white">API Server</h3>
                  {statusIcon(health.api_server.status)}
                </div>
                <div className="space-y-2 text-xs">
                  <div>
                    <p className="text-gray-400">Framework</p>
                    <p className="text-white">{health.api_server.framework}</p>
                  </div>
                  <div>
                    <p className="text-gray-400">Version</p>
                    <p className="text-white font-mono">{health.api_server.version}</p>
                  </div>
                </div>
              </div>

              {/* Memory */}
              <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-white">Memory</h3>
                  <Server className="w-6 h-6 text-blue-400" />
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-gray-400">Usage</p>
                    <div className="w-full bg-gray-700 rounded-full h-2 mt-1">
                      <div
                        className="bg-blue-500 h-2 rounded-full"
                        style={{
                          width: `${Math.min(
                            (health.memory_usage_mb / 8192) * 100,
                            100
                          )}%`
                        }}
                      />
                    </div>
                    <p className="text-xs text-white mt-1">{health.memory_usage_mb} MB</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Integrations */}
          {health.integrations && health.integrations.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-bold text-white text-lg">Integrations</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {health.integrations.map((integration, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-lg border border-gray-800 bg-gray-800/30"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h3 className="font-bold text-white text-sm">{integration.provider}</h3>
                        <p className="text-xs text-gray-400">{integration.category}</p>
                      </div>
                      {statusIcon(integration.status)}
                    </div>
                    <p className="text-xs text-gray-400">
                      Environment: {integration.environment}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
          <AlertCircle className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">Failed to load system health</p>
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-400 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-blue-200">
          System health shows the status of critical infrastructure components. Monitor this page to ensure platform stability.
        </p>
      </div>
    </div>
  );
}
