'use client';

/**
 * Persistent navigation shell.
 *
 * Previously only the dashboard had navigation and every other page fell back
 * to a lone back arrow. Now all signed-in pages render inside this shell so
 * the nav stays in the same place everywhere.
 *
 * Desktop gets a glass rail. Mobile gets a bottom bar capped at five items,
 * with the remaining destinations behind a "More" sheet.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  FileCheck,
  Headphones,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Package,
  Search,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

type NavItem = {
  href: string;
  label: string;
  icon: typeof Package;
};

const PRIMARY_NAV: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/track', label: 'Track', icon: Search },
  { href: '/shipments', label: 'Shipments', icon: Package },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
];

const SECONDARY_NAV: NavItem[] = [
  { href: '/kyc', label: 'KYC', icon: FileCheck },
  { href: '/support', label: 'Support', icon: Headphones },
  { href: '/profile', label: 'Profile', icon: User },
];

const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV];

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  title,
  actions,
  children,
}: {
  title: string;
  /** Page-level controls rendered on the right of the sticky header. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [sheetOpen, setSheetOpen] = useState(false);

  // Close the sheet on route change so it never survives navigation.
  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  // Escape closes the sheet, matching the visible close control.
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  const signOut = () => {
    logout();
    router.replace('/login');
  };

  const initial = (user?.full_name || user?.email || '?').charAt(0).toUpperCase();

  return (
    <div className="flex min-h-dvh">
      {/* Desktop rail */}
      <aside className="glass-strong sticky top-0 hidden h-dvh w-64 shrink-0 flex-col md:flex">
        <div className="flex items-center gap-3 px-5 py-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-none bg-accent/15">
            <Package className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight text-foreground">UNiEx Portal</p>
            <p className="truncate text-xs text-muted-foreground">
              {user?.full_name || user?.email || 'Signed in'}
            </p>
          </div>
        </div>

        <nav aria-label="Main" className="flex-1 space-y-1 px-3">
          {ALL_NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`focus-ring flex min-h-11 items-center gap-3 rounded-none px-3 text-sm transition-colors ${
                  active
                    ? 'bg-accent/15 font-medium text-accent'
                    : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Sign out is kept apart from the nav list so it is never mis-tapped. */}
        <div className="px-3 pb-6 pt-4">
          <button
            onClick={signOut}
            className="focus-ring flex min-h-11 w-full items-center gap-3 rounded-none px-3 text-sm text-muted-foreground transition-colors hover:bg-danger-surface hover:text-danger"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-strong sticky top-0 z-20 flex min-h-16 items-center gap-4 px-5">
          <h1 className="truncate text-base font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
          <Link
            href="/profile"
            aria-label="Profile"
            className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-accent/15 text-sm font-medium text-accent md:hidden"
          >
            {initial}
          </Link>
        </header>

        {/* Bottom padding reserves room for the mobile bar so content is never
            hidden behind it. */}
        <main className="flex-1 px-5 pb-28 pt-6 md:pb-10">{children}</main>
      </div>

      {/* Mobile bar, capped at five destinations */}
      <nav
        aria-label="Main"
        className="glass-strong fixed inset-x-0 bottom-0 z-30 flex md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {PRIMARY_NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`focus-ring flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${
                active ? 'font-medium text-accent' : 'text-muted-foreground'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
        <button
          onClick={() => setSheetOpen(true)}
          aria-expanded={sheetOpen}
          aria-haspopup="dialog"
          className={`focus-ring flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${
            SECONDARY_NAV.some((item) => isActive(pathname, item.href))
              ? 'font-medium text-accent'
              : 'text-muted-foreground'
          }`}
        >
          <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          More
        </button>
      </nav>

      {sheetOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            aria-label="Close menu"
            onClick={() => setSheetOpen(false)}
            className="absolute inset-0 bg-foreground/25"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More destinations"
            className="glass-strong absolute inset-x-0 bottom-0 rounded-none p-5"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-4 flex items-center justify-between">
              <p className="text-sm font-semibold tracking-tight text-foreground">More</p>
              <button
                onClick={() => setSheetOpen(false)}
                aria-label="Close menu"
                className="focus-ring flex h-11 w-11 items-center justify-center rounded-none text-muted-foreground"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              {SECONDARY_NAV.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="focus-ring flex min-h-12 items-center gap-3 rounded-none px-3 text-sm text-foreground"
                >
                  <Icon className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                  {label}
                </Link>
              ))}
              <button
                onClick={signOut}
                className="focus-ring mt-2 flex min-h-12 w-full items-center gap-3 rounded-none px-3 text-sm text-danger"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Full-page loading state shown while the session is being resolved. */
export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-6" aria-busy="true">
      <div className="glass w-full max-w-sm space-y-4 rounded-none p-6">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton h-3 w-full" />
        <div className="skeleton h-3 w-3/4" />
      </div>
    </div>
  );
}
