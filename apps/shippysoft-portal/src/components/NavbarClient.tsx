'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Package,
  Phone,
  Search,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenantConfig } from '@/contexts/TenantConfigContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { walletApi } from '@/lib/api';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { config, isShippySoft } = useTenantConfig();
  const portalName = config?.branding?.white_label_portal_name || config?.company_name || (isShippySoft ? 'Shippy Soft' : 'ICMS-AUTOPILOT');
  const { hasFeature } = useFeatureFlags();
  const showWallet = isLoggedIn && user?.role === 'customer' && hasFeature('wallet');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [navLinks, setNavLinks] = useState(NAV_LINKS);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Track window scroll for elevated glassmorphism
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 15);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Refresh the wallet balance shown in the menu whenever a menu is opened.
  useEffect(() => {
    if (!showWallet || !(userDropdownOpen || mobileOpen)) return;
    let cancelled = false;
    walletApi.getBalance()
      .then((w) => { if (!cancelled) setWalletBalance(w.balance); })
      .catch(() => { if (!cancelled) setWalletBalance(null); });
    return () => { cancelled = true; };
  }, [showWallet, userDropdownOpen, mobileOpen]);

  // Filter Blog if empty
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/blog/posts`)
      .then((res) => res.json())
      .then((data) => {
        if (!data || data.length === 0) {
          setNavLinks((prev) => prev.filter((l) => l.label !== 'Blog'));
        }
      })
      .catch(() => {
        setNavLinks((prev) => prev.filter((l) => l.label !== 'Blog'));
      });
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Escape closes menus
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        setUserDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = () => {
    logout();
    setUserDropdownOpen(false);
    setMobileOpen(false);
    router.push('/');
  };

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const contactEmail = config?.email ?? null;
  const contactPhone = config?.phone ?? null;

  // Chromeless auth routes
  const CHROMELESS = ['/login', '/register'];
  if (CHROMELESS.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  const userDisplayName = user?.full_name || user?.email?.split('@')[0] || 'My Account';
  const userInitials = (
    user?.full_name?.charAt(0) ||
    user?.email?.charAt(0) ||
    'U'
  ).toUpperCase();

  return (
    <header className="print:hidden relative z-50">
      {config?.payment_mock_mode && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-[var(--brand-primary)] px-4 py-2 text-center text-xs font-semibold text-[var(--ink-deep)] border-b border-brand-dark/20"
        >
          <AlertTriangle size={13} strokeWidth={2.5} aria-hidden="true" />
          <span>Payment mock mode active — no live charges will be billed.</span>
        </div>
      )}

      {/* Top Utility Strip: Dark Navy Brand */}
      <div className="border-b border-blue-950/60 bg-[var(--brand-surface-dark,#071328)] px-4 py-2 text-xs text-blue-100 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-200">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-yellow-400"></span>
              </span>
              <span className="hidden sm:inline">Daily Flights Ex-Chennai &amp; Bengaluru ·</span> 100% Doorstep Pickup &amp; Customs Support
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-x-4 text-xs font-semibold">
            {contactPhone && (
              <a
                href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                className="flex items-center gap-1.5 text-blue-200 hover:text-yellow-400 transition-colors"
              >
                <Phone size={12} className="text-yellow-400" />
                <span>{contactPhone}</span>
              </a>
            )}
            {contactEmail && (
              <a
                href={`mailto:${contactEmail}`}
                className="hidden md:flex items-center gap-1.5 text-blue-200 hover:text-yellow-400 transition-colors font-medium"
              >
                <Mail size={12} className="text-yellow-400" />
                <span>{contactEmail}</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Main Elevated Glass Navbar */}
      <nav
        className={`sticky top-0 transition-all duration-300 ${
          scrolled
            ? 'bg-white/95 backdrop-blur-xl border-b border-gray-200/80 shadow-xs py-2.5'
            : 'bg-white/90 backdrop-blur-md border-b border-gray-150/70 py-3'
        }`}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4">
            {/* Logo */}
            <Link
              href="/"
              className="flex-shrink-0 select-none transition-transform hover:opacity-95"
              onClick={() => setMobileOpen(false)}
              aria-label={`${portalName} Home`}
            >
              <Logo size="md" variant="dark" priority />
            </Link>

            {/* Desktop Center Navigation Pill Strip */}
            <div className="hidden lg:flex items-center gap-1 bg-slate-50/90 p-1.5 rounded-full border border-slate-200/80 shadow-2xs">
              {navLinks.map((link) => {
                const active = isActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative px-4 py-1.5 rounded-full text-sm transition-all duration-200 ${
                      active
                        ? 'bg-white text-brand font-extrabold shadow-2xs ring-1 ring-black/5'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/70 font-semibold'
                    }`}
                  >
                    {link.label === 'Track Shipment' ? (
                      <span className="flex items-center gap-1.5">
                        <Search size={13} className={active ? 'text-brand' : 'text-slate-400'} />
                        {link.label}
                      </span>
                    ) : (
                      link.label
                    )}
                  </Link>
                );
              })}

              {isLoggedIn && (
                <Link
                  href="/dashboard"
                  aria-current={isActive('/dashboard') ? 'page' : undefined}
                  className={`relative px-4 py-1.5 rounded-full text-sm transition-all duration-200 flex items-center gap-1.5 ${
                    isActive('/dashboard')
                      ? 'bg-white text-brand font-extrabold shadow-2xs ring-1 ring-black/5'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/70 font-semibold'
                  }`}
                >
                  <LayoutDashboard size={13} className={isActive('/dashboard') ? 'text-brand' : 'text-slate-400'} />
                  <span>Dashboard</span>
                </Link>
              )}
            </div>

            {/* Right Action Island */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Primary Book Now CTA */}
              <Link
                href="/book"
                className="group relative hidden md:inline-flex items-center gap-2 overflow-hidden rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-all duration-300 hover:bg-brand-dark hover:shadow-md hover:shadow-brand/20 active:scale-95"
              >
                <Package size={15} className="text-yellow-300 transition-transform duration-300 group-hover:scale-110" />
                <span>Book Now</span>
                <ArrowRight size={13} className="text-white/80 transition-transform duration-300 group-hover:translate-x-0.5" />
              </Link>

              {/* User Profile or Login */}
              {isLoggedIn ? (
                <div className="relative hidden md:block" ref={dropdownRef}>
                  <button
                    type="button"
                    onClick={() => setUserDropdownOpen((v) => !v)}
                    className={`flex items-center gap-2 rounded-full border p-1 pl-1.5 pr-3 transition-all cursor-pointer ${
                      userDropdownOpen
                        ? 'border-brand bg-brand-light/40 shadow-xs ring-2 ring-brand/10'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/80 shadow-2xs'
                    }`}
                    aria-expanded={userDropdownOpen}
                    aria-label="User account menu"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-white shadow-2xs">
                      {userInitials}
                    </span>
                    <span className="max-w-[120px] truncate text-sm font-bold text-ink">
                      {userDisplayName}
                    </span>
                    <ChevronDown
                      size={13}
                      className={`text-slate-400 transition-transform duration-200 ${
                        userDropdownOpen ? 'rotate-180 text-brand' : ''
                      }`}
                    />
                  </button>

                  {/* Dropdown Floating Card */}
                  <AnimatePresence>
                    {userDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.96 }}
                        transition={{ duration: 0.15, ease: 'easeOut' }}
                        className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-xl backdrop-blur-xl z-50"
                      >
                        {/* User Brief */}
                        <div className="rounded-xl bg-slate-50/90 p-3 mb-1 border border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white shadow-2xs">
                              {userInitials}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {user?.full_name || 'Customer Account'}
                              </p>
                              <p className="truncate text-xs text-slate-500 font-normal">
                                {user?.email}
                              </p>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between border-t border-slate-200/60 pt-2 text-xs">
                            <span className="font-semibold text-blue-800 bg-blue-100/80 px-2 py-0.5 rounded-md text-[11px]">
                              ✓ Verified Customer
                            </span>
                            <span className="text-slate-500 font-medium capitalize text-[11px]">
                              {user?.role || 'User'}
                            </span>
                          </div>
                        </div>

                        {/* Navigation Links */}
                        <div className="space-y-0.5">
                          <Link
                            href="/dashboard"
                            onClick={() => setUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-800 rounded-lg hover:bg-brand-light/70 hover:text-brand transition-colors"
                          >
                            <LayoutDashboard size={14} className="text-slate-500" />
                            <span>My Dashboard</span>
                          </Link>
                          {showWallet && (
                            <Link
                              href="/dashboard/wallet"
                              onClick={() => setUserDropdownOpen(false)}
                              className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-800 rounded-lg hover:bg-brand-light/70 hover:text-brand transition-colors"
                            >
                              <Wallet size={14} className="text-slate-500" />
                              <span className="flex-1">{portalName} Wallet</span>
                              {walletBalance !== null && (
                                <span className="tabular-nums font-bold text-blue-800 bg-blue-100/80 px-2 py-0.5 rounded-md text-[11px]">
                                  ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              )}
                            </Link>
                          )}
                          <Link
                            href="/track"
                            onClick={() => setUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-800 rounded-lg hover:bg-brand-light/70 hover:text-brand transition-colors"
                          >
                            <Search size={14} className="text-slate-500" />
                            <span>Track Shipments</span>
                          </Link>
                          <Link
                            href="/profile"
                            onClick={() => setUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-800 rounded-lg hover:bg-brand-light/70 hover:text-brand transition-colors"
                          >
                            <UserIcon size={14} className="text-slate-500" />
                            <span>Profile &amp; Address Book</span>
                          </Link>
                        </div>

                        <div className="my-1 border-t border-slate-100" />

                        {/* Sign Out */}
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50/80 rounded-lg transition-colors cursor-pointer"
                        >
                          <LogOut size={14} />
                          <span>Sign Out</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <div className="hidden md:flex items-center gap-1.5">
                  <Link
                    href="/login"
                    className="px-4 py-2 text-xs font-semibold rounded-full text-ink hover:text-brand hover:bg-brand-light/50 transition-colors"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    className="px-4 py-2 text-xs font-semibold rounded-full border border-gray-200 bg-gray-50/80 text-ink hover:border-brand/40 hover:text-brand hover:bg-white transition-colors shadow-2xs"
                  >
                    Register
                  </Link>
                </div>
              )}

              {/* Mobile Drawer Hamburger Button */}
              <button
                type="button"
                onClick={() => setMobileOpen((open) => !open)}
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav"
                aria-label="Toggle navigation menu"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-all hover:bg-slate-100 hover:text-slate-900 shadow-2xs lg:hidden cursor-pointer"
              >
                {mobileOpen ? <X size={20} strokeWidth={2.5} /> : <Menu size={20} strokeWidth={2.5} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Drawer Overlay */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              id="mobile-nav"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              className="lg:hidden border-t border-slate-200/90 bg-white/95 backdrop-blur-2xl shadow-xl overflow-hidden"
            >
              <div className="mx-auto max-h-[calc(100dvh-7rem)] space-y-1.5 overflow-y-auto px-4 py-4">
                {/* Book Now Button Mobile */}
                <div className="mb-3">
                  <Link
                    href="/book"
                    onClick={() => setMobileOpen(false)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3.5 text-sm font-bold text-white shadow-xs hover:bg-brand-dark active:scale-[0.99] transition-all min-h-12"
                  >
                    <Package size={16} className="text-yellow-300" />
                    <span>Book Shipment Now</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>

                {/* Nav Links */}
                <div className="space-y-1">
                  {navLinks.map((link) => {
                    const active = isActive(link.href);
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={`flex min-h-12 items-center justify-between rounded-xl px-4 text-sm font-semibold transition-all ${
                          active
                            ? 'bg-brand-light text-brand shadow-2xs font-bold ring-1 ring-brand/15'
                            : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span>{link.label}</span>
                        {active && <ChevronRight size={16} className="text-brand" />}
                      </Link>
                    );
                  })}
                  {isLoggedIn && (
                    <>
                      <Link
                        href="/dashboard"
                        onClick={() => setMobileOpen(false)}
                        className={`flex min-h-12 items-center justify-between rounded-xl px-4 text-sm font-semibold transition-all ${
                          isActive('/dashboard')
                            ? 'bg-brand-light text-brand shadow-2xs font-bold ring-1 ring-brand/15'
                            : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <LayoutDashboard size={16} className={isActive('/dashboard') ? 'text-brand' : 'text-slate-500'} />
                          Dashboard
                        </span>
                        {isActive('/dashboard') && <ChevronRight size={16} className="text-brand" />}
                      </Link>
                      {showWallet && (
                        <Link
                          href="/dashboard/wallet"
                          onClick={() => setMobileOpen(false)}
                          className={`flex min-h-12 items-center justify-between rounded-xl px-4 text-sm font-semibold transition-all ${
                            isActive('/dashboard/wallet')
                              ? 'bg-brand-light text-brand shadow-2xs font-bold ring-1 ring-brand/15'
                              : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Wallet size={16} className={isActive('/dashboard/wallet') ? 'text-brand' : 'text-slate-500'} />
                            Wallet
                          </span>
                          {walletBalance !== null && (
                            <span className="tabular-nums text-xs font-bold text-blue-800">
                              ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          )}
                        </Link>
                      )}
                    </>
                  )}
                </div>

                {/* User section mobile */}
                <div className="mt-4 border-t border-slate-150 pt-3">
                  {isLoggedIn ? (
                    <div className="space-y-2">
                      <Link
                        href="/profile"
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200"
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white shadow-2xs">
                            {userInitials}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-900">{userDisplayName}</p>
                            <p className="truncate text-xs text-brand font-medium">My Profile &amp; Settings →</p>
                          </div>
                        </div>
                        <ChevronRight size={16} className="text-slate-400" />
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-red-200 bg-red-50/70 text-xs font-bold text-red-600 hover:bg-red-100 min-h-11 cursor-pointer"
                      >
                        <LogOut size={14} />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Link
                        href="/login"
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-center py-3 rounded-xl bg-brand text-sm font-bold text-white shadow-xs min-h-11 hover:bg-brand-dark transition-all"
                      >
                        Login
                      </Link>
                      <Link
                        href="/register"
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-center py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-800 hover:bg-white min-h-11 transition-all"
                      >
                        Register
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  );
}
