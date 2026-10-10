'use client';

import Link from 'next/link';
import { AlertTriangle, ChevronRight, LogOut, Mail, Menu, Moon, Package, Phone, Sun, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useTheme } from '@/contexts/ThemeContext';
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

export default function NavbarClient() {
  const { isLoggedIn, user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { config } = useTenantConfig();
  const [navLinks, setNavLinks] = useState(NAV_LINKS);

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

  const contactEmail = config?.email ?? null;
  const contactPhone = config?.phone ?? null;

  // The auth screens are single-purpose and self-contained
  const CHROMELESS = ['/login', '/register'];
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
              <Logo size="md" variant={theme === 'dark' ? 'light' : 'dark'} priority />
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
              {isLoggedIn && (
                <Link
                  href="/dashboard"
                  aria-current={isActive('/dashboard') ? 'page' : undefined}
                  className={desktopLinkClass('/dashboard')}
                >
                  Dashboard
                </Link>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {/* Theme Toggle Button (Desktop & Tablet) */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-md border border-hairline bg-surface text-ink transition-all hover:bg-canvas hover:border-brand/40 cursor-pointer shadow-2xs"
              >
                {theme === 'dark' ? (
                  <Sun size={17} strokeWidth={2} className="text-amber-400 transition-transform duration-300 hover:rotate-45" />
                ) : (
                  <Moon size={17} strokeWidth={2} className="text-ink-soft transition-transform duration-300 hover:-rotate-12" />
                )}
              </button>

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
                    <Link
                      href="/profile"
                      className="glass-interactive flex min-h-11 items-center gap-2 rounded-md px-3 transition-colors"
                      title="My Profile"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-medium text-white">
                        {user?.full_name?.charAt(0)?.toUpperCase() ??
                          user?.email?.charAt(0)?.toUpperCase() ??
                          'U'}
                      </span>
                      <span className="max-w-[100px] truncate text-sm font-normal text-ink">
                        {user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0]}
                      </span>
                    </Link>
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
                      className="flex min-h-11 items-center px-4 py-2 text-sm font-medium rounded-lg text-ink hover:text-brand hover:bg-brand/5 transition-colors"
                    >
                      Login
                    </Link>
                  </>
                )}
              </div>

              {/* Theme Toggle Button (Mobile Topbar) */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="flex sm:hidden h-10 w-10 items-center justify-center rounded-md border border-hairline bg-surface text-ink transition-colors hover:bg-canvas cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun size={17} strokeWidth={2} className="text-amber-400" />
                ) : (
                  <Moon size={17} strokeWidth={2} className="text-ink-soft" />
                )}
              </button>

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
              {isLoggedIn && (
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className={mobileLinkClass('/dashboard')}
                >
                  Dashboard
                </Link>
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

              {/* Mobile Drawer Appearance Toggle */}
              <div className="mx-3 mt-3 flex items-center justify-between border-t border-hairline pt-3">
                <span className="text-xs font-semibold text-ink-soft uppercase tracking-wider">Appearance</span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center gap-2 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand/40"
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun size={14} strokeWidth={2} className="text-amber-400" />
                      <span>Light Mode</span>
                    </>
                  ) : (
                    <>
                      <Moon size={14} strokeWidth={2} className="text-ink-soft" />
                      <span>Dark Mode</span>
                    </>
                  )}
                </button>
              </div>

              <div className="mt-2 border-t border-hairline pt-3">
                {isLoggedIn ? (
                  <div className="px-3 py-2 space-y-2">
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
                        Login
                      </Link>
                      <Link
                        href="/register"
                        onClick={() => setMobileOpen(false)}
                        className="glass glass-interactive flex min-h-12 flex-1 items-center justify-center rounded-md text-sm font-medium text-ink"
                      >
                        Register
                      </Link>
                    </div>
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
