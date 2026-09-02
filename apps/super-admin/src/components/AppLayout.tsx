'use client';

import { useAuth } from '@/contexts/AuthContext';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Building2,
  TrendingUp,
  Zap,
  Server,
  LogOut,
  ListTree,
  ShieldCheck,
  Menu,
  X
} from 'lucide-react';
import { useState } from 'react';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, isLoggedIn, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // If loading auth state, show nothing or spinner
  if (loading) {
    return (
      <div className="min-h-screen bg-[#090C10] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  // If on login page, just render children without shell
  if (pathname === '/login') {
    return <>{children}</>;
  }

  // If not logged in and not on login page, redirecting is handled in pages, but shell shouldn't render
  if (!isLoggedIn) {
    return <>{children}</>;
  }

  const navItems = [
    { label: 'Overview', icon: LayoutDashboard, href: '/' },
    { label: 'Tenants', icon: Building2, href: '/tenants' },
    { label: 'Plans', icon: TrendingUp, href: '/plans' },
    { label: 'Integrations', icon: Zap, href: '/integrations' },
    { label: 'Features', icon: ListTree, href: '/features' },
    { label: 'Master Data', icon: Server, href: '/master-data' },
    { label: 'Audit Logs', icon: ShieldCheck, href: '/audit-logs' },
    { label: 'System Health', icon: Server, href: '/system-health' },
  ];

  return (
    <div className="min-h-screen bg-[#090C10] flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-[#11161d] border-b border-gray-800 p-4 flex items-center justify-between sticky top-0 z-50">
        <div className="text-xl font-black text-white flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center">
            <Zap className="w-5 h-5 text-black" fill="currentColor" />
          </div>
          UNiEx <span className="text-gray-500 font-normal">Platform</span>
        </div>
        <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white">
          {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside className={`${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 fixed md:sticky top-0 left-0 z-40 w-64 h-[100dvh] bg-[#11161d] border-r border-gray-800 flex flex-col transition-transform duration-300 ease-in-out`}>
        {/* Logo Area */}
        <div className="hidden md:flex items-center gap-3 px-6 h-20 border-b border-gray-800 shrink-0">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center">
            <Zap className="w-5 h-5 text-black" fill="currentColor" />
          </div>
          <span className="text-xl font-black text-white tracking-tight">
            UNiEx <span className="text-gray-500 font-normal text-sm block -mt-1">Platform Control</span>
          </span>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          <div className="text-xs font-bold text-gray-500 mb-4 px-3 uppercase tracking-wider">Menu</div>
          {navItems.map((item) => {
            const isActive = pathname === item.href || (pathname.startsWith(item.href) && item.href !== '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive 
                    ? 'bg-amber-500/10 text-amber-400' 
                    : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-200'
                }`}
              >
                <item.icon size={18} className={isActive ? 'text-amber-400' : 'text-gray-500'} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* User / Logout */}
        <div className="p-4 border-t border-gray-800 shrink-0">
          <div className="flex items-center gap-3 px-3 py-2 mb-2 rounded-lg bg-gray-800/30">
            <div className="w-8 h-8 rounded bg-blue-500/20 flex items-center justify-center text-blue-400 font-bold text-xs uppercase">
              {user?.email?.[0] || 'S'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate">{user?.email}</p>
              <p className="text-xs text-gray-500 truncate capitalize">Super Admin</p>
            </div>
          </div>
          <button
            onClick={() => logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-gray-400 hover:bg-red-500/10 hover:text-red-400 transition-colors"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col h-[100dvh] overflow-y-auto bg-gradient-to-br from-[#090C10] to-[#0d1117]">
        {/* Top Header - Desktop only */}
        <header className="hidden md:flex h-20 items-center justify-between px-8 shrink-0">
          <div className="flex items-center gap-4">
             {/* Can add search or breadcrumbs here */}
          </div>
          <div className="flex items-center gap-4">
             <div className="flex items-center gap-2 text-xs font-medium bg-gray-800/50 px-3 py-1.5 rounded-full text-gray-400 border border-gray-800">
               <div className="w-2 h-2 rounded-full bg-emerald-400"></div>
               System Operational
             </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-6 md:p-8 flex-1">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </div>
      </main>
      
      {/* Overlay for mobile sidebar */}
      {sidebarOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/60 z-30 backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}
