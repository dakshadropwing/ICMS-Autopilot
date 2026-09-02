'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard, Package, Truck, Navigation, AlertTriangle,
  Users, UserCircle, DollarSign, Wallet, CreditCard,
  Building, Tag, ShieldCheck, FileText, LifeBuoy,
  Settings, Layout, LogOut, Menu, X, Bell
} from 'lucide-react';
import { useState } from 'react';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, isLoggedIn, loading } = useAuth();
  const { config, loading: tenantLoading } = useTenant();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (loading || tenantLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (pathname === '/login' || !isLoggedIn) {
    return <>{children}</>;
  }

  const navGroups = [
    {
      label: 'Main',
      items: [
        { label: 'Overview', icon: LayoutDashboard, href: '/' },
      ]
    },
    {
      label: 'Operations',
      items: [
        { label: 'Shipments', icon: Package, href: '/shipments' },
        { label: 'Pickup', icon: Truck, href: '/pickup' },
        { label: 'Delivery', icon: Navigation, href: '/delivery' },
        { label: 'Exceptions', icon: AlertTriangle, href: '/exceptions' },
      ]
    },
    {
      label: 'Customers',
      items: [
        { label: 'Customers', icon: Users, href: '/customers' },
        { label: 'CRM', icon: UserCircle, href: '/crm' },
      ]
    },
    {
      label: 'Finance',
      items: [
        { label: 'Finance', icon: DollarSign, href: '/finance' },
        { label: 'COD', icon: CreditCard, href: '/cod' },
        { label: 'Wallet', icon: Wallet, href: '/wallet' },
      ]
    },
    {
      label: 'Network',
      items: [
        { label: 'Carriers', icon: Building, href: '/carriers' },
        { label: 'Pricing', icon: Tag, href: '/pricing' },
      ]
    },
    {
      label: 'Compliance',
      items: [
        { label: 'KYC', icon: ShieldCheck, href: '/kyc' },
        { label: 'Documents', icon: FileText, href: '/documents' },
      ]
    },
    {
      label: 'Communication',
      items: [
        { label: 'Support', icon: LifeBuoy, href: '/support' },
      ]
    },
    {
      label: 'Configuration',
      items: [
        { label: 'Settings', icon: Settings, href: '/settings' },
        { label: 'CMS', icon: Layout, href: '/cms' },
      ]
    }
  ];

  const primaryColor = config?.branding.colors.primary || '#0ea5e9';

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-card border-b border-border p-4 flex items-center justify-between sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-2">
          {config?.branding.logo_url ? (
            <img src={config.branding.logo_url} alt="Logo" className="h-8 object-contain" />
          ) : (
            <div className="font-bold text-xl text-foreground">{config?.branding.name || 'Admin'}</div>
          )}
        </div>
        <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-muted-foreground hover:text-foreground">
          {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside className={`${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 fixed md:sticky top-0 left-0 z-40 w-64 h-[100dvh] bg-card border-r border-border flex flex-col transition-transform duration-300 shadow-xl md:shadow-none`}>
        {/* Logo Area */}
        <div className="hidden md:flex items-center gap-3 px-6 h-16 border-b border-border shrink-0">
          {config?.branding.logo_url ? (
            <img src={config.branding.logo_url} alt="Logo" className="h-8 max-w-full object-contain" />
          ) : (
            <span className="font-bold text-xl text-foreground truncate">{config?.branding.name || 'Admin'}</span>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-6">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="text-[10px] font-bold text-muted-foreground mb-2 px-3 uppercase tracking-wider">{group.label}</div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive = pathname === item.href || (pathname.startsWith(item.href) && item.href !== '/');
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-all ${
                        isActive 
                          ? 'bg-accent/10 text-accent font-semibold' 
                          : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                      }`}
                      style={isActive ? { color: primaryColor, backgroundColor: `${primaryColor}15` } : {}}
                    >
                      <item.icon size={18} className={isActive ? 'opacity-100' : 'opacity-70'} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* User / Logout */}
        <div className="p-4 border-t border-border shrink-0 bg-muted/20">
          <div className="flex items-center gap-3 px-3 py-2 mb-2 rounded-lg bg-background border border-border shadow-sm">
            <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold text-xs uppercase" style={{ color: primaryColor, backgroundColor: `${primaryColor}30` }}>
              {user?.email?.[0] || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">{user?.email}</p>
              <p className="text-xs text-muted-foreground truncate capitalize">{user?.role || 'Admin'}</p>
            </div>
          </div>
          <button
            onClick={() => logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col h-[100dvh] overflow-y-auto bg-background">
        {/* Top Header - Desktop only */}
        <header className="hidden md:flex h-16 items-center justify-between px-8 bg-card/50 backdrop-blur border-b border-border sticky top-0 z-30">
          <div className="flex items-center gap-4">
             {/* Can add search or breadcrumbs here */}
             <div className="text-sm font-medium text-muted-foreground capitalize">
               {pathname.split('/')[1] || 'Dashboard'}
             </div>
          </div>
          <div className="flex items-center gap-4">
             <button className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors relative">
               <Bell size={18} />
               <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-destructive border-2 border-card"></span>
             </button>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-6 flex-1">
          <div className="max-w-7xl mx-auto w-full space-y-6">
            {children}
          </div>
        </div>
      </main>
      
      {/* Overlay for mobile sidebar */}
      {sidebarOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-foreground/20 z-30 backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}
