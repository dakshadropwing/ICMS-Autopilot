'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, SystemHealthData, ExpiringTenantInfo } from '@/lib/api';
import { BellRing, RefreshCw, AlertTriangle, AlertCircle, Info, CheckCircle2, Loader2 } from 'lucide-react';
import { PageHeader, ErrorState } from '@/components/ui';

type AlertSeverity = 'critical' | 'warning' | 'info';
type PlatformAlert = {
  id: string;
  severity: AlertSeverity;
  title: string;
  description: string;
  source: string;
  tenant_id?: number;
  tenant_name?: string;
  action_href?: string;
  action_label?: string;
  timestamp: string;
};

function SeverityIcon({ severity }: { severity: AlertSeverity }) {
  if (severity === 'critical') return <AlertCircle size={15} style={{ color: 'var(--error-text)', flexShrink: 0 }} />;
  if (severity === 'warning') return <AlertTriangle size={15} style={{ color: 'var(--warning-text)', flexShrink: 0 }} />;
  return <Info size={15} style={{ color: 'var(--info-text)', flexShrink: 0 }} />;
}

export default function AlertsPage() {
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState<PlatformAlert[]>([]);
  const [error, setError] = useState('');

  const buildAlerts = (expiring: ExpiringTenantInfo[], health: SystemHealthData | null): PlatformAlert[] => {
    const result: PlatformAlert[] = [];
    const now = new Date().toISOString();

    if (health) {
      const overall = (health.overall_status || '').toLowerCase();
      const dbStatus = (health.database.status || '').toLowerCase();
      if (!['healthy', 'ok', 'connected'].includes(overall)) {
        result.push({ id: 'health-degraded', severity: 'critical', title: 'Platform Health Degraded', description: `Overall status: "${health.overall_status}". Check System Health.`, source: 'System Monitor', action_href: '/system-health', action_label: 'View Health', timestamp: health.timestamp || now });
      }
      if (!['healthy', 'ok', 'connected'].includes(dbStatus)) {
        result.push({ id: 'db-degraded', severity: 'critical', title: 'Database Status Degraded', description: `Database: ${health.database.status}`, source: 'System Monitor', action_href: '/system-health', action_label: 'View Health', timestamp: health.timestamp || now });
      }
      health.integrations.forEach(intg => {
        const intgStatus = (intg.status || '').toLowerCase();
        if (!['healthy', 'ok', 'configured', 'active'].includes(intgStatus)) {
          result.push({ id: `integration-${intg.provider}`, severity: 'warning', title: `Integration Issue: ${intg.provider}`, description: `${intg.provider} (${intg.category}) status: ${intg.status}`, source: 'Integration Monitor', action_href: '/integrations', action_label: 'View Integrations', timestamp: now });
        }
      });
    }

    expiring.forEach(t => {
      result.push({
        id: `expiry-${t.tenant_id}`,
        severity: t.is_expired ? 'critical' : t.days_remaining <= 7 ? 'warning' : 'info',
        title: t.is_expired ? `Tenant Expired: ${t.company_name}` : `Expiring: ${t.company_name}`,
        description: t.is_expired ? `Locked. Subscription ended ${t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'recently'}.` : `Expires in ${t.days_remaining}d.`,
        source: 'Subscription Monitor', tenant_id: t.tenant_id, tenant_name: t.company_name,
        action_href: `/tenants/${t.tenant_id}?tab=subscription`, action_label: 'View Subscription', timestamp: now,
      });
    });

    return result.sort((a, b) => ({ critical: 0, warning: 1, info: 2 }[a.severity] - { critical: 0, warning: 1, info: 2 }[b.severity]));
  };

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [dashboard, health] = await Promise.allSettled([superadminApi.getDashboard(), superadminApi.getSystemHealth()]);
      const dashData = dashboard.status === 'fulfilled' ? dashboard.value : null;
      const healthData = health.status === 'fulfilled' ? health.value : null;
      setAlerts(buildAlerts(dashData?.expiring_tenants || [], healthData));
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to load alerts'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const critical = alerts.filter(a => a.severity === 'critical');
  const warning = alerts.filter(a => a.severity === 'warning');
  const info = alerts.filter(a => a.severity === 'info');

  const alertBg = (s: AlertSeverity) =>
    s === 'critical' ? { background: 'var(--error-bg)', borderColor: 'var(--error-border)' } :
    s === 'warning' ? { background: 'var(--warning-bg)', borderColor: 'var(--warning-border)' } :
    { background: 'var(--info-bg)', borderColor: 'var(--info-border)' };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Platform Alerts"
        subtitle="Actionable platform issues requiring operator attention"
        actions={
          <button onClick={load} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {/* Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {[
          { label: 'Critical', count: critical.length, style: { background: 'var(--error-bg)', borderColor: 'var(--error-border)', color: 'var(--error-text)' } },
          { label: 'Warning',  count: warning.length,  style: { background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', color: 'var(--warning-text)' } },
          { label: 'Info',     count: info.length,     style: { background: 'var(--info-bg)', borderColor: 'var(--info-border)', color: 'var(--info-text)' } },
        ].map(({ label, count, style }) => (
          <div key={label} className="panel p-5 text-center" style={style}>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{count}</div>
            <div style={{ fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em', marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      {error && <ErrorState compact message={error} onRetry={load} />}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : alerts.length === 0 ? (
        <div className="panel py-16 text-center">
          <CheckCircle2 size={32} style={{ color: 'var(--success-text)', margin: '0 auto 12px' }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>All Clear</div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>No active platform alerts.</div>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map(alert => (
            <div key={alert.id} className="panel p-4" style={{ ...alertBg(alert.severity), display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <SeverityIcon severity={alert.severity} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-1)' }}>{alert.title}</span>
                  <span className={`badge ${alert.severity === 'critical' ? 'badge-error' : alert.severity === 'warning' ? 'badge-warning' : 'badge-info'}`}>
                    {alert.severity}
                  </span>
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-2)' }}>{alert.description}</p>
                <div style={{ fontSize: 11, color: 'var(--text-4)', marginTop: 4 }}>
                  Source: {alert.source}{alert.tenant_name ? ` · ${alert.tenant_name}` : ''}
                </div>
              </div>
              {alert.action_href && (
                <Link href={alert.action_href} className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }}>
                  {alert.action_label || 'View'}
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
