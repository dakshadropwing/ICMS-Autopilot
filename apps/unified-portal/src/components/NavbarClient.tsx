'use client';

import Link from 'next/link';
import { AlertTriangle, ChevronRight, LogOut, Mail, Menu, Package, Phone, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Logo from './Logo';

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About' },
  { href: '/services', label: 'Services' },
  { href: '/track', label: 'Track Shipment' },
  { href: '/blog', label: 'Blog' },

  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact' },
];

const ADMIN_ROLES = ['superadmin', 'admin', 'operations', 'finance', 'crm'];

export default function NavbarClient() {
  const { isLoggedIn, user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { config } = useTenantConfig();
  const [navLinks, setNavLinks] = useState(NAV_LINKS);
  const [adminUrl, setAdminUrl] = useState<string>(process.env.NEXT_PUBLIC_ADMIN_URL || '/admin');

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ADMIN_URL) {
      setAdminUrl(process.env.NEXT_PUBLIC_ADMIN_URL);
    } else if (typeof window !== 'undefined' && window.location.port === '3000') {
      setAdminUrl(`${window.location.protocol}//${window.location.hostname}:3001`);
    }
  }, []);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/blog/posts`)
      .then(res => res.json())
      .then(data => {
        if (!data || data.length === 0) {
          setNavLinks(prev => prev.filter(l => l.label !== 'Blog'));
        }
      })
      .catch(() => {
        setNavLinks(prev => prev.filter(l => l.label !== 'Blog')); // hide on error just in case
      });
  }, []);

  // Escape closes the menu, matching the visible close control.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const handleLogout = () => {
    logout();
    router.push('/');
    setMobileOpen(false);
  };

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const isAdmin = ADMIN_ROLES.includes(user?.role ?? '');
  const contactEmail = config?.email ?? null;
  const contactPhone = config?.phone ?? null;

  // Admin and the field portal both ship their own chrome. The auth screens are
  // single-purpose and self-contained: the site nav pushed the sign-in card off
  // the fold, and the card's own logo already links home.
  const CHROMELESS = ['/admin', '/delivery', '/login', '/register', '/customer/login'];
  if (CHROMELESS.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  const desktopLinkClass = (href: string) =>
    `border-b-2 py-1 transition-colors ${
      isActive(href)
        ? 'border-brand font-medium text-brand'
        : 'border-transparent hover:border-brand/30 hover:text-brand'
    }`;

  const mobileLinkClass = (href: string) =>
    `flex min-h-12 items-center rounded-md px-3 text-sm transition-colors ${
      isActive(href)
        ? 'bg-brand-light font-medium text-brand'
        : 'text-ink hover:bg-brand-light/60'
    }`;

  return (
    <>
      {config?.payment_mock_mode && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-[var(--brand-primary)] px-4 py-2 text-center text-xs font-medium text-[var(--ink-deep)]"
        >
          <AlertTriangle size={13} strokeWidth={2} aria-hidden="true" />
          Payment mock mode is active. No real transactions will be processed.
        </div>
      )}

      {/* Contact strip. Kept dark so the glass navbar below has something with
          real contrast to sit against. */}
      <div className="border-b border-white/5 bg-[#0F2B13] px-4 py-2.5 text-xs text-emerald-100/90 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
            {contactEmail && (
              <a
                href={`mailto:${contactEmail}`}
                className="flex min-w-0 items-center gap-1.5 opacity-80 transition-opacity hover:opacity-100"
              >
                <Mail size={11} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{contactEmail}</span>
              </a>
            )}
            {contactPhone && (
              <a
                href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                className="flex shrink-0 items-center gap-1.5 opacity-80 transition-opacity hover:opacity-100"
              >
                <Phone size={11} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
                <span>{contactPhone}</span>
              </a>
            )}
          </div>
          <div className="hidden items-center gap-4 text-white/70 sm:flex">
            <Link href="/#rate-calculator" className="font-normal transition-colors hover:text-white">
              Get a Quote
            </Link>
            <span className="text-white/30" aria-hidden="true">
              |
            </span>
            <Link href="/contact" className="transition-colors hover:text-white">
              Contact Us
            </Link>
          </div>
        </div>
      </div>

      {/* Main navigation. glass-strong rather than glass, because this sits over
          scrolling content and page text must not bleed through it. */}
      <nav className="glass-strong sticky top-0 z-50 border-x-0 border-t-0">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-[66px] items-center justify-between">
            <Link
              href="/"
              className="flex-shrink-0 select-none"
              onClick={() => setMobileOpen(false)}
              aria-label="UniEx home"
            >
              <Logo size="md" variant="dark" priority />
            </Link>

            <div className="hidden items-center gap-6 text-sm font-normal text-ink-soft lg:flex">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive(link.href) ? 'page' : undefined}
                  className={desktopLinkClass(link.href)}
                >
                  {link.label}
                </Link>
              ))}
              {isLoggedIn && !isAdmin && (
                <Link
                  href="/dashboard"
                  aria-current={isActive('/dashboard') ? 'page' : undefined}
                  className={desktopLinkClass('/dashboard')}
                >
                  Dashboard
                </Link>
              )}
              {isAdmin && (
                <a
                  href={adminUrl}
                  className={desktopLinkClass('/admin')}
                >
                  Admin Panel
                </a>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/book"
                className="hidden min-h-11 items-center gap-1.5 whitespace-nowrap rounded-md bg-brand px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-dark active:scale-[0.98] md:inline-flex"
              >
                <Package size={14} strokeWidth={2} aria-hidden="true" />
                Book Now
              </Link>

              <div className="hidden items-center gap-2 md:flex">
                {isLoggedIn ? (
                  <>
                    {isAdmin ? (
                      <a
                        href={adminUrl}
                        className="glass-interactive flex min-h-11 items-center gap-2 rounded-md px-3 transition-colors"
                        title="Admin Panel"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-medium text-white">
                          {user?.full_name?.charAt(0)?.toUpperCase() ??
                            user?.email?.charAt(0)?.toUpperCase() ??
                            'A'}
                        </span>
                        <span className="max-w-[100px] truncate text-sm font-normal text-ink">
                          Admin
                        </span>
                      </a>
                    ) : (
                      <Link
                        href="/profile"
                        className="glass-interactive flex min-h-11 items-center gap-2 rounded-md px-3 transition-colors"
                        title="My Profile"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-medium text-white">
                          {user?.full_name?.charAt(0)?.toUpperCase() ??
                            user?.email?.charAt(0)?.toUpperCase() ??
                            'A'}
                        </span>
                        <span className="max-w-[100px] truncate text-sm font-normal text-ink">
                          {user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0]}
                        </span>
                      </Link>
                    )}
                    <button
                      onClick={handleLogout}
                      className="flex h-11 w-11 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-red-50 hover:text-red-600"
                      title="Sign out"
                      aria-label="Sign out"
                    >
                      <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="flex min-h-11 items-center px-3 text-sm font-medium text-ink-soft transition-colors hover:text-brand"
                    >
                      Customer Login
                    </Link>
                    <a
                      href={adminUrl}
                      className="flex min-h-11 items-center px-3 text-sm font-medium text-ink-soft transition-colors hover:text-brand"
                    >
                      Agent Login
                    </a>
                  </>
                )}
              </div>

              <button
                onClick={() => setMobileOpen((open) => !open)}
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav"
                aria-label="Toggle navigation"
                className="flex h-11 w-11 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-brand-light/60 lg:hidden"
              >
                {mobileOpen ? (
                  <X size={20} aria-hidden="true" />
                ) : (
                  <Menu size={20} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        {mobileOpen && (
          <div
            id="mobile-nav"
            className="glass-strong border-x-0 border-b-0 lg:hidden"
          >
            <div className="mx-auto max-h-[calc(100dvh-8rem)] max-w-7xl space-y-1 overflow-y-auto px-4 py-3">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={isActive(link.href) ? 'page' : undefined}
                  className={mobileLinkClass(link.href)}
                >
                  {link.label}
                </Link>
              ))}
              {isLoggedIn && !isAdmin && (
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className={mobileLinkClass('/dashboard')}
                >
                  Dashboard
                </Link>
              )}
              {isAdmin && (
                <a
                  href={adminUrl}
                  onClick={() => setMobileOpen(false)}
                  className={mobileLinkClass('/admin')}
                >
                  Admin Panel
                </a>
              )}

              <div className="px-3 pt-2">
                <Link
                  href="/book"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-brand text-sm font-medium text-white transition-colors hover:bg-brand-dark"
                >
                  <Package size={14} strokeWidth={2} aria-hidden="true" />
                  Book Now
                </Link>
              </div>

              <div className="mt-2 border-t border-hairline pt-3">
                {isLoggedIn ? (
                  <div className="px-3 py-2 space-y-2">
                    {isAdmin ? (
                      <a
                        href={adminUrl}
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/80 border border-gray-100 hover:bg-emerald-50/50 hover:border-emerald-200 transition-all"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-medium text-white">
                            {user?.full_name?.charAt(0)?.toUpperCase() ??
                              user?.email?.charAt(0)?.toUpperCase() ??
                              'U'}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {user?.full_name ?? user?.email}
                            </p>
                            <p className="truncate text-xs text-brand font-normal">
                              Admin Panel →
                            </p>
                          </div>
                        </div>
                        <ChevronRight size={16} className="text-gray-400" />
                      </a>
                    ) : (
                      <Link
                        href="/profile"
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/80 border border-gray-100 hover:bg-emerald-50/50 hover:border-emerald-200 transition-all"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-medium text-white">
                            {user?.full_name?.charAt(0)?.toUpperCase() ??
                              user?.email?.charAt(0)?.toUpperCase() ??
                              'U'}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {user?.full_name ?? user?.email}
                            </p>
                            <p className="truncate text-xs text-brand font-normal">
                              My Profile & Settings →
                            </p>
                          </div>
                        </div>
                        <ChevronRight size={16} className="text-gray-400" />
                      </Link>
                    )}
                    <button
                      onClick={handleLogout}
                      className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-red-100 bg-red-50/50 px-3 text-xs font-medium text-red-600 hover:bg-red-100/60 transition-colors"
                    >
                      <LogOut size={13} aria-hidden="true" /> Sign out
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 px-3 pb-2">
                    <div className="flex gap-2">
                      <Link
                        href="/login"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-12 flex-1 items-center justify-center rounded-md bg-brand text-sm font-medium text-white"
                      >
                        Customer Login
                      </Link>
                      <Link
                        href="/register"
                        onClick={() => setMobileOpen(false)}
                        className="glass glass-interactive flex min-h-12 flex-1 items-center justify-center rounded-md text-sm font-medium text-ink"
                      >
                        Register
                      </Link>
                    </div>
                    <a
                      href={adminUrl}
                      className="flex min-h-12 items-center justify-center rounded-md border border-hairline bg-white text-sm font-medium text-ink shadow-sm"
                    >
                      Agent Login
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </nav>
    </>
  );
}
