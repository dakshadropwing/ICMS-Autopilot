'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { hubsApi, HubDetailOut } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Building2, Package, TrendingUp, Clock, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import PageIntro from '../components/PageIntro';

export default function HubReportsPage() {
  const { user } = useAuth();
  const [hubs, setHubs] = useState<HubDetailOut[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const res = await hubsApi.list();
      setHubs(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Hub Performance...</div>;

  return (
    <div className="page-container">
      <PageIntro 
        icon={FileSpreadsheet} 
        title="Hub Operations Report" 
        description="Daily operational throughput, staffing performance, and capacity utilization across your operations centers."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xl font-extrabold text-slate-900">{hubs.length}</div>
          <div className="text-xs font-semibold text-slate-500 mt-1">Active Hubs</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xl font-extrabold text-slate-900">{hubs.reduce((acc, h) => acc + h.staff.length, 0)}</div>
          <div className="text-xs font-semibold text-slate-500 mt-1">Total Field Staff</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xl font-extrabold text-slate-900">{hubs.reduce((acc, h) => acc + h.shipments.length, 0)}</div>
          <div className="text-xs font-semibold text-slate-500 mt-1">Parcels Currently in Hubs</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xl font-extrabold text-slate-900">{hubs.reduce((acc, h) => acc + (h.daily_capacity || 0), 0)}</div>
          <div className="text-xs font-semibold text-slate-500 mt-1">Total Daily Capacity</div>
        </div>
      </div>

      <div className="table-card">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">Utilization & Volume by Hub</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Hub</th>
                <th>Capacity</th>
                <th>Current Load</th>
                <th>Utilization</th>
                <th>Staff count</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {hubs.map(h => {
                const utilization = h.daily_capacity ? Math.round((h.shipments.length / h.daily_capacity) * 100) : 0;
                return (
                  <tr key={h.id}>
                    <td>
                      <div className="font-bold text-slate-900 text-sm">{h.name}</div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">{h.code}</div>
                    </td>
                    <td className="text-sm">{h.daily_capacity || 'N/A'}</td>
                    <td className="text-sm font-bold">{h.shipments.length}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="w-24 bg-slate-100 h-2 rounded-full overflow-hidden">
                          <div className={`h-full ${utilization > 80 ? 'bg-red-500' : utilization > 50 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(utilization, 100)}%` }} />
                        </div>
                        <span className="text-xs font-bold text-slate-600">{utilization}%</span>
                      </div>
                    </td>
                    <td className="text-sm">{h.staff.length}</td>
                    <td>
                      <span className={`badge ${h.is_active ? 'badge-green' : 'badge-gray'}`}>
                        {h.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
