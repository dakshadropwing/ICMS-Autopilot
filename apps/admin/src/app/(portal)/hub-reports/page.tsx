'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { hubsApi, HubDetailOut } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  Building2,
  Package,
  TrendingUp,
  Clock,
  AlertTriangle,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Users,
  Gauge,
  ArrowRight,
  ChevronRight,
  X,
  CheckCircle2,
} from 'lucide-react';
import { cn } from '@uniex/shared-ui';
import PageIntro from '../components/PageIntro';

const TONES = {
  emerald: {
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/20',
    text: 'text-emerald-700 dark:text-emerald-300',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    iconBg: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400',
  },
  indigo: {
    bg: 'bg-indigo-500/10',
    border: 'border-indigo-500/20',
    text: 'text-indigo-700 dark:text-indigo-300',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
    iconBg: 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400',
  },
  amber: {
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/20',
    text: 'text-amber-700 dark:text-amber-300',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    iconBg: 'bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400',
  },
  blue: {
    bg: 'bg-blue-500/10',
    border: 'border-blue-500/20',
    text: 'text-blue-700 dark:text-blue-300',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
    iconBg: 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400',
  },
  zinc: {
    bg: 'bg-zinc-500/10',
    border: 'border-zinc-500/20',
    text: 'text-zinc-700 dark:text-zinc-300',
    badge: 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300',
    iconBg: 'bg-zinc-50 dark:bg-zinc-900/30 text-zinc-600 dark:text-zinc-400',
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
  const { user } = useAuth();
  const [hubs, setHubs] = useState<HubDetailOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await hubsApi.list();
      // Safely fetch full details with staff and shipments for each hub
      const details = await Promise.all(
        list.map(async (h) => {
          try {
            return await hubsApi.get(h.id);
          } catch {
            return {
              ...h,
              staff: [],
              shipments: [],
              stats: null,
            } as HubDetailOut;
          }
        })
      );
      setHubs(details);
    } catch (err: any) {
      setError(err?.message || 'Failed to load hub operational metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Safe KPI calculations
  const stats = useMemo(() => {
    const totalHubs = hubs.length;
    const activeHubs = hubs.filter((h) => h.is_active).length;
    const totalStaff = hubs.reduce((acc, h) => acc + (h.staff?.length ?? h.staff_count ?? 0), 0);
    const totalShipments = hubs.reduce((acc, h) => acc + (h.shipments?.length ?? 0), 0);
    const totalCapacity = hubs.reduce((acc, h) => acc + (h.daily_capacity ?? 0), 0);
    return { totalHubs, activeHubs, totalStaff, totalShipments, totalCapacity };
  }, [hubs]);

  const filteredHubs = useMemo(() => {
    if (!search.trim()) return hubs;
    const q = search.toLowerCase();
    return hubs.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        (h.code || '').toLowerCase().includes(q) ||
        (h.city || '').toLowerCase().includes(q) ||
        (h.state || '').toLowerCase().includes(q)
    );
  }, [hubs, search]);

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={FileSpreadsheet}
        title="Hub Operations Analytics"
        description="Network-wide operational throughput, staff distribution, capacity utilization, and load balancing across all distribution hubs."
        stat={`${stats.activeHubs} Active Centers`}
        actions={
          <button type="button" onClick={loadData} className="crm-btn-secondary">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh Report</span>
          </button>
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

      {/* ── 4-KPI Metric Strip ────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MetricCard
          icon={Building2}
          label="Active Centers"
          value={stats.activeHubs}
          sublabel={`of ${stats.totalHubs} registered hubs`}
          tone="emerald"
        />
        <MetricCard
          icon={Users}
          label="Field Staff Roster"
          value={stats.totalStaff}
          sublabel="Assigned executives & drivers"
          tone="amber"
        />
        <MetricCard
          icon={Package}
          label="In-Hub Consignments"
          value={stats.totalShipments}
          sublabel="Currently in facility queues"
          tone="indigo"
        />
        <MetricCard
          icon={Gauge}
          label="Total Daily Capacity"
          value={stats.totalCapacity > 0 ? `${stats.totalCapacity.toLocaleString()}` : 'Flexible'}
          sublabel="Max network parcel throughput"
          tone="blue"
        />
      </div>

      {/* ── Search Bar ────────────────────────────────────────────────────── */}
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

      {/* ── Utilization Table ─────────────────────────────────────────────── */}
      <div className="crm-card border border-[var(--border-default)] rounded-2xl overflow-hidden shadow-xs bg-[var(--bg-card)]">
        <div className="p-4 border-b border-[var(--border-default)] bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Hub Capacity Utilization & Daily Volume
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b-2 border-[var(--border-default)] bg-slate-100/90 dark:bg-slate-900/80 text-[var(--text-secondary)] font-bold text-xs uppercase tracking-wider">
                <th className="py-3.5 px-4.5">Hub Facility</th>
                <th className="py-3.5 px-4.5">Daily Capacity</th>
                <th className="py-3.5 px-4.5">Current In-Hub Load</th>
                <th className="py-3.5 px-4.5">Throughput Utilization</th>
                <th className="py-3.5 px-4.5 text-center">Staff Count</th>
                <th className="py-3.5 px-4.5">Status</th>
                <th className="py-3.5 px-4.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {filteredHubs.map((h) => {
                const shipmentCount = h.shipments?.length ?? 0;
                const staffCount = h.staff?.length ?? h.staff_count ?? 0;
                const capacity = h.daily_capacity || 0;
                const utilization = capacity > 0 ? Math.round((shipmentCount / capacity) * 100) : 0;

                return (
                  <tr
                    key={h.id}
                    onClick={() => router.push(`/hubs/${h.id}`)}
                    className="hover:bg-[var(--bg-surface)] cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                        {h.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono flex items-center gap-2 mt-0.5">
                        <span>{h.code || '—'}</span>
                        <span>•</span>
                        <span>{[h.city, h.state].filter(Boolean).join(', ') || 'Regional'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-[var(--text-secondary)]">
                      {capacity > 0 ? `${capacity.toLocaleString()} parcels` : 'Flexible'}
                    </td>
                    <td className="py-3 px-4 font-black text-[var(--text-primary)]">
                      {shipmentCount}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-28 bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden border border-[var(--border-soft)]">
                          <div
                            className={cn(
                              'h-full transition-all rounded-full',
                              utilization > 85
                                ? 'bg-rose-500'
                                : utilization > 60
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            )}
                            style={{ width: `${Math.min(utilization, 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] w-9">
                          {capacity > 0 ? `${utilization}%` : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center gap-1 font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-800 dark:text-amber-300">
                        <Users size={11} /> {staffCount}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold',
                          h.is_active
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300'
                        )}
                      >
                        {h.is_active ? 'Active' : 'Inactive'}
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
                  <td colSpan={7} className="py-12 text-center text-[var(--text-muted)]">
                    No hub performance records match your search filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
