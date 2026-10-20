'use client';

import { useEffect, useState, useCallback } from 'react';
import { superadminApi, SystemHealthData } from '@/lib/api';
import { Activity, Server, Database, RefreshCw, CheckCircle2, AlertCircle, Cpu, XCircle, Loader2, HardDrive, Zap, Clock, Layers } from 'lucide-react';
import { PageHeader, ErrorState } from '@/components/ui';

function statusBadge(status: string) {
  const s = (status || '').toLowerCase();
  const ok = ['healthy', 'ok', 'configured', 'connected', 'online', 'active'].includes(s);
  const degraded = ['degraded', 'partial', 'warning'].includes(s);
  if (ok) return 'badge badge-success';
  if (degraded) return 'badge badge-warning';
  return 'badge badge-error';
}

function StatusDot({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  const ok = ['healthy', 'ok', 'configured', 'connected', 'online', 'active'].includes(s);
  const degraded = ['degraded', 'partial', 'warning'].includes(s);
  const color = ok ? 'var(--success-text)' : degraded ? 'var(--warning-text)' : 'var(--error-text)';
  return <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />;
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
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to fetch system health');
      setHealth(null);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadHealth();
    const interval = setInterval(loadHealth, 60_000);
    return () => clearInterval(interval);
  }, [loadHealth]);

  const overall = (health?.overall_status || '').toLowerCase();
  const isHealthy = overall === 'healthy' || overall === 'ok';
  const isDegraded = overall === 'degraded' || overall === 'partial';

  return (
    <div className="space-y-5">
      <PageHeader
        title="System Health"
        subtitle={`Real-time platform telemetry — auto-refreshes every 60s${lastRefreshed ? ` · Last: ${lastRefreshed.toLocaleTimeString()}` : ''}`}
        actions={
          <button onClick={loadHealth} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {error && <ErrorState compact message={error} onRetry={loadHealth} />}

      {loading && !health ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Polling platform telemetry…</span>
        </div>
      ) : health ? (
        <div className="space-y-5">
          {/* Overall status */}
          <div className="panel p-5" style={{
            background: isHealthy ? 'var(--success-bg)' : isDegraded ? 'var(--warning-bg)' : 'var(--error-bg)',
            borderColor: isHealthy ? 'var(--success-border)' : isDegraded ? 'var(--warning-border)' : 'var(--error-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{
                width: 42, height: 42, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: isHealthy ? 'var(--success-text)' : isDegraded ? 'var(--warning-text)' : 'var(--error-text)',
              }}>
                {isHealthy ? <CheckCircle2 size={24} /> : isDegraded ? <AlertCircle size={24} /> : <XCircle size={24} />}
              </div>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>
                  {isHealthy ? 'All Systems Operational' : isDegraded ? 'Platform Partially Degraded' : 'Platform Issues Detected'}
                </h3>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                  Verified at {new Date(health.timestamp).toLocaleTimeString()}
                </p>
              </div>
            </div>
            <span className={statusBadge(health.overall_status)}>{health.overall_status}</span>
          </div>

          {/* Core Infrastructure */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {[
              { label: 'Database', icon: Database, status: health.database.status, detail: health.database.type, extra: health.database.pool ? `Pool: ${health.database.pool}` : (health.database.latency_ms != null ? `Latency: ${health.database.latency_ms.toFixed(1)} ms` : '') },
              { label: 'Control Plane API', icon: Server, status: health.api_server.status, detail: health.api_server.framework, extra: health.api_server.version ? `v${health.api_server.version}` : '' },
              {
                label: 'Core Monolith Backend',
                icon: Activity,
                status: health.monolith_service ? (health.monolith_service.reachable ? health.monolith_service.status || 'healthy' : 'down') : 'unknown',
                detail: health.monolith_service?.reachable ? `Sync Connected (${health.monolith_service.status || 'healthy'})` : (health.monolith_service?.error || 'Unreachable'),
                extra: health.monolith_service?.reachable ? 'Internal Secret Authenticated' : 'Check API Port :8000',
              },
              { label: 'Memory', icon: Cpu, status: health.memory_usage_mb > 512 ? 'degraded' : 'healthy', detail: `${health.memory_usage_mb} MB RSS`, extra: health.memory_usage_mb > 512 ? 'High usage' : 'Normal' },
            ].map(({ label, icon: Icon, status, detail, extra }) => (
              <div key={label} className="panel p-4 space-y-3">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
                  <Icon size={15} style={{ color: 'var(--text-4)' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StatusDot status={status} />
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', textTransform: 'capitalize' }}>{status}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{detail}</div>
                {extra && <div style={{ fontSize: 12, color: 'var(--text-3)', fontFamily: 'monospace' }}>{extra}</div>}
              </div>
            ))}
          </div>

          {/* Extended telemetry: Redis, Disk, Workers, Latency */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            {/* Redis */}
            <div className="panel p-4 space-y-3">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Redis Cache</span>
                <Zap size={15} style={{ color: 'var(--text-4)' }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StatusDot status={health.redis?.status || 'unknown'} />
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', textTransform: 'capitalize' }}>{health.redis?.status || 'unknown'}</span>
              </div>
              {health.redis?.latency_ms != null && (
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Ping: {health.redis.latency_ms.toFixed(1)} ms</div>
              )}
              {health.redis?.url && (
                <div style={{ fontSize: 11, color: 'var(--text-4)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{health.redis.url}</div>
              )}
              {health.redis?.error && (
                <div style={{ fontSize: 11, color: 'var(--error-text)' }}>{health.redis.error}</div>
              )}
            </div>

            {/* Disk */}
            <div className="panel p-4 space-y-3">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Disk</span>
                <HardDrive size={15} style={{ color: 'var(--text-4)' }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StatusDot status={health.disk?.status || 'unknown'} />
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', textTransform: 'capitalize' }}>{health.disk?.status || 'unknown'}</span>
              </div>
              {health.disk?.used_pct != null && (
                <>
                  <div style={{ height: 4, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${Math.min(health.disk.used_pct, 100)}%`, background: health.disk.used_pct > 85 ? 'var(--error-text)' : health.disk.used_pct > 70 ? 'var(--warning-text)' : 'var(--success-text)', borderRadius: 2 }} />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{health.disk.used_pct.toFixed(1)}% used · {health.disk.free_gb?.toFixed(1)} GB free of {health.disk.total_gb?.toFixed(1)} GB</div>
                </>
              )}
              {health.disk?.error && <div style={{ fontSize: 11, color: 'var(--error-text)' }}>{health.disk.error}</div>}
            </div>

            {/* Workers */}
            <div className="panel p-4 space-y-3">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Background Workers</span>
                <Layers size={15} style={{ color: 'var(--text-4)' }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StatusDot status={health.workers?.status || 'unknown'} />
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', textTransform: 'capitalize' }}>{health.workers?.status || 'unknown'}</span>
              </div>
              {health.workers?.backend && (
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{health.workers.backend}</div>
              )}
            </div>

            {/* Latency heartbeat */}
            <div className="panel p-4 space-y-3">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Response Latency</span>
                <Clock size={15} style={{ color: 'var(--text-4)' }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StatusDot status={health.latency_ms > 500 ? 'degraded' : 'healthy'} />
                <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums' }}>{health.latency_ms.toFixed(0)}<span style={{ fontSize: 13, fontWeight: 400, color: 'var(--text-3)', marginLeft: 4 }}>ms</span></span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                {health.latency_ms < 100 ? 'Excellent' : health.latency_ms < 300 ? 'Good' : health.latency_ms < 500 ? 'Moderate' : 'Elevated'} — superadmin health check roundtrip
              </div>
            </div>
          </div>

          {/* Integration health */}
          {health.integrations.length > 0 && (
            <div className="panel overflow-hidden">
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Integration Health</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 1, padding: 12 }}>
                {health.integrations.map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 6, border: '1px solid var(--border)', margin: 2 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{item.provider}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', textTransform: 'uppercase', marginTop: 1 }}>{item.category}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <StatusDot status={item.status} />
                      <span style={{ fontSize: 12, color: 'var(--text-2)', textTransform: 'capitalize' }}>{item.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isHealthy && (
            <div className="panel alert-banner p-4" style={{ background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={16} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 1 }} />
              <p style={{ fontSize: 13, color: 'var(--warning-text)', lineHeight: 1.5 }}>
                <strong>Platform degradation detected.</strong> Review the components above and notify on-call engineer if degradation persists beyond 5 minutes.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
