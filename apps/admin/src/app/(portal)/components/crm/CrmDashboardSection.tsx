'use client';

import { useEffect, useState } from 'react';
import { crmApi, CRMDashboardStats } from '@/lib/api';
import {
  Users, TrendingUp, CheckCircle2, Clock, AlertCircle,
  DollarSign, ArrowUpRight, Plus, RefreshCw, BarChart2,
  Calendar, PhoneCall, FileText, Target
} from 'lucide-react';
import PageIntro from '../PageIntro';

interface CrmDashboardProps {
  onNavigate: (section: string) => void;
  onOpenNewLead: () => void;
  onOpenNewFollowup: () => void;
  onOpenNewQuote: () => void;
}

export default function CrmDashboardSection({
  onNavigate,
  onOpenNewLead,
  onOpenNewFollowup,
  onOpenNewQuote,
}: CrmDashboardProps) {
  const [stats, setStats] = useState<CRMDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await crmApi.getDashboard();
      setStats(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load CRM dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <RefreshCw className="animate-spin text-[var(--brand-hover)]" size={32} />
        <span className="ml-3 text-gray-600 font-medium">Loading CRM Analytics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 p-6 rounded-lg flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <AlertCircle size={20} />
          <span>{error}</span>
        </div>
        <button onClick={loadData} className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageIntro
        icon={BarChart2}
        title="CRM Operations Dashboard"
        description="Real-time lead conversions, sales pipeline velocity, and customer revenue intelligence."
        stat={`${stats?.total_leads ?? 0} total leads`}
        actions={
          <>
            <button
              onClick={onOpenNewLead}
              className="btn-primary"
            >
              <Plus size={15} />
              <span>New Lead</span>
            </button>
            <button
              onClick={onOpenNewQuote}
              className="btn-outline"
            >
              <FileText size={14} />
              <span>Create Quote</span>
            </button>
            <button
              onClick={onOpenNewFollowup}
              className="btn-outline"
            >
              <PhoneCall size={14} />
              <span>Schedule Follow-up</span>
            </button>
          </>
        }
      />

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="stat-card stat-card--indigo cursor-pointer" onClick={() => onNavigate('leads')}>
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Total Leads</span>
            <div className="p-2 bg-[var(--brand-light,var(--brand-light))]/80 text-[var(--brand-dark,var(--brand-hover))] rounded-xl shadow-xs"><Users size={16} /></div>
          </div>
          <div className="text-2xl font-black text-slate-900">{stats?.total_leads || 0}</div>
          <div className="text-xs text-[var(--brand-dark,var(--brand-hover))] font-semibold mt-1 flex items-center gap-1">
            <span>Active Pipeline</span>
            <ArrowUpRight size={12} />
          </div>
        </div>

        <div className="stat-card stat-card--amber cursor-pointer transition-all hover:scale-[1.02] hover:border-amber-300" onClick={() => onNavigate('leads?stage=Qualified')} title="Filter qualified leads">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Qualified</span>
            <div className="p-2 bg-[var(--brand-light,var(--brand-light))]/80 text-[var(--brand-dark,var(--brand-hover))] rounded-xl shadow-xs"><TrendingUp size={16} /></div>
          </div>
          <div className="text-2xl font-black text-slate-900">{stats?.qualified_leads || 0}</div>
          <div className="text-xs text-[var(--brand-dark,var(--brand-hover))] font-semibold mt-1 flex items-center justify-between">
            <span>High Intent</span>
            <span className="text-[10px] text-slate-400 font-normal">↳ filter</span>
          </div>
        </div>

        <div className="stat-card stat-card--emerald cursor-pointer transition-all hover:scale-[1.02] hover:border-emerald-300" onClick={() => onNavigate('leads?stage=Won')} title="Filter won / converted leads">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Won / Converted</span>
            <div className="p-2 bg-emerald-100/80 text-emerald-600 rounded-xl shadow-xs"><CheckCircle2 size={16} /></div>
          </div>
          <div className="text-2xl font-black text-slate-900">{stats?.converted_leads || 0}</div>
          <div className="text-xs text-emerald-600 font-semibold mt-1 flex items-center justify-between">
            <span>{stats?.conversion_rate_pct}% Conversion</span>
            <span className="text-[10px] text-slate-400 font-normal">↳ filter</span>
          </div>
        </div>

        <div className="stat-card stat-card--rose cursor-pointer transition-all hover:scale-[1.02] hover:border-rose-300" onClick={() => onNavigate('followups')} title="View follow-ups">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Follow-ups</span>
            <div className="p-2 bg-rose-100/80 text-rose-600 rounded-xl shadow-xs"><Clock size={16} /></div>
          </div>
          <div className="text-2xl font-black text-slate-900">{stats?.followups_today || 0}</div>
          <div className="text-xs text-rose-600 font-semibold mt-1 flex items-center justify-between">
            <span>{stats?.overdue_followups || 0} Overdue</span>
            <span className="text-[10px] text-slate-400 font-normal">↳ view</span>
          </div>
        </div>

        <div className="stat-card stat-card--sky cursor-pointer transition-all hover:scale-[1.02] hover:border-sky-300" onClick={() => onNavigate('pipeline')} title="View sales pipeline Kanban">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Pipeline Value</span>
            <div className="p-2 bg-[var(--brand-light,var(--brand-light))]/80 text-[var(--brand-dark,var(--brand-hover))] rounded-xl shadow-xs"><DollarSign size={16} /></div>
          </div>
          <div className="text-2xl font-black text-slate-900">₹{(stats?.pipeline_value_inr || 0).toLocaleString()}</div>
          <div className="text-xs text-[var(--brand-dark,var(--brand-hover))] font-semibold mt-1 truncate">Exp: ₹{(stats?.expected_revenue_inr || 0).toLocaleString()}</div>
        </div>
      </div>

      {/* Visual Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Leads by Pipeline Stage */}
        <div className="p-1.5 rounded-[2rem] bg-black/5 hover:bg-black/10 transition-colors flex flex-col h-full">
          <div className="bg-white rounded-[calc(2rem-0.375rem)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] p-6 flex flex-col h-full">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-extrabold text-slate-900 text-sm">Pipeline Stage Velocity</h3>
            <button onClick={() => onNavigate('pipeline')} className="text-xs text-[var(--brand-dark,var(--brand-hover))] font-bold flex items-center hover:underline">
              Kanban <ArrowUpRight size={14} className="ml-0.5" />
            </button>
          </div>
          <div className="space-y-3.5">
            {stats?.leads_by_stage && stats.leads_by_stage.length > 0 ? (
              stats.leads_by_stage.map((stg) => {
                const pct = stats.total_leads > 0 ? Math.round((stg.count / stats.total_leads) * 100) : 0;
                return (
                  <button
                    key={stg.stage}
                    type="button"
                    onClick={() => onNavigate(`leads?stage=${encodeURIComponent(stg.stage)}`)}
                    className="w-full text-left p-1.5 -mx-1.5 rounded-xl hover:bg-slate-50 transition-colors group cursor-pointer"
                    title={`Filter leads in "${stg.stage}" stage`}
                  >
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1 group-hover:text-[var(--brand-dark,var(--brand-hover))]">
                      <span className="flex items-center gap-1.5">
                        <span>{stg.stage}</span>
                        <span className="text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">↳ filter</span>
                      </span>
                      <span className="text-slate-500">{stg.count} leads ({pct}%)</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-[var(--brand-primary,var(--brand-primary))] to-emerald-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="text-center py-8 text-slate-400 text-sm font-medium">No stage distribution yet.</div>
            )}
          </div>
          </div>
        </div>

        {/* Leads by Acquisition Source */}
        <div className="p-1.5 rounded-[2rem] bg-black/5 hover:bg-black/10 transition-colors flex flex-col h-full">
          <div className="bg-white rounded-[calc(2rem-0.375rem)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] p-6 flex flex-col h-full">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-extrabold text-slate-900 text-sm">Lead Inflow Channels</h3>
            <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">Source Mix</span>
          </div>
          <div className="space-y-2.5">
            {stats?.leads_by_source && stats.leads_by_source.length > 0 ? (
              stats.leads_by_source.map((src) => (
                <button
                  key={src.source}
                  type="button"
                  onClick={() => onNavigate(`leads?source=${encodeURIComponent(src.source)}`)}
                  className="w-full flex items-center justify-between p-3 bg-slate-50/80 rounded-xl hover:bg-[var(--brand-light,var(--brand-light))]/60 border border-slate-100 transition-all text-left cursor-pointer group"
                  title={`Filter leads from "${src.source}"`}
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--brand-primary,var(--brand-primary))] shadow-xs" />
                    <span className="text-sm font-bold text-slate-800 group-hover:text-[var(--brand-dark,var(--brand-hover))]">{src.source}</span>
                    <span className="text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">↳ filter</span>
                  </div>
                  <span className="text-xs font-extrabold text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200/80 shadow-2xs">
                    {src.count}
                  </span>
                </button>
              ))
            ) : (
              <div className="text-center py-8 text-slate-400 text-sm font-medium">No source records yet.</div>
            )}
          </div>
          </div>
        </div>

        {/* Salesperson Performance */}
        <div className="p-1.5 rounded-[2rem] bg-black/5 hover:bg-black/10 transition-colors flex flex-col h-full">
          <div className="bg-white rounded-[calc(2rem-0.375rem)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] p-6 flex flex-col h-full">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-extrabold text-slate-900 text-sm">Team Leaderboard</h3>
            <span className="text-xs text-[var(--brand-dark,var(--brand-hover))] font-bold">Wins & Volume</span>
          </div>
          <div className="space-y-2.5">
            {stats?.salesperson_performance && stats.salesperson_performance.length > 0 ? (
              stats.salesperson_performance.map((sp, idx) => (
                <div key={idx} className="p-3 bg-slate-50/80 rounded-xl border border-slate-100 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{sp.salesperson}</div>
                    <div className="text-xs font-medium text-slate-500">{sp.leads} Assigned · {sp.won} Won</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-extrabold text-[var(--brand-dark,var(--brand-hover))]">₹{sp.value.toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Revenue</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-slate-400 text-sm font-medium">No sales team activity logged.</div>
            )}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
