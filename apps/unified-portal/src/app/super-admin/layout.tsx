'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldAlert, Server, Building2, CreditCard, Sliders,
  Radio, Database, History, Activity, LogOut, ArrowLeft,
  Sparkles, ExternalLink, RefreshCw, XCircle
} from 'lucide-react';

const NAV_ITEMS = [
  { href: '/super-admin', label: 'Platform Dashboard', icon: Server },
  { href: '/super-admin/tenants', label: 'Tenants & Orgs', icon: Building2 },
  { href: '/super-admin/plans', label: 'Plans & Pricing', icon: CreditCard },
  { href: '/super-admin/features', label: 'Feature Flags', icon: Sliders },
  { href: '/super-admin/integrations', label: 'Global Integrations', icon: Radio },
  { href: '/super-admin/master-data', label: 'Master Data', icon: Database },
  { href: '/super-admin/audit-logs', label: 'Audit Logs', icon: History },
  { href: '/super-admin/system-health', label: 'System Health', icon: Activity },
];

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [impersonatingTenant, setImpersonatingTenant] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) {
      router.replace('/login');
      return;
    }
    if (user && user.role !== 'superadmin') {
      router.replace('/admin');
      return;
    }
    const imp = localStorage.getItem('icms_impersonating_tenant');
    if (imp) setImpersonatingTenant(imp);
  }, [loading, isLoggedIn, user, router]);

  const handleExitImpersonation = () => {
    // Impersonation sessions now use exchange codes — the super admin's original
    // session is unaffected. Simply clear the impersonation marker and reload.
    localStorage.removeItem('icms_impersonating_tenant');
    localStorage.removeItem('icms_token');
    setImpersonatingTenant(null);
    window.location.href = '/super-admin';
  };

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="min-h-screen bg-[#0B0E14] text-white flex items-center justify-center">
        <RefreshCw className="animate-spin text-amber-400" size={32} />
        <span className="ml-3 font-bold text-gray-300">Authenticating Super Admin Platform Access...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090C10] text-gray-200 flex flex-col font-sans">
      {/* Impersonation Alert Banner */}
      {impersonatingTenant && (
        <div className="bg-gradient-to-r from-amber-600 to-amber-700 text-white px-6 py-2.5 flex items-center justify-between shadow-lg sticky top-0 z-50">
          <div className="flex items-center space-x-2 text-xs font-bold">
            <ShieldAlert size={16} />
            <span>Active Impersonation Mode: Acting on behalf of <strong>{impersonatingTenant}</strong></span>
          </div>
          <button
            onClick={handleExitImpersonation}
            className="flex items-center space-x-1.5 px-3 py-1 bg-white text-amber-900 rounded-lg text-xs font-black hover:bg-white/90 transition-all shadow-xs"
          >
            <XCircle size={14} />
            <span>Exit Impersonation</span>
          </button>
        </div>
      )}

      <div className="flex flex-1">
        {/* Sidebar */}
        <aside className="w-64 bg-[#0E131B] border-r border-gray-800/80 flex flex-col justify-between p-4 sticky top-0 h-screen flex-shrink-0">
          <div className="space-y-6">
            {/* Super Admin Brand Header */}
            <div className="px-3 pt-2">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center text-[#0E131B] font-black shadow-lg shadow-amber-500/20">
                  <Sparkles size={18} />
                </div>
                <div>
                  <h1 className="font-extrabold text-white text-base tracking-tight leading-none">{process.env.NEXT_PUBLIC_PLATFORM_NAME || 'Platform Console'}</h1>
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-widest leading-none mt-1 inline-block">
                    Super Admin Console
                  </span>
                </div>
              </div>
            </div>

            {/* Nav Menu */}
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      active
                        ? 'bg-amber-500 text-[#0E131B] shadow-md shadow-amber-500/20 font-black'
                        : 'text-gray-400 hover:text-white hover:bg-gray-800/60'
                    }`}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Bottom Controls */}
          <div className="space-y-2 pt-4 border-t border-gray-800/80">
            <div className="p-3 bg-[#141A24] rounded-2xl flex items-center justify-between">
              <div className="truncate pr-2">
                <div className="text-xs font-bold text-white truncate">{user.full_name || 'Super Admin'}</div>
                <div className="text-[10px] text-amber-400 truncate font-semibold">{user.email}</div>
              </div>
              <button
                onClick={logout}
                className="p-1.5 text-gray-400 hover:text-red-400 rounded-lg hover:bg-gray-800 transition-colors"
                title="Logout"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Pane */}
        <main className="flex-1 p-8 overflow-x-hidden bg-[#090C10]">
          {children}
        </main>
      </div>
    </div>
  );
}
