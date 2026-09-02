'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldAlert, Server, Building2, CreditCard, Sliders,
  Radio, Database, History, Activity, LogOut, Sparkles,
  XCircle, ChevronDown, ChevronRight, LayoutDashboard,
  Users2, Receipt, Globe, Lock, Monitor, BellRing, Wrench,
  KeyRound, Eye, Plus,
} from 'lucide-react';

type NavGroup = {
  label: string;
  items: { href: string; label: string; icon: React.ElementType }[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'OVERVIEW',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/system-health', label: 'System Health', icon: Activity },
    ],
  },
  {
    label: 'TENANTS',
    items: [
      { href: '/tenants', label: 'All Tenants', icon: Building2 },
    ],
  },
  {
    label: 'COMMERCIAL',
    items: [
      { href: '/plans', label: 'Plans', icon: CreditCard },
      { href: '/subscriptions', label: 'Subscriptions', icon: Receipt },
      { href: '/billing', label: 'Billing', icon: CreditCard },
    ],
  },
  {
    label: 'PLATFORM',
    items: [
      { href: '/features', label: 'Features', icon: Sliders },
      { href: '/integrations', label: 'Integrations', icon: Radio },
      { href: '/master-data', label: 'Master Data', icon: Database },
      { href: '/domains', label: 'Domains / White Label', icon: Globe },
    ],
  },
  {
    label: 'SECURITY',
    items: [
      { href: '/audit-logs', label: 'Audit Logs', icon: History },
      { href: '/access-control', label: 'Access Control', icon: Lock },
      { href: '/sessions', label: 'Sessions', icon: Monitor },
      { href: '/impersonation', label: 'Impersonation', icon: KeyRound },
    ],
  },
  {
    label: 'OPERATIONS',
    items: [
      { href: '/alerts', label: 'Alerts', icon: BellRing },
      { href: '/maintenance', label: 'Maintenance', icon: Wrench },
    ],
  },
];

function NavItem({ href, label, icon: Icon, active }: { href: string; label: string; icon: React.ElementType; active: boolean }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
        active
          ? 'bg-amber-500 text-[#0E131B] font-black shadow shadow-amber-500/20'
          : 'text-gray-400 hover:text-white hover:bg-gray-800/60'
      }`}
    >
      <Icon size={14} />
      <span>{label}</span>
    </Link>
  );
}

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [impersonatingTenant, setImpersonatingTenant] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (user && user.role !== 'superadmin') {
      router.replace(process.env.NEXT_PUBLIC_ADMIN_URL || '/admin');
      return;
    }
    const imp = localStorage.getItem('icms_impersonating_tenant');
    if (imp) setImpersonatingTenant(imp);
  }, [loading, isLoggedIn, user, router]);

  const handleExitImpersonation = () => {
    localStorage.removeItem('icms_impersonating_tenant');
    localStorage.removeItem('icms_token');
    setImpersonatingTenant(null);
    window.location.href = '/';
  };

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(href + '/');
  };

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="min-h-screen bg-[#0B0E14] text-white flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
        <span className="ml-3 text-sm text-gray-300 font-medium">Verifying super admin access...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-white flex flex-col" style={{ background: 'var(--bg-page, #090C10)' }}>
      {/* Impersonation Banner */}
      {impersonatingTenant && (
        <div className="bg-amber-600 text-white px-6 py-2.5 flex items-center justify-between sticky top-0 z-50 shadow-lg">
          <div className="flex items-center gap-2 text-xs font-bold">
            <ShieldAlert size={15} />
            <span>IMPERSONATION ACTIVE — Acting as <strong>{impersonatingTenant}</strong></span>
            <span className="ml-2 px-2 py-0.5 bg-amber-900/50 rounded text-[10px]">All actions are audited</span>
          </div>
          <button
            onClick={handleExitImpersonation}
            className="flex items-center gap-1.5 px-3 py-1 bg-white text-amber-900 rounded-lg text-xs font-black hover:bg-amber-50 transition-all"
          >
            <XCircle size={13} />
            Exit Impersonation
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-56 bg-[#0E131B] border-r border-gray-800/60 flex flex-col sticky top-0 h-screen overflow-y-auto flex-shrink-0">
          {/* Brand */}
          <div className="px-4 pt-5 pb-4 border-b border-gray-800/60">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500 flex items-center justify-center text-[#0E131B] shrink-0">
                <Sparkles size={15} />
              </div>
              <div>
                <div className="font-extrabold text-white text-sm leading-none">
                  {process.env.NEXT_PUBLIC_PLATFORM_NAME || 'Platform'}
                </div>
                <div className="text-[9px] font-bold text-amber-400 uppercase tracking-widest mt-0.5">
                  Super Admin
                </div>
              </div>
            </div>
          </div>

          {/* Onboard quick action */}
          <div className="px-3 pt-3">
            <Link
              href="/tenants"
              className="flex items-center justify-center gap-1.5 w-full py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 rounded-lg text-xs font-bold transition-all"
            >
              <Plus size={13} />
              Onboard Tenant
            </Link>
          </div>

          {/* Navigation Groups */}
          <nav className="flex-1 px-3 py-3 space-y-4">
            {NAV_GROUPS.map((group) => {
              const isGroupCollapsed = collapsed[group.label];
              const hasActiveItem = group.items.some(i => isActive(i.href));
              return (
                <div key={group.label}>
                  <button
                    onClick={() => setCollapsed(prev => ({ ...prev, [group.label]: !prev[group.label] }))}
                    className="flex items-center justify-between w-full px-1 mb-1 group"
                  >
                    <span className={`text-[9px] font-black uppercase tracking-widest transition-colors ${
                      hasActiveItem ? 'text-amber-400' : 'text-gray-600 group-hover:text-gray-400'
                    }`}>
                      {group.label}
                    </span>
                    {isGroupCollapsed
                      ? <ChevronRight size={10} className="text-gray-600" />
                      : <ChevronDown size={10} className="text-gray-600" />
                    }
                  </button>
                  {!isGroupCollapsed && (
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <NavItem
                          key={item.href}
                          href={item.href}
                          label={item.label}
                          icon={item.icon}
                          active={isActive(item.href)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* User Profile */}
          <div className="px-3 pb-4 pt-2 border-t border-gray-800/60">
            <div className="flex items-center gap-2.5 p-2.5 bg-[#141A24] rounded-xl">
              <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 text-xs font-black shrink-0">
                {(user.full_name || user.email || 'S').charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold text-white truncate">{user.full_name || 'Super Admin'}</div>
                <div className="text-[9px] text-gray-500 truncate">{user.email}</div>
              </div>
              <button
                onClick={logout}
                className="p-1 text-gray-500 hover:text-red-400 rounded transition-colors shrink-0"
                title="Logout"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto min-h-0" style={{ background: 'var(--bg-page, #090C10)' }}>
          <div className="p-6 lg:p-8 max-w-screen-2xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
