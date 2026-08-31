'use client';

import { useEffect, useState } from 'react';
import { crmApi, CRMDashboardStats } from '@/lib/api';
import {
  BarChart2, TrendingUp, Users, DollarSign,
  PieChart, RefreshCw, Award, Target
} from 'lucide-react';

export default function CrmReportsSection() {
  const [stats, setStats] = useState<CRMDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await crmApi.getDashboard();
        if (isMounted) {
          setStats(data);
        }
      } catch (e) {
        if (isMounted) {
          setStats(null);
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

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <RefreshCw className="animate-spin text-[#2C6E35]" size={32} />
        <span className="ml-3 text-gray-600 font-medium">Generating CRM Reports...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-[#171A17]">CRM Intelligence & Conversion Reports</h2>
          <p className="text-xs text-gray-500 mt-0.5">Comprehensive analysis of sales funnels, team revenue and channel attribution.</p>
        </div>
      </div>

      {/* Grid of Report Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Funnel Conversion Breakdown */}
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-4">
          <div className="flex items-center space-x-2 text-[#171A17] font-bold">
            <Target size={18} className="text-[#2C6E35]" />
            <h3>Sales Funnel Conversion</h3>
          </div>

          <div className="space-y-3 pt-2">
            {[
              { stage: 'Total Inflow', count: stats?.total_leads || 0, pct: 100 },
              { stage: 'Qualified Requirement', count: stats?.qualified_leads || 0, pct: stats?.total_leads ? Math.round((stats.qualified_leads / stats.total_leads) * 100) : 0 },
              { stage: 'Won / Converted', count: stats?.converted_leads || 0, pct: stats?.conversion_rate_pct || 0 },
              { stage: 'Lost / Inactive', count: stats?.lost_leads || 0, pct: stats?.total_leads ? Math.round((stats.lost_leads / stats.total_leads) * 100) : 0 },
            ].map((f) => (
              <div key={f.stage} className="space-y-1">
                <div className="flex justify-between text-xs font-semibold text-gray-700">
                  <span>{f.stage}</span>
                  <span>{f.count} ({f.pct}%)</span>
                </div>
                <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[#2C6E35] h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(4, f.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Lead Source Acquisition ROI */}
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-4">
          <div className="flex items-center space-x-2 text-[#171A17] font-bold">
            <PieChart size={18} className="text-[#2C6E35]" />
            <h3>Lead Channel Attribution</h3>
          </div>

          <div className="space-y-2.5 pt-2">
            {stats?.leads_by_source && stats.leads_by_source.length > 0 ? (
              stats.leads_by_source.map((src) => {
                const pct = stats.total_leads ? Math.round((src.count / stats.total_leads) * 100) : 0;
                return (
                  <div key={src.source} className="flex justify-between items-center p-3 bg-gray-50 rounded-xl text-xs font-semibold">
                    <span className="text-gray-800">{src.source}</span>
                    <div className="flex items-center space-x-3">
                      <span className="text-gray-500">{src.count} leads</span>
                      <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-[#171A17] font-bold">{pct}%</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-gray-400 italic">No channel data available.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
