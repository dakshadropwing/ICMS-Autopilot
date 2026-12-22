'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getApiBaseUrl } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { canSeeNavItem } from '@/lib/navAccess';
import { Search, ArrowRight, Loader2, Command } from 'lucide-react';

interface EntityResult {
  type: string;
  id: number;
  title: string;
  subtitle: string;
  url: string;
}

interface PaletteItem {
  kind: 'nav' | 'entity';
  label: string;
  sublabel?: string;
  href: string;
}

// Flattened once here rather than imported from layout.tsx, so this
// component has no dependency on the nav's internal category shape and
// can't accidentally break if that list is restructured later. `roles`
// mirrors the sidebar's own per-item gating (see @/lib/navAccess and
// (portal)/layout.tsx's NAV_CATEGORIES) so ⌘K search can't surface a page
// the sidebar deliberately hides for the signed-in role.
const NAV_PAGES: { label: string; href: string; group: string; roles?: string[] }[] = [
  { label: 'Overview', href: '/', group: 'Operations', roles: ['operations'] },
  { label: 'Shipments', href: '/shipments', group: 'Operations', roles: ['operations', 'finance', 'hub_manager'] },
  { label: 'Package Categories', href: '/package-categories', group: 'Operations', roles: ['operations', 'finance', 'hub_manager'] },
  { label: 'New Booking', href: '/booking', group: 'Operations', roles: ['operations'] },
  { label: 'Manifest', href: '/manifest', group: 'Operations', roles: ['operations', 'pickup_executive', 'driver', 'finance', 'hub_manager'] },
  { label: 'Day-End Report', href: '/reports/day-end', group: 'Operations', roles: ['operations'] },
  { label: 'Field Operations', href: '/delivery', group: 'Operations', roles: ['operations', 'pickup_executive', 'driver'] },
  { label: 'Hubs', href: '/hubs', group: 'Hub Management', roles: ['operations', 'hub_manager', 'sorting_staff', 'dispatch_staff'] },
  { label: 'Hub Reports', href: '/hub-reports', group: 'Hub Management', roles: ['operations', 'hub_manager'] },
  { label: 'Pricing Console', href: '/pricing', group: 'Pricing', roles: ['finance', 'hub_manager', 'operations', 'admin', 'superadmin'] },
  { label: 'Finance Overview', href: '/finance', group: 'Finance', roles: ['finance', 'hub_manager'] },
  { label: 'Invoices', href: '/invoices', group: 'Finance', roles: ['finance', 'operations', 'hub_manager'] },
  { label: 'Payments', href: '/payments', group: 'Finance', roles: ['finance', 'hub_manager'] },
  { label: 'Vendor Bills', href: '/vendor-bills', group: 'Finance', roles: ['finance', 'hub_manager', 'operations'] },
  { label: 'Incentives', href: '/incentives', group: 'Finance', roles: ['finance', 'hub_manager'] },
  { label: 'Wallet Lookup', href: '/wallet', group: 'Finance', roles: ['finance', 'operations', 'hub_manager'] },
  { label: 'My Incentives', href: '/my-incentives', group: 'Operations', roles: ['operations', 'pickup_executive', 'driver', 'hub_manager'] },
  { label: 'My Wallet', href: '/my-wallet', group: 'Operations', roles: ['operations', 'pickup_executive', 'driver', 'hub_manager'] },
  { label: 'Cash Reconciliation', href: '/cash-reconciliation', group: 'Finance', roles: ['operations', 'finance', 'hub_manager'] },
  { label: 'Customers', href: '/customers', group: 'People', roles: ['operations', 'crm', 'marketing'] },
  { label: 'Staff Management', href: '/staff', group: 'People', roles: [] },
  { label: 'KYC Queue', href: '/kyc', group: 'People', roles: ['operations'] },
  { label: 'Blog Articles', href: '/blog', group: 'Marketing & Content', roles: ['crm', 'marketing'] },
  { label: 'Promo Coupons', href: '/coupons', group: 'Marketing & Content', roles: ['crm', 'marketing'] },
  { label: 'Support Helpdesk', href: '/support', group: 'Marketing & Content', roles: ['operations', 'crm', 'marketing'] },
  { label: 'Live Support', href: '/live-support', group: 'Marketing & Content', roles: ['operations', 'crm', 'marketing'] },
  { label: 'Settings', href: '/settings', group: 'Marketing & Content', roles: [] },
  { label: 'Plan & Billing', href: '/subscription', group: 'Marketing & Content', roles: ['admin', 'superadmin'] },
  { label: 'CRM Dashboard', href: '/crm', group: 'CRM & Sales', roles: ['crm', 'marketing'] },
  { label: 'Leads & Prospects', href: '/crm/leads', group: 'CRM & Sales', roles: ['crm', 'marketing'] },
  { label: 'Pipeline', href: '/crm/pipeline', group: 'CRM & Sales', roles: ['crm', 'marketing'] },
  { label: 'Follow-ups', href: '/crm/followups', group: 'CRM & Sales', roles: ['crm', 'marketing'] },
  { label: 'Sales Tasks', href: '/crm/tasks', group: 'CRM & Sales', roles: ['crm', 'marketing'] },
  { label: 'Quotations', href: '/crm/quotes', group: 'CRM & Sales', roles: ['crm', 'marketing'] },
  { label: 'Analytics Dashboard', href: '/analytics', group: 'Analytics', roles: ['finance', 'crm', 'marketing'] },
];

export default function CommandPalette() {
  const router = useRouter();
  const { user } = useAuth();
  const { hasFeature } = useFeatureFlags();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [entityResults, setEntityResults] = useState<EntityResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cmd/Ctrl+K toggles the palette from anywhere in the admin panel.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(v => !v);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 30);
    else { setQuery(''); setEntityResults([]); setActiveIdx(0); }
  }, [open]);

  const visibleNavPages = NAV_PAGES.filter(p => {
    if (!canSeeNavItem(p, user?.role)) return false;
    if (p.href === '/cash-reconciliation' && (!hasFeature('fin_cash_reconciliation') || !hasFeature('branch_cod_reconciliation'))) return false;
    return true;
  });
  const matchedNav = query.trim().length > 0
    ? visibleNavPages.filter(p => p.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6)
    : visibleNavPages.slice(0, 6);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (query.trim().length < 2) { setEntityResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/search?q=${encodeURIComponent(query)}&limit=8`, {
        });
        if (res.ok) {
          const data = await res.json();
          setEntityResults(data.results || []);
        }
      } catch { /* silent — palette degrades to nav-only */ }
      setLoading(false);
    }, 250);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [query]);

  const items: PaletteItem[] = [
    ...matchedNav.map(p => ({ kind: 'nav' as const, label: p.label, sublabel: p.group, href: p.href })),
    ...entityResults.map(r => ({ kind: 'entity' as const, label: r.title, sublabel: `${r.type} · ${r.subtitle}`, href: r.url })),
  ];

  const go = useCallback((href: string) => {
    setOpen(false);
    router.push(href);
  }, [router]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, items.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && items[activeIdx]) { e.preventDefault(); go(items[activeIdx].href); }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 pt-[12vh]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl bg-[var(--bg-card)]"
        style={{ boxShadow: 'var(--shadow-elevated)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-gray-100 dark:border-white/10 px-4 py-3">
          {loading ? <Loader2 size={16} className="animate-spin text-gray-400 dark:text-slate-500" /> : <Search size={16} className="text-gray-400 dark:text-slate-500" />}
          <input
            ref={inputRef}
            value={query}
            onChange={e => { setQuery(e.target.value); setActiveIdx(0); }}
            onKeyDown={onKeyDown}
            placeholder="Jump to a page, shipment, customer…"
            className="flex-1 bg-transparent text-sm font-medium text-gray-900 dark:text-white focus:outline-none"
          />
          <kbd className="kbd">Esc</kbd>
        </div>

        <div className="max-h-96 overflow-y-auto py-2">
          {items.length === 0 && (
            <div className="px-4 py-8 text-center text-xs font-medium text-gray-400 dark:text-slate-500">No matches</div>
          )}
          {items.map((item, i) => (
            <button
              key={`${item.kind}-${item.href}-${i}`}
              onMouseEnter={() => setActiveIdx(i)}
              onClick={() => go(item.href)}
              className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                i === activeIdx ? 'bg-[var(--brand-light)]' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{item.label}</p>
                {item.sublabel && <p className="truncate text-xs text-gray-500 dark:text-slate-400">{item.sublabel}</p>}
              </div>
              <ArrowRight size={14} className={i === activeIdx ? 'text-[var(--brand-primary)]' : 'text-gray-300 dark:text-slate-600'} />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 border-t border-gray-100 dark:border-white/10 px-4 py-2 text-[11px] font-medium text-gray-400 dark:text-slate-500">
          <span className="flex items-center gap-1"><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> navigate</span>
          <span className="flex items-center gap-1"><kbd className="kbd">↵</kbd> open</span>
          <span className="ml-auto flex items-center gap-1"><Command size={11} /><kbd className="kbd">K</kbd> toggle anytime</span>
        </div>
      </div>
    </div>
  );
}
