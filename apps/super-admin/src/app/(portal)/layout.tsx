'use client';
import { BRAND } from '@/lib/brand';
import { readImpersonation, isImpersonationStale, clearImpersonation } from '@/lib/impersonation';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldAlert, ShieldCheck, Building2, CreditCard, Sliders,
  Radio, Database, History, Activity, LogOut, Zap,
  XCircle, LayoutDashboard, Receipt, Globe, Lock,
  Monitor, BellRing, Wrench, KeyRound, Menu, X, ChevronLeft,
  ChevronRight as ChevronRightIcon, Loader2, Terminal, BarChart2, UserCog, Megaphone,
} from 'lucide-react';
import { ToastProvider } from '@/components/ui';
import { superadminApi } from '@/lib/api';
import { ThemeSwitcher } from '@/components/glass/ThemeSwitcher';
import { GlassTopBar } from '@/components/glass/GlassTopBar';
import { PageTransition } from '@/components/glass/PageTransition';
import { RailMarker, RailTip, type RailTipState } from '@/components/glass/RailMarker';
import { useDataTheme, type ThemeName } from '@/components/glass/useTheme';

type NavItem = { href: string; label: string; icon: React.ElementType; badge?: string };
type NavGroup = { label: string; items: NavItem[] };

const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/system-health', label: 'System Health', icon: Activity },
    ],
  },
  {
    label: 'Tenants',
    items: [
      { href: '/tenants', label: 'All Tenants', icon: Building2 },
      { href: '/kyc', label: 'KYC Review', icon: ShieldCheck },
    ],
  },
  {
    label: 'Commercial',
    items: [
      { href: '/plans', label: 'Plans', icon: CreditCard },
      { href: '/billing', label: 'Billing', icon: Receipt },
      { href: '/usage', label: 'Usage', icon: BarChart2 },
      { href: '/leads', label: 'Marketing Leads', icon: Megaphone },
    ],
  },
  {
    label: 'Platform',
    items: [
      { href: '/features', label: 'Features', icon: Sliders },
      { href: '/integrations', label: 'Integrations', icon: Radio },
      { href: '/master-data', label: 'Master Data', icon: Database },
      { href: '/domains', label: 'Domains', icon: Globe },
    ],
  },
  {
    label: 'Security',
    items: [
      { href: '/audit-logs', label: 'Audit Logs', icon: History },
      { href: '/access-control', label: 'Access Control', icon: Lock },
      { href: '/rbac', label: 'Roles & Permissions', icon: UserCog },
      { href: '/sessions', label: 'Sessions', icon: Monitor },
      { href: '/impersonation', label: 'Impersonation', icon: KeyRound },
    ],
  },
  {
    label: 'Operations',
    items: [
      { href: '/alerts', label: 'Alerts', icon: BellRing, badge: 'live' },
      { href: '/logs', label: 'Live Logs', icon: Terminal, badge: 'live' },
      { href: '/maintenance', label: 'Maintenance', icon: Wrench },
    ],
  },
];

function SidebarNavItem({ item, active, collapsed, glass = false, markerGroup = 'd', onTip }: {
  item: NavItem; active: boolean; collapsed: boolean;
  glass?: boolean; markerGroup?: string; onTip?: (t: RailTipState) => void;
}) {
  const showTip = (el: HTMLElement) => {
    if (!glass || !collapsed || !onTip) return;
    const r = el.getBoundingClientRect();
    onTip({ label: item.label, top: r.top + r.height / 2, left: r.right + 16 });
  };
  return (
    <Link
      href={item.href}
      title={collapsed && !glass ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={glass ? 'glass-nav-item' : undefined}
      onFocus={e => showTip(e.currentTarget)}
      onBlur={() => onTip?.(null)}
      style={{
        display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 8,
        padding: collapsed ? (glass ? '12px 8px' : '8px') : (glass ? '10px 12px' : '7px 10px'),
        borderRadius: glass ? 16 : 6, fontSize: 13, fontWeight: 500,
        ...(glass && active ? { border: '1px solid rgba(255,255,255,0.16)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 6px 20px rgba(2,4,20,0.35)' } : glass ? { border: '1px solid transparent' } : null),
        textDecoration: 'none', transition: 'background 120ms ease, color 120ms ease',
        justifyContent: collapsed ? 'center' : 'flex-start',
        color: active ? 'var(--nav-text-active)' : 'var(--nav-text)',
        background: active ? 'var(--nav-item-active)' : 'transparent',
        position: 'relative',
      }}
      onMouseEnter={e => {
        showTip(e.currentTarget);
        if (!active) {
          (e.currentTarget as HTMLElement).style.background = 'var(--nav-item-hover)';
          (e.currentTarget as HTMLElement).style.color = 'var(--nav-text-hover)';
        }
      }}
      onMouseLeave={e => {
        onTip?.(null);
        if (!active) {
          (e.currentTarget as HTMLElement).style.background = 'transparent';
          (e.currentTarget as HTMLElement).style.color = 'var(--nav-text)';
        }
      }}
    >
      {glass && active && <RailMarker group={markerGroup} />}
      {active && !collapsed && !glass && (
        <span
          style={{
            position: 'absolute', left: 0, top: '20%', bottom: '20%',
            width: 2, background: 'var(--nav-active-accent)', borderRadius: '0 2px 2px 0',
          }}
        />
      )}
      <item.icon size={glass ? 19 : 15} style={{ flexShrink: 0 }} />
      {!collapsed && (
        <>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {item.label}
          </span>
          {item.badge && (
            <span style={{
              fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em',
              background: 'rgba(52,211,153,0.15)', color: '#34D399',
              padding: '2px 8px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 4,
            }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34D399', display: 'inline-block' }} />
              {item.badge}
            </span>
          )}
        </>
      )}
      {collapsed && item.badge && (
        <span style={{
          position: 'absolute', top: 4, right: 4, width: 7, height: 7,
          borderRadius: '50%', background: '#34D399',
        }} />
      )}
    </Link>
  );
}

function Sidebar({
  collapsed,
  onCollapse,
  pathname,
  user,
  logout,
  onClose,
  mobile = false,
  theme = 'dark',
  onTheme,
}: {
  collapsed: boolean;
  onCollapse?: () => void;
  pathname: string;
  user: { full_name?: string | null; email?: string | null; role?: string | null } | null;
  logout: () => void;
  onClose?: () => void;
  mobile?: boolean;
  theme?: ThemeName;
  onTheme?: (t: ThemeName) => void;
}) {
  const glass = theme === 'glass';
  const [tip, setTip] = useState<RailTipState>(null);
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');
  const initials = ((user?.full_name || user?.email || 'S').charAt(0)).toUpperCase();
  const w = mobile ? 240 : collapsed ? (glass ? 76 : 60) : 230;

  return (
    <aside className="app-sidebar" style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      width: w, background: 'var(--nav-bg)',
      borderRight: '1px solid var(--nav-border)',
      transition: 'width 200ms ease',
    }}>
      {/* Brand */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: collapsed && !mobile ? '14px 0' : '14px 16px',
        justifyContent: collapsed && !mobile ? 'center' : 'flex-start',
        borderBottom: '1px solid var(--nav-border)',
      }}>
        <div style={{
          width: glass ? 40 : 30, height: glass ? 40 : 30, borderRadius: glass ? 14 : 8,
          background: 'var(--accent-light)', border: '1px solid var(--accent-border)', display: 'flex',
          alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <Zap size={glass ? 18 : 14} style={{ color: 'var(--accent)' }} />
        </div>
        {(!collapsed || mobile) && (
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)', lineHeight: 1.2 }}>
              {BRAND.name}
            </div>
            <div style={{ fontSize: 12, color: 'var(--nav-text)', marginTop: 2, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
              {BRAND.console}
            </div>
          </div>
        )}
        {mobile && onClose && (
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--nav-text)', padding: 4 }}>
            <X size={16} />
          </button>
        )}
        {!mobile && !collapsed && onCollapse && (
          <button onClick={onCollapse} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--nav-text)', padding: 4, marginLeft: 'auto' }}>
            <ChevronLeft size={14} />
          </button>
        )}
      </div>

      {/* Expand when collapsed */}
      {collapsed && !mobile && (
        <div style={{ padding: '8px 0', borderBottom: '1px solid var(--nav-border)', display: 'flex', justifyContent: 'center' }}>
          <button onClick={onCollapse} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--nav-text)', padding: 6 }}>
            <ChevronRightIcon size={14} />
          </button>
        </div>
      )}

      {/* Nav */}
      <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 8px 0' }} onScroll={() => setTip(null)}>
        {NAV.map(group => (
          <div key={group.label} style={{ marginBottom: 16 }}>
            {(!collapsed || mobile) && (
              <div style={{
                fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em',
                color: 'var(--nav-text)', padding: '0 10px', marginBottom: 6, opacity: 0.85,
              }}>
                {group.label}
              </div>
            )}
            {collapsed && !mobile && (
              <div style={{ height: 1, background: 'var(--nav-border)', margin: '0 8px 8px' }} />
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {group.items.map(item => (
                <SidebarNavItem
                  key={item.href}
                  item={item}
                  active={isActive(item.href)}
                  collapsed={collapsed && !mobile}
                  glass={glass}
                  markerGroup={mobile ? 'm' : 'd'}
                  onTip={setTip}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* User */}
      <div style={{ borderTop: '1px solid var(--nav-border)', padding: 10 }}>
        {collapsed && !mobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
            {onTheme && <ThemeSwitcher theme={theme} onSelect={onTheme} placement="side" size={glass ? 40 : 32} />}
            <button
              onClick={logout}
              title="Logout"
              aria-label="Logout"
              style={{
                width: 40, height: 40, borderRadius: glass ? 14 : 8,
                background: 'var(--surface-subtle)', border: '1px solid var(--border)', cursor: 'pointer',
                color: 'var(--text-1)', fontSize: 13, fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              {glass ? <LogOut size={17} /> : initials}
            </button>
          </div>
        ) : (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 10px', background: 'var(--surface-subtle)',
            borderRadius: 8, border: '1px solid var(--border)',
          }}>
            <div style={{
              width: 32, height: 32, borderRadius: 8, background: 'var(--border-strong)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 13, fontWeight: 700, color: 'var(--text-1)', flexShrink: 0,
            }}>
              {initials}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.full_name || 'Super Admin'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--nav-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.email}
              </div>
            </div>
            {onTheme && <ThemeSwitcher theme={theme} onSelect={onTheme} placement="side" boxed={false} />}
            <button
              onClick={logout}
              title="Logout"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--nav-text)', padding: 4, flexShrink: 0 }}
            >
              <LogOut size={13} />
            </button>
          </div>
        )}
      </div>
      <RailTip tip={tip} />
    </aside>
  );
}


export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsedPref, setCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sa_sidebar_collapsed') === 'true';
    }
    return false;
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [impersonatingTenant, setImpersonatingTenant] = useState<string | null>(null);

  // The theme lives in <html data-theme> (set before first paint by the root layout script,
  // and here as a fallback); this just mirrors it so the shell can adapt.
  const dataTheme = useDataTheme();
  const theme: ThemeName = dataTheme === 'glass' ? 'glass' : dataTheme === 'light' ? 'light' : 'dark';
  const glass = theme === 'glass';
  // Glass defaults to the icon-only rail; users can still expand it (remembered separately).
  const [glassExpanded, setGlassExpanded] = useState(false);
  const collapsed = glass ? !glassExpanded : collapsedPref;
  useEffect(() => {
    try {
      const saved = localStorage.getItem('sa_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'glass') {
        document.documentElement.setAttribute('data-theme', saved);
      }
      setGlassExpanded(localStorage.getItem('sa_glass_rail_expanded') === 'true');
    } catch {}
  }, []);

  const selectTheme = useCallback((next: ThemeName) => {
    try {
      localStorage.setItem('sa_theme', next);
    } catch {}
    document.documentElement.setAttribute('data-theme', next);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (user && user.role !== 'superadmin') { return; }
    // Coming back from the tenant app after "Exit impersonation" (it leaves a marker in the
    // URL hash), or holding flags older than the 30-minute impersonation session: the
    // impersonation is over, so end it here too instead of showing a stale banner.
    const exitedFromTenant = new URLSearchParams(window.location.hash.slice(1)).get('imp_exit') === '1';
    const info = readImpersonation();
    if (exitedFromTenant || (info && isImpersonationStale(info))) {
      if (exitedFromTenant && info?.tenantId) {
        superadminApi.logImpersonationEnd(info.tenantId, info.auditRef).catch(() => { /* audit gap shows on the impersonation log */ });
      }
      clearImpersonation();
      setImpersonatingTenant(null);
      if (exitedFromTenant) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      return;
    }
    if (info) setImpersonatingTenant(info.tenant);
  }, [loading, isLoggedIn, user, router]);

  const handleAccessDeniedLogout = useCallback(() => {
    logout();
    router.replace('/login');
  }, [logout, router]);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  const toggleCollapsed = useCallback(() => {
    if (glass) {
      setGlassExpanded(prev => {
        const next = !prev;
        try { localStorage.setItem('sa_glass_rail_expanded', String(next)); } catch {}
        return next;
      });
      return;
    }
    setCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sa_sidebar_collapsed', String(next));
      return next;
    });
  }, [glass]);

  const handleExitImpersonation = useCallback(async () => {
    const info = readImpersonation();
    try {
      await superadminApi.logImpersonationEnd(info?.tenantId ?? 0, info?.auditRef ?? '');
    } catch {
      // Exiting must always succeed; the audit gap is surfaced by the impersonation log page.
    }
    // Only remove the impersonation keys — never remove the super-admin's own JWT
    clearImpersonation();
    setImpersonatingTenant(null);
    window.location.href = '/';
  }, []);

  if (!loading && isLoggedIn && user && user.role !== 'superadmin') {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center', maxWidth: 360, padding: '0 24px' }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12, background: 'var(--error-bg)',
            border: '1px solid var(--error-border)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <ShieldAlert size={22} style={{ color: 'var(--error-text)' }} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>Access Denied</div>
          <div style={{ fontSize: 13, color: 'var(--text-3)' }}>
            You don&apos;t have permission to access the Super Admin panel.
          </div>
          <button onClick={handleAccessDeniedLogout} className="btn btn-primary" style={{ marginTop: 4 }}>
            <LogOut size={13} />Log Out
          </button>
        </div>
      </div>
    );
  }

  if (loading || !isLoggedIn || !user) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-3)' }} />
        <span style={{ fontSize: 14, color: 'var(--text-3)' }}>Verifying access…</span>
      </div>
    );
  }

  return (
    <ToastProvider>
      <div className="portal-root" style={{ height: '100vh', overflow: 'hidden', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
        {/* Impersonation Banner */}
        {impersonatingTenant && (
          <div style={{
            background: 'var(--warning-bg)', borderBottom: '1px solid var(--warning-border)',
            padding: '10px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 12, flexShrink: 0, zIndex: 50,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--warning-text)', minWidth: 0 }}>
              <ShieldAlert size={16} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                IMPERSONATION ACTIVE — <strong>{impersonatingTenant}</strong> — All actions are audited
              </span>
            </div>
            <button onClick={handleExitImpersonation} className="btn btn-sm btn-secondary" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
              <XCircle size={13} />Exit
            </button>
          </div>

        )}

        {/* Mobile header */}
        <header style={{
          display: 'none',
          background: 'var(--surface)', borderBottom: '1px solid var(--border)',
          padding: '10px 16px', alignItems: 'center', gap: 10, flexShrink: 0, zIndex: 40,
        }}
          className="mobile-header"
        >
          <button
            onClick={() => setMobileOpen(true)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-3)', padding: 4 }}
          >
            <Menu size={20} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Zap size={16} style={{ color: 'var(--text-1)' }} />
            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>
              {BRAND.name}
            </span>
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <ThemeSwitcher theme={theme} onSelect={selectTheme} placement="below" boxed={false} />
          </div>
        </header>

        <div className="portal-shell" style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
          {/* Desktop sidebar */}
          <div style={{ flexShrink: 0 }} className="desktop-sidebar">
            <Sidebar
              collapsed={collapsed}
              onCollapse={toggleCollapsed}
              pathname={pathname}
              user={user}
              logout={logout}
              theme={theme}
              onTheme={selectTheme}
            />
          </div>

          {/* Mobile sidebar overlay */}
          {mobileOpen && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.5)' }}
                onClick={() => setMobileOpen(false)}
              />
              <div style={{ position: 'fixed', inset: '0 auto 0 0', zIndex: 50, boxShadow: '4px 0 24px rgba(0,0,0,0.3)' }}>
                <Sidebar
                  collapsed={false}
                  pathname={pathname}
                  user={user}
                  logout={logout}
                  onClose={() => setMobileOpen(false)}
                  mobile
                  theme={theme}
                  onTheme={selectTheme}
                />
              </div>
            </>
          )}

          {/* Main content */}
          <div className="portal-col" style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
            {glass && <GlassTopBar name={user.full_name} email={user.email} />}
            <main className="portal-main" style={{ flex: 1, overflowY: 'auto', minWidth: 0, minHeight: 0 }}>
              <div className="portal-content" style={{ maxWidth: 1400, margin: '0 auto' }}>
                <PageTransition>{children}</PageTransition>
              </div>
            </main>
          </div>
        </div>

        <style>{`
          .portal-content { padding: 28px 32px; }
          @media (max-width: 1366px) {
            .portal-content { padding: 22px 24px; }
          }
          @media (max-width: 1023px) {
            .desktop-sidebar { display: none !important; }
            .mobile-header { display: flex !important; }
            .portal-content { padding: 18px 18px; }
          }
          @media (max-width: 640px) {
            .portal-content { padding: 14px 12px; }
          }
        `}</style>
      </div>
    </ToastProvider>
  );
}
