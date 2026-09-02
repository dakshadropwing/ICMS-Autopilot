'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import {
  Building2, Users, Package, TrendingUp, ShieldAlert,
  RefreshCw, Server, Zap, AlertTriangle, Clock, CheckCircle2
} from 'lucide-react';
import { superadminApi, type SuperAdminDashboardData } from '@uniex/api-client';

export default function SuperAdminDashboardPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<SuperAdminDashboardData | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    setDataLoading(true);
    superadminApi
      .getDashboard()
      .then(setStats)
      .catch(() => {})
      .finally(() => setDataLoading(false));
  }, [loading, isLoggedIn, user, router]);

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-amber-400" size={32} />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Tenants',
      value: stats?.total_tenants || 0,
      icon: Building2,
      color: 'text-blue-400',
      bg: 'bg-blue-500/10'
    },
    {
      label: 'Active Orgs',
      value: stats?.active_tenants || 0,
      icon: Zap,
      color: 'text-emerald-400',
      bg: 'bg-emerald-500/10'
    },
    {
      label: 'Platform Users',
      value: stats?.total_users || 0,
      icon: Users,
      color: 'text-indigo-400',
      bg: 'bg-indigo-500/10'
    },
    {
      label: 'Total Shipments',
      value: stats?.total_shipments || 0,
      icon: Package,
      color: 'text-amber-400',
      bg: 'bg-amber-500/10'
    },
    {
      label: 'Platform GMV',
      value: `₹${(stats?.platform_revenue_inr || 0).toLocaleString('en-IN')}`,
      icon: TrendingUp,
      color: 'text-emerald-400',
      bg: 'bg-emerald-500/10'
    },
    {
      label: 'Expiring/Expired',
      value: stats?.expiring_soon_tenants || 0,
      icon: ShieldAlert,
      color: 'text-rose-400',
      bg: 'bg-rose-500/10'
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">Platform Control Center</h1>
          <p className="text-gray-400 text-xs mt-1">Multi-tenant SaaS platform telemetry</p>
        </div>
      </div>

      {/* KPIs Grid */}
      {dataLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-32 bg-gray-800/50 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="p-6 rounded-xl border border-gray-800 bg-gray-800/30 hover:bg-gray-800/50 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      {kpi.label}
                    </p>
                    <p className="text-2xl font-bold text-white mt-2">
                      {typeof kpi.value === 'number' ? kpi.value.toLocaleString() : kpi.value}
                    </p>
                  </div>
                  <div className={`${kpi.bg} p-3 rounded-lg`}>
                    <Icon className={`${kpi.color} w-6 h-6`} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Actions */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-white">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/tenants"
            className="p-6 rounded-xl border border-gray-800 bg-gray-800/30 hover:bg-amber-500/10 hover:border-amber-500/30 transition-all group"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white group-hover:text-amber-300 transition-colors">
                  Manage Tenants
                </h3>
                <p className="text-xs text-gray-400 mt-1">Create, update, or suspend organizations</p>
              </div>
              <Building2 className="w-8 h-8 text-gray-600 group-hover:text-amber-400 transition-colors" />
            </div>
          </Link>

          <Link
            href="/plans"
            className="p-6 rounded-xl border border-gray-800 bg-gray-800/30 hover:bg-amber-500/10 hover:border-amber-500/30 transition-all group"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white group-hover:text-amber-300 transition-colors">
                  Pricing Plans
                </h3>
                <p className="text-xs text-gray-400 mt-1">Configure SaaS tiers and features</p>
              </div>
              <TrendingUp className="w-8 h-8 text-gray-600 group-hover:text-amber-400 transition-colors" />
            </div>
          </Link>

          <Link
            href="/integrations"
            className="p-6 rounded-xl border border-gray-800 bg-gray-800/30 hover:bg-amber-500/10 hover:border-amber-500/30 transition-all group"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white group-hover:text-amber-300 transition-colors">
                  Integrations
                </h3>
                <p className="text-xs text-gray-400 mt-1">Manage payment & carrier providers</p>
              </div>
              <Zap className="w-8 h-8 text-gray-600 group-hover:text-amber-400 transition-colors" />
            </div>
          </Link>

          <Link
            href="/system-health"
            className="p-6 rounded-xl border border-gray-800 bg-gray-800/30 hover:bg-amber-500/10 hover:border-amber-500/30 transition-all group"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white group-hover:text-amber-300 transition-colors">
                  System Health
                </h3>
                <p className="text-xs text-gray-400 mt-1">Monitor infrastructure & services</p>
              </div>
              <Server className="w-8 h-8 text-gray-600 group-hover:text-amber-400 transition-colors" />
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
