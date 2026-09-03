'use client';

import Link from "next/link";
import { Phone, Mail, LogOut, Menu, X, Package } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import Logo from "./Logo";
import { useTenantConfig } from "@/contexts/TenantConfigContext";

const NAV_LINKS = [
  { href: '/',          label: 'Home' },
  { href: '/about',     label: 'About' },
  { href: '/services',  label: 'Services' },
  { href: '/track',     label: 'Track Shipment' },
  { href: '/faq',       label: 'FAQ' },
  { href: '/contact',   label: 'Contact' },
];

const ADMIN_ROLES = ['superadmin', 'admin', 'operations', 'finance', 'crm'];

export default function NavbarClient() {
  const { isLoggedIn, user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    router.push('/');
    setMobileOpen(false);
  };

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const isAdmin = ADMIN_ROLES.includes(user?.role ?? '');

  const { config } = useTenantConfig();
  const contactEmail = config?.email ?? null;
  const contactPhone = config?.phone ?? null;

  // Hide the global Navbar on admin pages since they have their own dedicated layout
  // The field portal likewise has its own header and bottom tab bar.
  if (pathname.startsWith('/admin') || pathname.startsWith('/delivery')) {
    return null;
  }

  return (
    <>
      {config?.payment_mock_mode && (
        <div className="bg-amber-500 text-amber-950 text-xs font-bold py-1.5 px-4 text-center">
          ⚠️ PAYMENT MOCK MODE ACTIVE. No real transactions will be processed.
        </div>
      )}
      {/* ── Topbar ──────────────────────────────────────────────────────── */}
      <div className="bg-[#0F2B13] text-emerald-100/90 text-xs py-2.5 px-6 border-b border-white/5">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-5">
            {contactEmail && (
              <a
                href={`mailto:${contactEmail}`}
                className="flex items-center gap-1.5 opacity-80 hover:opacity-100 transition-opacity"
              >
                <Mail size={11} strokeWidth={1.8} />
                <span>{contactEmail}</span>
              </a>
            )}
            {contactPhone && (
              <a
                href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                className="flex items-center gap-1.5 opacity-80 hover:opacity-100 transition-opacity"
              >
                <Phone size={11} strokeWidth={1.8} />
                <span>{contactPhone}</span>
              </a>
            )}
          </div>
          <div className="hidden sm:flex items-center gap-4 text-white/70">
            <Link href="/#rate-calculator" className="hover:text-white transition-colors font-medium">
              Get a Quote
            </Link>
            <span className="text-white/30">|</span>
            <Link href="/contact" className="hover:text-white transition-colors">
              Contact Us
            </Link>
          </div>
        </div>
      </div>

      {/* ── Main Navbar ─────────────────────────────────────────────────── */}
      <nav className="bg-white/80 backdrop-blur-xl border-b border-gray-100 sticky top-0 z-50 shadow-[var(--shadow-card)] transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-[66px]">

            {/* Logo */}
            <Link
              href="/"
              className="flex-shrink-0 select-none"
              onClick={() => setMobileOpen(false)}
              aria-label="UniEx home"
            >
              <Logo size="md" variant="dark" />
            </Link>

            {/* Desktop nav links */}
            <div className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#6B716B]">
              {NAV_LINKS.map(link => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`transition-colors py-1 border-b-2 ${
                    isActive(link.href)
                      ? 'text-[var(--brand-blue, #2C6E35)] font-semibold border-[var(--brand-blue, #2C6E35)]'
                      : 'border-transparent hover:text-[var(--brand-blue, #2C6E35)] hover:border-[var(--brand-blue, #2C6E35)]/30'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              {isLoggedIn && !isAdmin && (
                <Link
                  href="/dashboard"
                  className={`transition-colors py-1 border-b-2 ${
                    isActive('/dashboard')
                      ? 'text-[var(--brand-blue, #2C6E35)] font-semibold border-[var(--brand-blue, #2C6E35)]'
                      : 'border-transparent hover:text-[var(--brand-blue, #2C6E35)] hover:border-[var(--brand-blue, #2C6E35)]/30'
                  }`}
                >
                  Dashboard
                </Link>
              )}
              {isAdmin && (
                <Link
                  href="/admin"
                  className={`transition-colors py-1 border-b-2 ${
                    isActive('/admin')
                      ? 'text-[var(--brand-blue, #2C6E35)] font-semibold border-[var(--brand-blue, #2C6E35)]'
                      : 'border-transparent hover:text-[var(--brand-blue, #2C6E35)] hover:border-[var(--brand-blue, #2C6E35)]/30'
                  }`}
                >
                  Admin Panel
                </Link>
              )}
            </div>

            {/* Right side */}
            <div className="flex items-center gap-3">
              {/* Book Now CTA — desktop */}
              <Link
                href="/book"
                className="hidden md:inline-flex items-center gap-1.5 bg-[var(--brand-blue,#2C6E35)] hover:bg-[var(--brand-blue-dark,#1A4A22)] text-[var(--brand-blue-text,#ffffff)] text-sm font-bold px-5 py-2.5 rounded-xl transition-all duration-200 shadow-md hover:shadow-lg hover:-translate-y-0.5 whitespace-nowrap active:scale-95"
              >
                <Package size={15} strokeWidth={2.2} />
                Book Now
              </Link>

              {/* User controls — desktop */}
              <div className="hidden md:flex items-center gap-2">
                {isLoggedIn ? (
                  <>
                    <Link
                      href={isAdmin ? "/admin" : "/profile"}
                      className="flex items-center gap-2 hover:bg-[#F8FAF8] px-3 py-2 rounded-lg transition-colors"
                      title={isAdmin ? "Admin Panel" : "My Profile"}
                    >
                      <div className="w-7 h-7 bg-[var(--brand-blue, #2C6E35)] rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0">
                        {user?.full_name?.charAt(0)?.toUpperCase() ?? user?.email?.charAt(0)?.toUpperCase() ?? 'A'}
                      </div>
                      <span className="text-sm font-medium text-[#171A17] max-w-[100px] truncate">
                        {user?.role === 'superadmin' ? 'Admin' : (user?.full_name?.split(' ')[0] ?? user?.email?.split('@')[0])}
                      </span>
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="text-[#9CA39C] hover:text-red-500 p-2 rounded-lg transition-colors"
                      title="Sign Out"
                      aria-label="Sign out"
                    >
                      <LogOut size={15} strokeWidth={1.8} />
                    </button>
                  </>
                ) : (
                  <Link
                    href="/login"
                    className="text-sm font-semibold text-[#6B716B] hover:text-[var(--brand-blue, #2C6E35)] px-3 py-2 transition-colors"
                  >
                    Sign In
                  </Link>
                )}
              </div>

              {/* Mobile hamburger */}
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className="lg:hidden p-2 rounded-lg text-[#6B716B] hover:bg-[#F8FAF8] transition-colors"
                aria-label="Toggle navigation"
              >
                {mobileOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>
        </div>

        {/* ── Mobile Menu ─────────────────────────────────────────────────── */}
        {mobileOpen && (
          <div className="lg:hidden bg-white border-t border-[#E5E8E5]">
            <div className="max-w-7xl mx-auto px-4 py-3 space-y-0.5">
              {NAV_LINKS.map(link => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                    isActive(link.href)
                      ? 'bg-[#EAF5EB] text-[var(--brand-blue, #2C6E35)] font-semibold'
                      : 'text-[#171A17] hover:bg-[#F8FAF8]'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              {isLoggedIn && !isAdmin && (
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                    isActive('/dashboard')
                      ? 'bg-[#EAF5EB] text-[var(--brand-blue, #2C6E35)] font-semibold'
                      : 'text-[#171A17] hover:bg-[#F8FAF8]'
                  }`}
                >
                  Dashboard
                </Link>
              )}
              {isAdmin && (
                <Link
                  href="/admin"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                    isActive('/admin')
                      ? 'bg-[#EAF5EB] text-[var(--brand-blue, #2C6E35)] font-semibold'
                      : 'text-[#171A17] hover:bg-[#F8FAF8]'
                  }`}
                >
                  Admin Panel
                </Link>
              )}

              {/* Book Now CTA — mobile */}
              <div className="px-3 pt-2">
                <Link
                  href="/book"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-center gap-2 w-full bg-[var(--brand-blue,#2C6E35)] hover:bg-[var(--brand-blue-dark,#1A4A22)] text-[var(--brand-blue-text,#ffffff)] font-bold py-3 rounded-xl text-sm transition-all duration-200 shadow-sm active:scale-[0.98]"
                >
                  <Package size={15} strokeWidth={2.2} />
                  Book Now
                </Link>
              </div>

              <div className="border-t border-[#E5E8E5] pt-3 mt-2">
                {isLoggedIn ? (
                  <div className="flex items-center justify-between px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 bg-[var(--brand-blue, #2C6E35)] rounded-full flex items-center justify-center text-white text-sm font-bold">
                        {user?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[#171A17]">
                          {user?.full_name ?? user?.email}
                        </p>
                        <p className="text-xs text-[#9CA39C]">{user?.email}</p>
                      </div>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="text-red-500 text-sm font-semibold flex items-center gap-1"
                    >
                      <LogOut size={13} /> Sign Out
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2 px-3 pb-1">
                    <Link
                      href="/login"
                      onClick={() => setMobileOpen(false)}
                      className="flex-1 bg-[var(--brand-blue, #2C6E35)] text-white text-center py-3 rounded-lg font-semibold text-sm"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/register"
                      onClick={() => setMobileOpen(false)}
                      className="flex-1 border border-[#E5E8E5] text-[#171A17] text-center py-3 rounded-lg font-semibold text-sm hover:bg-[#F8FAF8]"
                    >
                      Register
                    </Link>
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
