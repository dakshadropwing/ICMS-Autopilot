'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard, Package, Users, UserCog, Truck, BarChart3,
  Plus, MapPin, MessageSquare, FileText, Percent, DollarSign,
  UserCheck, ShieldCheck, Tag, Sparkles, LogOut, Menu, Search, Bell,
  TrendingUp, BarChart2, PhoneCall, CheckSquare, Settings, Image as ImageIcon
} from 'lucide-react';

const ADMIN_PANEL_ROLES = ['admin', 'superadmin', 'operations', 'finance', 'pickup_executive', 'driver', 'crm'];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  
  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (user?.role === 'superadmin') {
      const isImpersonating = typeof window !== 'undefined' && localStorage.getItem('icms_impersonating_tenant');
      if (!isImpersonating) {
        router.replace('/superadmin');
        return;
      }
    }
    if (user && !ADMIN_PANEL_ROLES.includes(user.role)) { router.replace('/'); }
  }, [loading, isLoggedIn, user, router]);

  if (loading || !isLoggedIn) return null;

  const roleTitle = user?.role === 'superadmin' ? 'superadmin' : user?.role || 'admin';

  const NAV_CATEGORIES = [
    {
      name: "CRM & SALES",
      items: [
        { href: '/admin/crm', label: 'CRM Dashboard', icon: <TrendingUp size={16} /> },
        { href: '/admin/crm/leads', label: 'Leads & Prospects', icon: <Users size={16} /> },
        { href: '/admin/crm/pipeline', label: 'Pipeline (Kanban)', icon: <BarChart2 size={16} /> },
        { href: '/admin/crm/followups', label: 'Follow-ups', icon: <PhoneCall size={16} /> },
        { href: '/admin/crm/tasks', label: 'Sales Tasks', icon: <CheckSquare size={16} /> },
        { href: '/admin/crm/quotes', label: 'Quotations', icon: <FileText size={16} /> },
        { href: '/admin/crm/reports', label: 'CRM Analytics', icon: <BarChart3 size={16} /> },
      ]
    },
    {
      name: "OPERATIONS",
      items: [
        { href: '/admin', label: 'Ops Dashboard', icon: <LayoutDashboard size={16} /> },
        { href: '/admin/shipments', label: 'Shipments', icon: <Package size={16} /> },
        { href: '/admin/booking', label: 'Create Booking', icon: <Plus size={16} /> },
        { href: '/admin/pickup', label: 'Pending Pickups', icon: <Truck size={16} /> },
        { href: '/admin/tracking', label: 'Tracking', icon: <MapPin size={16} /> },
        { href: '/admin/ops', label: 'Ops Console', icon: <MessageSquare size={16} /> },
        { href: '/admin/reports/day-end', label: 'Day-End Report', icon: <FileText size={16} /> },
      ]
    },
    {
      name: "FINANCE",
      items: [
        { href: '/admin/pricing', label: 'Pricing / Rates', icon: <Percent size={16} /> },
        { href: '/admin/invoices', label: 'Invoices', icon: <FileText size={16} /> },
        { href: '/admin/payments', label: 'Payments', icon: <DollarSign size={16} /> },
        { href: '/admin/reports', label: 'Financial Reports', icon: <BarChart3 size={16} /> },
      ]
    },
    {
      name: "MASTER DATA",
      items: [
        { href: '/admin/master/senders', label: 'Sender Master', icon: <Users size={16} /> },
        { href: '/admin/master/receivers', label: 'Receiver Master', icon: <UserCheck size={16} /> },
      ]
    },
    {
      name: "PEOPLE",
      items: [
        { href: '/admin/customers', label: 'Customers', icon: <Users size={16} /> },
        { href: '/admin/staff', label: 'Staff', icon: <UserCog size={16} /> },
      ]
    },
    {
      name: "SYSTEM & CMS",
      items: [
        { href: '/admin/kyc', label: 'KYC', icon: <ShieldCheck size={16} /> },
        { href: '/admin/coupons', label: 'Coupons', icon: <Tag size={16} /> },
        { href: '/admin/cms', label: 'CMS / Homepage', icon: <LayoutDashboard size={16} /> },
        { href: '/admin/media', label: 'Media Library', icon: <ImageIcon size={16} /> },
        { href: '/admin/settings', label: 'Settings', icon: <Settings size={16} /> },
      ]
    }
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex font-sans">
      {navOpen && (
        <div
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          aria-hidden
        />
      )}

      <aside
        className={`${navOpen ? 'flex' : 'hidden'} lg:flex
          w-64 bg-[#131720] text-gray-300 flex-col h-screen flex-shrink-0
          fixed top-0 left-0 z-50
          lg:sticky lg:top-0`}
      >
        <div className="px-6 py-6 border-b border-gray-800">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0 shadow-[0_4px_12px_rgba(37,99,235,0.4)]">
              <Package size={20} className="text-white" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-white font-bold text-lg tracking-tight leading-none">UniEx SaaS</div>
              <div className="text-gray-400 font-medium text-[10px] mt-1 leading-none">Tenant Admin</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-6 overflow-y-auto custom-scrollbar-dark">
          {NAV_CATEGORIES.map(category => (
            <div key={category.name}>
              <div className="px-3 text-[10px] uppercase tracking-widest font-bold text-gray-500 mb-2">{category.name}</div>
              <div className="space-y-0.5">
                {category.items.map(item => {
                  const isActive = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href} 
                      href={item.href}
                      onClick={() => setNavOpen(false)}
                      className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-sm transition-colors text-left
                        ${isActive 
                          ? 'bg-blue-600 text-white font-bold shadow-[0_2px_8px_rgba(37,99,235,0.25)]' 
                          : 'text-gray-400 hover:text-white hover:bg-gray-800 font-medium'}`}
                    >
                      <div className={`${isActive ? 'text-white' : 'text-gray-500 group-hover:text-gray-300'}`}>
                        {item.icon}
                      </div>
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          {user?.role === 'superadmin' && (
            <div className="pt-2">
              <div className="px-3 text-[10px] uppercase tracking-widest font-bold text-amber-500 mb-2">PLATFORM SAAS</div>
              <a
                href="/super-admin"
                className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 transition-all"
              >
                <Sparkles size={16} className="text-amber-400" />
                <span>Super Admin Portal</span>
              </a>
            </div>
          )}
        </nav>

        <div className="px-6 py-5 bg-[#0F1219] flex justify-between items-center gap-3 mt-auto border-t border-gray-800">
          <div className="flex items-center space-x-3 min-w-0 flex-1">
            <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-white text-xs font-bold shadow-inner flex-shrink-0">
              {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-white text-xs font-bold truncate">{user?.full_name ?? 'UniEx Admin'}</div>
              <div className="text-gray-500 text-[10px] font-medium truncate">{roleTitle}</div>
            </div>
          </div>
          <button onClick={logout} aria-label="Log out" className="text-gray-500 hover:text-white transition-colors flex-shrink-0">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 w-full">
        <header className="bg-white border-b border-gray-200 px-4 sm:px-8 py-3.5 flex items-center justify-between sticky top-0 z-20 shadow-sm gap-2">
          <div className="flex items-center space-x-3 sm:space-x-4 flex-1 min-w-0">
             <button
               onClick={() => setNavOpen(true)}
               aria-label="Open navigation"
               className="lg:hidden p-2 -ml-2 text-gray-500 hover:text-gray-900 transition-colors flex-shrink-0"
             >
               <Menu size={20} />
             </button>
             
             <form className="relative max-w-md w-full hidden sm:block sm:ml-4">
               <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
               <input
                 type="text"
                 placeholder="Search globally..."
                 className="w-full pl-10 pr-4 py-2 bg-[#F4F6F8] border border-transparent rounded-xl text-sm font-medium focus:bg-white focus:border-blue-500 outline-none transition-all"
               />
             </form>
          </div>

          <div className="flex items-center space-x-4">
             <button className="text-gray-500 hover:text-gray-900 transition-colors">
               <Bell size={20} />
             </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
