'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { adminApi, type AdminStats } from '@uniex/api-client';
import {
  RefreshCw, TrendingUp, Users, Package, Zap, Settings, BarChart3, Truck, CreditCard, AlertCircle
} from 'lucide-react';
import Link from 'next/link';

export default function DashboardPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) {
      router.replace('/login');
      return;
    }
    if (user?.role !== 'admin' && user?.role !== 'finance' && user?.role !== 'operations') {
      router.replace('/login');
      return;
    }

    loadStats();
  }, [loading, isLoggedIn, user, router]);

  const loadStats = async () => {
    try {
      const data = await adminApi.getStats();
      setStats(data);
    } catch (err) {
      console.error('Failed to load stats:', err);
    } finally {
      setDataLoading(false);
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-accent" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Sidebar */}
      <div className="fixed top-0 left-0 w-64 h-screen bg-card border-r border-border p-6 overflow-y-auto hidden md:block">
        <div className="mb-8">
          <h1 className="text-xl font-black text-foreground">{tenant?.branding?.name ? `${tenant.branding.name} Admin` : 'Admin'}</h1>
          <p className="text-xs text-muted-foreground mt-1">Logistics Operations</p>
        </div>

        <nav className="space-y-2">
          {[
            { label: 'Dashboard', href: '/', icon: '📊' },
            { label: 'Shipments', href: '/shipments', icon: '📦' },
            { label: 'Customers', href: '/customers', icon: '👥' },
            { label: 'Pickup', href: '/pickup', icon: '🚚' },
            { label: 'Delivery', href: '/delivery', icon: '📍' },
            { label: 'Carriers', href: '/carriers', icon: '🚁' },
            { label: 'Pricing', href: '/pricing', icon: '💰' },
            { label: 'Finance', href: '/finance', icon: '💳' },
            { label: 'COD', href: '/cod', icon: '💵' },
            { label: 'Wallet', href: '/wallet', icon: '🏦' },
            { label: 'KYC', href: '/kyc', icon: '📋' },
            { label: 'CRM', href: '/crm', icon: '📞' },
            { label: 'Reports', href: '/reports', icon: '📈' },
            { label: 'Support', href: '/support', icon: '🆘' },
            { label: 'Settings', href: '/settings', icon: '⚙️' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${
                item.href === '/'
                  ? 'bg-accent/20 text-accent'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
              }`}
            >
              {item.icon} {item.label}
            </Link>
          ))}
        </nav>
      </div>

      {/* Main Content */}
      <div className="md:ml-64">
        {/* Top Bar */}
        <div className="sticky top-0 z-40 bg-card border-b border-border px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black text-foreground">Dashboard</h1>
            <p className="text-xs text-muted-foreground mt-1">Operations overview</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={loadStats}
              disabled={dataLoading}
              className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4 inline mr-2" />
              Refresh
            </button>
            <div className="text-sm text-muted-foreground">
              <p className="font-bold text-foreground">{user?.name}</p>
              <p className="text-xs capitalize">{user?.role}</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-8">
          {/* KPI Cards */}
          {dataLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-32 bg-muted/20 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : stats ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Total Shipments */}
              <div className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-sm text-muted-foreground font-bold">Total Shipments</p>
                    <p className="text-3xl font-black text-foreground mt-2">{stats.total_shipments || 0}</p>
                  </div>
                  <Package className="w-8 h-8 text-accent" />
                </div>
                <p className="text-xs text-muted-foreground">This month</p>
              </div>

              {/* Active Customers */}
              <div className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-sm text-muted-foreground font-bold">Active Customers</p>
                    <p className="text-3xl font-black text-foreground mt-2">{stats.active_customers || 0}</p>
                  </div>
                  <Users className="w-8 h-8 text-accent" />
                </div>
                <p className="text-xs text-muted-foreground">This month</p>
              </div>

              {/* Revenue */}
              <div className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-sm text-muted-foreground font-bold">Revenue</p>
                    <p className="text-3xl font-black text-foreground mt-2">₹{stats.revenue_amount || 0}</p>
                  </div>
                  <TrendingUp className="w-8 h-8 text-accent" />
                </div>
                <p className="text-xs text-muted-foreground">This month</p>
              </div>

              {/* Pending Deliveries */}
              <div className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-sm text-muted-foreground font-bold">Pending Deliveries</p>
                    <p className="text-3xl font-black text-foreground mt-2">{stats.pending_deliveries || 0}</p>
                  </div>
                  <Truck className="w-8 h-8 text-accent" />
                </div>
                <p className="text-xs text-muted-foreground">In transit</p>
              </div>

              {/* Outstanding Payments */}
              <div className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-sm text-muted-foreground font-bold">Outstanding Payments</p>
                    <p className="text-3xl font-black text-foreground mt-2">₹{stats.outstanding_payments || 0}</p>
                  </div>
                  <CreditCard className="w-8 h-8 text-accent" />
                </div>
                <p className="text-xs text-muted-foreground">Awaiting collection</p>
              </div>

              {/* Wallet Balance */}
              <div className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-sm text-muted-foreground font-bold">Customer Wallet</p>
                    <p className="text-3xl font-black text-foreground mt-2">₹{stats.wallet_balance || 0}</p>
                  </div>
                  <Zap className="w-8 h-8 text-accent" />
                </div>
                <p className="text-xs text-muted-foreground">Available balance</p>
              </div>
            </div>
          ) : (
            <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
              <AlertCircle className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">Failed to load statistics</p>
            </div>
          )}

          {/* Quick Actions */}
          <div>
            <h2 className="text-lg font-bold text-foreground mb-4">Quick Actions</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'New Shipment', href: '/shipments', icon: '📦' },
                { label: 'View Pickups', href: '/pickup', icon: '🚚' },
                { label: 'Track Deliveries', href: '/delivery', icon: '📍' },
                { label: 'Settings', href: '/settings', icon: '⚙️' },
              ].map((action) => (
                <Link
                  key={action.href}
                  href={action.href}
                  className="p-4 rounded-lg border border-border bg-card hover:border-accent/50 hover:bg-muted/30 transition-all text-center"
                >
                  <div className="text-2xl mb-2">{action.icon}</div>
                  <p className="text-sm font-bold text-foreground">{action.label}</p>
                </Link>
              ))}
            </div>
          </div>

          {/* Info */}
          <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
            <p className="text-sm text-muted-foreground">
              Welcome to your logistics operations dashboard. Use the sidebar to navigate to different modules.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
