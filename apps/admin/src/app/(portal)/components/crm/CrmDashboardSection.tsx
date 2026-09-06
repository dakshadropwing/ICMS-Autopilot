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
        <RefreshCw className="animate-spin text-[#1d4ed8]" size={32} />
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
    <div className="space-y-8">
      <PageIntro
        icon={BarChart2}
        title="CRM Dashboard"
        description="Get an at-a-glance view of lead volume, pipeline value, and sales team performance across the funnel."
        stat={`${stats?.total_leads ?? 0} total leads`}
      />
      {/* Header with Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-[#171A17] to-[#1d4ed8] p-8 rounded-xl text-white shadow-xl">
        <div>
          <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-widest">
            <Target size={14} />
            <span>Sales & Client Relationship Engine</span>
          </div>
          <h2 className="text-2xl font-extrabold mt-1 tracking-tight">CRM Operations Dashboard</h2>
          <p className="text-white/70 text-sm mt-1">Real-time lead conversions, sales pipeline velocity and customer revenue intelligence.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={onOpenNewLead}
            className="flex items-center space-x-2 px-4 py-2.5 bg-white text-[#171A17] rounded-xl font-bold text-sm shadow-md hover:bg-white/90 transition-all hover:scale-105"
          >
            <Plus size={16} className="text-[#1d4ed8]" />
            <span>New Lead</span>
          </button>
          <button
            onClick={onOpenNewQuote}
            className="flex items-center space-x-2 px-4 py-2.5 bg-white/15 backdrop-blur-md text-white border border-white/20 rounded-xl font-bold text-sm hover:bg-white/25 transition-all"
          >
            <FileText size={16} />
            <span>Create Quote</span>
          </button>
          <button
            onClick={onOpenNewFollowup}
            className="flex items-center space-x-2 px-4 py-2.5 bg-white/15 backdrop-blur-md text-white border border-white/20 rounded-xl font-bold text-sm hover:bg-white/25 transition-all"
          >
            <PhoneCall size={16} />
            <span>Schedule Follow-up</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between text-gray-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Total Leads</span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl"><Users size={16} /></div>
          </div>
          <div className="text-2xl font-black text-[#171A17]">{stats?.total_leads || 0}</div>
          <div className="text-xs text-blue-600 font-semibold mt-1">Active Pipeline</div>
        </div>

        <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between text-gray-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Qualified</span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl"><TrendingUp size={16} /></div>
          </div>
          <div className="text-2xl font-black text-[#171A17]">{stats?.qualified_leads || 0}</div>
          <div className="text-xs text-amber-600 font-semibold mt-1">High Intent</div>
        </div>

        <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between text-gray-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Won / Converted</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl"><CheckCircle2 size={16} /></div>
          </div>
          <div className="text-2xl font-black text-[#171A17]">{stats?.converted_leads || 0}</div>
          <div className="text-xs text-emerald-600 font-semibold mt-1">{stats?.conversion_rate_pct}% Conversion</div>
        </div>

        <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between text-gray-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Follow-ups Today</span>
            <div className="p-2 bg-purple-50 text-purple-600 rounded-xl"><Clock size={16} /></div>
          </div>
          <div className="text-2xl font-black text-[#171A17]">{stats?.followups_today || 0}</div>
          <div className="text-xs text-red-500 font-semibold mt-1">{stats?.overdue_followups || 0} Overdue</div>
        </div>

        <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between text-gray-500 mb-2">
            <span className="text-xs uppercase font-bold tracking-wider">Pipeline Value</span>
            <div className="p-2 bg-green-50 text-green-600 rounded-xl"><DollarSign size={16} /></div>
          </div>
          <div className="text-2xl font-black text-[#171A17]">₹{(stats?.pipeline_value_inr || 0).toLocaleString()}</div>
          <div className="text-xs text-[#1d4ed8] font-semibold mt-1">Exp: ₹{(stats?.expected_revenue_inr || 0).toLocaleString()}</div>
        </div>
      </div>

      {/* Visual Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Leads by Pipeline Stage */}
        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-[#171A17]">Pipeline Stage Velocity</h3>
            <button onClick={() => onNavigate('pipeline')} className="text-xs text-[#1d4ed8] font-bold flex items-center hover:underline">
              Kanban <ArrowUpRight size={14} className="ml-0.5" />
            </button>
          </div>
          <div className="space-y-3">
            {stats?.leads_by_stage && stats.leads_by_stage.length > 0 ? (
              stats.leads_by_stage.map((stg) => {
                const pct = stats.total_leads > 0 ? Math.round((stg.count / stats.total_leads) * 100) : 0;
                return (
                  <div key={stg.stage}>
                    <div className="flex justify-between text-xs font-semibold text-gray-700 mb-1">
                      <span>{stg.stage}</span>
                      <span className="text-gray-500">{stg.count} leads ({pct}%)</span>
                    </div>
                    <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-[#1d4ed8] to-[#4EA35A] h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-8 text-gray-400 text-sm">No stage distribution yet.</div>
            )}
          </div>
        </div>

        {/* Leads by Acquisition Source */}
        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-[#171A17]">Lead Inflow Channels</h3>
            <span className="text-xs text-gray-400 font-bold uppercase">Source Mix</span>
          </div>
          <div className="space-y-3">
            {stats?.leads_by_source && stats.leads_by_source.length > 0 ? (
              stats.leads_by_source.map((src) => (
                <div key={src.source} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                  <div className="flex items-center space-x-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#1d4ed8]" />
                    <span className="text-sm font-semibold text-gray-800">{src.source}</span>
                  </div>
                  <span className="text-sm font-bold text-[#171A17] bg-white px-2.5 py-0.5 rounded-lg border border-gray-200 shadow-xs">
                    {src.count}
                  </span>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-gray-400 text-sm">No source records yet.</div>
            )}
          </div>
        </div>

        {/* Salesperson Performance */}
        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-[#171A17]">Team Leaderboard</h3>
            <span className="text-xs text-[#1d4ed8] font-bold">Wins & Volume</span>
          </div>
          <div className="space-y-3">
            {stats?.salesperson_performance && stats.salesperson_performance.length > 0 ? (
              stats.salesperson_performance.map((sp, idx) => (
                <div key={idx} className="p-3 bg-gray-50 rounded-lg flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-[#171A17]">{sp.salesperson}</div>
                    <div className="text-xs text-gray-500">{sp.leads} Assigned · {sp.won} Won</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-[#1d4ed8]">₹{sp.value.toLocaleString()}</div>
                    <div className="text-[10px] text-gray-400 uppercase font-bold">Revenue</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-gray-400 text-sm">No sales team activity logged.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
