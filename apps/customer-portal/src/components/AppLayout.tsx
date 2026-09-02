'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Home, Package, PlusCircle, Search, Wallet, 
  MapPin, LifeBuoy, User, LogOut, Menu, X, Bell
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

  const navItems = [
    { label: 'Home', icon: Home, href: '/' },
    { label: 'Shipments', icon: Package, href: '/shipments' },
    { label: 'Book Shipment', icon: PlusCircle, href: '/shipments/create' },
    { label: 'Track', icon: Search, href: '/track' },
    { label: 'Wallet', icon: Wallet, href: '/wallet' },
    { label: 'Addresses', icon: MapPin, href: '/addresses' },
    { label: 'Support', icon: LifeBuoy, href: '/support' },
    { label: 'Profile', icon: User, href: '/profile' },
  ];

  const primaryColor = config?.branding.colors.primary || '#0ea5e9';

  return (
    <div className="min-h-screen bg-muted/30 flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-card border-b border-border p-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-2">
          {config?.branding.logo_url ? (
            <img src={config.branding.logo_url} alt="Logo" className="h-8 object-contain" />
          ) : (
            <div className="font-bold text-xl text-foreground">{config?.branding.name || 'Logistics'}</div>
          )}
        </div>
        <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-muted-foreground hover:text-foreground">
          {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside className={`${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 fixed md:sticky top-0 left-0 z-40 w-64 h-[100dvh] bg-card border-r border-border flex flex-col transition-transform duration-300`}>
        {/* Logo Area */}
        <div className="hidden md:flex items-center gap-3 px-6 h-20 shrink-0">
          {config?.branding.logo_url ? (
            <img src={config.branding.logo_url} alt="Logo" className="h-8 max-w-full object-contain" />
          ) : (
            <span className="font-bold text-xl text-foreground truncate">{config?.branding.name || 'Logistics'}</span>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-1 mt-4">
          {navItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
            
            // Special styling for Book Shipment button
            if (item.label === 'Book Shipment') {
              return (
                <div key={item.href} className="py-4">
                  <Link
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-white font-bold transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <item.icon size={20} />
                    {item.label}
                  </Link>
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                  isActive 
                    ? 'bg-accent/10 text-accent font-semibold' 
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
                style={isActive ? { color: primaryColor, backgroundColor: `${primaryColor}15` } : {}}
              >
                <item.icon size={20} className={isActive ? 'opacity-100' : 'opacity-70'} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* User / Logout */}
        <div className="p-4 shrink-0">
          <div className="flex items-center gap-3 px-4 py-3 mb-2 rounded-xl bg-muted/50 border border-border">
            <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold text-sm uppercase" style={{ color: primaryColor, backgroundColor: `${primaryColor}30` }}>
              {user?.email?.[0] || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-foreground truncate">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={() => logout()}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
          >
            <LogOut size={18} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col h-[100dvh] overflow-y-auto">
        {/* Top Header - Desktop only */}
        <header className="hidden md:flex h-20 items-center justify-end px-8 shrink-0">
          <div className="flex items-center gap-4">
             <button className="w-10 h-10 rounded-full bg-card border border-border shadow-sm flex items-center justify-center text-foreground hover:bg-muted transition-colors relative">
               <Bell size={20} />
               <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full border-2 border-card" style={{ backgroundColor: primaryColor }}></span>
             </button>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-6 md:p-8 flex-1">
          <div className="max-w-6xl mx-auto w-full space-y-8">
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
