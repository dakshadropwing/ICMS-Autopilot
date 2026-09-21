'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';
import { canSeeNavItem } from '@/lib/navAccess';
import CommandPalette from './components/CommandPalette';
import {
  LayoutDashboard, Package, PlusSquare, UserCog, Navigation2,
  Radar, FileSpreadsheet, Percent, Receipt, CreditCard, BarChart3,
  MapPin, Users, UserCheck, ShieldCheck, Tag, FileText, Image as ImageIcon,
  MessageCircle, Settings, Target, GitBranch, Bell, CheckSquare, Quote,
  Globe, Sliders, Map, LayoutList, LifeBuoy, Newspaper, Landmark, Truck, Building2,
} from 'lucide-react';

// ── Notification types ────────────────────────────────────────────────────
interface Notification {
  id: number;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

// ── Search result type ────────────────────────────────────────────────────
interface SearchResult {
  type: string;
  id: number;
  title: string;
  subtitle: string;
  url: string;
}

// Every staff role — including field roles (pickup_executive, driver) and
// hub_manager — shares this one admin shell. Per-item RBAC gating below
// (canSeeNavItem / NAV_CATEGORIES roles) scopes the sidebar down to just
// what each role can act on, rather than giving each role its own layout.
const ADMIN_PANEL_ROLES = ['admin', 'superadmin', 'operations', 'finance', 'crm', 'hub_manager', 'pickup_executive', 'driver'];

// Per-item RBAC gating for the sidebar. `roles` lists which non-admin roles
// may see the item — admin/superadmin always see everything regardless of
// this list (checked in canSeeNavItem below). Mirrors the grants each role
// actually holds server-side in backend/app/core/rbac.py's
// DEFAULT_ROLE_PERMISSIONS, so the sidebar doesn't offer a link that just
// 403s. Omitting `roles` (or leaving it empty) means admin/superadmin only.
const NAV_CATEGORIES = [
  {
    name: 'CRM & Sales',
    feature: 'crm' as const,
    items: [
      { href: '/crm',           label: 'Dashboard',         icon: LayoutDashboard, roles: ['crm'] },
      { href: '/crm/leads',     label: 'Leads & Prospects', icon: Target,          roles: ['crm'] },
      { href: '/crm/pipeline',  label: 'Pipeline',          icon: GitBranch,       roles: ['crm'] },
      { href: '/crm/followups', label: 'Follow-ups',        icon: Bell,            roles: ['crm'] },
      { href: '/crm/tasks',     label: 'Sales Tasks',       icon: CheckSquare,     roles: ['crm'] },
      { href: '/crm/quotes',    label: 'Quotations',        icon: Quote,           roles: ['crm'] },
    ],
  },
  {
    name: 'Operations',
    items: [
      { href: '/',               label: 'Overview',            icon: LayoutDashboard, roles: ['operations', 'finance', 'crm'] },
      { href: '/shipments',      label: 'Shipments',           icon: Package,         roles: ['operations', 'finance'] },
      { href: '/booking',        label: 'New Booking',         icon: PlusSquare,      roles: ['operations'] },
      { href: '/pickup-executives', label: 'Pickup Executives', icon: UserCog,       roles: ['operations'] },
      { href: '/pickup-ops',     label: 'Pickup Console',      icon: Navigation2,     roles: ['operations'] },
      { href: '/tracking',       label: 'Tracking',            icon: Radar,           roles: ['operations'] },
      { href: '/manifest',       label: 'Manifest',            icon: FileSpreadsheet, roles: ['operations', 'pickup_executive', 'driver', 'finance', 'hub_manager'] },
      { href: '/reports/day-end',label: 'Day-End Report',      icon: FileSpreadsheet, roles: ['operations'] },
      { href: '/delivery',       label: 'Field Operations',    icon: Truck,           roles: ['operations', 'pickup_executive', 'driver'] },
    ],
  },
  {
    name: 'Hub Management',
    items: [
      { href: '/hubs', label: 'Hubs', icon: Building2, roles: ['operations', 'hub_manager'] },
    ],
  },
  {
    name: 'Finance',
    feature: 'invoices' as const,
    items: [
      { href: '/finance',                   label: 'Overview',                icon: LayoutDashboard, roles: ['finance'] },
      { href: '/invoices',                  label: 'Invoices',                icon: Receipt,         roles: ['finance'] },
      { href: '/payments',                  label: 'Payments',                icon: CreditCard,      roles: ['finance'] },
      { href: '/vendor-bills',              label: 'Vendor Bills',            icon: Landmark,        roles: ['finance'] },
      { href: '/reports',                   label: 'Financial Reports',       icon: BarChart3,       roles: ['finance'] },
    ],
  },
  {
    name: 'Analytics',
    feature: 'reports' as const,
    items: [
      { href: '/analytics', label: 'Analytics Dashboard', icon: BarChart3, roles: ['operations', 'finance', 'crm'] },
    ],
  },
  {
    name: 'Pricing',
    items: [
      { href: '/pricing', label: 'Pricing Console', icon: Percent, roles: ['finance'] },
    ],
  },
  {
    name: 'Master Data',
    items: [
      { href: '/master/senders',   label: 'Sender Addresses',   icon: MapPin, roles: ['operations'] },
      { href: '/master/receivers', label: 'Receiver Addresses', icon: MapPin, roles: ['operations'] },
    ],
  },
  {
    name: 'People',
    items: [
      { href: '/customers', label: 'Customers', icon: Users,       roles: ['operations', 'crm'] },
      { href: '/staff',     label: 'Staff',      icon: UserCheck,  roles: [] },
      { href: '/kyc',       label: 'KYC Queue',  icon: ShieldCheck, roles: ['operations'] },
    ],
  },
  {
    name: 'Content & System',
    items: [
      { href: '/blog',     label: 'Blog',              icon: Newspaper,     roles: [] },
      { href: '/coupons',  label: 'Coupons',          icon: Tag,           roles: [] },
      { href: '/support',  label: 'Support Helpdesk', icon: LifeBuoy,      roles: ['operations', 'crm'] },
      { href: '/live-support', label: 'Live Support', icon: MessageCircle, roles: ['operations', 'crm'] },
      { href: '/settings', label: 'Settings',         icon: Settings,      roles: [] },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout, applyToken } = useAuth();
  const { config } = useTenantConfig();
  const { hasFeature } = useFeatureFlags();
  const router = useRouter();
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [impersonatingTenant, setImpersonatingTenant] = useState<string | null>(null);

  // Notifications
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  // Global search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [impersonationPending, setImpersonationPending] = useState(() => {
    if (typeof window !== 'undefined') {
      return !!new URLSearchParams(window.location.search).get('imp');
    }
    return false;
  });

  useEffect(() => {
    if (!impersonationPending) return;
    const searchParams = new URLSearchParams(window.location.search);
    const code = searchParams.get('imp');
    if (!code) { setImpersonationPending(false); return; }

    const clean = new URL(window.location.href);
    clean.searchParams.delete('imp');
    window.history.replaceState({}, '', clean.toString());

    fetch(`${getApiBaseUrl()}/api/auth/impersonation/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
      .then(r => r.ok ? r.json() : Promise.reject(r))
      .then(result => {
        const tenantInfo = JSON.stringify({ id: result.tenant_id, name: result.tenant_name, audit_ref: result.audit_ref });
        localStorage.setItem('icms_impersonating_tenant', tenantInfo);
        setImpersonatingTenant(result.tenant_name);
        return applyToken(result.access_token);
      })
      .catch(() => router.replace(process.env.NEXT_PUBLIC_SUPERADMIN_URL || '/super-admin'))
      .finally(() => setImpersonationPending(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [impersonationPending]);

  useEffect(() => {
    const stored = localStorage.getItem('icms_impersonating_tenant');
    if (stored) {
      try { setImpersonatingTenant(JSON.parse(stored).name ?? stored); } catch { setImpersonatingTenant(stored); }
    }
  }, []);

  // ── Fetch notifications ────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    const token = localStorage.getItem('icms_token');
    if (!token) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/notifications?limit=20`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unread_count || 0);
      }
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    if (!isLoggedIn || loading) return;
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60_000); // poll every 60s
    return () => clearInterval(interval);
  }, [isLoggedIn, loading, fetchNotifications]);

  // Close popups on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── Global search ──────────────────────────────────────────────────────
  const handleSearch = useCallback((q: string) => {
    setSearchQuery(q);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!q.trim() || q.length < 2) { setSearchResults([]); setSearchOpen(false); return; }
    searchTimer.current = setTimeout(async () => {
      setSearchLoading(true);
      const token = localStorage.getItem('icms_token');
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/search?q=${encodeURIComponent(q)}&limit=10`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results || []);
          setSearchOpen(true);
        }
      } catch { /* silent */ }
      setSearchLoading(false);
    }, 300);
  }, []);

  const markAllRead = async () => {
    const token = localStorage.getItem('icms_token');
    await fetch(`${getApiBaseUrl()}/api/notifications/read-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    setUnreadCount(0);
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  useEffect(() => {
    if (loading) return;
    if (impersonationPending) return;
    if (!isLoggedIn) { router.replace('/login'); return; }
    if (user?.role === 'superadmin') {
      const isImpersonating = typeof window !== 'undefined' && localStorage.getItem('icms_impersonating_tenant');
      if (!isImpersonating) {
        router.replace(process.env.NEXT_PUBLIC_SUPERADMIN_URL || '/super-admin');
        return;
      }
    }
    if (user && !ADMIN_PANEL_ROLES.includes(user.role)) { router.replace('/'); }
  }, [loading, isLoggedIn, user, router, impersonationPending, pathname]);

  const handleExitImpersonation = () => {
    localStorage.removeItem('icms_impersonating_tenant');
    localStorage.removeItem('icms_token');
    setImpersonatingTenant(null);
    window.location.href = process.env.NEXT_PUBLIC_SUPERADMIN_URL || '/super-admin';
  };

  if (loading || impersonationPending || !isLoggedIn) return null;

  const roleTitle = {
    superadmin: 'Super Admin',
    admin: 'Admin',
    operations: 'Operations',
    finance: 'Finance',
    pickup_executive: 'Pickup Executive',
    driver: 'Driver',
    crm: 'CRM',
    hub_manager: 'Hub Manager',
  }[user?.role ?? ''] ?? 'Admin';

  const tenantDisplayName = config?.branding?.white_label_portal_name || config?.company_name || 'Admin Panel';
  const navCategories = NAV_CATEGORIES
    .filter(cat => !('feature' in cat) || hasFeature((cat as any).feature))
    .map(cat => ({ ...cat, items: cat.items.filter(item => canSeeNavItem(item, user?.role)) }))
    .filter(cat => cat.items.length > 0);

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-page)] font-sans text-slate-900 antialiased">
      <CommandPalette />

      {/* Impersonation banner */}
      {impersonatingTenant && (
        <div className="bg-[var(--accent-primary)] text-white px-5 py-2 flex items-center justify-between text-xs font-semibold sticky top-0 z-50 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
            <span>Impersonation mode active — currently acting on behalf of <strong className="text-white underline underline-offset-2">{impersonatingTenant}</strong></span>
          </div>
          <button
            onClick={handleExitImpersonation}
            className="bg-white/15 hover:bg-white/25 border border-white/30 text-white px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer"
          >
            Exit impersonation
          </button>
        </div>
      )}

      {/* Mobile sidebar overlay backdrop */}
      {navOpen && (
        <div
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden transition-opacity"
          aria-hidden
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[var(--bg-sidebar)] text-slate-300 border-r border-[var(--border-sidebar)] flex flex-col transition-transform duration-200 ease-in-out lg:static lg:translate-x-0 h-screen flex-shrink-0 shadow-[var(--shadow-elevated)] lg:shadow-none ${
          navOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="h-16 px-4 border-b border-[var(--border-sidebar)] flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3 group min-w-0">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-indigo-950/40 ring-1 ring-white/10 group-hover:scale-105 transition-transform" style={{ background: 'var(--brand-gradient)' }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="square">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-white font-bold text-sm tracking-tight truncate leading-snug">{tenantDisplayName}</div>
              <div className="text-[10px] font-bold text-indigo-300/90 uppercase tracking-wider leading-none mt-1">{roleTitle}</div>
            </div>
          </Link>
          <button
            onClick={() => setNavOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
            aria-label="Close sidebar"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6 sidebar-scroll">
          {navCategories.map(cat => (
            <div key={cat.name}>
              <div className="px-2.5 text-[10.5px] font-bold tracking-[0.08em] text-slate-500 uppercase mb-2 flex items-center justify-between">
                <span>{cat.name}</span>
              </div>
              <div className="space-y-0.5">
                {cat.items.map(item => {
                  const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                  const ItemIcon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setNavOpen(false)}
                      className={`relative flex items-center gap-3 pl-3.5 pr-2.5 py-2 rounded-lg text-sm font-semibold transition-all duration-150 group ${
                        isActive
                          ? 'bg-white/[0.07] text-white font-bold'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                      }`}
                    >
                      {isActive && (
                        <span
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full"
                          style={{ background: 'var(--brand-gradient)' }}
                        />
                      )}
                      {ItemIcon && (
                        <ItemIcon
                          size={17}
                          className={`flex-shrink-0 transition-colors ${
                            isActive ? 'text-indigo-300' : 'text-slate-500 group-hover:text-slate-200'
                          }`}
                        />
                      )}
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          {user?.role === 'superadmin' && (
            <div className="pt-4 border-t border-[var(--border-sidebar)]">
              <div className="px-2.5 text-[10.5px] font-bold tracking-[0.08em] text-slate-500 uppercase mb-2">
                Platform
              </div>
              <a
                href={process.env.NEXT_PUBLIC_SUPERADMIN_URL || '/super-admin'}
                className="flex items-center gap-2.5 px-3.5 py-2 text-sm font-bold text-indigo-200 rounded-lg border border-indigo-400/20 hover:border-indigo-400/40 hover:bg-white/[0.04] transition-all"
                style={{ background: 'linear-gradient(135deg, rgba(67,56,202,0.18), rgba(99,102,241,0.10))' }}
              >
                <ShieldCheck size={16} className="text-indigo-300" />
                <span>Super Admin Portal</span>
              </a>
            </div>
          )}
        </nav>

        {/* User profile footer */}
        <div className="p-3 border-t border-[var(--border-sidebar)] bg-black/20">
          <div className="flex items-center gap-2.5 min-w-0 rounded-xl p-1.5 hover:bg-white/[0.04] transition-colors">
            <div className="w-[34px] h-[34px] rounded-full text-white font-bold text-xs flex items-center justify-center flex-shrink-0 shadow-md ring-2 ring-white/10" style={{ background: 'var(--brand-gradient)' }}>
              {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-slate-100 text-sm font-bold truncate leading-tight">
                {user?.full_name ?? user?.email ?? 'Admin'}
              </div>
              <div className="text-slate-500 text-xs font-medium truncate leading-tight mt-0.5">
                {user?.email ?? roleTitle}
              </div>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors flex-shrink-0 cursor-pointer"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* Main content wrapper */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-y-auto custom-scrollbar">

        {/* Sticky topbar */}
        <header className="h-16 sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/70 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          {/* Left section: Mobile menu button & Search */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex-shrink-0"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </button>

            {/* Global Search Bar */}
            <div ref={searchRef} className="relative max-w-sm w-full">
              <div className="relative flex items-center">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="absolute left-3 text-slate-400 pointer-events-none"
                >
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  type="text"
                  placeholder="Search shipments, customers, leads..."
                  value={searchQuery}
                  onChange={e => handleSearch(e.target.value)}
                  onFocus={() => searchQuery.length >= 2 && setSearchOpen(true)}
                  className="w-full pl-9 pr-14 py-2 text-xs rounded-xl bg-slate-100/80 border border-slate-200/70 focus:bg-white focus:border-[var(--brand-primary)]/40 focus:ring-4 focus:ring-[var(--brand-primary)]/10 text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                />
                {searchLoading ? (
                  <span className="absolute right-3 text-slate-400 text-[10px] font-semibold animate-pulse">...</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
                    title="Open command palette (⌘K)"
                    className="absolute right-2 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] font-mono text-slate-500 hover:text-[var(--brand-hover)] hover:border-[var(--brand-muted)] flex items-center gap-0.5 cursor-pointer shadow-2xs transition-colors"
                  >
                    ⌘K
                  </button>
                )}
              </div>

              {/* Search dropdown results */}
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden z-50 max-h-80 overflow-y-auto animate-in">
                  {searchResults.map((r, i) => (
                    <Link
                      key={i}
                      href={r.url}
                      onClick={() => { setSearchOpen(false); setSearchQuery(''); setSearchResults([]); }}
                      className="flex items-start gap-3 p-3 border-b border-slate-100 hover:bg-slate-50 transition-colors text-left"
                    >
                      <span className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-md flex-shrink-0 mt-0.5 ${
                        r.type === 'customer'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                          : 'bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)]'
                      }`}>
                        {r.type}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 truncate">{r.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">{r.subtitle}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {searchOpen && searchResults.length === 0 && !searchLoading && searchQuery.length >= 2 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-xl p-4 text-xs text-slate-500 text-center z-50">
                  No results found for &ldquo;{searchQuery}&rdquo;
                </div>
              )}
            </div>
          </div>

          {/* Right section: Notifications & User Role badge */}
          <div className="flex items-center gap-3 flex-shrink-0">
            {/* Notification Bell */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => { setNotifOpen(v => !v); if (!notifOpen) fetchNotifications(); }}
                className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors relative flex items-center justify-center cursor-pointer"
                aria-label="Notifications"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-600 text-white font-bold text-[9px] flex items-center justify-center ring-2 ring-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* Notification Popover Panel */}
              {notifOpen && (
                <div className="absolute top-full right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden z-50 max-h-96 flex flex-col animate-in">
                  <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      Notifications {unreadCount > 0 && <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">{unreadCount}</span>}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllRead}
                        className="text-xs font-bold text-[var(--brand-hover)] hover:opacity-80 transition-opacity cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        No notifications to show
                      </div>
                    ) : notifications.map(n => (
                      <div
                        key={n.id}
                        className={`p-3.5 transition-colors ${n.is_read ? 'bg-white' : 'bg-[var(--brand-light)]/50'}`}
                      >
                        <div className="flex items-start gap-2.5">
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-[var(--brand-primary)] flex-shrink-0 mt-1.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className={`text-xs ${n.is_read ? 'font-medium text-slate-800' : 'font-bold text-slate-900'}`}>
                              {n.title}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5 leading-normal">
                              {n.message}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {new Date(n.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            {/* Role Badge */}
            <div className="pl-1 pr-3 py-1 rounded-full bg-[var(--brand-light)] border border-[var(--brand-muted)] text-[var(--brand-hover)] font-bold text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold" style={{ background: 'var(--brand-gradient)' }}>
                {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
              </span>
              <span>{roleTitle}</span>
            </div>
          </div>
        </header>

        {/* Middle Main Content */}
        <main className="flex-1 max-w-[1536px] w-full mx-auto p-4 sm:p-6 lg:p-8 animate-in min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
