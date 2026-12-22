'use client';

import { useEffect, useState, useRef, useCallback, type MouseEvent as ReactMouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { AppThemeContext } from '@/contexts/AppThemeContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getApiBaseUrl, announcementsApi, SystemAnnouncement } from '@/lib/api';
import { businessKycApi, clearSession, type BusinessKycStatus } from '@uniex/api-client';
import { canSeeNavItem, canAccessRoute, landingPathFor } from '@/lib/navAccess';
import MobileTables from '@/components/MobileTables';
import StaffToolsWidget from '@/components/StaffToolsWidget';
import CommandPalette from './components/CommandPalette';
import PageTransition from './components/PageTransition';
import { CATEGORY_STYLES, DEFAULT_CATEGORY_STYLE } from './components/navCategoryStyles';
import {
  LayoutDashboard, Package, PlusSquare, UserCog, Navigation2,
  Radar, FileSpreadsheet, Percent, Receipt, CreditCard, BarChart3,
  MapPin, Users, UserCheck, ShieldCheck, ShieldAlert, Tag, FileText,
  MessageCircle, Settings, Target, GitBranch, Bell, CheckSquare, Quote,
  Globe, Sliders, Map, LayoutList, LifeBuoy, Newspaper, Landmark, Truck, Building2,
  Search, Menu, X, LogOut, ChevronRight, Sun, Moon, Award, Wallet, Banknote,
  BadgeCheck, PanelLeftClose, PanelLeftOpen, ChevronDown, AlertCircle, AlertTriangle, Info, ExternalLink, Megaphone,
  Boxes, Sparkles, Bot,
} from 'lucide-react';

// ── Notification types ────────────────────────────────────────────────────
interface Notification {
  id: number;
  title: string;
  message: string;
  type: string;
  link?: string | null;
  action_url?: string | null;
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
const ADMIN_PANEL_ROLES = ['admin', 'superadmin', 'operations', 'finance', 'crm', 'marketing', 'hub_manager', 'pickup_executive', 'driver', 'sorting_staff', 'dispatch_staff'];

/** Desktop rail text: fades and slides away (instead of vanishing) so the width can ease with it. */
const railText = (collapsed: boolean) =>
  `overflow-hidden lg:transition-[opacity,max-width,transform] lg:duration-300 lg:ease-[cubic-bezier(0.32,0.72,0,1)] ${
    collapsed
      ? 'lg:max-w-0 lg:-translate-x-2 lg:opacity-0 lg:pointer-events-none'
      : 'lg:max-w-[16rem] lg:translate-x-0 lg:opacity-100'
  }`;

/** Routes whose page area has a dark palette. Add a route here once its page is migrated to theme tokens. */
const DARK_READY_ROUTES = ['/', '/settings', '/subscription', '/plugins', '/claims', '/crm', '/pricing', '/analytics', '/shipments', '/package-categories', '/booking', '/manifest', '/delivery', '/hubs', '/hub-reports', '/hub-agent', '/reports', '/customers', '/staff', '/kyc', '/support', '/live-support', '/finance', '/invoices', '/payments', '/vendor-bills', '/cash-handover', '/cash-reconciliation', '/incentives', '/wallet', '/blog', '/coupons', '/pickup-executives', '/my-wallet', '/my-incentives', '/ai-assistant', '/ai-assistant-console', '/ops-agent'];

// Per-item RBAC gating for the sidebar:
// - Operations staff: operations options (Overview, Shipments, Booking, Pickups, Tracking, Manifest, Hubs, Deliveries, KYC, Master data, Support)
// - Marketing & CRM: online marketing (Coupons, Blog, Content), CRM (Leads, Pipeline, Followups, Tasks, Quotes), Customers, Support, Analytics
// - Finance: finance (Invoices, Payments, Vendor Bills, Cash Recon, Incentives, Wallet, Pricing, Analytics)
// - Admin / Superadmin: unrestricted full access including staff credential management.
const NAV_CATEGORIES = [
  {
    name: 'Operations & Logistics',
    feature: 'operations' as const,
    items: [
      { href: '/',                  label: 'Overview',            icon: LayoutDashboard, roles: ['operations'] },
      { href: '/shipments',         label: 'Shipments',           icon: Package,         roles: ['operations', 'finance', 'hub_manager'] },
      { href: '/booking',           label: 'New Booking',         icon: PlusSquare,      roles: ['operations'] },
      { href: '/manifest',          label: 'Manifest & Bags',     icon: FileSpreadsheet, feature: 'ops_manifest', roles: ['operations', 'pickup_executive', 'driver', 'finance', 'hub_manager'] },
      { href: '/pickup-executives', label: 'Fleet & Executives',   icon: Truck,           roles: ['operations', 'hub_manager', 'admin', 'superadmin'] },
      { href: '/delivery',          label: 'Field Operations',    icon: Navigation2,     feature: 'ops_field_operations', roles: ['operations', 'pickup_executive', 'driver'] },
      { href: '/reports/day-end',   label: 'Day-End Report',      icon: FileSpreadsheet, feature: 'ops_day_end_report', roles: ['operations'] },
      { href: '/claims',            label: 'Claims & Disputes',   icon: ShieldAlert,     feature: 'ops_claims', roles: ['operations', 'finance', 'admin', 'superadmin', 'hub_manager'] },
      { href: '/my-incentives',     label: 'My Incentives',       icon: Award,           feature: 'ops_staff_earnings', roles: ['pickup_executive', 'driver'] },
      { href: '/my-wallet',         label: 'My Wallet',           icon: Wallet,          feature: 'ops_staff_earnings', roles: ['pickup_executive', 'driver'] },
    ],
  },
  {
    name: 'Hub Operations',
    items: [
      { href: '/hubs',        label: 'Hub Management',         icon: Building2, feature: 'ops_hubs', roles: ['operations', 'hub_manager', 'sorting_staff', 'dispatch_staff'] },
      { href: '/hub-reports', label: 'Hub Reports',           icon: BarChart3, feature: 'ops_hubs', roles: ['operations', 'hub_manager'] },
    ],
  },
  {
    name: 'Sales & CRM',
    feature: 'crm' as const,
    items: [
      { href: '/crm',           label: 'Leads & Pipeline',  icon: LayoutDashboard, roles: ['crm', 'marketing'] },
      { href: '/crm/leads',     label: 'Leads List',        icon: Target,          feature: 'crm_leads', roles: ['crm', 'marketing'] },
      { href: '/crm/quotes',    label: 'Quotations',        icon: Quote,           feature: 'crm_quotes', roles: ['crm', 'marketing'] },
      { href: '/customers',     label: 'Customers',         icon: Users,           roles: ['operations', 'crm', 'marketing'] },
      { href: '/analytics',     label: 'Analytics',         icon: BarChart3,       feature: 'rep_analytics', roles: ['finance', 'crm', 'marketing'] },
    ],
  },
  {
    name: 'Finance & Pricing',
    feature: 'invoices' as const,
    items: [
      { href: '/finance',             label: 'Overview',          icon: LayoutDashboard, roles: ['finance', 'hub_manager', 'admin', 'superadmin'] },
      { href: '/invoices',            label: 'Proforma Invoices', icon: Receipt,         feature: 'fin_proforma_invoices', roles: ['finance', 'admin', 'superadmin', 'operations', 'hub_manager'] },
      { href: '/payments',            label: 'Payments',          icon: CreditCard,      feature: 'fin_payments', roles: ['finance', 'hub_manager', 'admin', 'superadmin'] },
      { href: '/cash-reconciliation', label: 'Cash Desk',         icon: Banknote,        feature: 'fin_cash_reconciliation', requiredPlugins: ['branch_cod_reconciliation'], roles: ['operations', 'finance', 'hub_manager'] },
      { href: '/vendor-bills',        label: 'Vendor Bills',      icon: Landmark,        feature: 'fin_vendor_bills', roles: ['finance', 'hub_manager', 'admin', 'superadmin', 'operations'] },
      { href: '/pricing',             label: 'Pricing Console',   icon: Percent,         feature: 'pricing', roles: ['finance', 'hub_manager', 'admin', 'superadmin', 'operations'] },
      { href: '/incentives',          label: 'Incentives',        icon: Award,           feature: 'fin_incentives', roles: ['finance', 'hub_manager', 'admin', 'superadmin'] },
      { href: '/wallet',              label: 'Wallet Lookup',     icon: Wallet,          feature: 'fin_wallet_lookup', roles: ['finance', 'operations', 'hub_manager', 'admin', 'superadmin'] },
    ],
  },
  {
    name: 'AI & Automation',
    feature: 'ai_agent' as const,
    items: [
      { href: '/ai-assistant',         label: 'AI Command Center',     icon: Sparkles,      feature: 'ai_command_center', roles: ['operations', 'finance', 'crm', 'marketing', 'hub_manager', 'admin', 'superadmin'] },
      { href: '/ai-assistant-console', label: 'AI Conversation Queue', icon: MessageCircle, feature: 'ai_customer_concierge', roles: ['operations', 'finance', 'crm', 'marketing', 'hub_manager', 'admin', 'superadmin'] },
    ],
  },
  {
    name: 'Administration & Tools',
    items: [
      { href: '/staff',        label: 'Staff Management',  icon: UserCheck,     roles: [] },
      { href: '/kyc',          label: 'KYC Verification',  icon: ShieldCheck,   roles: ['operations'] },
      { href: '/coupons',      label: 'Promo Coupons',     icon: Tag,           feature: 'mkt_coupons', roles: ['crm', 'marketing'] },
      { href: '/support',      label: 'Support Helpdesk',  icon: LifeBuoy,      feature: 'sup_helpdesk', roles: ['operations', 'crm', 'marketing'] },
      { href: '/settings',     label: 'Settings',          icon: Settings,      roles: [] },
      { href: '/subscription', label: 'Plan & Billing',    icon: CreditCard,    roles: ['admin', 'superadmin'] },
      { href: '/plugins',      label: 'Plugins & Add-ons', icon: Boxes,         roles: ['admin', 'superadmin'] },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isLoggedIn, logout, applySession } = useAuth();
  const { config } = useTenantConfig();
  const { hasFeature, flags, loading: flagsLoading, loaded: flagsLoaded } = useFeatureFlags();
  const router = useRouter();
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [impersonatingTenant, setImpersonatingTenant] = useState<string | null>(null);
  const [aiFullscreen, setAiFullscreen] = useState(true);
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem('icms_ai_fullscreen');
      if (saved === 'false') setAiFullscreen(false);
    } catch { /* ignore */ }
    const onToggle = (e: Event) => {
      const detail = (e as CustomEvent<{ fullscreen?: boolean }>).detail;
      if (typeof detail?.fullscreen === 'boolean') {
        setAiFullscreen(detail.fullscreen);
      }
    };
    const onOpenPortalNav = () => setNavOpen(true);
    window.addEventListener('icms:ai-fullscreen', onToggle);
    window.addEventListener('icms:open-portal-nav', onOpenPortalNav);
    return () => {
      window.removeEventListener('icms:ai-fullscreen', onToggle);
      window.removeEventListener('icms:open-portal-nav', onOpenPortalNav);
    };
  }, []);

  // Sidebar-only light/dark theme, independent of the rest of the app.
  // Defaults to light on first paint (matches SSR output, avoids a
  // hydration mismatch) and switches to the saved preference right after
  // mount if the user had previously picked dark.
  const [sidebarTheme, setSidebarTheme] = useState<'light' | 'dark'>('light');
  useEffect(() => {
    const saved = window.localStorage.getItem('sidebarTheme');
    if (saved === 'dark' || saved === 'light') {
      setSidebarTheme(saved);
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      // First visit: follow the OS preference until the user picks one explicitly.
      setSidebarTheme('dark');
    }
  }, []);
  // The sidebar always follows the toggle; the page area only re-themes on routes that have been
  // migrated to the dark palette. Other pages use hard-coded light surfaces and stay light.
  const isDarkReady = DARK_READY_ROUTES.some((r) => {
    const clean = (pathname ?? '').replace(/\/+$/, '') || '/';
    return clean === r || clean.startsWith(r + '/');
  });
  const appTheme = isDarkReady ? sidebarTheme : 'light';
  const toggleSidebarTheme = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const next = sidebarTheme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      setSidebarTheme(next);
      window.localStorage.setItem('sidebarTheme', next);
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }
    if (!document.startViewTransition) {
      // No View Transitions support: fade colours instead (see html.theme-fade in globals.css).
      const root = document.documentElement;
      root.classList.add('theme-fade');
      apply();
      window.setTimeout(() => root.classList.remove('theme-fade'), 450);
      return;
    }

    // Circular reveal growing from the toggle button across the whole screen.
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = document.startViewTransition(() => flushSync(apply));
    transition.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {});
  };

  // Desktop-only icon-rail collapse (mobile always uses the full-width overlay drawer).
  // Same "default false on first paint, sync from storage after mount" dance as sidebarTheme
  // above — avoids an SSR/client hydration mismatch.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (window.localStorage.getItem('sidebarCollapsed') === 'true') setCollapsed(true);
  }, []);
  // Bumped whenever the nav opens (rail expands, mobile drawer opens): remounts the sections so the
  // items cascade in. Stays 0 on first load so the initial render has no entrance animation.
  const [cascade, setCascade] = useState(0);
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem('sidebarCollapsed', String(next));
    if (!next) setCascade((c) => c + 1);
  };
  const openNav = () => {
    setNavOpen(true);
    setCascade((c) => c + 1);
  };

  // Collapsible nav groups. Closed groups persist; the group holding the current page opens on navigation.
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [syncedPath, setSyncedPath] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem('sidebarClosedGroups') ?? '[]');
      if (Array.isArray(saved)) setClosedGroups(saved.filter((g): g is string => typeof g === 'string'));
    } catch {
      /* ignore corrupt storage */
    }
    setGroupsLoaded(true);
    setSyncedPath(null); // re-run the "open the active group" sync once storage has loaded
  }, []);
  useEffect(() => {
    if (groupsLoaded) window.localStorage.setItem('sidebarClosedGroups', JSON.stringify(closedGroups));
  }, [closedGroups, groupsLoaded]);
  const toggleGroup = (name: string) =>
    setClosedGroups((prev) => (prev.includes(name) ? prev.filter((g) => g !== name) : [...prev, name]));

  // The desktop icon rail has no group headers, so every group shows its items there.
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  const railMode = collapsed && isDesktop;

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
  const searchAbort = useRef<AbortController | null>(null);
  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchAbort.current?.abort();
  }, []);
  const [impersonationPending, setImpersonationPending] = useState(() => {
    if (typeof window !== 'undefined') {
      return !!new URLSearchParams(window.location.hash.slice(1)).get('imp');
    }
    return false;
  });

  useEffect(() => {
    if (!impersonationPending) return;
    const code = new URLSearchParams(window.location.hash.slice(1)).get('imp');
    if (!code) { setImpersonationPending(false); return; }

    window.history.replaceState({}, '', window.location.pathname + window.location.search);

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
        return applySession();
      })
      .catch(() => {
        const saUrl = process.env.NEXT_PUBLIC_SUPERADMIN_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3002` : 'http://localhost:3002');
        window.location.href = `${saUrl}/impersonation#imp_exit=1`;
      })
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
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/notifications?limit=20`, {
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unread_count || 0);
      }
    } catch (err) {
      console.warn('[notifications] fetch failed', err);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn || loading) return;
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60_000); // poll every 60s
    return () => clearInterval(interval);
  }, [isLoggedIn, loading, fetchNotifications]);

  // ── System Announcements ────────────────────────────────────────────────
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<number[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('uniex_dismissed_announcements');
      if (raw) setDismissedAnnouncements(JSON.parse(raw));
    } catch {}
  }, []);

  useEffect(() => {
    const fetchAnnouncements = async () => {
      try {
        const tenantId = config?.tenant_id || (user as any)?.tenant_id;
        const data = await announcementsApi.getActive(tenantId, user?.role);
        setAnnouncements(data || []);
      } catch (err) {
        console.warn('[announcements] fetch failed', err);
      }
    };
    fetchAnnouncements();
    const interval = setInterval(fetchAnnouncements, 120_000);
    return () => clearInterval(interval);
  }, [config?.tenant_id, (user as any)?.tenant_id, user?.role]);

  const handleDismissAnnouncement = (id: number) => {
    const next = [...dismissedAnnouncements, id];
    setDismissedAnnouncements(next);
    try {
      localStorage.setItem('uniex_dismissed_announcements', JSON.stringify(next));
    } catch {}
  };

  const visibleAnnouncements = announcements.filter(
    a => !a.is_dismissible || !dismissedAnnouncements.includes(a.id)
  );

  // User Profile Dropdown
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  // Close popups on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Close all popovers and mobile nav on route change
  useEffect(() => {
    setNavOpen(false);
    setProfileOpen(false);
    setNotifOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  // ── Global search ──────────────────────────────────────────────────────
  const handleSearch = useCallback((q: string) => {
    setSearchQuery(q);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchAbort.current?.abort();
    if (!q.trim() || q.length < 2) { setSearchResults([]); setSearchOpen(false); return; }
    searchTimer.current = setTimeout(async () => {
      const controller = new AbortController();
      searchAbort.current = controller;
      setSearchLoading(true);
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/search?q=${encodeURIComponent(q)}&limit=10`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results || []);
          setSearchOpen(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.warn('[search] request failed', err);
      }
      setSearchLoading(false);
    }, 300);
  }, []);

  // The in-app path a notification points at (the backend names it `link`; older rows may carry `action_url`).
  const notificationTarget = (n: Notification): string | null => {
    const target = n.link || n.action_url;
    return target && target.startsWith('/') ? target : null;
  };

  // Open the in-app path a notification points at (e.g. an unassigned shipment) and mark it read.
  const openNotification = async (n: Notification) => {
    const target = notificationTarget(n);
    if (!target) return;
    setNotifOpen(false);
    router.push(target);
    if (n.is_read) return;
    setNotifications(prev => prev.map(x => (x.id === n.id ? { ...x, is_read: true } : x)));
    setUnreadCount(c => Math.max(0, c - 1));
    try {
      // The session cookie and CSRF token are attached by the api-client fetch wrapper.
      await fetch(`${getApiBaseUrl()}/api/notifications/${n.id}/read`, { method: 'PATCH' });
    } catch (err) {
      console.warn('[notifications] mark read failed', err);
    }
  };

  const markAllRead = async () => {
    try {
      await fetch(`${getApiBaseUrl()}/api/notifications/read-all`, {
        method: 'POST',
      });
      setUnreadCount(0);
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    } catch (err) {
      console.warn('[notifications] mark all read failed', err);
    }
  };

  // ── Business verification banner (admins only; cached 5 min per session) ──
  const [bkycStatus, setBkycStatus] = useState<BusinessKycStatus | null>(null);
  const [bkycDismissed, setBkycDismissed] = useState(false);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    try { if (sessionStorage.getItem('icms_bkyc_dismissed') === '1') setBkycDismissed(true); } catch { /* ignore */ }
    try {
      const raw = sessionStorage.getItem('icms_bkyc_status');
      if (raw) {
        const c = JSON.parse(raw) as { status?: BusinessKycStatus; at?: number };
        if (c.status && typeof c.at === 'number' && Date.now() - c.at < 5 * 60_000) { setBkycStatus(c.status); return; }
      }
    } catch { /* ignore */ }
    let cancelled = false;
    businessKycApi.get().then(d => {
      if (cancelled) return;
      setBkycStatus(d.status);
      try { sessionStorage.setItem('icms_bkyc_status', JSON.stringify({ status: d.status, at: Date.now() })); } catch { /* ignore */ }
    }).catch(() => { /* silent */ });
    return () => { cancelled = true; };
  }, [user?.role]);
  const dismissBkyc = () => {
    setBkycDismissed(true);
    try { sessionStorage.setItem('icms_bkyc_dismissed', '1'); } catch { /* ignore */ }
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
    if (user && !ADMIN_PANEL_ROLES.includes(user.role)) {
      router.replace('/login');
      return;
    }
    // Route-level protection: redirect unauthorized users to their allowed landing section
    if (user && !canAccessRoute(pathname, user.role)) {
      const dest = landingPathFor(user.role);
      if (dest !== pathname) {
        router.replace(dest);
      }
    }
  }, [loading, isLoggedIn, user, router, impersonationPending, pathname]);

  const handleExitImpersonation = async () => {
    // Revoke the impersonation session server-side; the backend also clears this app's session cookies.
    try {
      await fetch(`${getApiBaseUrl()}/api/auth/impersonation/end`, { method: 'POST' });
    } catch (err) {
      console.warn('Could not revoke impersonation session:', err);
    }
    localStorage.removeItem('icms_impersonating_tenant');
    clearSession();
    setImpersonatingTenant(null);
    const saUrl = process.env.NEXT_PUBLIC_SUPERADMIN_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3002` : 'http://localhost:3002');
    // The marker tells the Super Admin app (another origin) the impersonation has ended, so it
    // clears its own "impersonation active" state.
    window.location.href = `${saUrl}/impersonation#imp_exit=1`;
  };

  if (loading || impersonationPending || !isLoggedIn) return null;

  const roleTitle = {
    superadmin: 'Super Admin',
    admin: 'Tenant Admin',
    operations: 'Operations Staff',
    marketing: 'Marketing Staff',
    finance: 'Finance Officer',
    pickup_executive: 'Pickup Executive',
    driver: 'Delivery Rider',
    crm: 'CRM & Sales Staff',
    hub_manager: 'Hub Manager',
  }[user?.role ?? ''] ?? 'Staff';

  const tenantDisplayName = config?.branding?.white_label_portal_name || config?.company_name || 'ICMS-AUTOPILOT';
  // Sub-feature gate: a key the backend does not know about (older API) counts as on.
  const itemFeatureOn = (key?: string, requiredPlugins?: string[]) => {
    const mainOk = !key || flagsLoading || !flagsLoaded || !(key in flags) || flags[key] === true;
    const reqOk = !requiredPlugins || requiredPlugins.every(rk => flagsLoading || !flagsLoaded || !(rk in flags) || flags[rk] === true);
    return mainOk && reqOk;
  };
  const seenNavHrefs = new Set<string>();
  const navCategories = NAV_CATEGORIES
    .filter(cat => !('feature' in cat) || hasFeature((cat as any).feature))
    .map(cat => ({
      ...cat,
      items: cat.items.filter(item => {
        if (!canSeeNavItem(item, user?.role)) return false;
        const it = item as { feature?: string; requiredPlugins?: string[] };
        if (!itemFeatureOn(it.feature, it.requiredPlugins)) return false;
        if (seenNavHrefs.has(item.href)) return false;
        seenNavHrefs.add(item.href);
        return true;
      }),
    }))
    .filter(cat => cat.items.length > 0);

  // A raw `pathname.startsWith(item.href)` check highlights every ancestor
  // route as "active" too — e.g. /crm ("Dashboard") would light up
  // alongside /crm/pipeline ("Pipeline") on that page, since "/crm" is a
  // literal string prefix of "/crm/pipeline". Only one nav item should ever
  // be active: whichever href is the longest (most specific) match for the
  // current path, considered across every item in the sidebar at once.
  // Route guard: a direct URL into a section the plan excludes shows a notice instead of the page.
  const blockedItem = (() => {
    if (flagsLoading || !flagsLoaded) return null;
    if (pathname === '/' || pathname.startsWith('/settings') || pathname.startsWith('/subscription')) return null;
    const hits = NAV_CATEGORIES.flatMap(c => c.items.map(i => ({ ...i, catFeature: (c as { feature?: string }).feature })))
      .filter(i => i.href !== '/' && (pathname === i.href || pathname.startsWith(i.href + '/')))
      .sort((a, b) => b.href.length - a.href.length);
    const hit = hits[0];
    if (!hit) return null;
    const it = hit as { feature?: string; requiredPlugins?: string[] };
    const key = it.feature;
    if (key && key in flags && flags[key] !== true) return { name: hit.label };
    if (it.requiredPlugins && it.requiredPlugins.some(rk => rk in flags && flags[rk] !== true)) return { name: hit.label };
    if (hit.catFeature === 'ai_agent' && flags['ai_agent'] !== true) return { name: hit.label };
    if (hit.catFeature && hit.catFeature in flags && flags[hit.catFeature] !== true) return { name: hit.label };
    return null;
  })();

  const allNavHrefs = navCategories.flatMap(cat => cat.items.map(item => item.href));
  const isAiWorkspace =
    (pathname === '/ai-assistant' || (pathname ?? '').startsWith('/ai-assistant/')) && !blockedItem;
  const activeHref = allNavHrefs
    .filter(href => pathname === href || (href !== '/' && pathname.startsWith(href + '/')))
    .sort((a, b) => b.length - a.length)[0];

  // Navigating into a closed group opens it (derived state: adjusted during render, not in an effect).
  if (syncedPath !== pathname) {
    setSyncedPath(pathname);
    const owner = navCategories.find((cat) => cat.items.some((item) => item.href === activeHref));
    if (owner && closedGroups.includes(owner.name)) setClosedGroups((prev) => prev.filter((g) => g !== owner.name));
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--bg-page)] font-sans text-[var(--text-primary)] antialiased">
      <CommandPalette />
      <MobileTables />

      {/* Impersonation banner — a top bar of the content column (it used to be a child of the
          row-flex shell, which laid it out as a tall block beside the sidebar). */}
      {/* Mobile sidebar overlay backdrop */}
      {!(isAiWorkspace && aiFullscreen) && (
        <div
          onClick={() => setNavOpen(false)}
          className={`fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden transition-opacity duration-300 ${
            navOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          aria-hidden
        />
      )}

      {/* Sidebar */}
      {!(isAiWorkspace && aiFullscreen) && (
      <aside
        data-theme={sidebarTheme}
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] border-r border-[var(--border-sidebar)] flex flex-col transition-[transform,width] duration-[350ms] ease-[cubic-bezier(0.32,0.72,0,1)] lg:static lg:translate-x-0 h-dvh flex-shrink-0 shadow-[var(--shadow-elevated)] lg:shadow-none ${
          navOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'lg:w-20' : 'lg:w-60'}`}
      >
        {/* Collapse/expand toggle — floats on the sidebar's right edge, desktop only */}
        <button
          onClick={toggleCollapsed}
          className="hidden lg:flex absolute -right-3 top-8 z-10 w-6 h-6 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] shadow-md items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <span key={String(collapsed)} className="theme-icon-in flex">
            {collapsed ? <PanelLeftOpen size={13} strokeWidth={2.3} /> : <PanelLeftClose size={13} strokeWidth={2.3} />}
          </span>
        </button>

        {/* Brand header */}
        <div className={`h-16 px-6 border-b border-[var(--border-sidebar)] flex items-center gap-3 lg:transition-[padding,gap] lg:duration-300 ${collapsed ? 'lg:justify-center lg:gap-0 lg:px-0' : 'justify-between'}`}>
          <Link href="/" className={`flex items-center gap-3 group min-w-0 lg:transition-[gap] lg:duration-300 ${collapsed ? 'lg:gap-0' : ''}`}>
            <div
              className="w-10 h-10 rounded-[14px] flex items-center justify-center flex-shrink-0 shadow-md ring-1 ring-black/5 group-hover:scale-[0.96] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
              style={{ background: 'var(--brand-gradient)' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="square">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
              </svg>
            </div>
            <div className={`min-w-0 flex-1 ${railText(collapsed)}`}>
              <div className="text-[var(--text-primary)] font-bold text-base tracking-tight truncate leading-snug">{tenantDisplayName}</div>
              <div className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider leading-none mt-1">{roleTitle}</div>
            </div>
          </Link>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={toggleSidebarTheme}
              className="sidebar-hover-tint p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full hover:bg-black/5 transition-colors"
              aria-label={sidebarTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={sidebarTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              <span key={sidebarTheme} className="theme-icon-in flex">
                {sidebarTheme === 'dark' ? <Sun size={16} strokeWidth={2.3} /> : <Moon size={16} strokeWidth={2.3} />}
              </span>
            </button>
            <button
              onClick={() => setNavOpen(false)}
              className="sidebar-hover-tint lg:hidden p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full hover:bg-black/5 transition-colors"
              aria-label="Close sidebar"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>
        </div>

        {/* Navigation list */}
        <nav className={`flex-1 overflow-y-auto overflow-x-hidden py-6 space-y-7 sidebar-scroll lg:transition-[padding] lg:duration-300 ${collapsed ? 'lg:px-2 px-4' : 'px-4'}`}>
          {navCategories.map((cat, catIdx) => {
            const style = CATEGORY_STYLES[cat.name] || DEFAULT_CATEGORY_STYLE;
            const closed = !railMode && closedGroups.includes(cat.name);
            const hasActive = cat.items.some((item) => item.href === activeHref);
            const groupId = `nav-group-${catIdx}`;
            return (
            <div key={`${cat.name}:${cascade}`}>
              <button
                type="button"
                onClick={() => toggleGroup(cat.name)}
                aria-expanded={!closed}
                aria-controls={groupId}
                tabIndex={railMode ? -1 : undefined}
                style={cascade > 0 ? { animationDelay: `${catIdx * 60}ms` } : undefined}
                className={`group/header w-full px-3 py-0.5 text-left text-[11px] font-extrabold tracking-[0.1em] uppercase max-h-7 flex items-center gap-2 overflow-hidden rounded-md cursor-pointer transition-[max-height,opacity,margin,filter] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:brightness-125 ${
                  closed ? 'mb-0' : 'mb-3'
                } ${sidebarTheme === 'dark' ? style.iconTextDark : style.iconText} ${
                  collapsed ? 'lg:max-h-0 lg:mb-0 lg:opacity-0 lg:pointer-events-none' : ''
                } ${cascade > 0 ? 'nav-cascade' : ''}`}
              >
                <span
                  className={`size-1.5 shrink-0 rounded-full transition-shadow ${style.dot} ${
                    closed && hasActive ? 'ring-2 ring-current/40' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{cat.name}</span>
                <ChevronDown
                  size={14}
                  strokeWidth={2.75}
                  aria-hidden="true"
                  className={`shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${closed ? '-rotate-90' : ''}`}
                />
                <span className="h-px flex-1 bg-current opacity-20" aria-hidden="true" />
              </button>
              <div
                aria-hidden="true"
                className={`hidden justify-center overflow-hidden lg:flex lg:transition-[max-height,opacity,margin] lg:duration-300 lg:ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  collapsed ? 'lg:mb-3 lg:max-h-1 lg:opacity-100' : 'lg:mb-0 lg:max-h-0 lg:opacity-0'
                }`}
              >
                <span className={`h-1 w-6 rounded-full ${style.dot}`} />
              </div>
              <div
                id={groupId}
                inert={closed}
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  closed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
                }`}
              >
              <div className="-mx-1 min-h-0 overflow-hidden px-1 pb-1">
              <div className="space-y-1.5">
                {cat.items.map((item, itemIdx) => {
                  const isActive = item.href === activeHref;
                  const ItemIcon = item.icon || Package;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setNavOpen(false)}
                      title={collapsed ? item.label : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      style={cascade > 0 ? { animationDelay: `${catIdx * 60 + (itemIdx + 1) * 24}ms` } : undefined}
                      className={`relative flex items-center gap-3 pl-2.5 pr-3 py-2 rounded-[12px] text-sm font-semibold transition-[color,background-color,padding,gap] duration-300 group ${
                        collapsed ? 'lg:justify-center lg:gap-0 lg:px-0' : ''
                      } ${cascade > 0 ? 'nav-cascade' : ''} ${
                        isActive
                          ? `bg-gradient-to-br ${style.active} text-white! shadow-sm`
                          : 'sidebar-hover-tint text-[var(--text-secondary)]! hover:text-[var(--text-primary)]!'
                      }`}
                    >
                      {ItemIcon && (
                        <span
                          className={`flex-shrink-0 w-7 h-7 rounded-[9px] flex items-center justify-center transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-card)]/15'
                              : sidebarTheme === 'dark'
                              ? `${style.iconBgDark} ${style.iconTextDark} group-hover:brightness-110`
                              : `${style.iconBg} ${style.iconText} group-hover:brightness-95`
                          }`}
                        >
                          <ItemIcon size={15} className={isActive ? 'text-white' : ''} strokeWidth={2.3} />
                        </span>
                      )}
                      <span className={`truncate whitespace-nowrap ${railText(collapsed)}`}>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
              </div>
              </div>
            </div>
            );
          })}

          {user?.role === 'superadmin' && (
            <div className="pt-4 border-t border-[var(--border-sidebar)]">
              <div className={`px-2.5 text-[10.5px] font-bold tracking-[0.08em] text-[var(--text-muted)] uppercase mb-2 whitespace-nowrap ${railText(collapsed)}`}>
                Platform
              </div>
              <a
                href={process.env.NEXT_PUBLIC_SUPERADMIN_URL || '/super-admin'}
                title={collapsed ? 'Super Admin Portal' : undefined}
                className={`group flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-bold text-white! rounded-[12px] transition-all duration-300 ${collapsed ? 'lg:justify-center lg:gap-0 lg:px-0' : ''}`}
                style={{ background: 'var(--brand-gradient)' }}
              >
                <ShieldCheck size={16} className="text-white/80 flex-shrink-0" />
                <span className={`flex-1 whitespace-nowrap ${railText(collapsed)}`}>Super Admin Portal</span>
                <ChevronRight size={14} className={`text-white/50 group-hover:translate-x-0.5 group-hover:text-white transition-all ${collapsed ? 'lg:hidden' : ''}`} />
              </a>
            </div>
          )}
        </nav>

        {/* User profile footer */}
        <div className="p-4 border-t border-[var(--border-sidebar)] bg-[var(--bg-sidebar)]">
          <div
            className={`sidebar-hover-tint flex items-center gap-3 min-w-0 rounded-[14px] p-2 hover:bg-black/5 transition-[background-color,gap] duration-300 cursor-pointer group ${collapsed ? 'lg:justify-center lg:gap-0' : ''}`}
            title={collapsed ? (user?.full_name ?? user?.email ?? 'Admin') : undefined}
          >
            <div
              className="w-[36px] h-[36px] rounded-full text-white font-bold text-xs flex items-center justify-center flex-shrink-0 shadow-sm group-hover:scale-105 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
              style={{ background: 'var(--brand-gradient)' }}
            >
              {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${railText(collapsed)}`}>
              <div className="text-[var(--text-primary)] text-sm font-bold truncate leading-tight">
                {user?.full_name ?? user?.email ?? 'Admin'}
              </div>
              <div className="text-[var(--text-muted)] text-[11px] font-medium truncate leading-tight mt-0.5">
                {user?.email ?? roleTitle}
              </div>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className={`p-2 text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded-full transition-colors flex-shrink-0 ${railText(collapsed)} ${collapsed ? 'lg:p-0' : ''}`}
            >
              <LogOut size={16} strokeWidth={2.5} />
            </button>
          </div>
          {collapsed && (
            <button
              onClick={toggleCollapsed}
              aria-label="Expand navigation"
              title="Expand navigation"
              className="hidden lg:flex mt-2 w-full items-center justify-center p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/5 rounded-full transition-colors"
            >
              <PanelLeftOpen size={16} strokeWidth={2.3} />
            </button>
          )}
        </div>
      </aside>
      )}

      {/* Main content wrapper */}
      <div
        data-app-theme={appTheme}
        className={`flex-1 flex flex-col h-dvh min-w-0 overflow-x-hidden bg-[var(--bg-page)] text-[var(--text-primary)] ${
          isAiWorkspace ? 'overflow-hidden' : 'overflow-y-auto custom-scrollbar'
        }`}
      >
        {impersonatingTenant && (
          <div role="status" className="bg-[var(--accent-primary)] text-white px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs font-semibold sticky top-0 z-50 shadow-sm shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
              <span className="min-w-0">Impersonation mode active — acting on behalf of <strong className="text-white underline underline-offset-2 break-words">{impersonatingTenant}</strong></span>
            </div>
            <button
              type="button"
              onClick={handleExitImpersonation}
              className="bg-white/15 hover:bg-white/25 border border-white/40 text-white px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0"
            >
              Exit impersonation
            </button>
          </div>
        )}


        {/* Sticky topbar (hidden on dedicated AI workspace so only one unified header renders) */}
        {!isAiWorkspace && (
        <header className="h-16 sticky top-0 z-30 bg-[var(--bg-page)]/80 backdrop-blur-2xl border-b border-[var(--border-default)]/60 px-6 sm:px-10 flex items-center justify-between gap-4 shrink-0 transition-all">
          {/* Left section: Mobile menu button & Search */}
          <div className="flex items-center gap-4 flex-1 min-w-0">
            <button
              onClick={openNav}
              aria-label="Open navigation"
              className="lg:hidden p-2.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 transition-colors flex-shrink-0"
            >
              <Menu size={20} strokeWidth={2.5} />
            </button>

            {/* Tenant White-Label Badge */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] shadow-2xs shrink-0 max-w-[220px]" title={`Tenant: ${tenantDisplayName}`}>
              <Building2 size={13} className="text-[var(--brand-primary)] shrink-0" />
              <span className="truncate font-bold text-[var(--text-primary)]">{tenantDisplayName}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)] font-mono font-bold shrink-0">
                {config?.tenant_id ? `T-${config.tenant_id}` : 'ACTIVE'}
              </span>
            </div>

            {/* Global Search Bar */}
            <div ref={searchRef} className="relative max-w-md w-full">
              <div className="relative flex items-center group">
                <Search
                  size={16}
                  strokeWidth={2.5}
                  className="absolute left-4 text-[var(--text-muted)] pointer-events-none transition-colors group-focus-within:text-black"
                />
                <input
                  type="text"
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={e => handleSearch(e.target.value)}
                  onFocus={() => searchQuery.length >= 2 && setSearchOpen(true)}
                  className="w-full pl-11 pr-14 py-2 text-sm rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] shadow-sm focus:bg-[var(--bg-card)] focus:border-black focus:ring-4 focus:ring-black/5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
                />
                {searchLoading ? (
                  <span className="absolute right-3 text-[var(--text-muted)] text-[10px] font-semibold animate-pulse">...</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
                    title="Open command palette (⌘K)"
                    className="absolute right-2 px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--bg-card)] text-[10px] font-mono text-[var(--text-muted)] hover:text-[var(--brand-hover)] hover:border-[var(--brand-muted)] flex items-center gap-0.5 cursor-pointer shadow-2xs transition-colors"
                  >
                    ⌘K
                  </button>
                )}
              </div>

              {/* Search dropdown results */}
              {searchOpen && searchResults.length > 0 && (
                <div className="premium-bezel absolute top-full left-0 right-0 mt-2 overflow-hidden z-50 max-h-80 overflow-y-auto animate-in">
                  {searchResults.map((r, i) => (
                    <Link
                      key={i}
                      href={r.url}
                      onClick={() => { setSearchOpen(false); setSearchQuery(''); setSearchResults([]); }}
                      className="flex items-start gap-3 p-3 border-b border-slate-100 hover:bg-[var(--bg-surface)] transition-colors text-left"
                    >
                      <span className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-md flex-shrink-0 mt-0.5 ${
                        r.type === 'customer'
                          ? 'bg-[var(--accent-light)] text-[var(--accent-primary)] border border-[var(--accent-primary)]/20'
                          : 'bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)]'
                      }`}>
                        {r.type}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{r.title}</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{r.subtitle}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {searchOpen && searchResults.length === 0 && !searchLoading && searchQuery.length >= 2 && (
                <div className="premium-bezel absolute top-full left-0 right-0 mt-2 p-4 text-xs text-[var(--text-muted)] text-center z-50">
                  No results found for &ldquo;{searchQuery}&rdquo;
                </div>
              )}
            </div>
          </div>

          {/* Right section: AI Launcher, Notifications & User Role badge */}
          <div className="flex items-center gap-2.5 sm:gap-3 flex-shrink-0">
            <StaffToolsWidget variant="header" />
            {/* Notification Bell */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => { setNotifOpen(v => !v); if (!notifOpen) fetchNotifications(); }}
                className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors relative flex items-center justify-center cursor-pointer"
                aria-label="Notifications"
              >
                <Bell size={18} strokeWidth={2} />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-600 text-white font-bold text-[9px] flex items-center justify-center ring-2 ring-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* Notification Popover Panel */}
              {notifOpen && (
                <div className="premium-bezel fixed left-4 right-4 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:w-96 mt-2 overflow-hidden z-50 max-h-96 flex flex-col animate-in">
                  <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-[var(--bg-surface)]/50">
                    <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      Notifications {unreadCount > 0 && <span className="px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-700 text-[10px] font-bold">{unreadCount}</span>}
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
                      <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                        No notifications to show
                      </div>
                    ) : notifications.map(n => (
                      <div
                        key={n.id}
                        role={notificationTarget(n) ? 'link' : undefined}
                        tabIndex={notificationTarget(n) ? 0 : undefined}
                        data-notification-link={notificationTarget(n) || undefined}
                        onClick={notificationTarget(n) ? () => void openNotification(n) : undefined}
                        onKeyDown={notificationTarget(n) ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void openNotification(n); } } : undefined}
                        className={`p-3.5 transition-colors ${n.is_read ? 'bg-[var(--bg-card)]' : 'bg-[var(--brand-light)]/50'} ${notificationTarget(n) ? 'cursor-pointer hover:bg-[var(--bg-page)]' : ''}`}
                      >
                        <div className="flex items-start gap-2.5">
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-[var(--brand-primary)] flex-shrink-0 mt-1.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className={`text-xs ${n.is_read ? 'font-medium text-[var(--text-primary)]' : 'font-bold text-[var(--text-primary)]'}`}>
                              {n.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-normal">
                              {n.message}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] mt-1">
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

            <div className="h-6 w-px bg-slate-200 dark:bg-[var(--bg-card)]/10 hidden sm:block" />

            {/* User Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen(v => !v)}
                aria-expanded={profileOpen}
                aria-label="User profile menu"
                className="flex items-center gap-2 p-1 sm:pl-1.5 sm:pr-2.5 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--brand-primary)] text-[var(--text-primary)] transition-all cursor-pointer shadow-2xs"
              >
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shadow-xs shrink-0"
                  style={{ background: 'var(--brand-gradient)' }}
                >
                  {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
                </div>
                <div className="hidden sm:flex flex-col text-left leading-tight pr-1">
                  <span className="text-xs font-bold truncate max-w-[120px]">{user?.full_name ?? user?.email ?? 'Admin'}</span>
                  <span className="text-[10px] text-[var(--brand-hover)] dark:text-emerald-400 font-semibold uppercase tracking-wider">{roleTitle}</span>
                </div>
                <ChevronDown size={13} className={`hidden sm:block text-[var(--text-muted)] transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Profile Dropdown Panel */}
              {profileOpen && (
                <div className="premium-bezel absolute right-0 top-full mt-2 w-72 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl shadow-xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="p-3 border-b border-[var(--border-default)]/60 bg-[var(--bg-surface)]/50 rounded-xl mb-1.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm shrink-0"
                        style={{ background: 'var(--brand-gradient)' }}
                      >
                        {(user?.full_name ?? user?.email ?? 'A')[0].toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[var(--text-primary)] truncate">{user?.full_name ?? 'Admin'}</div>
                        <div className="text-xs text-[var(--text-muted)] truncate">{user?.email ?? ''}</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="px-2 py-0.5 rounded-full bg-[var(--brand-light)] border border-[var(--brand-muted)] text-[var(--brand-hover)] text-[10px] font-extrabold uppercase tracking-wider">
                            {roleTitle}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] font-mono">
                            {config?.tenant_id ? `ID #${config.tenant_id}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-0.5 py-1">
                    <Link
                      href="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-xl transition-colors"
                    >
                      <Settings size={15} className="text-[var(--text-muted)]" />
                      <span>Account & Settings</span>
                    </Link>
                    <Link
                      href="/support"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-xl transition-colors"
                    >
                      <LifeBuoy size={15} className="text-[var(--text-muted)]" />
                      <span>Helpdesk & Support</span>
                    </Link>
                    <button
                      type="button"
                      onClick={toggleSidebarTheme}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        {sidebarTheme === 'dark' ? <Moon size={15} className="text-[var(--text-muted)]" /> : <Sun size={15} className="text-[var(--text-muted)]" />}
                        <span>Appearance</span>
                      </div>
                      <span className="text-[11px] font-bold text-[var(--brand-hover)] dark:text-emerald-400 capitalize">{sidebarTheme}</span>
                    </button>
                  </div>

                  <div className="h-px bg-[var(--border-default)]/60 my-1 mx-1" />

                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); logout(); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors cursor-pointer"
                  >
                    <LogOut size={15} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        )}

        {/* Top Announcements Banner */}
        {visibleAnnouncements.length > 0 && (
          <div className="w-full flex flex-col gap-2 px-4 sm:px-6 pt-4 max-w-[1600px] mx-auto">
            {visibleAnnouncements.map(a => {
              const isCrit = a.severity === 'critical';
              const isWarn = a.severity === 'warning';
              const isMaint = a.severity === 'maintenance';
              const bg = isCrit
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
                : isWarn
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
                : isMaint
                ? 'bg-orange-500/10 border-orange-500/30 text-orange-800 dark:text-orange-200'
                : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-800 dark:text-indigo-200';

              const Icon = isCrit ? AlertCircle : isWarn || isMaint ? AlertTriangle : Info;

              return (
                <div
                  key={a.id}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs shadow-2xs ${bg}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon size={16} className="flex-shrink-0" />
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold tracking-tight">{a.title}</span>
                      <span className="opacity-90">{a.message}</span>
                      {a.link_url && (
                        <a
                          href={a.link_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold underline inline-flex items-center gap-1 opacity-90 hover:opacity-100"
                        >
                          {a.link_label || 'Details'} <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                  {a.is_dismissible && (
                    <button
                      onClick={() => handleDismissAnnouncement(a.id)}
                      className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 transition-colors flex-shrink-0"
                      title="Dismiss notification"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Business verification reminder (admins) */}
        {!isAiWorkspace && user?.role === 'admin' && bkycStatus && bkycStatus !== 'verified' && !bkycDismissed && !(pathname ?? '').startsWith('/business-kyc') && (
          <div className="w-full px-4 sm:px-6 pt-4 max-w-[1600px] mx-auto">
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-800 dark:text-amber-200">
              <BadgeCheck size={16} className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 font-medium">Verify your business to keep your account in good standing</span>
              <Link href="/business-kyc" className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700 transition-colors">
                {bkycStatus === 'action_needed' ? 'Review documents' : 'Start verification'}
              </Link>
              <button type="button" onClick={dismissBkyc} aria-label="Dismiss verification reminder" className="shrink-0 rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10 transition-colors">
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Middle Main Content */}
        <main
          className={
            isAiWorkspace
              ? 'flex-1 w-full min-h-0 min-w-0 flex flex-col p-0 overflow-hidden'
              : 'flex-1 max-w-[1600px] w-full mx-auto p-6 sm:p-10 lg:p-14 animate-in min-w-0 flex flex-col'
          }
        >
          <PageTransition>
            <AppThemeContext.Provider value={appTheme}>
              {blockedItem ? (
                <div className="flex flex-1 items-center justify-center py-16">
                  <div className="max-w-md rounded-2xl border border-[var(--border-subtle,rgba(128,128,128,0.25))] p-10 text-center">
                    <ShieldAlert className="mx-auto mb-4 h-10 w-10 opacity-60" aria-hidden />
                    <h2 className="text-lg font-bold">This module isn&apos;t enabled</h2>
                    {user?.role === 'admin' || user?.role === 'superadmin' ? (
                      <>
                        <p className="mt-2 text-sm opacity-70">
                          <strong>{blockedItem.name}</strong> is switched off for your organization. Turn on its module to use this section.
                        </p>
                        <Link
                          href="/plugins"
                          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                        >
                          Enable in Plugins &amp; Add-ons
                        </Link>
                      </>
                    ) : (
                      <p className="mt-2 text-sm opacity-70">
                        <strong>{blockedItem.name}</strong> is switched off for your organization. Ask your administrator to enable it.
                      </p>
                    )}
                  </div>
                </div>
              ) : children}
            </AppThemeContext.Provider>
          </PageTransition>
        </main>
      </div>
    </div>
  );
}
