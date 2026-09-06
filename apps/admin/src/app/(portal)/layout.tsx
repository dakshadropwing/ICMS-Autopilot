'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';
import CommandPalette from './components/CommandPalette';
import {
  LayoutDashboard, Package, PlusSquare, UserCog, Navigation2, MapPinned,
  Radar, FileSpreadsheet, Percent, Truck, Receipt, CreditCard, BarChart3,
  MapPin, Users, UserCheck, ShieldCheck, Tag, FileText, Image as ImageIcon,
  MessageCircle, Settings, Target, GitBranch, Bell, CheckSquare, Quote,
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

const ADMIN_PANEL_ROLES = ['admin', 'superadmin', 'operations', 'finance', 'pickup_executive', 'driver', 'crm'];

// Field staff (pickup executives, drivers) get almost no access to the
// admin/finance/CRM endpoints the full nav below points at — showing them
// the whole menu just produces a wall of 403s. They get a small nav of
// only the pages that actually work for their role.
const FIELD_STAFF_ROLES = ['pickup_executive', 'driver'];

const FIELD_NAV_CATEGORIES = [
  {
    name: 'Field',
    items: [
      { href: '/my-pickups', label: 'My Pickups', icon: Navigation2 },
    ],
  },
  {
    name: 'Support',
    items: [
      { href: '/live-support', label: 'Live Support', icon: MessageCircle },
    ],
  },
];

const NAV_CATEGORIES = [
  {
    name: 'CRM & Sales',
    items: [
      { href: '/crm',           label: 'Dashboard',         icon: LayoutDashboard },
      { href: '/crm/leads',     label: 'Leads & Prospects', icon: Target },
      { href: '/crm/pipeline',  label: 'Pipeline',          icon: GitBranch },
      { href: '/crm/followups', label: 'Follow-ups',        icon: Bell },
      { href: '/crm/tasks',     label: 'Sales Tasks',       icon: CheckSquare },
      { href: '/crm/quotes',    label: 'Quotations',        icon: Quote },
    ],
  },
  {
    name: 'Operations',
    items: [
      { href: '/',               label: 'Overview',            icon: LayoutDashboard },
      { href: '/shipments',      label: 'Shipments',           icon: Package },
      { href: '/booking',        label: 'New Booking',         icon: PlusSquare },
      { href: '/pickup-executives', label: 'Pickup Executives', icon: UserCog },
      { href: '/pickup-ops',     label: 'Pickup Console',      icon: Navigation2 },
      { href: '/my-pickups',     label: 'My Pickups',          icon: MapPinned },
      { href: '/tracking',       label: 'Tracking',            icon: Radar },
      { href: '/ops',            label: 'Ops Console',         icon: Truck },
      { href: '/reports/day-end',label: 'Day-End Report',      icon: FileSpreadsheet },
    ],
  },
  {
    name: 'Finance',
    items: [
      { href: '/pricing',  label: 'Pricing & Rates',    icon: Percent },
      { href: '/delivery-partners', label: 'Delivery Partners', icon: Truck },
      { href: '/invoices', label: 'Invoices',           icon: Receipt },
      { href: '/payments', label: 'Payments',           icon: CreditCard },
      { href: '/reports',  label: 'Financial Reports',  icon: BarChart3 },
    ],
  },
  {
    name: 'Master Data',
    items: [
      { href: '/master/senders',   label: 'Sender Addresses',   icon: MapPin },
      { href: '/master/receivers', label: 'Receiver Addresses', icon: MapPin },
    ],
  },
  {
    name: 'People',
    items: [
      { href: '/customers', label: 'Customers', icon: Users },
      { href: '/staff',     label: 'Staff',      icon: UserCheck },
      { href: '/kyc',       label: 'KYC Queue',  icon: ShieldCheck },
    ],
  },
  {
    name: 'Content & System',
    items: [
      { href: '/coupons',  label: 'Coupons',       icon: Tag },
      { href: '/cms',      label: 'CMS',           icon: FileText },
      { href: '/media',    label: 'Media Library', icon: ImageIcon },
      { href: '/live-support',  label: 'Live Support', icon: MessageCircle },
      { href: '/settings', label: 'Settings',      icon: Settings },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout, applyToken } = useAuth();
  const { config } = useTenantConfig();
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
    // Field staff can't use the default dashboard (it calls admin/finance
    // endpoints they're not authorized for) — send them straight to the
    // page that actually works for their role.
    if (user && FIELD_STAFF_ROLES.includes(user.role) && pathname === '/') {
      router.replace('/my-pickups');
    }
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
    crm: 'CRM',
  }[user?.role ?? ''] ?? 'Admin';

  const tenantDisplayName = config?.branding?.white_label_portal_name || config?.company_name || 'Admin Panel';
  const navCategories = user && FIELD_STAFF_ROLES.includes(user.role) ? FIELD_NAV_CATEGORIES : NAV_CATEGORIES;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg-page)' }}>
      <CommandPalette />

      {/* Impersonation banner */}
      {impersonatingTenant && (
        <div style={{
          background: '#92400e',
          color: '#fffbeb',
          padding: '0.5rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.75rem',
          fontWeight: 600,
          position: 'sticky',
          top: 0,
          zIndex: 60,
          borderBottom: '1px solid #78350f',
        }}>
          <span>Impersonation active — acting as <strong>{impersonatingTenant}</strong></span>
          <button
            onClick={handleExitImpersonation}
            style={{
              background: 'rgba(255,255,255,0.15)',
              border: '1px solid rgba(255,255,255,0.3)',
              color: '#fffbeb',
              padding: '0.25rem 0.75rem',
              borderRadius: '2px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Exit impersonation
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>

        {/* Mobile overlay */}
        {navOpen && (
          <div
            onClick={() => setNavOpen(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(0,0,0,0.5)' }}
            aria-hidden
          />
        )}

        {/* Sidebar */}
        <aside style={{
          width: 220,
          background: 'var(--bg-sidebar)',
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          position: 'sticky',
          top: 0,
          flexShrink: 0,
          borderRight: '1px solid var(--border-sidebar)',
          zIndex: 50,
        }}
          className={navOpen ? 'sidebar-open' : ''}
        >
          {/* Brand */}
          <div style={{
            padding: '1.125rem 1rem',
            borderBottom: '1px solid var(--border-sidebar)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
              <div style={{
                width: 28,
                height: 28,
                background: 'var(--brand-primary)',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="square">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                </svg>
              </div>
              <div>
                <div style={{ color: '#f9fafb', fontWeight: 700, fontSize: '0.875rem', lineHeight: 1.2 }}>{tenantDisplayName}</div>
                <div style={{ color: '#6b7280', fontSize: '0.65rem', fontWeight: 500, marginTop: 2 }}>{roleTitle}</div>
              </div>
            </div>
          </div>

          {/* Nav */}
          <nav style={{ flex: 1, overflowY: 'auto', padding: '0.75rem 0.5rem' }} className="sidebar-scroll">
            {navCategories.map(cat => (
              <div key={cat.name} style={{ marginBottom: '1.25rem' }}>
                <div style={{
                  padding: '0 0.625rem',
                  fontSize: '0.625rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#4b5563',
                  marginBottom: '0.25rem',
                }}>
                  {cat.name}
                </div>
                {cat.items.map(item => {
                  const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                  const ItemIcon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setNavOpen(false)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.4rem 0.625rem',
                        fontSize: '0.8125rem',
                        fontWeight: isActive ? 600 : 400,
                        color: isActive ? '#f9fafb' : '#9ca3af',
                        borderRadius: '6px',
                        borderLeft: isActive ? '2px solid var(--brand-primary)' : '2px solid transparent',
                        background: isActive ? 'rgba(67,56,202,0.25)' : 'transparent',
                        transition: 'all 100ms ease',
                        textDecoration: 'none',
                        marginBottom: '1px',
                      }}
                      onMouseEnter={e => {
                        if (!isActive) {
                          (e.currentTarget as HTMLElement).style.color = '#e5e7eb';
                          (e.currentTarget as HTMLElement).style.background = '#1a2332';
                        }
                      }}
                      onMouseLeave={e => {
                        if (!isActive) {
                          (e.currentTarget as HTMLElement).style.color = '#9ca3af';
                          (e.currentTarget as HTMLElement).style.background = 'transparent';
                        }
                      }}
                    >
                      {ItemIcon && <ItemIcon size={15} strokeWidth={2} style={{ flexShrink: 0, opacity: isActive ? 1 : 0.8 }} />}
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ))}

            {user?.role === 'superadmin' && (
              <div style={{ marginTop: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid #1f2937' }}>
                <div style={{
                  padding: '0 0.625rem',
                  fontSize: '0.625rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#b45309',
                  marginBottom: '0.25rem',
                }}>
                  Platform
                </div>
                <a
                  href={process.env.NEXT_PUBLIC_SUPERADMIN_URL || '/super-admin'}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0.375rem 0.625rem',
                    fontSize: '0.8125rem',
                    fontWeight: 500,
                    color: '#d97706',
                    borderRadius: '2px',
                    background: '#1c1608',
                    border: '1px solid #292008',
                    textDecoration: 'none',
                  }}
                >
                  Super Admin Portal
                </a>
              </div>
            )}
          </nav>

          {/* User footer */}
          <div style={{
            padding: '0.875rem 1rem',
            borderTop: '1px solid var(--border-sidebar)',
            background: '#0d1117',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
              <div style={{
                width: 26,
                height: 26,
                background: '#1d4ed8',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                fontSize: '0.6875rem',
                fontWeight: 700,
                flexShrink: 0,
              }}>
                {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ color: '#f9fafb', fontSize: '0.75rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.full_name ?? user?.email ?? 'Admin'}
                </div>
                <div style={{ color: '#6b7280', fontSize: '0.65rem', fontWeight: 500 }}>{roleTitle}</div>
              </div>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#6b7280',
                cursor: 'pointer',
                padding: '0.25rem',
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0,
              }}
              onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#d1d5db')}
              onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = '#6b7280')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
              </svg>
            </button>
          </div>
        </aside>

        {/* Main content area */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>

          {/* Top header */}
          <header style={{
            background: 'var(--bg-header)',
            borderBottom: '1px solid var(--border-default)',
            padding: '0 1.25rem',
            height: 48,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: 20,
            flexShrink: 0,
            gap: '1rem',
          }}>
            {/* Left: mobile menu + search */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: 0 }}>
              <button onClick={() => setNavOpen(true)} aria-label="Open navigation"
                style={{ display: 'none', background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '0.25rem', flexShrink: 0 }}
                className="mobile-menu-btn">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
              </button>

              {/* Global search */}
              <div ref={searchRef} style={{ position: 'relative', maxWidth: 320, flex: 1 }}>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                    style={{ position: 'absolute', left: '0.6rem', color: 'var(--text-muted)', pointerEvents: 'none' }}>
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  <input
                    type="text"
                    placeholder="Search shipments, customers, leads..."
                    value={searchQuery}
                    onChange={e => handleSearch(e.target.value)}
                    onFocus={() => searchQuery.length >= 2 && setSearchOpen(true)}
                    style={{
                      width: '100%',
                      paddingLeft: '2rem',
                      paddingRight: '0.75rem',
                      paddingTop: '0.3125rem',
                      paddingBottom: '0.3125rem',
                      fontSize: '0.8125rem',
                      border: '1px solid var(--border-default)',
                      borderRadius: '3px',
                      background: '#f9fafb',
                      color: 'var(--text-primary)',
                      outline: 'none',
                    }}
                    onFocusCapture={e => (e.target.style.borderColor = '#1d4ed8')}
                    onBlurCapture={e => (e.target.style.borderColor = 'var(--border-default)')}
                  />
                  {searchLoading && (
                    <span style={{ position: 'absolute', right: '0.6rem', color: 'var(--text-muted)', fontSize: '0.65rem', fontWeight: 600 }}>...</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
                  title="Open command palette"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginLeft: '0.5rem', padding: '0.2rem 0.4rem', borderRadius: '4px', border: '1px solid var(--border-default)', background: '#f9fafb', color: 'var(--text-muted)', fontSize: '0.6875rem', fontWeight: 600, fontFamily: 'ui-monospace, monospace', flexShrink: 0, cursor: 'pointer' }}
                >
                  ⌘K
                </button>

                {/* Search dropdown */}
                {searchOpen && searchResults.length > 0 && (
                  <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 0,
                    right: 0,
                    background: 'white',
                    border: '1px solid var(--border-default)',
                    borderRadius: '0px',
                    boxShadow: 'none',
                    zIndex: 100,
                    maxHeight: 320,
                    overflowY: 'auto',
                  }}>
                    {searchResults.map((r, i) => (
                      <Link key={i} href={r.url} onClick={() => { setSearchOpen(false); setSearchQuery(''); setSearchResults([]); }}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '0.625rem',
                          padding: '0.625rem 0.875rem',
                          borderBottom: '1px solid #f3f4f6',
                          textDecoration: 'none',
                          transition: 'background 80ms',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = '#f9fafb')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        <span style={{
                          fontSize: '0.6rem',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          textTransform: 'uppercase',
                          background: r.type === 'shipment' ? '#dbeafe' : r.type === 'customer' ? '#dcfce7' : r.type === 'lead' ? '#ede9fe' : '#fef3c7',
                          color: r.type === 'shipment' ? '#1d4ed8' : r.type === 'customer' ? '#15803d' : r.type === 'lead' ? '#6d28d9' : '#92400e',
                          padding: '2px 6px',
                          borderRadius: '2px',
                          flexShrink: 0,
                          marginTop: 2,
                        }}>{r.type}</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.subtitle}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
                {searchOpen && searchResults.length === 0 && !searchLoading && searchQuery.length >= 2 && (
                  <div style={{
                    position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
                    background: 'white', border: '1px solid var(--border-default)', borderRadius: '0px',
                    boxShadow: 'none', zIndex: 100, padding: '1rem',
                    fontSize: '0.8125rem', color: 'var(--text-muted)', textAlign: 'center',
                  }}>No results for &ldquo;{searchQuery}&rdquo;</div>
                )}
              </div>
            </div>

            {/* Right: notifications + role */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>

              {/* Notification bell */}
              <div ref={notifRef} style={{ position: 'relative' }}>
                <button
                  onClick={() => { setNotifOpen(v => !v); if (!notifOpen) fetchNotifications(); }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '0.25rem',
                    color: 'var(--text-secondary)',
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text-primary)')}
                  onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--text-secondary)')}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                  </svg>
                  {unreadCount > 0 && (
                    <span style={{
                      position: 'absolute',
                      top: -1,
                      right: -1,
                      width: 16,
                      height: 16,
                      background: '#dc2626',
                      borderRadius: '50%',
                      fontSize: '0.6rem',
                      fontWeight: 700,
                      color: 'white',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>{unreadCount > 9 ? '9+' : unreadCount}</span>
                  )}
                </button>

                {/* Notification panel */}
                {notifOpen && (
                  <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: 320,
                    background: 'white',
                    border: '1px solid var(--border-default)',
                    borderRadius: '0px',
                    boxShadow: 'none',
                    zIndex: 100,
                    maxHeight: 420,
                    display: 'flex',
                    flexDirection: 'column',
                  }}>
                    <div style={{
                      padding: '0.75rem 1rem',
                      borderBottom: '1px solid var(--border-default)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}>
                      <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        Notifications {unreadCount > 0 && <span style={{ color: '#dc2626' }}>({unreadCount})</span>}
                      </span>
                      {unreadCount > 0 && (
                        <button onClick={markAllRead}
                          style={{ fontSize: '0.75rem', color: 'var(--brand-primary)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 500 }}>
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div style={{ overflowY: 'auto', flex: 1 }}>
                      {notifications.length === 0 ? (
                        <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                          No notifications
                        </div>
                      ) : notifications.map(n => (
                        <div key={n.id} style={{
                          padding: '0.75rem 1rem',
                          borderBottom: '1px solid #f3f4f6',
                          background: n.is_read ? 'transparent' : '#f0f6ff',
                          cursor: 'default',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                            {!n.is_read && (
                              <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#1d4ed8', flexShrink: 0, marginTop: 5 }} />
                            )}
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: '0.8125rem', fontWeight: n.is_read ? 400 : 600, color: 'var(--text-primary)' }}>{n.title}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.5 }}>{n.message}</div>
                              <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', marginTop: 4 }}>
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

              <div style={{ height: 16, width: 1, background: 'var(--border-default)' }} />

              <span style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: 'var(--brand-primary)',
                background: 'var(--brand-muted)',
                padding: '0.125rem 0.5rem',
                borderRadius: '2px',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}>{roleTitle}</span>
            </div>
          </header>

          {/* Page content */}
          <main style={{ flex: 1, padding: '1.5rem', overflowX: 'hidden', minHeight: 0 }}>
            {children}
          </main>

        </div>
      </div>

      <style>{`
        @media (max-width: 1023px) {
          .mobile-menu-btn { display: flex !important; }
        }
      `}</style>
    </div>
  );
}
