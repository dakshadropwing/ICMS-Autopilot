'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getApiBaseUrl } from '@/lib/api';

const ADMIN_PANEL_ROLES = ['admin', 'superadmin', 'operations', 'finance', 'pickup_executive', 'driver', 'crm'];

const NAV_CATEGORIES = [
  {
    name: 'CRM & Sales',
    items: [
      { href: '/crm',           label: 'Dashboard' },
      { href: '/crm/leads',     label: 'Leads & Prospects' },
      { href: '/crm/pipeline',  label: 'Pipeline' },
      { href: '/crm/followups', label: 'Follow-ups' },
      { href: '/crm/tasks',     label: 'Sales Tasks' },
      { href: '/crm/quotes',    label: 'Quotations' },
      { href: '/crm/reports',   label: 'CRM Analytics' },
    ],
  },
  {
    name: 'Operations',
    items: [
      { href: '/',               label: 'Overview' },
      { href: '/shipments',      label: 'Shipments' },
      { href: '/booking',        label: 'New Booking' },
      { href: '/pickup',         label: 'Pending Pickups' },
      { href: '/pickup-executives', label: 'Pickup Executives' },
      { href: '/pickup-ops',     label: 'Pickup Console' },
      { href: '/tracking',       label: 'Tracking' },
      { href: '/ops',            label: 'Ops Console' },
      { href: '/reports/day-end',label: 'Day-End Report' },
    ],
  },
  {
    name: 'Finance',
    items: [
      { href: '/pricing',  label: 'Pricing & Rates' },
      { href: '/invoices', label: 'Invoices' },
      { href: '/payments', label: 'Payments' },
      { href: '/reports',  label: 'Financial Reports' },
    ],
  },
  {
    name: 'Master Data',
    items: [
      { href: '/master/senders',   label: 'Sender Addresses' },
      { href: '/master/receivers', label: 'Receiver Addresses' },
    ],
  },
  {
    name: 'People',
    items: [
      { href: '/customers', label: 'Customers' },
      { href: '/staff',     label: 'Staff' },
      { href: '/kyc',       label: 'KYC Queue' },
    ],
  },
  {
    name: 'Content & System',
    items: [
      { href: '/coupons',  label: 'Coupons' },
      { href: '/cms',      label: 'CMS' },
      { href: '/media',    label: 'Media Library' },
      { href: '/support',  label: 'Support Desk' },
      { href: '/settings', label: 'Settings' },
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
  }, [loading, isLoggedIn, user, router, impersonationPending]);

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg-page)' }}>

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
            {NAV_CATEGORIES.map(cat => (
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
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setNavOpen(false)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        padding: '0.375rem 0.625rem',
                        fontSize: '0.8125rem',
                        fontWeight: isActive ? 600 : 400,
                        color: isActive ? '#f9fafb' : '#9ca3af',
                        borderRadius: '2px',
                        borderLeft: isActive ? '2px solid #1d4ed8' : '2px solid transparent',
                        background: isActive ? '#1f2937' : 'transparent',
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
            padding: '0 1.5rem',
            height: 48,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: 20,
            flexShrink: 0,
          }}>
            {/* Mobile menu toggle */}
            <button
              onClick={() => setNavOpen(true)}
              aria-label="Open navigation"
              style={{
                display: 'none',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                padding: '0.25rem',
              }}
              className="mobile-menu-btn"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6"/>
                <line x1="3" y1="12" x2="21" y2="12"/>
                <line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </button>

            {/* Breadcrumb / page path */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{tenantDisplayName}</span>
              {pathname !== '/' && (
                <>
                  <span>/</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    {pathname.split('/').filter(Boolean).map((s: string) =>
                      s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')
                    ).join(' / ')}
                  </span>
                </>
              )}
            </div>

            {/* Right side actions */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </span>
              <div style={{
                height: 16,
                width: 1,
                background: 'var(--border-default)',
              }} />
              <span style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: 'var(--brand-primary)',
                background: 'var(--brand-muted)',
                padding: '0.125rem 0.5rem',
                borderRadius: '2px',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}>
                {roleTitle}
              </span>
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
