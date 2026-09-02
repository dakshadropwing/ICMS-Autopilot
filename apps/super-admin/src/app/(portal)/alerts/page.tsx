'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo, SystemHealthData, ExpiringTenantInfo } from '@/lib/api';
import { BellRing, RefreshCw, AlertTriangle, AlertCircle, Info, CheckCircle2, Server, Building2, Send } from 'lucide-react';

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
  if (severity === 'critical') return <AlertCircle size={16} className="text-red-400 shrink-0" />;
  if (severity === 'warning') return <AlertTriangle size={16} className="text-amber-400 shrink-0" />;
  return <Info size={16} className="text-blue-400 shrink-0" />;
}

function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  const cls =
    severity === 'critical' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
    severity === 'warning' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
    'bg-blue-500/10 text-blue-400 border-blue-500/20';
  return <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${cls}`}>{severity}</span>;
}

export default function AlertsPage() {
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState<PlatformAlert[]>([]);
  const [error, setError] = useState('');

  const buildAlerts = (
    expiringTenants: ExpiringTenantInfo[],
    health: SystemHealthData | null,
  ): PlatformAlert[] => {
    const result: PlatformAlert[] = [];
    const now = new Date().toISOString();

    // Health alerts
    if (health) {
      if (health.overall_status !== 'healthy' && health.overall_status !== 'ok') {
        result.push({
          id: 'health-degraded',
          severity: 'critical',
          title: 'Platform Health Degraded',
          description: `Overall platform status is "${health.overall_status}". Check System Health for details.`,
          source: 'System Monitor',
          action_href: '/system-health',
          action_label: 'View Health',
          timestamp: health.timestamp || now,
        });
      }
      if (health.database.status !== 'healthy' && health.database.status !== 'ok') {
        result.push({
          id: 'db-degraded',
          severity: 'critical',
          title: 'Database Status Degraded',
          description: `Database reports status: ${health.database.status}`,
          source: 'System Monitor',
          action_href: '/system-health',
          action_label: 'View Health',
          timestamp: health.timestamp || now,
        });
      }
      health.integrations.forEach(intg => {
        if (intg.status !== 'healthy' && intg.status !== 'ok' && intg.status !== 'configured') {
          result.push({
            id: `integration-${intg.provider}`,
            severity: 'warning',
            title: `Integration Issue: ${intg.provider}`,
            description: `${intg.provider} (${intg.category}) is reporting status: ${intg.status}`,
            source: 'Integration Monitor',
            action_href: '/integrations',
            action_label: 'View Integrations',
            timestamp: now,
          });
        }
      });
    }

    // Expiring tenant alerts
    expiringTenants.forEach(t => {
      result.push({
        id: `expiry-${t.tenant_id}`,
        severity: t.is_expired ? 'critical' : t.days_remaining <= 7 ? 'warning' : 'info',
        title: t.is_expired ? `Tenant Expired & Locked: ${t.company_name}` : `Subscription Expiring: ${t.company_name}`,
        description: t.is_expired
          ? `Tenant access has been locked. Subscription ended ${t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'recently'}.`
          : `Subscription ends in ${t.days_remaining} day(s) on ${t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'soon'}.`,
        source: 'Subscription Monitor',
        tenant_id: t.tenant_id,
        tenant_name: t.company_name,
        action_href: `/tenants/${t.tenant_id}?tab=subscription`,
        action_label: 'View Subscription',
        timestamp: now,
      });
    });

    return result.sort((a, b) => {
      const order = { critical: 0, warning: 1, info: 2 };
      return order[a.severity] - order[b.severity];
    });
  };

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [dashboard, health] = await Promise.allSettled([
        superadminApi.getDashboard(),
        superadminApi.getSystemHealth(),
      ]);
      const dashData = dashboard.status === 'fulfilled' ? dashboard.value : null;
      const healthData = health.status === 'fulfilled' ? health.value : null;
      const expiring = dashData?.expiring_tenants || [];
      setAlerts(buildAlerts(expiring, healthData));
    } catch (e: any) { setError(e.message || 'Failed to load alerts'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const critical = alerts.filter(a => a.severity === 'critical');
  const warning = alerts.filter(a => a.severity === 'warning');
  const info = alerts.filter(a => a.severity === 'info');

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Platform Alerts</h1>
          <p className="text-xs text-gray-400 mt-1">Actionable platform issues requiring operator attention</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold border border-gray-700">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Critical', count: critical.length, color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/20' },
          { label: 'Warning', count: warning.length, color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
          { label: 'Info', count: info.length, color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/20' },
        ].map(({ label, count, color, bg }) => (
          <div key={label} className={`${bg} border rounded-2xl p-5 text-center`}>
            <div className={`text-3xl font-black ${color}`}>{count}</div>
            <div className="text-[10px] text-gray-500 mt-1 uppercase tracking-wider">{label}</div>
          </div>
        ))}
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs">{error}</div>
      )}

      {loading ? (
        <div className="py-16 text-center text-gray-500"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={20} />Loading alerts...</div>
      ) : alerts.length === 0 ? (
        <div className="py-16 text-center bg-[#111620] border border-gray-800/80 rounded-2xl">
          <CheckCircle2 size={32} className="mx-auto text-emerald-400 mb-3" />
          <div className="text-sm font-bold text-white">All Clear</div>
          <div className="text-xs text-gray-400 mt-1">No active platform alerts.</div>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map(alert => (
            <div
              key={alert.id}
              className={`bg-[#111620] border rounded-2xl p-5 flex items-start gap-4 ${
                alert.severity === 'critical' ? 'border-red-500/30' :
                alert.severity === 'warning' ? 'border-amber-500/30' :
                'border-gray-800/80'
              }`}
            >
              <SeverityIcon severity={alert.severity} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-bold text-white text-xs">{alert.title}</span>
                  <SeverityBadge severity={alert.severity} />
                </div>
                <p className="text-xs text-gray-400">{alert.description}</p>
                <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-600">
                  <span>Source: {alert.source}</span>
                  {alert.tenant_name && <span>Tenant: {alert.tenant_name}</span>}
                </div>
              </div>
              {alert.action_href && (
                <Link
                  href={alert.action_href}
                  className="shrink-0 px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-xs font-bold transition-colors"
                >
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
