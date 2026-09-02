'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo } from '@/lib/api';
import { Receipt, RefreshCw, AlertCircle, CheckCircle2, Clock, XCircle, Search } from 'lucide-react';

type StatusFilter = 'all' | 'active' | 'trial' | 'expiring' | 'expired' | 'suspended';

function SubStatusBadge({ tenant }: { tenant: TenantInfo }) {
  if (tenant.is_expired) return <span className="px-2 py-0.5 bg-red-500/10 text-red-400 border border-red-500/20 rounded text-[10px] font-black uppercase">Expired</span>;
  if (tenant.status === 'suspended') return <span className="px-2 py-0.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded text-[10px] font-black uppercase">Suspended</span>;
  if (tenant.status === 'trial') return <span className="px-2 py-0.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded text-[10px] font-black uppercase">Trial</span>;
  if (tenant.days_until_expiration !== null && tenant.days_until_expiration !== undefined && tenant.days_until_expiration <= 30)
    return <span className="px-2 py-0.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded text-[10px] font-black uppercase">Expiring</span>;
  return <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded text-[10px] font-black uppercase">Active</span>;
}

export default function SubscriptionsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const load = () => {
    setLoading(true); setError('');
    superadminApi.listTenants()
      .then(setTenants)
      .catch((e: any) => setError(e.message || 'Failed to load subscriptions'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    return tenants.filter(t => {
      const matchSearch = !search || t.company_name.toLowerCase().includes(search.toLowerCase()) || t.slug.includes(search.toLowerCase());
      const isExpiring = t.days_until_expiration !== null && t.days_until_expiration !== undefined && t.days_until_expiration <= 30 && !t.is_expired;
      switch (filter) {
        case 'active': return matchSearch && t.status === 'active' && !t.is_expired && !isExpiring;
        case 'trial': return matchSearch && t.status === 'trial';
        case 'expiring': return matchSearch && isExpiring;
        case 'expired': return matchSearch && t.is_expired;
        case 'suspended': return matchSearch && t.status === 'suspended';
        default: return matchSearch;
      }
    });
  }, [tenants, filter, search]);

  const counts = useMemo(() => ({
    all: tenants.length,
    active: tenants.filter(t => t.status === 'active' && !t.is_expired && !(t.days_until_expiration !== null && (t.days_until_expiration ?? 999) <= 30)).length,
    trial: tenants.filter(t => t.status === 'trial').length,
    expiring: tenants.filter(t => t.days_until_expiration !== null && (t.days_until_expiration ?? 999) <= 30 && !t.is_expired).length,
    expired: tenants.filter(t => t.is_expired).length,
    suspended: tenants.filter(t => t.status === 'suspended').length,
  }), [tenants]);

  const FILTERS: { id: StatusFilter; label: string }[] = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'active', label: `Active (${counts.active})` },
    { id: 'trial', label: `Trial (${counts.trial})` },
    { id: 'expiring', label: `Expiring Soon (${counts.expiring})` },
    { id: 'expired', label: `Expired (${counts.expired})` },
    { id: 'suspended', label: `Suspended (${counts.suspended})` },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Platform Subscriptions</h1>
          <p className="text-xs text-gray-400 mt-1">Lifecycle state of all tenant subscriptions across the platform</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold border border-gray-700">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
        {[
          { label: 'Total', value: counts.all, color: 'text-white' },
          { label: 'Active', value: counts.active, color: 'text-emerald-400' },
          { label: 'Trial', value: counts.trial, color: 'text-blue-400' },
          { label: 'Expiring', value: counts.expiring, color: 'text-amber-400' },
          { label: 'Expired', value: counts.expired, color: 'text-red-400' },
          { label: 'Suspended', value: counts.suspended, color: 'text-rose-400' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-[#111620] border border-gray-800/80 rounded-2xl p-4 text-center">
            <div className={`text-2xl font-black ${color}`}>{value}</div>
            <div className="text-[10px] text-gray-500 mt-1 uppercase tracking-wider">{label}</div>
          </div>
        ))}
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-[#111620] border border-gray-800/80 rounded-2xl p-4">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search tenant..."
            className="w-full bg-[#18202C] border border-gray-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-400"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${filter === f.id ? 'bg-amber-500 text-[#090C10]' : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />{error}
        </div>
      )}

      {/* Table */}
      <div className="bg-[#111620] border border-gray-800/80 rounded-2xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-[#141B26] border-b border-gray-800">
            <tr className="text-gray-400 text-[10px] uppercase tracking-wider">
              <th className="py-3.5 px-5 text-left">Tenant</th>
              <th className="py-3.5 px-5 text-left">Plan</th>
              <th className="py-3.5 px-5 text-left">Status</th>
              <th className="py-3.5 px-5 text-left">Start</th>
              <th className="py-3.5 px-5 text-left">End / Renewal</th>
              <th className="py-3.5 px-5 text-left">Remaining</th>
              <th className="py-3.5 px-5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60">
            {loading ? (
              <tr><td colSpan={7} className="py-12 text-center text-gray-500"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={18} />Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="py-12 text-center text-gray-500">No subscriptions match the selected filter.</td></tr>
            ) : filtered.map(t => (
              <tr key={t.id} className="hover:bg-gray-800/20 transition-colors">
                <td className="py-3.5 px-5">
                  <div className="font-bold text-white">{t.company_name}</div>
                  <div className="text-[10px] font-mono text-amber-400">{t.slug}</div>
                </td>
                <td className="py-3.5 px-5 text-gray-300 font-medium">{t.plan_name || '—'}</td>
                <td className="py-3.5 px-5"><SubStatusBadge tenant={t} /></td>
                <td className="py-3.5 px-5 text-gray-400">{t.activation_date ? new Date(t.activation_date).toLocaleDateString() : '—'}</td>
                <td className="py-3.5 px-5 text-gray-300">{t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'Continuous'}</td>
                <td className="py-3.5 px-5">
                  {t.is_expired
                    ? <span className="text-red-400 font-bold">Expired</span>
                    : t.days_until_expiration !== null && t.days_until_expiration !== undefined
                    ? <span className={t.days_until_expiration <= 7 ? 'text-red-400 font-bold' : t.days_until_expiration <= 30 ? 'text-amber-400 font-semibold' : 'text-emerald-400'}>{t.days_until_expiration}d</span>
                    : <span className="text-gray-500">—</span>
                  }
                </td>
                <td className="py-3.5 px-5 text-right">
                  <Link href={`/tenants/${t.id}?tab=subscription`} className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-xs font-bold transition-colors">
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Backend dependency note */}
      <div className="text-[10px] text-gray-600 border border-gray-800 rounded-xl p-4 font-mono space-y-1">
        <div className="text-gray-400 font-bold mb-2">BACKEND DEPENDENCIES (subscription mutations not yet available):</div>
        <div>POST /api/superadmin/subscriptions/bulk-extend — bulk extend multiple subscriptions</div>
        <div>GET  /api/superadmin/subscriptions — paginated platform-wide subscription list with richer metadata</div>
        <div>POST /api/superadmin/tenants/:id/subscription/extend — extend by N months</div>
      </div>
    </div>
  );
}
