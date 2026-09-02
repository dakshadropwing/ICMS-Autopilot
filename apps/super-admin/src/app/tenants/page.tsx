'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type TenantInfo } from '@uniex/api-client';
import {
  Building2, Search, Filter, Plus, RefreshCw, ChevronRight,
  AlertCircle, Clock, CheckCircle, XCircle
} from 'lucide-react';

type StatusFilter = 'all' | 'active' | 'trial' | 'suspended' | 'expired';

export default function TenantsPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadTenants();
  }, [loading, isLoggedIn, user, router, statusFilter]);

  const loadTenants = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listTenants(
        statusFilter === 'all' ? undefined : statusFilter
      );
      setTenants(data);
    } catch (err) {
      console.error('Failed to load tenants:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const filteredTenants = tenants.filter((t) =>
    t.company_name.toLowerCase().includes(search.toLowerCase()) ||
    t.slug.toLowerCase().includes(search.toLowerCase())
  );

  const statusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="w-4 h-4 text-emerald-400" />;
      case 'trial':
        return <Clock className="w-4 h-4 text-blue-400" />;
      case 'suspended':
        return <AlertCircle className="w-4 h-4 text-amber-400" />;
      case 'expired':
        return <XCircle className="w-4 h-4 text-rose-400" />;
      default:
        return null;
    }
  };

  const statusBg = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-emerald-500/10 text-emerald-300';
      case 'trial':
        return 'bg-blue-500/10 text-blue-300';
      case 'suspended':
        return 'bg-amber-500/10 text-amber-300';
      case 'expired':
        return 'bg-rose-500/10 text-rose-300';
      default:
        return 'bg-gray-500/10 text-gray-300';
    }
  };

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-amber-400" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Building2 className="w-7 h-7 text-amber-400" />
            Tenants & Organizations
          </h1>
          <p className="text-gray-400 text-xs mt-1">Manage SaaS customers</p>
        </div>
        <button
          onClick={loadTenants}
          disabled={dataLoading}
          className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by company name or slug..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-gray-800/50 border border-gray-700 text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 transition-colors text-sm"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="px-4 py-2.5 rounded-lg bg-gray-800/50 border border-gray-700 text-white text-sm focus:outline-none focus:border-amber-500 transition-colors"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="suspended">Suspended</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {/* Tenants List */}
      {dataLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-16 bg-gray-800/30 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredTenants.length === 0 ? (
        <div className="text-center py-12">
          <Building2 className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">No tenants found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTenants.map((tenant) => (
            <Link
              key={tenant.id}
              href={`/tenants/${tenant.id}`}
              className="p-4 rounded-lg border border-gray-800 bg-gray-800/30 hover:bg-gray-800/50 transition-colors group"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="font-bold text-white group-hover:text-amber-300 transition-colors">
                      {tenant.company_name}
                    </h3>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBg(tenant.status)}`}>
                      {statusIcon(tenant.status)}
                      {tenant.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-gray-400">
                    <span>Domain: {tenant.slug}</span>
                    <span>Users: {tenant.users_count}</span>
                    <span>Shipments: {tenant.shipments_count}</span>
                    {tenant.plan_name && <span>Plan: {tenant.plan_name}</span>}
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-gray-600 group-hover:text-amber-400 transition-colors" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Stats Footer */}
      <div className="text-xs text-gray-500 text-center py-4 border-t border-gray-800">
        Showing {filteredTenants.length} of {tenants.length} tenants
      </div>
    </div>
  );
}
