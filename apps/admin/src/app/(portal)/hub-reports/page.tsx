'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { hubsApi, HubNetworkReportsOut } from '@/lib/api';
import {
  Building2,
  Package,
  Clock,
  AlertTriangle,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Users,
  Gauge,
  ChevronRight,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import { cn } from '@uniex/shared-ui';
import PageIntro from '../components/PageIntro';
import SectionHubAIAssistant from '@/components/hub-agent/SectionHubAIAssistant';

const TONES = {
  emerald: {
    iconBg: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400',
  },
  indigo: {
    iconBg: 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400',
  },
  amber: {
    iconBg: 'bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400',
  },
  blue: {
    iconBg: 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400',
  },
  rose: {
    iconBg: 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400',
  },
};

function MetricCard({
  icon: Icon,
  label,
  value,
  sublabel,
  tone = 'emerald',
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: keyof typeof TONES;
}) {
  const t = TONES[tone] || TONES.emerald;
  return (
    <div className="crm-smooth crm-card p-4 transition-all relative overflow-hidden">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] break-words">{label}</p>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] mt-1 tracking-tight break-words">{value}</div>
          {sublabel && <p className="text-xs text-[var(--text-muted)] mt-0.5">{sublabel}</p>}
        </div>
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs', t.iconBg)}>
          <Icon size={20} />
        </div>
      </div>
    </div>
  );
}

export default function HubReportsPage() {
  const router = useRouter();
  const [report, setReport] = useState<HubNetworkReportsOut | null>(null);
  const [days, setDays] = useState<number>(7);
  const [selectedHubId, setSelectedHubId] = useState<number | null>(null);
  const [section, setSection] = useState<'operational' | 'inventory' | 'handover' | 'dispatch' | 'staff' | 'performance'>('operational');
  const [sectionData, setSectionData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await hubsApi.networkReports(days);
      setReport(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load aggregated hub reports.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedHubId) {
      setSectionData(null);
      return;
    }
    let active = true;
    hubsApi
      .hubReportSection(selectedHubId, section, days)
      .then((res) => {
        if (active) setSectionData(res);
      })
      .catch(() => {
        if (active) setSectionData(null);
      });
    return () => {
      active = false;
    };
  }, [selectedHubId, section, days]);

  const hubs = report?.hubs ?? [];
  const filteredHubs = useMemo(() => {
    if (!search.trim()) return hubs;
    const q = search.toLowerCase();
    return hubs.filter(
      (h) =>
        h.hub_name.toLowerCase().includes(q) ||
        (h.hub_code || '').toLowerCase().includes(q) ||
        (h.city || '').toLowerCase().includes(q) ||
        (h.state || '').toLowerCase().includes(q)
    );
  }, [hubs, search]);

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={FileSpreadsheet}
        title="Hub Operations Analytics"
        description="Server-aggregated inbound/outbound flow, verified inventory aging, inter-hub handovers, dispatch lanes, and crew productivity."
        stat={`${report?.active_hubs ?? 0} Active Centers`}
        actions={
          <div className="flex items-center gap-2">
            <select
              className="crm-input !py-1.5 text-xs"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            {hubs.length > 0 && (
              <select
                className="crm-input !py-1.5 text-xs max-w-[180px]"
                value={selectedHubId ?? ''}
                onChange={(e) => setSelectedHubId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">All Network Hubs</option>
                {hubs.map((h) => (
                  <option key={h.hub_id} value={h.hub_id}>
                    {h.hub_name} {h.hub_code ? `(${h.hub_code})` : ''}
                  </option>
                ))}
              </select>
            )}
            <button type="button" onClick={loadData} className="crm-btn-secondary">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh Report</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 text-sm border border-rose-200 dark:border-rose-500/30 font-semibold flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-rose-500 hover:text-rose-700">
            <X size={15} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricCard
          icon={Building2}
          label="Active Hubs"
          value={report?.active_hubs ?? 0}
          sublabel={`of ${report?.total_hubs ?? 0} facilities`}
          tone="emerald"
        />
        <MetricCard
          icon={Package}
          label="Physical Custody"
          value={report?.total_inventory ?? 0}
          sublabel={`${report?.total_over_48h ?? 0} aged >48h`}
          tone="indigo"
        />
        <MetricCard
          icon={ArrowLeftRight}
          label={`In / Out (${days}d)`}
          value={`${report?.total_inbound ?? 0} / ${report?.total_outbound ?? 0}`}
          sublabel="Verified flow"
          tone="blue"
        />
        <MetricCard
          icon={Clock}
          label="Pending Handovers"
          value={report?.total_pending_handovers ?? 0}
          sublabel="Inter-hub queue"
          tone="amber"
        />
        <MetricCard
          icon={AlertTriangle}
          label="Open Exceptions"
          value={report?.total_open_exceptions ?? 0}
          sublabel="Damage / weight / missing"
          tone="rose"
        />
        <MetricCard
          icon={Users}
          label="On-Duty Crew"
          value={`${report?.total_on_duty_staff ?? 0}/${report?.total_staff ?? 0}`}
          sublabel={`${(report?.total_daily_capacity ?? 0).toLocaleString()} cap`}
          tone="emerald"
        />
      </div>

      {selectedHubId && (
        <div className="crm-card p-4 space-y-3" data-testid="hub-report-section-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Section Breakdown — Hub #{selectedHubId} ({days}d)
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {(['operational', 'inventory', 'handover', 'dispatch', 'staff', 'performance'] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSection(sec)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer',
                    section === sec
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  )}
                >
                  {sec}
                </button>
              ))}
            </div>
          </div>
          {sectionData ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {Object.entries(sectionData)
                .filter(([, v]) => v !== null && typeof v !== 'object')
                .slice(0, 12)
                .map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                      {k.replace(/_/g, ' ')}
                    </div>
                    <div className="mt-0.5 font-extrabold text-[var(--text-primary)] tabular-nums">
                      {String(v)}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">Loading section metrics…</p>
          )}
        </div>
      )}

      <div className="crm-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[min(240px,100%)]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Filter report by hub name, code, or city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="crm-input pl-9 pr-8 w-full text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <span className="text-xs font-semibold text-[var(--text-muted)]">
          Showing {filteredHubs.length} of {hubs.length} hubs
        </span>
      </div>

      <div className="crm-card border border-[var(--border-default)] rounded-2xl overflow-hidden shadow-xs bg-[var(--bg-card)]">
        <div className="p-4 border-b border-[var(--border-default)] bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Gauge size={15} /> Hub Throughput, Custody Aging &amp; Crew Productivity
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b-2 border-[var(--border-default)] bg-slate-100/90 dark:bg-slate-900/80 text-[var(--text-secondary)] font-bold text-xs uppercase tracking-wider">
                <th className="py-3.5 px-4">Hub Facility</th>
                <th className="py-3.5 px-4">In / Out</th>
                <th className="py-3.5 px-4">Custody (&gt;48h)</th>
                <th className="py-3.5 px-4">Utilization</th>
                <th className="py-3.5 px-4">Handovers</th>
                <th className="py-3.5 px-4">Scans / Crew</th>
                <th className="py-3.5 px-4">Exceptions</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {filteredHubs.map((h) => {
                const utilization = h.capacity_utilization_pct || 0;
                return (
                  <tr
                    key={h.hub_id}
                    onClick={() => router.push(`/hubs/${h.hub_id}`)}
                    className="hover:bg-[var(--bg-surface)] cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                        {h.hub_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono flex items-center gap-2 mt-0.5">
                        <span>{h.hub_code || '—'}</span>
                        <span>•</span>
                        <span className="uppercase">{h.hub_type.replace('_', ' ')}</span>
                        <span>•</span>
                        <span>{[h.city, h.state].filter(Boolean).join(', ') || 'Regional'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-xs text-[var(--text-primary)]">
                      {h.inbound_shipments} in / {h.outbound_shipments} out
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-black text-[var(--text-primary)]">{h.inventory_count}</span>
                      {h.aging_over_48h > 0 && (
                        <span className="ml-1.5 text-amber-600 font-bold">({h.aging_over_48h} &gt;48h)</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-24 bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden border border-[var(--border-soft)]">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              utilization > 85 ? 'bg-rose-500' : utilization > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                            )}
                            style={{ width: `${Math.min(utilization, 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-[var(--text-secondary)]">
                          {h.daily_capacity > 0 ? `${utilization}%` : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {h.pending_incoming_handovers + h.pending_outgoing_handovers} pending
                      {h.discrepancy_handovers > 0 && (
                        <span className="ml-1 text-rose-600 font-bold">({h.discrepancy_handovers} disc)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {h.total_scans} scans · {h.on_duty_staff_count}/{h.staff_count} on-duty
                    </td>
                    <td className="py-3 px-4 text-xs font-bold">
                      <span className={h.open_exceptions_count > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                        {h.open_exceptions_count}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-primary)] group-hover:underline">
                        Workspace <ChevronRight size={14} />
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!loading && filteredHubs.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    No hub performance records match your search filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <SectionHubAIAssistant section="reports" onActionCompleted={() => { void loadData(); }} />
    </div>
  );
}
