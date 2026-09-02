'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Package, Wallet, FileCheck, Headphones, Search, User, LogOut,
  TrendingUp, Clock, CheckCircle, AlertTriangle, ArrowRight, RefreshCw, MapPin
} from 'lucide-react';

const NAV = [
  { href: '/',          label: 'Dashboard',  icon: TrendingUp },
  { href: '/track',     label: 'Track',      icon: Search },
  { href: '/shipments', label: 'Shipments',  icon: Package },
  { href: '/wallet',    label: 'Wallet',     icon: Wallet },
  { href: '/addresses', label: 'Addresses',  icon: MapPin },
  { href: '/kyc',       label: 'KYC',        icon: FileCheck },
  { href: '/support',   label: 'Support',    icon: Headphones },
  { href: '/profile',   label: 'Profile',    icon: User },
];

export default function DashboardPage() {
  const { tenant } = useTenant();
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<any>(null);
  const [recentShipments, setRecentShipments] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    loadDashboard();
  }, [loading, isLoggedIn, router]);

  const loadDashboard = async () => {
    try {
      const { shipmentsApi, walletApi } = await import('@uniex/api-client');
      const [shipments, balance] = await Promise.all([
        shipmentsApi.list(),
        walletApi.getBalance(),
      ]);
      const total = shipments.length;
      const inTransit = shipments.filter((s: any) => s.status === 'in_transit').length;
      const delivered = shipments.filter((s: any) => s.status === 'delivered').length;
      const pending = shipments.filter((s: any) => s.status === 'pending').length;
      setStats({ total, inTransit, delivered, pending, balance: balance.available_balance });
      setRecentShipments(shipments.slice(0, 5));
    } catch (err) {
      console.error(err);
    } finally {
      setDataLoading(false);
    }
  };

  const statusColor = (s: string) => {
    switch (s) {
      case 'delivered':  return 'text-emerald-600 bg-emerald-50';
      case 'in_transit': return 'text-sky-600 bg-sky-50';
      case 'pending':    return 'text-amber-600 bg-amber-50';
      default:           return 'text-gray-600 bg-gray-50';
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar */}
      <aside className="w-64 bg-card border-r border-border flex-shrink-0 hidden md:flex flex-col">
        <div className="p-6 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center overflow-hidden">
              {tenant?.branding?.logo_url ? (
                <img src={tenant.branding.logo_url} alt="Logo" className="w-full h-full object-contain" />
              ) : (
                <Package className="w-5 h-5 text-accent" />
              )}
            </div>
            <div>
              <p className="font-black text-foreground text-sm">{tenant?.branding?.name || 'Customer Portal'}</p>
              <p className="text-xs text-muted-foreground truncate w-32">{user?.name}</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-muted transition-colors text-sm font-medium text-muted-foreground hover:text-foreground">
              <Icon className="w-4 h-4" />{label}
            </Link>
          ))}
        </nav>
        <div className="p-4 border-t border-border">
          <button onClick={() => { logout(); router.replace('/login'); }} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-rose-500/10 hover:text-rose-600 transition-colors text-sm font-medium text-muted-foreground w-full">
            <LogOut className="w-4 h-4" />Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 p-6 overflow-y-auto">
        <div className="max-w-4xl mx-auto space-y-6">
          <div>
            <h1 className="text-2xl font-black text-foreground">Good to see you, {user?.name?.split(' ')[0]} 👋</h1>
            <p className="text-muted-foreground text-sm mt-1">Here is your shipment summary</p>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Shipments', value: stats?.total ?? '—', icon: Package, color: 'text-foreground' },
              { label: 'In Transit',      value: stats?.inTransit ?? '—', icon: Clock, color: 'text-sky-600' },
              { label: 'Delivered',       value: stats?.delivered ?? '—', icon: CheckCircle, color: 'text-emerald-600' },
              { label: 'Wallet Balance',  value: stats ? `₹${Number(stats.balance).toLocaleString()}` : '—', icon: Wallet, color: 'text-accent' },
            ].map(kpi => (
              <div key={kpi.label} className="p-4 rounded-2xl border border-border bg-card">
                <div className="flex items-center gap-2 mb-2">
                  <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
                  <p className="text-xs text-muted-foreground font-bold">{kpi.label}</p>
                </div>
                <p className={`text-2xl font-black ${kpi.color}`}>{kpi.value}</p>
              </div>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Track a Shipment', href: '/track', icon: Search, color: 'bg-sky-500/10 text-sky-700 border-sky-200' },
              { label: 'My Shipments',    href: '/shipments', icon: Package, color: 'bg-accent/10 text-accent border-accent/20' },
              { label: 'Top Up Wallet',  href: '/wallet', icon: Wallet, color: 'bg-emerald-500/10 text-emerald-700 border-emerald-200' },
              { label: 'Get Support',    href: '/support', icon: Headphones, color: 'bg-purple-500/10 text-purple-700 border-purple-200' },
            ].map(a => (
              <Link key={a.href} href={a.href} className={`flex items-center gap-3 p-4 rounded-xl border font-bold text-sm transition-all hover:shadow-sm ${a.color}`}>
                <a.icon className="w-5 h-5 flex-shrink-0" />{a.label}
              </Link>
            ))}
          </div>

          {/* Recent Shipments */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="font-black text-foreground">Recent Shipments</h2>
              <Link href="/shipments" className="text-sm text-accent font-bold flex items-center gap-1">View all <ArrowRight className="w-4 h-4" /></Link>
            </div>
            {dataLoading ? (
              <div className="p-6 space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-muted/30 rounded-lg animate-pulse" />)}</div>
            ) : recentShipments.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">No shipments yet</div>
            ) : (
              <div className="divide-y divide-border">
                {recentShipments.map((s: any) => (
                  <Link key={s.id} href={`/shipments/${s.id}`} className="flex items-center justify-between px-6 py-4 hover:bg-muted/30 transition-colors">
                    <div>
                      <p className="font-bold text-foreground font-mono text-sm">{s.awb_number}</p>
                      <p className="text-xs text-muted-foreground">{s.destination_address}</p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusColor(s.status)}`}>{s.status?.replace(/_/g,' ')}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
